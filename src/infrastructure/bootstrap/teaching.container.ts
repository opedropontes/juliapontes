import { parseEnv } from "@/application/env";
import { ContentLinksService } from "@/application/teaching/content-links.service";
import { FormationsService } from "@/application/teaching/formations.service";
import { LiveClassesService } from "@/application/teaching/live-classes.service";
import { ModulesService } from "@/application/teaching/modules.service";
import { PrerequisitesService } from "@/application/teaching/prerequisites.service";
import type { LiveClassesRepositoryPort } from "@/domain/ports/live-classes.ports";
import type { PrerequisiteGatePort, TeachingRepositoryPort } from "@/domain/ports/teaching.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { PgLiveClassesRepository } from "@/infrastructure/teaching/pg-live-classes.repository";
import { PgTeachingRepository } from "@/infrastructure/teaching/pg-teaching.repository";

/**
 * Container de composição do Ensino — relações reutilizáveis (Estúdio IA v2, M2 — `juliapontes#115`)
 * e Aulas Ao Vivo (M5 — `juliapontes#119`).
 */
export interface TeachingContainer {
  readonly formationsService: FormationsService;
  readonly modulesService: ModulesService;
  readonly contentLinksService: ContentLinksService;
  readonly prerequisitesService: PrerequisitesService;
  readonly liveClassesService: LiveClassesService;
  readonly teachingRepo: TeachingRepositoryPort;
  readonly liveClassesRepo: LiveClassesRepositoryPort;
  /** Porta do gate de acesso do aluno (implementada pelo mesmo repositório PG). */
  readonly prerequisiteGate: PrerequisiteGatePort;
}

/**
 * Monta os serviços de Ensino (Formações, Módulos, Content Links, Pré-requisitos e Aulas
 * Ao Vivo) com os repositórios PostgreSQL e o relógio do sistema.
 *
 * @returns Container pronto ou `INTERNAL_ERROR` quando o ambiente está incompleto.
 * @throws Propaga erro do PostgreSQL ao construir o repositório (não conecta aqui).
 * @example
 * const container = createTeachingContainer();
 * if (container.ok) await container.data.formationsService.list(actor);
 */
export function createTeachingContainer(): Result<TeachingContainer, AppError> {
  const envRes = parseEnv(process.env);
  if (!envRes.ok) return envRes;
  if (!envRes.data.DATABASE_URL) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv"));
  }
  const teachingRepo = new PgTeachingRepository(envRes.data.DATABASE_URL);
  const liveClassesRepo = new PgLiveClassesRepository(envRes.data.DATABASE_URL);
  const clock = new SystemClockAdapter();
  const deps = { repo: teachingRepo, clock };
  return ok(
    Object.freeze({
      formationsService: new FormationsService(deps),
      modulesService: new ModulesService(deps),
      contentLinksService: new ContentLinksService(deps),
      prerequisitesService: new PrerequisitesService(deps),
      liveClassesService: new LiveClassesService({ repo: liveClassesRepo, clock }),
      teachingRepo,
      liveClassesRepo,
      prerequisiteGate: teachingRepo,
    }),
  );
}
