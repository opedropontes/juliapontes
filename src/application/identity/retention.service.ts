import { computeRetentionCutoffs } from "@/domain/identity/retention-policy";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { RetentionRepositoryPort } from "@/domain/ports/identity-repository.port";

export interface RetentionServiceDeps {
  readonly repo: RetentionRepositoryPort;
  readonly clock: ClockPort;
}

export interface RetentionPurgeSummary {
  readonly ranAt: string;
  readonly sessionsDeleted: number;
  readonly emailVerificationTokensDeleted: number;
  readonly passwordResetTokensDeleted: number;
  readonly rateLimitsDeleted: number;
  readonly auditLogsDeleted: number;
  readonly totalDeleted: number;
}

/**
 * Caso de uso do job de retenção/expurgo (LGPD — minimização e necessidade; threat-model §2):
 * remove fisicamente sessões expiradas/revogadas, tokens descartáveis expirados, chaves de
 * rate limit estagnadas e `audit_logs` com mais de 6 meses, conforme `RETENTION_POLICY`.
 */
export class RetentionService {
  constructor(private readonly deps: RetentionServiceDeps) {}

  /**
   * Executa uma rodada idempotente do expurgo usando o relógio injetado.
   * Falhas de banco propagam para o worker, que registra o erro e tenta novamente no próximo ciclo.
   *
   * @returns Resumo imutável com contagens por categoria (`totalDeleted` agregado) e `ranAt` ISO.
   * @throws Propaga erros de infraestrutura do repositório (nunca engolidos).
   *
   * @example
   * const service = new RetentionService({ repo: new PgRetentionRepository(databaseUrl), clock: { now: () => new Date() } });
   * const summary = await service.purgeExpiredData();
   * // summary.sessionsDeleted, summary.auditLogsDeleted, summary.totalDeleted ...
   */
  async purgeExpiredData(): Promise<RetentionPurgeSummary> {
    const now = this.deps.clock.now();
    const cutoffs = computeRetentionCutoffs(now);

    const sessionsDeleted = await this.deps.repo.purgeSessions(cutoffs.sessionsCutoff);
    const tokens = await this.deps.repo.purgeAuthTokens(cutoffs.tokensCutoff);
    const rateLimitsDeleted = await this.deps.repo.purgeRateLimits(cutoffs.rateLimitsCutoff);
    const auditLogsDeleted = await this.deps.repo.purgeAuditLogs(cutoffs.auditLogsCutoff);

    const totalDeleted =
      sessionsDeleted +
      tokens.emailVerificationTokens +
      tokens.passwordResetTokens +
      rateLimitsDeleted +
      auditLogsDeleted;

    return Object.freeze({
      ranAt: now.toISOString(),
      sessionsDeleted,
      emailVerificationTokensDeleted: tokens.emailVerificationTokens,
      passwordResetTokensDeleted: tokens.passwordResetTokens,
      rateLimitsDeleted,
      auditLogsDeleted,
      totalDeleted,
    });
  }
}
