import { AssessmentsService } from "@/application/assessments/assessments.service";
import { parseEnv, resolveCryptoSecrets } from "@/application/env";
import type { AssessmentsRepositoryPort } from "@/domain/ports/assessments.ports";
import type { RateLimiterPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { PgAssessmentsRepository } from "@/infrastructure/assessments/pg-assessments.repository";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { PgRateLimiterAdapter } from "@/infrastructure/identity/pg-rate-limiter.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { PgTeachingRepository } from "@/infrastructure/teaching/pg-teaching.repository";

export interface AssessmentsContainer {
  readonly assessmentsService: AssessmentsService;
  readonly assessmentsRepo: AssessmentsRepositoryPort;
  readonly rateLimiter: RateLimiterPort;
}

export function createAssessmentsContainer(): Result<AssessmentsContainer, AppError> {
  const envRes = parseEnv(process.env);
  if (!envRes.ok) return envRes;
  if (!envRes.data.DATABASE_URL) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv"));
  }
  const secretsRes = resolveCryptoSecrets(envRes.data);
  if (!secretsRes.ok) return secretsRes;

  const cipher = new AesSecretCipherAdapter(secretsRes.data);
  const rateLimiter = new PgRateLimiterAdapter(envRes.data.DATABASE_URL, cipher);
  const assessmentsRepo = new PgAssessmentsRepository(envRes.data.DATABASE_URL);
  const assessmentsService = new AssessmentsService(
    assessmentsRepo,
    new SystemClockAdapter(),
    new PgTeachingRepository(envRes.data.DATABASE_URL),
  );
  return ok({ assessmentsService, assessmentsRepo, rateLimiter });
}
