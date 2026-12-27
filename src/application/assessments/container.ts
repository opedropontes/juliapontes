import { AssessmentsService } from "@/application/assessments/assessments.service";
import { parseEnv } from "@/application/env";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { PgAssessmentsRepository } from "@/infrastructure/assessments/pg-assessments.repository";

export interface AssessmentsContainer {
  readonly assessmentsService: AssessmentsService;
  readonly assessmentsRepo: PgAssessmentsRepository;
}

export function createAssessmentsContainer(): Result<AssessmentsContainer, AppError> {
  const envRes = parseEnv(process.env);
  if (!envRes.ok) return envRes;
  if (!envRes.data.DATABASE_URL) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv"));
  }
  const assessmentsRepo = new PgAssessmentsRepository(envRes.data.DATABASE_URL);
  const assessmentsService = new AssessmentsService(assessmentsRepo, { now: () => new Date() });
  return ok({ assessmentsService, assessmentsRepo });
}
