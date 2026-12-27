import { lt, or } from "drizzle-orm";
import type {
  PurgedAuthTokens,
  RetentionRepositoryPort,
} from "@/domain/ports/identity-repository.port";
import { getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  authRateLimits,
  emailVerificationTokens,
  passwordResetTokens,
  sessions,
} from "@/infrastructure/db/schema";

/**
 * Adaptador Drizzle/PostgreSQL da porta `RetentionRepositoryPort` (expurgo físico de retenção).
 * Cada `DELETE` é uma instrução atômica e retorna a contagem exata de linhas removidas.
 */
export class PgRetentionRepository implements RetentionRepositoryPort {
  constructor(private readonly databaseUrl: string) {}

  private db() {
    return getDb(this.databaseUrl).db;
  }

  /**
   * Remove sessões expiradas ou revogadas antes do cutoff (`expires_at < cutoff OR revoked_at < cutoff`).
   *
   * @param cutoff Data-limite exclusiva.
   * @returns Número de linhas removidas.
   *
   * @example
   * await new PgRetentionRepository(url).purgeSessions(new Date("2026-11-27T12:00:00Z"));
   */
  async purgeSessions(cutoff: Date): Promise<number> {
    const removed = await this.db()
      .delete(sessions)
      .where(or(lt(sessions.expiresAt, cutoff), lt(sessions.revokedAt, cutoff)))
      .returning({ id: sessions.id });
    return removed.length;
  }

  /**
   * Remove tokens de verificação de e-mail e de redefinição de senha expirados ou usados antes do cutoff.
   *
   * @param cutoff Data-limite exclusiva.
   * @returns Contagem separada por tipo de token.
   *
   * @example
   * const { passwordResetTokens } = await repo.purgeAuthTokens(cutoff);
   */
  async purgeAuthTokens(cutoff: Date): Promise<PurgedAuthTokens> {
    const verification = await this.db()
      .delete(emailVerificationTokens)
      .where(
        or(
          lt(emailVerificationTokens.expiresAt, cutoff),
          lt(emailVerificationTokens.usedAt, cutoff),
        ),
      )
      .returning({ id: emailVerificationTokens.id });

    const resets = await this.db()
      .delete(passwordResetTokens)
      .where(
        or(lt(passwordResetTokens.expiresAt, cutoff), lt(passwordResetTokens.usedAt, cutoff)),
      )
      .returning({ id: passwordResetTokens.id });

    return Object.freeze({
      emailVerificationTokens: verification.length,
      passwordResetTokens: resets.length,
    });
  }

  /**
   * Remove chaves de rate limit cuja janela começou antes do cutoff.
   *
   * @param cutoff Data-limite exclusiva.
   * @returns Número de chaves removidas.
   *
   * @example
   * await repo.purgeRateLimits(cutoff);
   */
  async purgeRateLimits(cutoff: Date): Promise<number> {
    const removed = await this.db()
      .delete(authRateLimits)
      .where(lt(authRateLimits.windowStartedAt, cutoff))
      .returning({ keyHash: authRateLimits.keyHash });
    return removed.length;
  }

  /**
   * Remove registros de auditoria criados antes do cutoff (retenção de 6 meses).
   *
   * @param cutoff Data-limite exclusiva.
   * @returns Número de registros removidos.
   *
   * @example
   * await repo.purgeAuditLogs(cutoff);
   */
  async purgeAuditLogs(cutoff: Date): Promise<number> {
    const removed = await this.db()
      .delete(auditLogs)
      .where(lt(auditLogs.createdAt, cutoff))
      .returning({ id: auditLogs.id });
    return removed.length;
  }
}
