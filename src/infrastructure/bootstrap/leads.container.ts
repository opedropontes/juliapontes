import { parseEnv } from "@/application/env";
import { LeadsService } from "@/application/leads/leads.service";
import type { LeadsRepositoryPort } from "@/domain/ports/leads.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { SystemClockAdapter } from "@/infrastructure/clock/system-clock.adapter";
import { PgLeadsRepository } from "@/infrastructure/leads/pg-leads.repository";
import { createAdminContainer } from "./admin.container";

/** Container de composição do kanban de leads (serviço + repositório). */
export interface LeadsContainer {
  readonly leadsService: LeadsService;
  readonly leadsRepo: LeadsRepositoryPort;
}

/**
 * Monta o `LeadsService` com repositório PostgreSQL, relógio do sistema e o fluxo de
 * Clientes do `AdminService` (usado na conversão de lead em cliente/aluno).
 *
 * @returns Container pronto ou `INTERNAL_ERROR` quando o ambiente está incompleto.
 * @throws Propaga erro do PostgreSQL ao construir o repositório (não conecta aqui).
 * @example
 * const container = createLeadsContainer();
 * if (container.ok) await container.data.leadsService.getBoard(actor);
 */
export function createLeadsContainer(): Result<LeadsContainer, AppError> {
  const envRes = parseEnv(process.env);
  if (!envRes.ok) return envRes;
  if (!envRes.data.DATABASE_URL) {
    return err(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv"));
  }
  const adminContainer = createAdminContainer();
  if (!adminContainer.ok) return adminContainer;
  const leadsRepo = new PgLeadsRepository(envRes.data.DATABASE_URL);
  const leadsService = new LeadsService({
    repo: leadsRepo,
    clock: new SystemClockAdapter(),
    clientCreator: adminContainer.data.adminService,
  });
  return ok({ leadsService, leadsRepo });
}
