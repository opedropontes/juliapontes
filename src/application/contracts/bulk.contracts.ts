import { z } from "zod";

/**
 * Contratos Schema-First do padrão de lote do Estúdio (Estúdio IA v3, Fase A — `juliapontes#121`).
 * Convenção de API: `POST /api/admin/<recurso>/bulk` com corpo `{ ids, action? }`; o endpoint é
 * validado por `parseJsonBody(request, schema)` (400 `VALIDATION_ERROR` com `issues`).
 */

/** Teto de itens por requisição em lote — mantém o loop por item dentro de uma transação curta. */
const BULK_MAX_IDS = 200;

/**
 * Corpo padrão de qualquer rota de lote: seleção não vazia de ids UUID (1..200), sem campos extras.
 *
 * @example
 * bulkIdsSchema.parse({ ids: ["01950000-0000-7000-8000-000000000001"] });
 * // => { ids: ["01950000-0000-7000-8000-000000000001"] }
 */
export const bulkIdsSchema = z
  .object({
    ids: z.array(z.string().uuid()).min(1).max(BULK_MAX_IDS),
  })
  .strict();

/** Entrada validada de uma rota de lote sem ação (o recurso define a operação pelo endpoint). */
export type BulkIdsInput = z.infer<typeof bulkIdsSchema>;

/** Ações aceitas no lote de mensagens de contato (`POST /api/admin/contacts/bulk`). */
export const bulkContactsActionSchema = z.enum(["mark_read", "mark_unread"]);

/**
 * Contrato do lote de mensagens de contato: `ids` (1..200) + `action` marcando lida ou não lida.
 *
 * @example
 * bulkContactsSchema.parse({ ids: ["01950000-0000-7000-8000-000000000001"], action: "mark_read" });
 * // => { ids: ["01950000-0000-7000-8000-000000000001"], action: "mark_read" }
 */
export const bulkContactsSchema = bulkIdsSchema.extend({
  action: bulkContactsActionSchema,
});

/** Entrada validada do lote de mensagens de contato. */
export type BulkContactsInput = z.infer<typeof bulkContactsSchema>;
