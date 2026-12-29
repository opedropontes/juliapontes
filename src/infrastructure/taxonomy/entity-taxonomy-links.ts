import { and, eq, inArray, isNull } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { createAppError, type AppError } from "@/domain/shared/result";
import {
  disciplines,
  entityCategories,
  entityDisciplines,
  entityTags,
} from "@/infrastructure/db/schema";
import type * as schema from "@/infrastructure/db/schema";

/** Executor mínimo (conexão Drizzle ou transação em andamento) para gravar vínculos N-N. */
type TaxonomyLinksExecutor = Pick<NodePgDatabase<typeof schema>, "select" | "delete" | "insert">;

/** Dono dos vínculos N-N de taxonomia: curso canônico (`COURSE`) ou produto (`PRODUCT`). */
export type TaxonomyLinkEntityType = "COURSE" | "PRODUCT";

/**
 * Conjunto N-N de taxonomia a substituir em uma entidade do Ensino.
 *
 * Cada campo é opcional: `undefined` **mantém** os vínculos atuais (formulários que não enviam
 * taxonomia não apagam nada); array — inclusive vazio — substitui o conjunto inteiro.
 */
export interface EntityTaxonomyLinkSet {
  readonly entityType: TaxonomyLinkEntityType;
  readonly entityId: string;
  readonly categoryIds?: readonly string[];
  readonly disciplineIds?: readonly string[];
  readonly tagIds?: readonly string[];
}

/**
 * Substitui (de forma transacional) os vínculos N-N de categorias, palavras-chave e disciplinas
 * de uma entidade de taxonomia dentro de uma transação já aberta.
 *
 * Valida **antes de qualquer escrita** que todas as disciplinas existem e não estão excluídas
 * (`422 VALIDATION_ERROR` `adminStudio.errors.disciplineNotFound`), para que um erro nunca deixe
 * o conjunto parcialmente alterado. Categorias e palavras-chave têm FK para `categories`/`tags`
 * (excluídas são soft delete, logo o FK permanece válido).
 *
 * @param executor Conexão Drizzle (`db`) ou transação (`tx`) onde os vínculos serão gravados.
 * @param input Tipo/id da entidade e os conjuntos N-N (ausentes = não altera).
 * @returns `null` quando gravado; `AppError` quando alguma disciplina não existe (nada foi escrito).
 * @throws Propaga erros inesperados do PostgreSQL (ex.: FK inválida) para abortar a transação.
 * @example
 * const failure = await db.transaction((tx) =>
 *   replaceEntityTaxonomyLinks(tx, {
 *     entityType: "COURSE",
 *     entityId: courseId,
 *     categoryIds: [catId],
 *     disciplineIds: [discId],
 *     tagIds: [tagId],
 *   }),
 * );
 * if (failure) return err(failure);
 */
export async function replaceEntityTaxonomyLinks(
  executor: TaxonomyLinksExecutor,
  input: EntityTaxonomyLinkSet,
): Promise<AppError | null> {
  const { entityType, entityId } = input;
  const uniqueDisciplines =
    input.disciplineIds !== undefined ? [...new Set(input.disciplineIds)] : undefined;

  // Validação primeiro: nada é apagado se uma disciplina não existir.
  if (uniqueDisciplines && uniqueDisciplines.length > 0) {
    const found = await executor
      .select({ id: disciplines.id })
      .from(disciplines)
      .where(and(inArray(disciplines.id, uniqueDisciplines), isNull(disciplines.deletedAt)));
    if (found.length !== uniqueDisciplines.length) {
      return createAppError("VALIDATION_ERROR", 422, "adminStudio.errors.disciplineNotFound");
    }
  }

  if (input.categoryIds !== undefined) {
    await executor
      .delete(entityCategories)
      .where(and(eq(entityCategories.entityType, entityType), eq(entityCategories.entityId, entityId)));
    const uniqueCategories = [...new Set(input.categoryIds)];
    if (uniqueCategories.length > 0) {
      await executor
        .insert(entityCategories)
        .values(
          uniqueCategories.map((categoryId) => ({ entityType, entityId, categoryId })),
        )
        .onConflictDoNothing();
    }
  }

  if (input.tagIds !== undefined) {
    await executor
      .delete(entityTags)
      .where(and(eq(entityTags.entityType, entityType), eq(entityTags.entityId, entityId)));
    const uniqueTags = [...new Set(input.tagIds)];
    if (uniqueTags.length > 0) {
      await executor
        .insert(entityTags)
        .values(uniqueTags.map((tagId) => ({ entityType, entityId, tagId })))
        .onConflictDoNothing();
    }
  }

  if (uniqueDisciplines !== undefined) {
    await executor
      .delete(entityDisciplines)
      .where(
        and(
          eq(entityDisciplines.entityType, entityType),
          eq(entityDisciplines.entityId, entityId),
        ),
      );
    if (uniqueDisciplines.length > 0) {
      await executor
        .insert(entityDisciplines)
        .values(
          uniqueDisciplines.map((disciplineId) => ({ entityType, entityId, disciplineId })),
        )
        .onConflictDoNothing();
    }
  }

  return null;
}
