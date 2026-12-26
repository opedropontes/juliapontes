import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import type { SecretCipherPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

const CIPHER_VERSION = "v1";
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

/**
 * Adaptador de criptografia autenticada (AES-256-GCM) e HMAC-SHA256 com derivação HKDF.
 * Usado para segredos TOTP em repouso (`totp_credentials.secret_encrypted`),
 * hash de tokens de sessão (`sessions.id`), códigos de recuperação e `ip_hash`.
 */
export class AesSecretCipherAdapter implements SecretCipherPort {
  private readonly aesKey: Buffer;
  private readonly hmacKey: Buffer;

  constructor(config: { readonly encryptionKey: string; readonly sessionSecret: string }) {
    this.aesKey = Buffer.from(
      hkdfSync("sha256", config.encryptionKey, "juliapontes-salt-v1", "aes-256-gcm-secrets", 32),
    );
    this.hmacKey = Buffer.from(
      hkdfSync("sha256", config.sessionSecret, "juliapontes-salt-v1", "hmac-sha256-tokens", 32),
    );
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", this.aesKey, iv, {
      authTagLength: AUTH_TAG_BYTES,
    });
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return [
      CIPHER_VERSION,
      iv.toString("base64url"),
      authTag.toString("base64url"),
      encrypted.toString("base64url"),
    ].join(":");
  }

  decrypt(ciphertext: string): Result<string, AppError> {
    const parts = ciphertext.split(":");
    if (parts.length !== 4 || parts[0] !== CIPHER_VERSION) {
      return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    }

    try {
      const iv = Buffer.from(parts[1] ?? "", "base64url");
      const authTag = Buffer.from(parts[2] ?? "", "base64url");
      const payload = Buffer.from(parts[3] ?? "", "base64url");

      if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES) {
        return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
      }

      const decipher = createDecipheriv("aes-256-gcm", this.aesKey, iv, {
        authTagLength: AUTH_TAG_BYTES,
      });
      decipher.setAuthTag(authTag);
      const decrypted = Buffer.concat([decipher.update(payload), decipher.final()]);
      return ok(decrypted.toString("utf8"));
    } catch {
      return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    }
  }

  sha256Hex(value: string): string {
    return createHash("sha256").update(value, "utf8").digest("hex");
  }

  hmacHex(value: string): string {
    return createHmac("sha256", this.hmacKey).update(value, "utf8").digest("hex");
  }

  generateOpaqueToken(byteLength: number = 32): string {
    return randomBytes(byteLength).toString("base64url");
  }
}
