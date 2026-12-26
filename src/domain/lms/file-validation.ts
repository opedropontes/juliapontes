import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

/** Limite máximo de upload de tarefas/redações/áudios pelo aluno (STRIDE §1.5: 15 MB). */
export const MAX_STUDENT_SUBMISSION_BYTES = 15 * 1024 * 1024;

/** Limite máximo de PDF para aplicação de marca d'água dinâmica em memória (STRIDE §1.5: 25 MB). */
export const MAX_WATERMARK_PDF_BYTES = 25 * 1024 * 1024;

export type DetectedSafeMime =
  | "application/pdf"
  | "audio/mpeg"
  | "audio/mp4"
  | "audio/ogg"
  | "audio/webm"
  | "image/jpeg"
  | "image/png"
  | "image/webp";

function startsWithBytes(buf: Uint8Array, prefix: readonly number[], offset = 0): boolean {
  if (buf.length < offset + prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (buf[offset + i] !== prefix[i]) return false;
  }
  return true;
}

/**
 * Inspeciona **magic bytes** reais do arquivo (nunca confia na extensão nem no `Content-Type`).
 * Retorna `null` para executáveis, scripts, HTML, ZIP ou formatos fora da whitelist (STRIDE §1.5).
 */
export function detectMimeFromMagicBytes(bytes: Uint8Array): DetectedSafeMime | null {
  if (bytes.length < 4) {
    return null;
  }

  // PDF: "%PDF-" (25 50 44 46 2D)
  if (startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return "application/pdf";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return "image/jpeg";
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWithBytes(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return "image/webp";
  }

  // OGG: "OggS"
  if (startsWithBytes(bytes, [0x4f, 0x67, 0x67, 0x53])) {
    return "audio/ogg";
  }

  // WebM / EBML: 1A 45 DF A3
  if (startsWithBytes(bytes, [0x1a, 0x45, 0xdf, 0xa3])) {
    return "audio/webm";
  }

  // MP4 / M4A: "ftyp" no offset 4
  if (startsWithBytes(bytes, [0x66, 0x74, 0x79, 0x70], 4)) {
    return "audio/mp4";
  }

  // MP3: "ID3" ou frame sync MPEG (FF FB / FF F3 / FF F2 / FF E3)
  if (
    startsWithBytes(bytes, [0x49, 0x44, 0x33]) ||
    (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0)
  ) {
    return "audio/mpeg";
  }

  return null;
}

export interface ValidatedUploadFile {
  readonly mimeType: DetectedSafeMime;
  readonly extension: string;
  readonly sizeBytes: number;
}

function extensionForMime(mime: DetectedSafeMime): string {
  switch (mime) {
    case "application/pdf":
      return "pdf";
    case "audio/mpeg":
      return "mp3";
    case "audio/mp4":
      return "m4a";
    case "audio/ogg":
      return "ogg";
    case "audio/webm":
      return "webm";
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
  }
}

/**
 * Valida upload de anexo de tarefa do aluno verificando tamanho (<= 15 MB) e assinatura binária real.
 */
export function validateStudentAttachmentUpload(input: {
  readonly bytes: Uint8Array;
  readonly allowPdf: boolean;
  readonly allowAudio: boolean;
}): Result<ValidatedUploadFile, AppError> {
  if (input.bytes.length === 0) {
    return err(createAppError("VALIDATION_ERROR", 400, "lms.errors.invalidAttachment"));
  }

  if (input.bytes.length > MAX_STUDENT_SUBMISSION_BYTES) {
    return err(createAppError("VALIDATION_ERROR", 400, "lms.errors.attachmentTooLarge"));
  }

  const detected = detectMimeFromMagicBytes(input.bytes);
  if (!detected) {
    return err(createAppError("VALIDATION_ERROR", 400, "lms.errors.unsupportedFileType"));
  }

  const isPdf = detected === "application/pdf";
  const isAudio = detected.startsWith("audio/");

  if ((isPdf && !input.allowPdf) || (isAudio && !input.allowAudio) || (!isPdf && !isAudio)) {
    return err(createAppError("VALIDATION_ERROR", 400, "lms.errors.unsupportedFileType"));
  }

  return ok(
    Object.freeze({
      mimeType: detected,
      extension: extensionForMime(detected),
      sizeBytes: input.bytes.length,
    }),
  );
}
