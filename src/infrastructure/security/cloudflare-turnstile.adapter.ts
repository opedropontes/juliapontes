import { z } from "zod";
import type { BotProtectionPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const turnstileResponseSchema = z.object({
  success: z.boolean(),
});

/**
 * Adaptador Cloudflare Turnstile (validação server-side obrigatória).
 * - Quando `secretKey` está configurada: valida estritamente no endpoint da Cloudflare (fail-closed).
 * - Quando `secretKey` está ausente em ambiente HTTPS de produção: falha fechado (`BOT_CHECK_FAILED`).
 * - Quando `secretKey` está ausente em ambiente local HTTP (`development`/`test`/E2E local): permite fluxo local.
 */
export class CloudflareTurnstileAdapter implements BotProtectionPort {
  constructor(
    private readonly config: {
      readonly secretKey: string | undefined;
      readonly enforceWhenUnconfigured: boolean;
    },
  ) {}

  async verifyToken(input: {
    readonly token: string | undefined;
    readonly remoteIp?: string;
  }): Promise<Result<void, AppError>> {
    if (!this.config.secretKey) {
      if (this.config.enforceWhenUnconfigured) {
        return err(createAppError("BOT_CHECK_FAILED", 403, "auth.errors.botCheckFailed"));
      }
      return ok(undefined);
    }

    if (!input.token || input.token.trim().length < 10) {
      return err(createAppError("BOT_CHECK_FAILED", 403, "auth.errors.botCheckFailed"));
    }

    try {
      const form = new URLSearchParams({
        secret: this.config.secretKey,
        response: input.token.trim(),
      });
      if (input.remoteIp) {
        form.set("remoteip", input.remoteIp);
      }

      const res = await fetch(TURNSTILE_VERIFY_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form,
        signal: AbortSignal.timeout(5_000),
      });

      if (!res.ok) {
        return err(createAppError("BOT_CHECK_FAILED", 403, "auth.errors.botCheckFailed"));
      }

      const parsed = turnstileResponseSchema.safeParse(await res.json());
      if (!parsed.success || !parsed.data.success) {
        return err(createAppError("BOT_CHECK_FAILED", 403, "auth.errors.botCheckFailed"));
      }

      return ok(undefined);
    } catch {
      return err(createAppError("BOT_CHECK_FAILED", 403, "auth.errors.botCheckFailed"));
    }
  }
}
