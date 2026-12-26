import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import type { TotpProviderPort } from "@/domain/ports/security.ports";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BACKUP_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // Sem caracteres ambíguos (0/O/1/I/L)
const TOTP_PERIOD_SECONDS = 30;
const TOTP_DIGITS = 6;
const TOTP_WINDOW_STEPS = 1; // Tolera ±30s de deriva de relógio

function encodeBase32(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31] ?? "";
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31] ?? "";
  }

  return output;
}

function decodeBase32(base32: string): Buffer | null {
  const cleaned = base32.toUpperCase().replace(/[\s=-]+/gu, "");
  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) {
      return null;
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(output);
}

/**
 * Calcula código TOTP RFC 6238 (HMAC-SHA1, 6 dígitos) para um passo de tempo específico.
 */
export function computeTotpAtStep(secretBytes: Buffer, counterStep: number): string {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counterStep));

  const digest = createHmac("sha1", secretBytes).update(counterBuf).digest();
  const offset = (digest[digest.length - 1] ?? 0) & 0x0f;

  const binary =
    (((digest[offset] ?? 0) & 0x7f) << 24) |
    (((digest[offset + 1] ?? 0) & 0xff) << 16) |
    (((digest[offset + 2] ?? 0) & 0xff) << 8) |
    ((digest[offset + 3] ?? 0) & 0xff);

  const otp = binary % 10 ** TOTP_DIGITS;
  return String(otp).padStart(TOTP_DIGITS, "0");
}

/**
 * Adaptador TOTP RFC 6238 com geração local de QR Code SVG (nunca envia o segredo a terceiros).
 */
export class Rfc6238TotpAdapter implements TotpProviderPort {
  generateSecretBase32(): string {
    return encodeBase32(randomBytes(20)); // 160 bits (RFC 4226/6238)
  }

  buildOtpAuthUri(input: {
    readonly issuer: string;
    readonly accountEmail: string;
    readonly secretBase32: string;
  }): string {
    const label = encodeURIComponent(`${input.issuer}:${input.accountEmail}`);
    const issuerParam = encodeURIComponent(input.issuer);
    return `otpauth://totp/${label}?secret=${input.secretBase32}&issuer=${issuerParam}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_PERIOD_SECONDS}`;
  }

  async generateQrSvg(otpAuthUri: string): Promise<string> {
    return QRCode.toString(otpAuthUri, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 2,
      width: 220,
      color: {
        dark: "#1C1917",
        light: "#FCFBF7",
      },
    });
  }

  verifyCode(secretBase32: string, code: string, nowMs: number = Date.now()): boolean {
    const normalized = code.replace(/\s+/gu, "");
    if (!/^\d{6}$/u.test(normalized)) {
      return false;
    }

    const secretBytes = decodeBase32(secretBase32);
    if (!secretBytes || secretBytes.length === 0) {
      return false;
    }

    const currentStep = Math.floor(nowMs / 1000 / TOTP_PERIOD_SECONDS);
    const providedBuf = Buffer.from(normalized, "utf8");

    for (let offset = -TOTP_WINDOW_STEPS; offset <= TOTP_WINDOW_STEPS; offset += 1) {
      const candidate = computeTotpAtStep(secretBytes, currentStep + offset);
      const candidateBuf = Buffer.from(candidate, "utf8");
      if (timingSafeEqual(providedBuf, candidateBuf)) {
        return true;
      }
    }

    return false;
  }

  generateBackupCodes(count: number = 10): readonly string[] {
    const codes: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const bytes = randomBytes(8);
      let raw = "";
      for (const b of bytes) {
        raw += BACKUP_ALPHABET[b % BACKUP_ALPHABET.length] ?? "A";
      }
      codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
    }
    return Object.freeze(codes);
  }

  normalizeBackupCode(rawCode: string): string {
    return rawCode.toUpperCase().replace(/[^A-Z0-9]/gu, "");
  }
}
