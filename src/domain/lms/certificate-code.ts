import { randomInt } from "node:crypto";

const SAFE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/**
 * Gera código verificável curto, legível e sem caracteres ambíguos (`0/O/1/I`):
 * exemplo `JP-2026-8F4A9C`.
 */
export function generateCertificateCode(year: number): string {
  let suffix = "";
  for (let i = 0; i < 6; i += 1) {
    suffix += SAFE_ALPHABET[randomInt(0, SAFE_ALPHABET.length)];
  }
  return `JP-${year}-${suffix}`;
}

/**
 * Normaliza código informado na URL pública de verificação.
 */
export function normalizeCertificateCode(raw: string): string {
  return raw.trim().toUpperCase();
}
