import { describe, expect, it } from "vitest";
import { normalizeEmail, validatePasswordStrength } from "@/domain/identity/password-policy";
import { generateUuidV7, isValidUuid } from "@/domain/shared/uuid";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { Argon2idPasswordHasher } from "@/infrastructure/security/argon2-password-hasher.adapter";
import {
  computeTotpAtStep,
  Rfc6238TotpAdapter,
} from "@/infrastructure/security/rfc6238-totp.adapter";

describe("Primitivos de segurança e domínio (Fase 3)", () => {
  it("gera UUIDv7 válido e monotonicamente ordenável no tempo", () => {
    const older = generateUuidV7(1_700_000_000_000);
    const newer = generateUuidV7(1_700_000_005_000);

    expect(isValidUuid(older)).toBe(true);
    expect(isValidUuid(newer)).toBe(true);
    expect(older.split("-")[2]?.startsWith("7")).toBe(true);
    expect(newer > older).toBe(true);
  });

  it("normaliza e-mails e valida política de senha com suporte Unicode", () => {
    expect(normalizeEmail("  Júlia@Exemplo.COM ")).toBe("júlia@exemplo.com");

    expect(validatePasswordStrength("Curta1A").ok).toBe(false);
    expect(validatePasswordStrength("apenasminusculas123").ok).toBe(false);
    expect(validatePasswordStrength("APENASMAIUSCULAS123").ok).toBe(false);
    expect(validatePasswordStrength("SemNumeroForteAqui").ok).toBe(false);
    expect(validatePasswordStrength("A".repeat(129) + "a1").ok).toBe(false);
    expect(validatePasswordStrength("Firenze Caffè 2026").ok).toBe(true);
  });

  it("gera e valida hash PHC Argon2id nativo com rejeição de senha incorreta e hash malformado", async () => {
    const hasher = new Argon2idPasswordHasher();
    const encoded = await hasher.hash("ItalianoLetras2026!");

    expect(encoded.startsWith("$argon2id$v=19$m=19456,t=2,p=1$")).toBe(true);
    expect(await hasher.verify("ItalianoLetras2026!", encoded)).toBe(true);
    expect(await hasher.verify("SenhaErrada2026!", encoded)).toBe(false);
    expect(await hasher.verify("ItalianoLetras2026!", "$bcrypt$invalido")).toBe(false);
    // Proteção contra DoS em parâmetros exagerados
    expect(
      await hasher.verify("abc", "$argon2id$v=19$m=9999999,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAA"),
    ).toBe(false);
  });

  it("criptografa e descriptografa via AES-256-GCM detectando adulteração", () => {
    const cipher = new AesSecretCipherAdapter({
      encryptionKey: "test-encryption-key-with-at-least-32-chars",
      sessionSecret: "test-session-secret-with-at-least-32-chars",
    });

    const ciphertext = cipher.encrypt("JBSWY3DPEHPK3PXP");
    expect(ciphertext.startsWith("v1:")).toBe(true);
    expect(ciphertext).not.toContain("JBSWY3DPEHPK3PXP");

    const decrypted = cipher.decrypt(ciphertext);
    expect(decrypted.ok).toBe(true);
    if (decrypted.ok) {
      expect(decrypted.data).toBe("JBSWY3DPEHPK3PXP");
    }

    const tampered = ciphertext.slice(0, -2) + "xx";
    expect(cipher.decrypt(tampered).ok).toBe(false);
  });

  it("gera segredo TOTP RFC 6238, valida janela ±30s, gera QR SVG local e códigos de recuperação", async () => {
    const totp = new Rfc6238TotpAdapter();
    const secret = totp.generateSecretBase32();
    const uri = totp.buildOtpAuthUri({
      issuer: "Julia Pontes",
      accountEmail: "julia@exemplo.com",
      secretBase32: secret,
    });

    expect(uri).toContain("otpauth://totp/");
    expect(uri).toContain(`secret=${secret}`);

    const svg = await totp.generateQrSvg(uri);
    expect(svg).toContain("<svg");

    const fixedNowMs = 1_760_000_000_000;
    const step = Math.floor(fixedNowMs / 1000 / 30);
    // Decodificação via verifyCode + janela conhecida usando vetor RFC 4648 base32 "JBSWY3DPEHPK3PXP"
    const knownSecret = "JBSWY3DPEHPK3PXP";
    const knownBytes = Buffer.from("Hello!\xde\xad\xbe\xef", "latin1");
    const validNow = computeTotpAtStep(knownBytes, step);
    const validPrev = computeTotpAtStep(knownBytes, step - 1);
    const invalidFar = computeTotpAtStep(knownBytes, step - 5);

    expect(totp.verifyCode(knownSecret, validNow, fixedNowMs)).toBe(true);
    expect(totp.verifyCode(knownSecret, validPrev, fixedNowMs)).toBe(true);
    expect(totp.verifyCode(knownSecret, invalidFar, fixedNowMs)).toBe(false);
    expect(totp.verifyCode(knownSecret, "abcdef", fixedNowMs)).toBe(false);

    const backups = totp.generateBackupCodes(10);
    expect(backups).toHaveLength(10);
    for (const code of backups) {
      expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    }
  });
});
