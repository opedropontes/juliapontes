import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { auditLogs } from "@/infrastructure/db/schema";
import type * as schema from "@/infrastructure/db/schema";

/**
 * Dados mínimos de uma entrada da trilha `audit_logs` (append-only, sem PII/segredos).
 */
export interface AuditLogWriteInput {
  readonly actorUserId: string;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string | null;
  readonly metadataSafe: Readonly<Record<string, unknown>>;
  readonly now?: Date;
}

/**
 * Executor mínimo (conexão Drizzle ou transação em andamento) que aceita INSERT em `audit_logs`.
 * Receber o `tx` garante que a auditoria é gravada na MESMA transação da mutação (all-or-nothing).
 */
type AuditLogExecutor = Pick<NodePgDatabase<typeof schema>, "insert">;

/**
 * Grava uma entrada na trilha `audit_logs` usando o executor fornecido (db ou tx).
 * Deve ser chamada DENTRO da transação que executa a mutação para que falha na
 * auditoria reverta a alteração de dados (e nunca exista mutação sem rastro).
 *
 * @param executor Conexão Drizzle (`db`) ou transação (`tx`) onde o INSERT será executado.
 * @param input Ator, ação, recurso, `metadata_safe` (sem PII) e instante opcional (`now`).
 * @returns Promise resolvida após o INSERT (id UUIDv7 gerado internamente).
 * @throws Propaga o erro do PostgreSQL (ex.: FK inválida de `actor_user_id`) para abortar a transação.
 *
 * @example
 * await db.transaction(async (tx) => {
 *   await tx.update(table).set({ ... });
 *   await writeAuditLog(tx, {
 *     actorUserId: actor.user.id,
 *     action: "TAXONOMY_TAG_UPDATED",
 *     resourceType: "tag",
 *     resourceId: id,
 *     metadataSafe: { slug },
 *     now,
 *   });
 * });
 */
export async function writeAuditLog(
  executor: AuditLogExecutor,
  input: AuditLogWriteInput,
): Promise<void> {
  await executor.insert(auditLogs).values({
    id: generateUuidV7((input.now ?? new Date()).getTime()),
    actorUserId: input.actorUserId,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    metadataSafe: input.metadataSafe,
    ipHash: null,
    ...(input.now ? { createdAt: input.now } : {}),
  });
}
