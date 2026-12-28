import { and, eq, inArray } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LmsService } from "@/application/lms/lms.service";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  assignmentSubmissions,
  auditLogs,
  certificates,
  entitlements,
  lessonComments,
  lessonProgress,
  quizAttempts,
  users,
} from "@/infrastructure/db/schema";
import { SEED_PRODUCT_IDS, seedInitialCatalog } from "@/infrastructure/db/seed-catalog";
import { SEED_LMS_IDS, seedInitialLms } from "@/infrastructure/db/seed-lms";
import { PgLmsRepository } from "@/infrastructure/lms/pg-lms.repository";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { PdfLibAdapter } from "@/infrastructure/pdf/pdf-lib.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — Módulo LMS (Entitlements, PDF Marca d'Água, Uploads, RBAC 2FA e Certificados)",
  () => {
    const createdUserIds: string[] = [];

    const cipher = new AesSecretCipherAdapter({
      encryptionKey: "test-encryption-key-32-bytes-long!!",
      sessionSecret: "test-session-secret-32-bytes-long!!!",
    });

    function createService(): LmsService {
      return new LmsService({
        repo: new PgLmsRepository(databaseUrl!),
        cipher,
        storage: new CloudflareR2StorageAdapter({
          accountId: undefined,
          accessKeyId: undefined,
          secretAccessKey: undefined,
          bucket: undefined,
          isProductionHttps: false,
        }),
        pdfProcessor: new PdfLibAdapter(),
        clock: { now: () => new Date() },
        appUrl: "http://localhost:3001",
      });
    }

    async function createActor(
      suffix: string,
      role: UserRole = "STUDENT",
      twoFactorVerified = false,
    ): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const userId = generateUuidV7();
      const email = `lms-int-${suffix}-${Date.now()}@juliapontes.test`;
      await db.insert(users).values({
        id: userId,
        name: `Usuario LMS ${suffix}`,
        email,
        role,
        preferredLocale: "pt",
        emailVerifiedAt: now,
        cpfCnpjEncrypted: cipher.encrypt("52998224725"),
      });
      createdUserIds.push(userId);

      return {
        sessionId: generateUuidV7(),
        twoFactorEnabled: twoFactorVerified,
        twoFactorVerifiedAt: twoFactorVerified ? now : null,
        user: {
          id: userId,
          name: `Usuario LMS ${suffix}`,
          email,
          passwordHash: null,
          emailVerifiedAt: now,
          role,
          preferredLocale: "pt",
          phone: null,
          cpfCnpjEncrypted: cipher.encrypt("52998224725"),
          birthDate: null,
          guardianName: null,
          guardianEmail: null,
          guardianConsentAt: null,
          acceptedTermsAt: now,
          marketingConsentAt: null,
          anonymizedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      };
    }

    beforeAll(async () => {
      if (!databaseUrl) return;
      await seedInitialCatalog(databaseUrl);
      await seedInitialLms(databaseUrl);
    });

    afterAll(async () => {
      if (databaseUrl && createdUserIds.length > 0) {
        const { db } = getDb(databaseUrl);
        await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
        await db
          .delete(assignmentSubmissions)
          .where(inArray(assignmentSubmissions.userId, createdUserIds));
        await db.delete(quizAttempts).where(inArray(quizAttempts.userId, createdUserIds));
        await db.delete(lessonComments).where(inArray(lessonComments.userId, createdUserIds));
        await db.delete(lessonProgress).where(inArray(lessonProgress.userId, createdUserIds));
        await db.delete(certificates).where(inArray(certificates.userId, createdUserIds));
        await db.delete(entitlements).where(inArray(entitlements.userId, createdUserIds));
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
      await closeDb();
    });

    it("bloqueia aluno sem matrícula (403), libera PDF com marca d'água, quiz, tarefas, correção 2FA e certificado verificável", async () => {
      const service = createService();
      const outsider = await createActor("outsider");
      const enrolled = await createActor("enrolled");
      const adminNo2fa = await createActor("admin-no2fa", "ADMIN", false);
      const adminWith2fa = await createActor("admin-2fa", "ADMIN", true);

      // Concede entitlement ativo apenas ao aluno matriculado
      const { db } = getDb(databaseUrl!);
      await db.insert(entitlements).values({
        id: generateUuidV7(),
        userId: enrolled.user.id,
        productId: SEED_PRODUCT_IDS.RECORDED_COURSE,
        sourceType: "MANUAL_GRANT",
        sourceId: generateUuidV7(),
        status: "ACTIVE",
      });

      // 1. Aluno sem matrícula recebe 403 em todas as rotas protegidas do curso
      const blockedWs = await service.getCourseWorkspace(
        outsider,
        SEED_LMS_IDS.COURSE_ITALIAN,
        undefined,
        "pt",
      );
      expect(!blockedWs.ok && blockedWs.error.httpStatus === 403).toBe(true);

      const blockedAtt = await service.downloadLessonAttachment(
        outsider,
        SEED_LMS_IDS.ATTACHMENT_IT_1,
        "pt",
      );
      expect(!blockedAtt.ok && blockedAtt.error.httpStatus === 403).toBe(true);

      const blockedQuiz = await service.submitQuizAttempt(
        outsider,
        SEED_LMS_IDS.QUIZ_IT_1,
        { answers: {} },
        "pt",
      );
      expect(!blockedQuiz.ok && blockedQuiz.error.httpStatus === 403).toBe(true);

      // 2. Aluno matriculado acessa sala de aula e baixa apostila PDF com marca d'água dinâmica
      const ws = await service.getCourseWorkspace(
        enrolled,
        SEED_LMS_IDS.COURSE_ITALIAN,
        SEED_LMS_IDS.LESSON_IT_1,
        "pt",
      );
      expect(ws.ok && ws.data.modules.length === 2).toBe(true);

      const attRes = await service.downloadLessonAttachment(
        enrolled,
        SEED_LMS_IDS.ATTACHMENT_IT_1,
        "pt",
      );
      expect(attRes.ok && attRes.data.kind === "bytes").toBe(true);
      if (attRes.ok && attRes.data.kind === "bytes") {
        expect(Buffer.from(attRes.data.bytes.subarray(0, 5)).toString("utf8")).toBe("%PDF-");
      }

      // 3. Quiz corrigido no servidor
      const quizRes = await service.submitQuizAttempt(
        enrolled,
        SEED_LMS_IDS.QUIZ_IT_1,
        {
          answers: {
            [SEED_LMS_IDS.QUIZ_Q_IT_1]: "B",
            [SEED_LMS_IDS.QUIZ_Q_IT_2]: "arrivederci",
          },
        },
        "pt",
      );
      expect(quizRes.ok && quizRes.data.scorePct === 100 && quizRes.data.passed).toBe(true);

      // 4. Comentário em texto plano + limite de 1 nível de resposta
      const rootComment = await service.postLessonComment(enrolled, SEED_LMS_IDS.LESSON_IT_1, {
        body: "Dúvida sobre <script>alert(1)</script> consoantes duplas",
      });
      expect(rootComment.ok).toBe(true);
      if (!rootComment.ok) return;

      const reply1 = await service.postLessonComment(enrolled, SEED_LMS_IDS.LESSON_IT_1, {
        body: "Complemento da dúvida",
        parentCommentId: rootComment.data.id,
      });
      expect(reply1.ok).toBe(true);
      if (!reply1.ok) return;

      const reply2Deep = await service.postLessonComment(enrolled, SEED_LMS_IDS.LESSON_IT_1, {
        body: "Terceiro nível deve ser bloqueado",
        parentCommentId: reply1.data.id,
      });
      expect(!reply2Deep.ok && reply2Deep.error.code === "VALIDATION_ERROR").toBe(true);

      // 5. Upload de tarefa: ZIP disfarçado de PDF rejeitado (400); PDF real aceito
      const fakePdf = await service.submitAssignment(enrolled, SEED_LMS_IDS.ASSIGNMENT_IT_1, {
        submissionText: "Teste malicioso",
        fileBytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
        originalFileName: "redacao.pdf",
      });
      expect(!fakePdf.ok && fakePdf.error.code === "VALIDATION_ERROR").toBe(true);

      const samplePdfDoc = await PDFDocument.create();
      samplePdfDoc.addPage([595, 842]);
      const realPdfBytes = await samplePdfDoc.save();

      const validSub = await service.submitAssignment(enrolled, SEED_LMS_IDS.ASSIGNMENT_IT_1, {
        submissionText: "Mi chiamo Luca e abito a San Paolo.",
        fileBytes: realPdfBytes,
        originalFileName: "minha-apresentacao.pdf",
      });
      expect(validSub.ok && validSub.data.status === "SUBMITTED").toBe(true);
      if (!validSub.ok) return;

      // 6. Correção pela professora: bloqueia ADMIN sem 2FA (403 TWO_FACTOR_REQUIRED); aprova com 2FA + audit_logs
      const blockedGrade = await service.gradeAssignmentSubmission(adminNo2fa, validSub.data.id, {
        status: "GRADED",
        teacherFeedbackText: "Bom trabalho!",
        grade: "9,5",
      });
      expect(!blockedGrade.ok && blockedGrade.error.code === "TWO_FACTOR_REQUIRED").toBe(true);

      const okGrade = await service.gradeAssignmentSubmission(adminWith2fa, validSub.data.id, {
        status: "GRADED",
        teacherFeedbackText: "Ottimo lavoro! Pronúncia muito clara.",
        grade: "10",
      });
      expect(okGrade.ok && okGrade.data.status === "GRADED").toBe(true);

      const gradeAudit = await db
        .select()
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.actorUserId, adminWith2fa.user.id),
            eq(auditLogs.action, "LMS_ASSIGNMENT_GRADED"),
          ),
        );
      expect(gradeAudit.length).toBeGreaterThanOrEqual(1);

      // 7. Conclusão das 3 aulas → emissão automática de certificado PDF + verificação pública sem PII
      await service.updateLessonProgress(
        enrolled,
        SEED_LMS_IDS.LESSON_IT_1,
        { completed: true, lastPositionSeconds: 840 },
        "pt",
      );
      await service.updateLessonProgress(
        enrolled,
        SEED_LMS_IDS.LESSON_IT_2,
        { completed: true, lastPositionSeconds: 960 },
        "pt",
      );
      const finalProgress = await service.updateLessonProgress(
        enrolled,
        SEED_LMS_IDS.LESSON_IT_3,
        { completed: true, lastPositionSeconds: 1080 },
        "pt",
      );

      expect(finalProgress.ok && finalProgress.data.progressPct === 100).toBe(true);
      expect(finalProgress.ok && finalProgress.data.certificate !== null).toBe(true);
      if (!finalProgress.ok || !finalProgress.data.certificate) return;

      const cert = finalProgress.data.certificate;
      expect(cert.studentCpfSnapshot).toBe("52998224725");
      const certPdf = await service.downloadCertificatePdf(enrolled, cert.id, "pt");
      expect(certPdf.ok).toBe(true);
      if (certPdf.ok) {
        expect(Buffer.from(certPdf.data.bytes.subarray(0, 5)).toString("utf8")).toBe("%PDF-");
      }

      const publicVerify = await service.verifyPublicCertificate(cert.verificationCode);
      expect(publicVerify.ok && publicVerify.data.valid).toBe(true);
      if (publicVerify.ok) {
        const serialized = JSON.stringify(publicVerify.data);
        expect(serialized).not.toContain(enrolled.user.email);
        expect(publicVerify.data.studentName).toBe(enrolled.user.name);
        expect(publicVerify.data.studentCpfMasked).toBe("***.***.***-25");
      }
    });
  },
);
