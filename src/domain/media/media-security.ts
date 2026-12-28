import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { MAX_SVG_UPLOAD_BYTES } from "./svg-sanitizer";

export const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_AUDIO_CLIP_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_VIDEO_CLIP_BYTES = 20 * 1024 * 1024; // 20 MB
export { MAX_SVG_UPLOAD_BYTES };

/**
 * Whitelist estrita de hosts oficiais para importação server-side de mídia royalty-free
 * (ADR-0008 — defesa contra SSRF e hotlinking).
 */
export const ALLOWED_STOCK_MEDIA_HOSTS: ReadonlySet<string> = new Set([
  "images.unsplash.com",
  "plus.unsplash.com",
  "api.unsplash.com",
  "images.pexels.com",
  "videos.pexels.com",
  "cdn.pixabay.com",
  "pixabay.com",
]);

export interface DetectedMediaFormat {
  readonly mimeType:
    | "image/jpeg"
    | "image/png"
    | "image/webp"
    | "image/avif"
    | "image/svg+xml"
    | "video/mp4"
    | "audio/mpeg"
    | "audio/ogg"
    | "audio/wav"
    | "audio/mp4";
  readonly kind: "IMAGE" | "VIDEO_CLIP" | "AUDIO_CLIP";
  readonly extension: "jpg" | "png" | "webp" | "avif" | "svg" | "mp4" | "mp3" | "ogg" | "wav" | "m4a";
}

/**
 * Detecção de SVG por conteúdo textual: aceita BOM, espaços e o prólogo `<?xml ?>`,
 * mas o documento precisa começar (após eles) pela tag `<svg` (ou por comentários).
 */
function detectSvgFormat(bytes: Uint8Array): DetectedMediaFormat | null {
  const probe = new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(0, 512));
  const cleaned = probe
    .replace(/^\uFEFF/u, "")
    .trimStart()
    .replace(/^<\?xml[\s\S]*?\?>/u, "")
    .trimStart()
    .replace(/^(?:<!--[\s\S]*?-->\s*)*/u, "");
  if (!/^<svg[\s>]/iu.test(cleaned)) return null;
  return { mimeType: "image/svg+xml", kind: "IMAGE", extension: "svg" };
}

/**
 * Valida se a URL de mídia externa usa HTTPS e pertence estritamente à whitelist oficial.
 */
export function validateStockMediaUrl(rawUrl: string): Result<URL, AppError> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return err(createAppError("VALIDATION_ERROR", 400, "adminStudio.errors.invalidMediaUrl"));
  }

  if (parsed.protocol !== "https:") {
    return err(createAppError("VALIDATION_ERROR", 400, "adminStudio.errors.mediaHttpsRequired"));
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_STOCK_MEDIA_HOSTS.has(host)) {
    return err(createAppError("VALIDATION_ERROR", 400, "adminStudio.errors.mediaHostBlocked"));
  }

  return ok(parsed);
}

/**
 * Detecta o formato real pelos magic bytes do arquivo (nunca confia apenas em extensão/MIME do cliente).
 */
export function detectMediaFormatByMagicBytes(bytes: Uint8Array): DetectedMediaFormat | null {
  // SVG é texto (não tem assinatura binária): primeiro candidato, antes do mínimo de 12 bytes.
  const svg = detectSvgFormat(bytes);
  if (svg) return svg;
  if (bytes.byteLength < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mimeType: "image/jpeg", kind: "IMAGE", extension: "jpg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mimeType: "image/png", kind: "IMAGE", extension: "png" };
  }

  // WEBP: RIFF....WEBP  |  WAV: RIFF....WAVE
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46
  ) {
    if (bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
      return { mimeType: "image/webp", kind: "IMAGE", extension: "webp" };
    }
    if (bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45) {
      return { mimeType: "audio/wav", kind: "AUDIO_CLIP", extension: "wav" };
    }
  }

  // OGG: OggS
  if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
    return { mimeType: "audio/ogg", kind: "AUDIO_CLIP", extension: "ogg" };
  }

  // MP3: ID3 tag ou frame sync MPEG Audio
  if (
    (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
    (bytes[0] === 0xff && (bytes[1] === 0xfb || bytes[1] === 0xf3 || bytes[1] === 0xf2 || bytes[1] === 0xe3))
  ) {
    return { mimeType: "audio/mpeg", kind: "AUDIO_CLIP", extension: "mp3" };
  }

  // ISO BMFF (ftyp): distingue AVIF, M4A/M4B e MP4
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!);
    if (brand === "avif" || brand === "avis") {
      return { mimeType: "image/avif", kind: "IMAGE", extension: "avif" };
    }
    if (brand === "M4A " || brand === "M4B ") {
      return { mimeType: "audio/mp4", kind: "AUDIO_CLIP", extension: "m4a" };
    }
    if (brand.startsWith("mp4") || brand === "isom" || brand === "iso2" || brand === "M4V " || brand === "qt  ") {
      return { mimeType: "video/mp4", kind: "VIDEO_CLIP", extension: "mp4" };
    }
  }

  return null;
}

/**
 * Valida magic bytes e limite máximo de tamanho (`10 MB` imagem, `20 MB` vídeo curto).
 */
export function validateMediaUploadBytes(bytes: Uint8Array): Result<DetectedMediaFormat, AppError> {
  if (bytes.byteLength === 0) {
    return err(createAppError("VALIDATION_ERROR", 400, "adminStudio.errors.emptyMediaFile"));
  }

  const format = detectMediaFormatByMagicBytes(bytes);
  if (!format) {
    return err(createAppError("VALIDATION_ERROR", 400, "adminStudio.errors.unsupportedMediaFormat"));
  }

  // SVG (logo/favicon — ADR-0011 §4): teto próprio de 1 MB, além de ser sanitizado no serviço.
  if (format.mimeType === "image/svg+xml") {
    if (bytes.byteLength > MAX_SVG_UPLOAD_BYTES) {
      return err(createAppError("VALIDATION_ERROR", 413, "adminStudio.errors.svgTooLarge"));
    }
    return ok(format);
  }

  const limit =
    format.kind === "VIDEO_CLIP"
      ? MAX_VIDEO_CLIP_BYTES
      : format.kind === "AUDIO_CLIP"
        ? MAX_AUDIO_CLIP_BYTES
        : MAX_IMAGE_UPLOAD_BYTES;
  if (bytes.byteLength > limit) {
    return err(createAppError("VALIDATION_ERROR", 413, "adminStudio.errors.mediaTooLarge"));
  }

  return ok(format);
}

/**
 * Normaliza texto em slug URL-seguro (`a-z0-9-`).
 */
export function slugifyEditorialText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 96);
}
