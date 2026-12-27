/**
 * Política de retenção e expurgo de dados operacionais (LGPD — necessidade/minimização;
 * `docs/security/threat-model-stride.md` §2: 30 dias para logs técnicos e 6 meses para
 * registros mínimos exigidos). Consumida pelo job de retenção do worker
 * (`src/worker/index.ts` → `RetentionService.purgeExpiredData`).
 */
export const RETENTION_POLICY = Object.freeze({
  /** Sessões expiradas ou revogadas há mais de 30 dias. */
  sessionRetentionDays: 30,
  /** Tokens descartáveis (verificação de e-mail / redefinição de senha) expirados há mais de 30 dias. */
  tokenRetentionDays: 30,
  /** Chaves de rate limit (`auth_rate_limits`) sem uso há mais de 30 dias. */
  rateLimitRetentionDays: 30,
  /** `audit_logs` com mais de 6 meses (180 dias). */
  auditLogRetentionDays: 180,
});

export type RetentionPolicy = typeof RETENTION_POLICY;

export interface RetentionCutoffs {
  readonly sessionsCutoff: Date;
  readonly tokensCutoff: Date;
  readonly rateLimitsCutoff: Date;
  readonly auditLogsCutoff: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Calcula as datas-limite (cutoff) de expurgo a partir do instante atual: tudo que estiver
 * estritamente antes do cutoff correspondente é elegível para remoção física.
 *
 * @param now Instante de referência (relógio injetado).
 * @param policy Política de retenção em dias (padrão `RETENTION_POLICY`).
 * @returns Objeto imutável com um `Date` de corte por categoria.
 *
 * @example
 * const { sessionsCutoff } = computeRetentionCutoffs(new Date("2026-12-27T12:00:00Z"));
 * // sessionsCutoff === 2026-11-27T12:00:00.000Z
 */
export function computeRetentionCutoffs(
  now: Date,
  policy: RetentionPolicy = RETENTION_POLICY,
): RetentionCutoffs {
  const daysAgo = (days: number): Date => new Date(now.getTime() - days * DAY_MS);

  return Object.freeze({
    sessionsCutoff: daysAgo(policy.sessionRetentionDays),
    tokensCutoff: daysAgo(policy.tokenRetentionDays),
    rateLimitsCutoff: daysAgo(policy.rateLimitRetentionDays),
    auditLogsCutoff: daysAgo(policy.auditLogRetentionDays),
  });
}
