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

/** Ações aceitas no lote de artigos do blog (`POST /api/admin/blog/bulk`). */
export const bulkBlogActionSchema = z.enum(["publish", "unpublish", "trash"]);

/**
 * Contrato do lote de artigos: `publish` (PUBLISHED), `unpublish` (DRAFT) ou `trash` (Lixeira).
 *
 * @example
 * bulkBlogSchema.parse({ ids: ["01950000-0000-7000-8000-000000000001"], action: "publish" });
 */
export const bulkBlogSchema = bulkIdsSchema.extend({ action: bulkBlogActionSchema });

/** Entrada validada do lote de artigos do blog. */
export type BulkBlogInput = z.infer<typeof bulkBlogSchema>;

/** Ações aceitas no lote de páginas institucionais (`POST /api/admin/pages/bulk`). */
export const bulkPagesActionSchema = z.enum(["publish", "unpublish", "trash", "restore"]);

/**
 * Contrato do lote de páginas institucionais: `publish`/`unpublish` (status editorial),
 * `trash` (soft delete) ou `restore` (Lixeira → ativa).
 *
 * @example
 * bulkPagesSchema.parse({ ids: ["01950000-0000-7000-8000-000000000001"], action: "restore" });
 */
export const bulkPagesSchema = bulkIdsSchema.extend({ action: bulkPagesActionSchema });

/** Entrada validada do lote de páginas institucionais. */
export type BulkPagesInput = z.infer<typeof bulkPagesSchema>;

/** Ações aceitas no lote da Biblioteca de Mídias (`POST /api/admin/media/bulk`). */
export const bulkMediaActionSchema = z.enum(["delete"]);

/**
 * Contrato do lote da Biblioteca de Mídias: `delete` (soft delete preservando o objeto no R2).
 *
 * @example
 * bulkMediaSchema.parse({ ids: ["01950000-0000-7000-8000-000000000001"], action: "delete" });
 */
export const bulkMediaSchema = bulkIdsSchema.extend({ action: bulkMediaActionSchema });

/** Entrada validada do lote da Biblioteca de Mídias. */
export type BulkMediaInput = z.infer<typeof bulkMediaSchema>;

/** Ações aceitas no lote da Newsletter (`POST /api/admin/newsletter/bulk`). */
export const bulkNewsletterActionSchema = z.enum(["unsubscribe", "delete"]);

/**
 * Contrato do lote da Newsletter: `unsubscribe` (status UNSUBSCRIBED) ou `delete` (remoção
 * definitiva — a Newsletter não tem Lixeira).
 *
 * @example
 * bulkNewsletterSchema.parse({ ids: ["01950000-0000-7000-8000-000000000001"], action: "unsubscribe" });
 */
export const bulkNewsletterSchema = bulkIdsSchema.extend({ action: bulkNewsletterActionSchema });

/** Entrada validada do lote da Newsletter. */
export type BulkNewsletterInput = z.infer<typeof bulkNewsletterSchema>;
