import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AssessmentsService } from "@/application/assessments/assessments.service";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAssessmentsRepository } from "@/infrastructure/assessments/pg-assessments.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  assessmentAttempts,
  assessmentEssayAnswers,
  assessments,
  emailVerificationTokens,
  questionBankItems,
  users,
} from "@/infrastructure/db/schema";
import { PgIdentityRepository } from "@/infrastructure/identity/pg-identity.repository";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — Transações dos fluxos de submit de avaliação e registro (issue #35)",
  () => {
    const createdUserIds: string[] = [];
    const createdQuestionIds: string[] = [];
    const createdAssessmentIds: string[] = [];

    afterAll(async () => {
      if (databaseUrl) {
        const { db } = getDb(databaseUrl);
        if (createdAssessmentIds.length > 0) {
          await db.delete(assessments).where(inArray(assessments.id, createdAssessmentIds));
        }
        if (createdQuestionIds.length > 0) {
          await db.delete(questionBankItems).where(inArray(questionBankItems.id, createdQuestionIds));
        }
        if (createdUserIds.length > 0) {
          await db.delete(users).where(inArray(users.id, createdUserIds));
        }
      }
      await closeDb();
    });

    async function seedEssayAssessment(now: Date) {
      const { db } = getDb(databaseUrl!);
      const questionId = generateUuidV7(now.getTime());
      const assessmentId = generateUuidV7(now.getTime());

      await db.insert(questionBankItems).values({
        id: questionId,
        questionType: "ESSAY",
        cefrLevel: "A1",
        difficulty: "MEDIUM",
        promptPt: "Escreva um parágrafo sobre a Divina Comédia.",
        promptIt: null,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });
      createdQuestionIds.push(questionId);

      await db.insert(assessments).values({
        id: assessmentId,
        kind: "EXERCISE_LIST",
        selectionMode: "MANUAL",
        slug: `transacao-avaliacao-${assessmentId.slice(-8)}`,
        titlePt: "Avaliação transacional (issue #35)",
        passingScorePct: 70,
        showModelAnswerImmediately: true,
        isFreeArea: true,
        freeAccessGate: "PUBLIC",
        status: "PUBLISHED",
        createdAt: now,
        updatedAt: now,
      });
      createdAssessmentIds.push(assessmentId);

      return { questionId, assessmentId };
    }

    async function seedAttempt(input: {
      readonly assessmentId: string;
      readonly questionId: string;
      readonly userId: string | null;
      readonly contextMode: "ENROLLED" | "FREE_AREA";
      readonly now: Date;
    }) {
      const { db } = getDb(databaseUrl!);
      const attemptId = generateUuidV7(input.now.getTime());
      await db.insert(assessmentAttempts).values({
        id: attemptId,
        assessmentId: input.assessmentId,
        courseId: null,
        userId: input.userId,
        contextMode: input.contextMode,
        questionSnapshotJson: [{ id: input.questionId }],
        answersJson: {},
        startedAt: input.now,
      });
      return attemptId;
    }

    it("submit de avaliação reverte a conclusão da tentativa quando a gravação das dissertativas falha", async () => {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const { questionId, assessmentId } = await seedEssayAssessment(now);
      const attemptId = await seedAttempt({
        assessmentId,
        questionId,
        userId: null,
        contextMode: "FREE_AREA",
        now,
      });

      // Ator cujo usuário não existe em `users`: a 1ª escrita (UPDATE da tentativa) passa,
      // a 2ª (INSERT das dissertativas) viola a FK `assessment_essay_answers.user_id`.
      const ghostActor = {
        sessionId: generateUuidV7(now.getTime()),
        twoFactorEnabled: false,
        twoFactorVerifiedAt: null,
        user: { id: generateUuidV7(now.getTime()), role: "STUDENT" },
      } as unknown as AuthenticatedActor;

      const service = new AssessmentsService(new PgAssessmentsRepository(databaseUrl!), {
        now: () => now,
      });

      await expect(
        service.submitAssessment(assessmentId, ghostActor, {
          attemptId,
          answers: { [questionId]: "Resposta dissertativa de teste." },
        }),
      ).rejects.toThrow();

      const [attempt] = await db
        .select()
        .from(assessmentAttempts)
        .where(eq(assessmentAttempts.id, attemptId));
      expect(attempt?.submittedAt).toBeNull();
      expect(attempt?.objectiveScorePct).toBeNull();
      expect(attempt?.answersJson).toEqual({});

      const essays = await db
        .select()
        .from(assessmentEssayAnswers)
        .where(eq(assessmentEssayAnswers.attemptId, attemptId));
      expect(essays).toHaveLength(0);
    });

    it("submit de avaliação persiste tentativa concluída e dissertativa na mesma transação (caminho feliz)", async () => {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const userId = generateUuidV7(now.getTime());
      await db.insert(users).values({
        id: userId,
        name: "Aluno Transacao",
        email: `transacao-avaliacao-${Date.now()}@juliapontes.test`,
        role: "STUDENT",
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(userId);

      const { questionId, assessmentId } = await seedEssayAssessment(now);
      const attemptId = await seedAttempt({
        assessmentId,
        questionId,
        userId,
        contextMode: "FREE_AREA",
        now,
      });

      const actor = {
        sessionId: generateUuidV7(now.getTime()),
        twoFactorEnabled: false,
        twoFactorVerifiedAt: null,
        user: { id: userId, role: "STUDENT" },
      } as unknown as AuthenticatedActor;

      const service = new AssessmentsService(new PgAssessmentsRepository(databaseUrl!), {
        now: () => now,
      });

      const result = await service.submitAssessment(assessmentId, actor, {
        attemptId,
        answers: { [questionId]: "  Minha dissertação sobre Dante.  " },
      });
      expect(result.ok).toBe(true);

      const [attempt] = await db
        .select()
        .from(assessmentAttempts)
        .where(eq(assessmentAttempts.id, attemptId));
      expect(attempt?.submittedAt).toEqual(now);
      expect(attempt?.answersJson).toEqual({
        [questionId]: "  Minha dissertação sobre Dante.  ",
      });

      const essays = await db
        .select()
        .from(assessmentEssayAnswers)
        .where(eq(assessmentEssayAnswers.attemptId, attemptId));
      expect(essays).toHaveLength(1);
      expect(essays[0]?.answerText).toBe("Minha dissertação sobre Dante.");
      expect(essays[0]?.status).toBe("SELF_ASSESSED");
      expect(essays[0]?.userId).toBe(userId);
    });

    it("registro em transação única reverte o usuário quando a gravação do token de verificação falha", async () => {
      const { db } = getDb(databaseUrl!);
      const repo = new PgIdentityRepository(databaseUrl!);
      const now = new Date();
      const userId = generateUuidV7(now.getTime());
      const tokenId = generateUuidV7(now.getTime());

      // `token.userId` inexistente em `users`: o INSERT do usuário passa e o INSERT do
      // token viola a FK `email_verification_tokens.user_id` → a transação inteira reverte.
      await expect(
        repo.createUserWithEmailVerificationToken({
          user: {
            id: userId,
            email: `transacao-rollback-${Date.now()}@juliapontes.test`,
            name: "Usuário Rollback",
            passwordHash: "hash-de-teste",
            role: "STUDENT",
            preferredLocale: "pt",
            emailVerifiedAt: null,
            acceptedTermsAt: now,
            marketingConsentAt: null,
            birthDate: null,
            guardianName: null,
            guardianEmail: null,
            guardianConsentAt: null,
          },
          token: {
            id: tokenId,
            userId: generateUuidV7(now.getTime()),
            tokenHash: `rollback-token-hash-${tokenId}`,
            expiresAt: new Date(now.getTime() + 60_000),
          },
        }),
      ).rejects.toThrow();

      expect(await repo.findUserById(userId)).toBeNull();
      const tokenRows = await db
        .select()
        .from(emailVerificationTokens)
        .where(eq(emailVerificationTokens.id, tokenId));
      expect(tokenRows).toHaveLength(0);
    });

    it("registro em transação única persiste usuário e token de verificação (caminho feliz)", async () => {
      const { db } = getDb(databaseUrl!);
      const repo = new PgIdentityRepository(databaseUrl!);
      const now = new Date();
      const userId = generateUuidV7(now.getTime());
      const tokenId = generateUuidV7(now.getTime());
      const tokenHash = `commit-token-hash-${tokenId}`;

      const created = await repo.createUserWithEmailVerificationToken({
        user: {
          id: userId,
          email: `transacao-commit-${Date.now()}@juliapontes.test`,
          name: "Usuária Commit",
          passwordHash: "hash-de-teste",
          role: "STUDENT",
          preferredLocale: "pt",
          emailVerifiedAt: null,
          acceptedTermsAt: now,
          marketingConsentAt: null,
          birthDate: null,
          guardianName: null,
          guardianEmail: null,
          guardianConsentAt: null,
        },
        token: {
          id: tokenId,
          userId,
          tokenHash,
          expiresAt: new Date(now.getTime() + 60_000),
        },
      });
      createdUserIds.push(userId);

      expect(created.id).toBe(userId);
      expect((await repo.findUserById(userId))?.email).toBe(created.email);
      const tokenRows = await db
        .select()
        .from(emailVerificationTokens)
        .where(eq(emailVerificationTokens.tokenHash, tokenHash));
      expect(tokenRows).toHaveLength(1);
      expect(tokenRows[0]?.userId).toBe(userId);
    });
  },
);
