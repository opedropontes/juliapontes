import { parseEnv } from "@/application/env";
import { TaxonomyService } from "@/application/taxonomy/taxonomy.service";
import type { TaxonomyRepositoryPort } from "@/domain/ports/taxonomy.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { PgTaxonomyRepository } from "@/infrastructure/taxonomy/pg-taxonomy.repository";

export interface TaxonomyContainer {
  readonly taxonomyService: TaxonomyService;
  readonly taxonomyRepo: TaxonomyRepositoryPort;
}

export function createTaxonomyContainer(): Result<TaxonomyContainer, AppError> {
  const envRes = parseEnv(process.env);
  if (!envRes.ok) return envRes;
  if (!envRes.data.DATABASE_URL) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv"));
  }
  const taxonomyRepo = new PgTaxonomyRepository(envRes.data.DATABASE_URL);
  const taxonomyService = new TaxonomyService(taxonomyRepo, new SystemClockAdapter());
  return ok({ taxonomyService, taxonomyRepo });
}
