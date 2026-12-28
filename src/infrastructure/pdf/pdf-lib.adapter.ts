import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { formatCpf } from "@/domain/billing/cpf-cnpj";
import type { SupportedLocale } from "@/domain/identity/types";
import { MAX_WATERMARK_PDF_BYTES } from "@/domain/lms/file-validation";
import type { PdfProcessorPort } from "@/domain/ports/lms.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

/**
 * Converte texto para WinAnsi seguro compatível com fontes padrão PDF (Helvetica/TimesRoman).
 */
function toWinAnsiSafe(raw: string, maxLen = 140): string {
  return raw
    .replace(/[\r\n\t]+/gu, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF]/gu, " ")
    .trim()
    .slice(0, maxLen);
}

/**
 * Adaptador `pdf-lib` puro TypeScript (100% compatível com `linux/arm64` / Coolify)
 * para marca d'água dinâmica em apostilas pagas (<= 25 MB) e emissão de certificados editoriais.
 */
export class PdfLibAdapter implements PdfProcessorPort {
  async applyStudentWatermark(input: {
    readonly sourcePdfBytes: Uint8Array;
    readonly studentName: string;
    readonly studentEmail: string;
    readonly downloadId: string;
    readonly locale: SupportedLocale;
  }): Promise<Result<Uint8Array, AppError>> {
    if (input.sourcePdfBytes.byteLength === 0) {
      return err(createAppError("VALIDATION_ERROR", 400, "lms.errors.invalidPdf"));
    }

    if (input.sourcePdfBytes.byteLength > MAX_WATERMARK_PDF_BYTES) {
      return err(createAppError("VALIDATION_ERROR", 400, "lms.errors.pdfTooLargeForWatermark"));
    }

    try {
      const pdfDoc = await PDFDocument.load(input.sourcePdfBytes, {
        ignoreEncryption: false,
      });
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

      const prefix =
        input.locale === "it" ? "Uso personale di" : "Uso pessoal de";
      const footerText = toWinAnsiSafe(
        `${prefix} ${input.studentName} (${input.studentEmail}) · ID ${input.downloadId.slice(0, 12)}`,
        160,
      );

      for (const page of pdfDoc.getPages()) {
        const { width } = page.getSize();
        const fontSize = 8.5;
        const textWidth = font.widthOfTextAtSize(footerText, fontSize);
        const x = Math.max(24, (width - textWidth) / 2);

        page.drawText(footerText, {
          x,
          y: 16,
          size: fontSize,
          font,
          color: rgb(0.35, 0.32, 0.28),
          opacity: 0.72,
        });
      }

      const bytes = await pdfDoc.save();
      return ok(bytes);
    } catch {
      return err(createAppError("INTERNAL_ERROR", 500, "lms.errors.pdfProcessingFailed"));
    }
  }

  async generateCertificatePdf(input: {
    readonly verificationCode: string;
    readonly studentName: string;
    readonly studentCpf?: string | null;
    readonly courseTitle: string;
    readonly workloadHours: number;
    readonly issuedAt: Date;
    readonly verificationUrl: string;
    readonly locale: SupportedLocale;
  }): Promise<Result<Uint8Array, AppError>> {
    try {
      const pdfDoc = await PDFDocument.create();
      // A4 Paisagem editorial (841.89 × 595.28 pt)
      const page = pdfDoc.addPage([841.89, 595.28]);
      const { width, height } = page.getSize();

      const serifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
      const serifRegular = await pdfDoc.embedFont(StandardFonts.TimesRoman);
      const sansRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const sansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

      // Papel Carta (#F6F2EA) + moldura dupla editorial
      page.drawRectangle({
        x: 0,
        y: 0,
        width,
        height,
        color: rgb(0.965, 0.949, 0.918),
      });
      page.drawRectangle({
        x: 28,
        y: 28,
        width: width - 56,
        height: height - 56,
        borderColor: rgb(0.851, 0.816, 0.757),
        borderWidth: 1.5,
      });
      page.drawRectangle({
        x: 38,
        y: 38,
        width: width - 76,
        height: height - 76,
        borderColor: rgb(0.557, 0.208, 0.141),
        borderWidth: 0.75,
      });

      const drawCentered = (
        text: string,
        y: number,
        font: typeof serifBold,
        size: number,
        color: ReturnType<typeof rgb>,
      ) => {
        const safe = toWinAnsiSafe(text, 120);
        const tw = font.widthOfTextAtSize(safe, size);
        page.drawText(safe, { x: (width - tw) / 2, y, size, font, color });
      };

      const isIt = input.locale === "it";
      const dateStr = new Intl.DateTimeFormat(isIt ? "it-IT" : "pt-BR", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      }).format(input.issuedAt);

      drawCentered(
        isIt ? "ATTESTATO DI COMPLETAMENTO" : "CERTIFICADO DE CONCLUSÃO",
        height - 108,
        sansBold,
        11,
        rgb(0.557, 0.208, 0.141),
      );

      drawCentered(
        "Júlia Pontes · Língua e Literatura",
        height - 146,
        serifBold,
        22,
        rgb(0.11, 0.098, 0.09),
      );

      drawCentered(
        isIt ? "Si certifica che" : "Certificamos que",
        height - 208,
        serifRegular,
        14,
        rgb(0.349, 0.318, 0.278),
      );

      drawCentered(
        input.studentName,
        height - 252,
        serifBold,
        32,
        rgb(0.11, 0.098, 0.09),
      );

      if (input.studentCpf) {
        drawCentered(
          `CPF ${formatCpf(input.studentCpf)}`,
          height - 280,
          sansRegular,
          12,
          rgb(0.349, 0.318, 0.278),
        );
      }

      drawCentered(
        isIt
          ? "ha completato con successo il percorso di studio"
          : "concluiu com aproveitamento o curso",
        height - 294,
        serifRegular,
        14,
        rgb(0.349, 0.318, 0.278),
      );

      drawCentered(
        input.courseTitle,
        height - 332,
        serifBold,
        21,
        rgb(0.176, 0.29, 0.243),
      );

      drawCentered(
        isIt
          ? `Carico orario: ${input.workloadHours} ore · Emesso il ${dateStr}`
          : `Carga horária: ${input.workloadHours} horas · Emitido em ${dateStr}`,
        height - 372,
        sansRegular,
        12,
        rgb(0.349, 0.318, 0.278),
      );

      // Linha de assinatura editorial
      page.drawLine({
        start: { x: width / 2 - 120, y: 145 },
        end: { x: width / 2 + 120, y: 145 },
        thickness: 0.75,
        color: rgb(0.557, 0.208, 0.141),
      });
      drawCentered(
        "Profa. Júlia Pontes",
        124,
        serifBold,
        13,
        rgb(0.11, 0.098, 0.09),
      );
      drawCentered(
        "Mestre em Letras (USP) · Docente de Italiano e Português",
        106,
        sansRegular,
        9.5,
        rgb(0.349, 0.318, 0.278),
      );

      drawCentered(
        isIt
          ? `Codice di verifica: ${input.verificationCode} · ${input.verificationUrl}`
          : `Código de verificação: ${input.verificationCode} · ${input.verificationUrl}`,
        58,
        sansRegular,
        8.5,
        rgb(0.349, 0.318, 0.278),
      );

      const bytes = await pdfDoc.save();
      return ok(bytes);
    } catch {
      return err(createAppError("INTERNAL_ERROR", 500, "lms.errors.pdfProcessingFailed"));
    }
  }
}
