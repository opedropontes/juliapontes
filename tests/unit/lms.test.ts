import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import {
  generateCertificateCode,
  normalizeCertificateCode,
} from "@/domain/lms/certificate-code";
import {
  detectMimeFromMagicBytes,
  MAX_STUDENT_SUBMISSION_BYTES,
  MAX_WATERMARK_PDF_BYTES,
  validateStudentAttachmentUpload,
} from "@/domain/lms/file-validation";
import { gradeQuizAnswers } from "@/domain/lms/quiz-grading";
import type { QuizQuestionWithAnswer } from "@/domain/lms/types";
import { PdfLibAdapter } from "@/infrastructure/pdf/pdf-lib.adapter";

const SAMPLE_QUESTIONS: readonly QuizQuestionWithAnswer[] = [
  {
    id: "01950445-0000-7000-8000-000000000001",
    position: 1,
    questionType: "MULTIPLE_CHOICE",
    prompt: "Qual é a forma formal?",
    options: [
      { key: "A", label: "Come stai?" },
      { key: "B", label: "Come sta?" },
    ],
    correctAnswer: "B",
    explanation: "Lei usa 3ª pessoa.",
  },
  {
    id: "01950445-0000-7000-8000-000000000002",
    position: 2,
    questionType: "FILL_BLANK",
    prompt: "Despedida formal",
    options: [],
    correctAnswer: "Arrivedérci",
    explanation: "Arrivederci.",
  },
];

describe("Domínio LMS — quizzes, magic bytes (STRIDE §1.5), códigos e pdf-lib", () => {
  it("corrige quizzes de múltipla escolha e preencher lacunas com normalização de acentos/caixa", () => {
    const perfect = gradeQuizAnswers({
      questions: SAMPLE_QUESTIONS,
      answers: {
        [SAMPLE_QUESTIONS[0]!.id]: "b",
        [SAMPLE_QUESTIONS[1]!.id]: "  arrivederci  ",
      },
      passingScorePct: 70,
    });
    expect(perfect.scorePct).toBe(100);
    expect(perfect.passed).toBe(true);
    expect(perfect.correctCount).toBe(2);

    const failed = gradeQuizAnswers({
      questions: SAMPLE_QUESTIONS,
      answers: {
        [SAMPLE_QUESTIONS[0]!.id]: "A",
        [SAMPLE_QUESTIONS[1]!.id]: "ciao",
      },
      passingScorePct: 70,
    });
    expect(failed.scorePct).toBe(0);
    expect(failed.passed).toBe(false);
  });

  it("valida assinatura binária real (magic bytes) e bloqueia scripts/ZIP disfarçados e > 15 MB", () => {
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const mp3Bytes = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00]);
    const zipFakePdf = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    const scriptBytes = new TextEncoder().encode("<script>alert(1)</script>");

    expect(detectMimeFromMagicBytes(pdfBytes)).toBe("application/pdf");
    expect(detectMimeFromMagicBytes(mp3Bytes)).toBe("audio/mpeg");
    expect(detectMimeFromMagicBytes(zipFakePdf)).toBeNull();
    expect(detectMimeFromMagicBytes(scriptBytes)).toBeNull();

    const okPdf = validateStudentAttachmentUpload({
      bytes: pdfBytes,
      allowPdf: true,
      allowAudio: false,
    });
    expect(okPdf.ok).toBe(true);

    const rejectedAudio = validateStudentAttachmentUpload({
      bytes: mp3Bytes,
      allowPdf: true,
      allowAudio: false,
    });
    expect(rejectedAudio.ok).toBe(false);

    const rejectedFake = validateStudentAttachmentUpload({
      bytes: zipFakePdf,
      allowPdf: true,
      allowAudio: true,
    });
    expect(rejectedFake.ok).toBe(false);

    const tooBig = new Uint8Array(MAX_STUDENT_SUBMISSION_BYTES + 1);
    tooBig.set(pdfBytes);
    const rejectedSize = validateStudentAttachmentUpload({
      bytes: tooBig,
      allowPdf: true,
      allowAudio: true,
    });
    expect(rejectedSize.ok).toBe(false);
    if (!rejectedSize.ok) expect(rejectedSize.error.messageKey).toBe("lms.errors.attachmentTooLarge");
  });

  it("gera códigos de certificado verificáveis legíveis sem caracteres ambíguos", () => {
    const code = generateCertificateCode(2026);
    expect(code).toMatch(/^JP-2026-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/u);
    expect(normalizeCertificateCode("  jp-2026-ab34cd ")).toBe("JP-2026-AB34CD");
  });

  it("aplica marca d'água dinâmica com pdf-lib, rejeita > 25 MB e gera certificado PDF válido", async () => {
    const adapter = new PdfLibAdapter();

    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    const sourceBytes = await doc.save();

    const wmRes = await adapter.applyStudentWatermark({
      sourcePdfBytes: sourceBytes,
      studentName: "Beatriz Rossi",
      studentEmail: "beatriz@juliapontes.test",
      downloadId: "01950499-0000-7000-8000-000000000001",
      locale: "pt",
    });
    expect(wmRes.ok).toBe(true);
    if (wmRes.ok) {
      expect(Buffer.from(wmRes.data.subarray(0, 5)).toString("utf8")).toBe("%PDF-");
      expect(wmRes.data.byteLength).toBeGreaterThan(sourceBytes.byteLength);
    }

    const hugePdf = new Uint8Array(MAX_WATERMARK_PDF_BYTES + 1);
    const wmTooLarge = await adapter.applyStudentWatermark({
      sourcePdfBytes: hugePdf,
      studentName: "Teste",
      studentEmail: "t@t.com",
      downloadId: "123",
      locale: "pt",
    });
    expect(wmTooLarge.ok).toBe(false);

    const certRes = await adapter.generateCertificatePdf({
      verificationCode: "JP-2026-8F4A9C",
      studentName: "Beatriz Rossi",
      courseTitle: "Italiano Essencial (A1–A2)",
      workloadHours: 32,
      issuedAt: new Date("2026-12-26T12:00:00.000Z"),
      verificationUrl: "https://juliapontes.com.br/pt/certificados/JP-2026-8F4A9C",
      locale: "pt",
    });
    expect(certRes.ok).toBe(true);
    if (certRes.ok) {
      expect(Buffer.from(certRes.data.subarray(0, 5)).toString("utf8")).toBe("%PDF-");
      expect(certRes.data.byteLength).toBeGreaterThan(1500);
    }
  });
});
