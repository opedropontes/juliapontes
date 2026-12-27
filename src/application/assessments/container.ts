import { AssessmentsService } from "@/application/assessments/assessments.service";
import { parseEnv, resolveCryptoSecrets } from "@/application/env";
import type { RateLimiterPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { PgAssessmentsRepository } from "@/infrastructure/assessments/pg-assessments.repository";
import { PgRateLimiterAdapter } from "@/infrastructure/identity/pg-rate-limiter.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";

export interface AssessmentsContainer {
  readonly assessmentsService: AssessmentsService;
  readonly assessmentsRepo: PgAssessmentsRepository;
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
  const assessmentsService = new AssessmentsService(assessmentsRepo, { now: () => new Date() });
  return ok({ assessmentsService, assessmentsRepo, rateLimiter });
}
