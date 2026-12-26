import { eq } from "drizzle-orm";
import type { RateLimiterPort, SecretCipherPort } from "@/domain/ports/security.ports";
import { getDb } from "@/infrastructure/db/client";
import { authRateLimits } from "@/infrastructure/db/schema";

/**
 * Rate limiter anti-força-bruta persistido no PostgreSQL (dispensa Redis na OCI Always Free).
 * Chaves são sempre armazenadas como HMAC-SHA256 (zero PII bruta na tabela).
 */
export class PgRateLimiterAdapter implements RateLimiterPort {
  constructor(
    private readonly databaseUrl: string,
    private readonly cipher: SecretCipherPort,
  ) {}

  private db() {
    return getDb(this.databaseUrl).db;
  }

  async checkAndConsume(input: {
    readonly key: string;
    readonly maxAttempts: number;
    readonly windowMs: number;
    readonly lockoutMs: number;
    readonly now: Date;
  }): Promise<{ readonly allowed: boolean; readonly retryAfterSeconds: number }> {
    const keyHash = this.cipher.hmacHex(`ratelimit:${input.key}`);

    return this.db().transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(authRateLimits)
        .where(eq(authRateLimits.keyHash, keyHash))
        .limit(1);

      const record = existingRows[0];
      const nowMs = input.now.getTime();

      if (!record) {
        await tx.insert(authRateLimits).values({
          keyHash,
          attempts: 1,
          windowStartedAt: input.now,
          lockedUntil: null,
        });
        return { allowed: true, retryAfterSeconds: 0 };
      }

      if (record.lockedUntil && record.lockedUntil.getTime() > nowMs) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((record.lockedUntil.getTime() - nowMs) / 1000),
        );
        return { allowed: false, retryAfterSeconds };
      }

      const windowExpired = nowMs - record.windowStartedAt.getTime() >= input.windowMs;
      if (windowExpired) {
        await tx
          .update(authRateLimits)
          .set({
            attempts: 1,
            windowStartedAt: input.now,
            lockedUntil: null,
          })
          .where(eq(authRateLimits.keyHash, keyHash));
        return { allowed: true, retryAfterSeconds: 0 };
      }

      const nextAttempts = record.attempts + 1;
      if (nextAttempts > input.maxAttempts) {
        const lockedUntil = new Date(nowMs + input.lockoutMs);
        await tx
          .update(authRateLimits)
          .set({
            attempts: nextAttempts,
            lockedUntil,
          })
          .where(eq(authRateLimits.keyHash, keyHash));

        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil(input.lockoutMs / 1000)),
        };
      }

      await tx
        .update(authRateLimits)
        .set({ attempts: nextAttempts })
        .where(eq(authRateLimits.keyHash, keyHash));

      return { allowed: true, retryAfterSeconds: 0 };
    });
  }

  async reset(key: string): Promise<void> {
    const keyHash = this.cipher.hmacHex(`ratelimit:${key}`);
    await this.db().delete(authRateLimits).where(eq(authRateLimits.keyHash, keyHash));
  }
}
