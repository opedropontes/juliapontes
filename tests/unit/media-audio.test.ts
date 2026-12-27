import { describe, expect, it } from "vitest";
import {
  detectMediaFormatByMagicBytes,
  MAX_AUDIO_CLIP_BYTES,
  validateMediaUploadBytes,
} from "../../src/domain/media/media-security";

describe("Detecção segura de áudio por magic bytes (Marco 9A)", () => {
  it("reconhece MP3 (ID3), OGG, WAV e M4A", () => {
    const mp3 = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    expect(detectMediaFormatByMagicBytes(mp3)).toEqual({
      mimeType: "audio/mpeg",
      kind: "AUDIO_CLIP",
      extension: "mp3",
    });

    const ogg = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0x00, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    expect(detectMediaFormatByMagicBytes(ogg)).toEqual({
      mimeType: "audio/ogg",
      kind: "AUDIO_CLIP",
      extension: "ogg",
    });

    const wav = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45,
    ]);
    expect(detectMediaFormatByMagicBytes(wav)).toEqual({
      mimeType: "audio/wav",
      kind: "AUDIO_CLIP",
      extension: "wav",
    });

    const m4a = new Uint8Array([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20,
    ]);
    expect(detectMediaFormatByMagicBytes(m4a)).toEqual({
      mimeType: "audio/mp4",
      kind: "AUDIO_CLIP",
      extension: "m4a",
    });
  });

  it("rejeita payload inválido e arquivos acima de 15 MB", () => {
    const fake = new Uint8Array([0x3c, 0x73, 0x63, 0x72, 0x69, 0x70, 0x74, 0x3e, 0, 0, 0, 0]);
    expect(validateMediaUploadBytes(fake).ok).toBe(false);

    const oversized = new Uint8Array(MAX_AUDIO_CLIP_BYTES + 1);
    oversized.set([0x49, 0x44, 0x33, 0x03], 0);
    const res = validateMediaUploadBytes(oversized);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.httpStatus).toBe(413);
  });
});
