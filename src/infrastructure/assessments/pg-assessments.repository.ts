import { and, asc, desc, eq, gt, inArray, isNull, ne, or } from "drizzle-orm";
import type {
  UpsertAssessmentInput,
  UpsertQuestionInput,
} from "@/domain/assessments/contracts";
import { resolveFreeAreaUntil } from "@/domain/content/free-area";
import type {
  AdminEssayQueueItem,
  AssessmentItemRecord,
  AssessmentLinkedReference,
  AssessmentRandomRuleRecord,
  AssessmentRecord,
  BankQuestionType,
  QuestionBankItemRecord,
  QuestionLinkedReference,
  QuestionMediaItem,
  QuestionMediaKind,
  QuestionOptionItem,
} from "@/domain/assessments/types";
import { slugifyEditorialText } from "@/domain/media/media-security";
import type {
  AssessmentsRepositoryPort,
  CompleteAttemptWithEssayAnswersInput,
} from "@/domain/ports/assessments.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { restoreSlugCandidate, tombstoneSlug } from "@/domain/shared/soft-delete";
import { generateUuidV7 } from "@/domain/shared/uuid";
import type { CefrLevel, QuestionDifficulty } from "@/domain/taxonomy/types";
import { getDb } from "@/infrastructure/db/client";
import { writeAuditLog } from "@/infrastructure/db/audit-log";
import {
  assessmentAttempts,
  assessmentEssayAnswers,
  assessmentItems,
  assessmentRandomRules,
  assessments,
  courses,
  disciplines,
  entitlements,
  entityCategories,
  entityDisciplines,
  entityTags,
  moduleItems,
  modules,
  products,
  productTranslations,
  questionBankItems,
  questionBankMedia,
  users,
} from "@/infrastructure/db/schema";

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code =
    (error as { code?: string; cause?: { code?: string } }).code ??
    (error as { cause?: { code?: string } }).cause?.code;
  return code === "23505";
}

type AssessmentsTx = Parameters<
  Parameters<ReturnType<typeof getDb>["db"]["transaction"]>[0]
>[0];

/**
 * Adaptador Drizzle/PostgreSQL da porta `AssessmentsRepositoryPort`.
 */
export class PgAssessmentsRepository implements AssessmentsRepositoryPort {
  private readonly db;

  constructor(databaseUrl: string) {
    this.db = getDb(databaseUrl).db;
  }

  async listQuestions(filters?: {
    readonly disciplineId?: string;
    readonly cefrLevel?: CefrLevel;
    readonly difficulty?: QuestionDifficulty;
    readonly questionType?: BankQuestionType;
    readonly onlyActive?: boolean;
    readonly includeDeleted?: boolean;
  }): Promise<readonly QuestionBankItemRecord[]> {
    const conditions = [];
    if (!filters?.includeDeleted) conditions.push(isNull(questionBankItems.deletedAt));
    if (filters?.disciplineId) conditions.push(eq(questionBankItems.disciplineId, filters.disciplineId));
    if (filters?.cefrLevel) conditions.push(eq(questionBankItems.cefrLevel, filters.cefrLevel));
    if (filters?.difficulty) conditions.push(eq(questionBankItems.difficulty, filters.difficulty));
    if (filters?.questionType) conditions.push(eq(questionBankItems.questionType, filters.questionType));
    if (filters?.onlyActive) conditions.push(eq(questionBankItems.isActive, true));

    const rows =
      conditions.length > 0
        ? await this.db
            .select()
            .from(questionBankItems)
            .where(and(...conditions))
            .orderBy(desc(questionBankItems.updatedAt))
        : await this.db.select().from(questionBankItems).orderBy(desc(questionBankItems.updatedAt));

    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);

    const [mediaRows, catRows, tagRows, linkedAssessmentRows, discRows] = await Promise.all([
      this.db
        .select()
        .from(questionBankMedia)
        .where(inArray(questionBankMedia.questionId, ids))
        .orderBy(asc(questionBankMedia.position)),
      this.db
        .select()
        .from(entityCategories)
        .where(
          and(eq(entityCategories.entityType, "QUESTION"), inArray(entityCategories.entityId, ids)),
        ),
      this.db
        .select()
        .from(entityTags)
        .where(and(eq(entityTags.entityType, "QUESTION"), inArray(entityTags.entityId, ids))),
      this.db
        .select({
          questionId: assessmentItems.questionId,
          assessmentId: assessments.id,
          kind: assessments.kind,
          titlePt: assessments.titlePt,
          titleIt: assessments.titleIt,
        })
        .from(assessmentItems)
        .innerJoin(assessments, eq(assessmentItems.assessmentId, assessments.id))
        .where(and(inArray(assessmentItems.questionId, ids), isNull(assessments.deletedAt))),
      this.db
        .select()
        .from(entityDisciplines)
        .where(
          and(
            eq(entityDisciplines.entityType, "QUESTION"),
            inArray(entityDisciplines.entityId, ids),
          ),
        ),
    ]);

    const mediaByQ = new Map<string, QuestionMediaItem[]>();
    for (const m of mediaRows) {
      const list = mediaByQ.get(m.questionId) ?? [];
      list.push({
        id: m.id,
        mediaKind: m.mediaKind as QuestionMediaKind,
        mediaAssetId: m.mediaAssetId,
        publicUrl: m.mediaAssetId ? `/api/media/${m.mediaAssetId}` : null,
        videoProvider: m.videoProvider,
        videoExternalId: m.videoExternalId,
        captionPt: m.captionPt,
        captionIt: m.captionIt,
        position: m.position,
      });
      mediaByQ.set(m.questionId, list);
    }

    const catsByQ = new Map<string, string[]>();
    for (const c of catRows) {
      const list = catsByQ.get(c.entityId) ?? [];
      list.push(c.categoryId);
      catsByQ.set(c.entityId, list);
    }

    const tagsByQ = new Map<string, string[]>();
    for (const tg of tagRows) {
      const list = tagsByQ.get(tg.entityId) ?? [];
      list.push(tg.tagId);
      tagsByQ.set(tg.entityId, list);
    }

    const discsByQ = new Map<string, string[]>();
    for (const d of discRows) {
      const list = discsByQ.get(d.entityId) ?? [];
      list.push(d.disciplineId);
      discsByQ.set(d.entityId, list);
    }

    const refsByQ = new Map<string, Map<string, QuestionLinkedReference>>();
    for (const row of linkedAssessmentRows) {
      let byAssessment = refsByQ.get(row.questionId);
      if (!byAssessment) {
        byAssessment = new Map();
        refsByQ.set(row.questionId, byAssessment);
      }
      if (!byAssessment.has(row.assessmentId)) {
        byAssessment.set(row.assessmentId, {
          id: row.assessmentId,
          kind: row.kind,
          title: row.titlePt ?? row.titleIt ?? row.assessmentId,
        });
      }
    }

    return rows.map((r) => ({
      id: r.id,
      disciplineId: r.disciplineId,
      questionType: r.questionType,
      cefrLevel: r.cefrLevel,
      difficulty: r.difficulty,
      promptPt: r.promptPt,
      promptIt: r.promptIt,
      options: (r.optionsJson ?? []) as readonly QuestionOptionItem[],
      correctAnswer: r.correctAnswer,
      explanationPt: r.explanationPt,
      explanationIt: r.explanationIt,
      isActive: r.isActive,
      media: mediaByQ.get(r.id) ?? [],
      categoryIds: catsByQ.get(r.id) ?? [],
      tagIds: tagsByQ.get(r.id) ?? [],
      disciplineIds: discsByQ.get(r.id) ?? [],
      linkedReferences: [...(refsByQ.get(r.id)?.values() ?? [])],
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      deletedAt: r.deletedAt ? r.deletedAt.toISOString() : null,
    }));
  }

  async findQuestionsByIds(ids: readonly string[]): Promise<readonly QuestionBankItemRecord[]> {
    if (ids.length === 0) return [];
    const all = await this.listQuestions();
    const byId = new Map(all.map((q) => [q.id, q]));
    return ids.map((id) => byId.get(id)).filter((q): q is QuestionBankItemRecord => Boolean(q));
  }

  /**
   * Substitui as disciplinas N-N (`entity_disciplines`) de uma questão/avaliação dentro da
   * transação da mutação principal. Valida que todas as disciplinas existem e não estão
   * excluídas (`422 adminStudio.errors.disciplineNotFound`).
   */
  private async replaceDisciplinesInTx(
    tx: AssessmentsTx,
    entityType: "QUESTION" | "ASSESSMENT",
    entityId: string,
    disciplineIds: readonly string[],
  ): Promise<Result<void, AppError>> {
    const unique = [...new Set(disciplineIds)];
    if (unique.length > 0) {
      const found = await tx
        .select({ id: disciplines.id })
        .from(disciplines)
        .where(and(inArray(disciplines.id, unique), isNull(disciplines.deletedAt)));
      if (found.length !== unique.length) {
        return err(createAppError("VALIDATION_ERROR", 422, "adminStudio.errors.disciplineNotFound"));
      }
    }
    await tx
      .delete(entityDisciplines)
      .where(
        and(
          eq(entityDisciplines.entityType, entityType),
          eq(entityDisciplines.entityId, entityId),
        ),
      );
    if (unique.length > 0) {
      await tx
        .insert(entityDisciplines)
        .values(unique.map((disciplineId) => ({ entityType, entityId, disciplineId })))
        .onConflictDoNothing();
    }
    return ok(undefined);
  }

  async upsertQuestion(
    input: UpsertQuestionInput,
    actorUserId: string,
    now: Date,
  ): Promise<Result<QuestionBankItemRecord, AppError>> {
    const id = input.id ?? generateUuidV7(now.getTime());

    const failure = await this.db.transaction(async (tx): Promise<AppError | null> => {
      const [existing] = await tx
        .select({ id: questionBankItems.id })
        .from(questionBankItems)
        .where(eq(questionBankItems.id, id))
        .limit(1);
      const isUpdate = Boolean(existing);

      if (existing) {
        await tx
          .update(questionBankItems)
          .set({
            disciplineId: input.disciplineId ?? null,
            questionType: input.questionType,
            cefrLevel: input.cefrLevel,
            difficulty: input.difficulty,
            promptPt: input.promptPt?.trim() || null,
            promptIt: input.promptIt?.trim() || null,
            optionsJson: input.options,
            correctAnswer: input.correctAnswer?.trim() || null,
            explanationPt: input.explanationPt?.trim() || null,
            explanationIt: input.explanationIt?.trim() || null,
            isActive: input.isActive,
            updatedAt: now,
          })
          .where(eq(questionBankItems.id, id));
      } else {
        await tx.insert(questionBankItems).values({
          id,
          disciplineId: input.disciplineId ?? null,
          questionType: input.questionType,
          cefrLevel: input.cefrLevel,
          difficulty: input.difficulty,
          promptPt: input.promptPt?.trim() || null,
          promptIt: input.promptIt?.trim() || null,
          optionsJson: input.options,
          correctAnswer: input.correctAnswer?.trim() || null,
          explanationPt: input.explanationPt?.trim() || null,
          explanationIt: input.explanationIt?.trim() || null,
          isActive: input.isActive,
          createdByUserId: actorUserId,
          createdAt: now,
          updatedAt: now,
        });
      }

      await tx.delete(questionBankMedia).where(eq(questionBankMedia.questionId, id));
      if (input.media.length > 0) {
        await tx.insert(questionBankMedia).values(
          input.media.map((m, idx) => ({
            id: generateUuidV7(now.getTime() + idx),
            questionId: id,
            mediaKind: m.mediaKind,
            mediaAssetId: m.mediaAssetId ?? null,
            videoProvider: m.videoProvider ?? null,
            videoExternalId: m.videoExternalId?.trim() || null,
            captionPt: m.captionPt?.trim() || null,
            captionIt: m.captionIt?.trim() || null,
            position: m.position || idx + 1,
            createdAt: now,
          })),
        );
      }

      await tx
        .delete(entityCategories)
        .where(and(eq(entityCategories.entityType, "QUESTION"), eq(entityCategories.entityId, id)));
      const uniqueCats = [...new Set(input.categoryIds)];
      if (uniqueCats.length > 0) {
        await tx
          .insert(entityCategories)
          .values(uniqueCats.map((categoryId) => ({ entityType: "QUESTION" as const, entityId: id, categoryId })))
          .onConflictDoNothing();
      }

      await tx
        .delete(entityTags)
        .where(and(eq(entityTags.entityType, "QUESTION"), eq(entityTags.entityId, id)));
      const uniqueTags = [...new Set(input.tagIds)];
      if (uniqueTags.length > 0) {
        await tx
          .insert(entityTags)
          .values(uniqueTags.map((tagId) => ({ entityType: "QUESTION" as const, entityId: id, tagId })))
          .onConflictDoNothing();
      }

      const disciplinesRes = await this.replaceDisciplinesInTx(
        tx,
        "QUESTION",
        id,
        input.disciplineIds,
      );
      if (!disciplinesRes.ok) return disciplinesRes.error;

      await writeAuditLog(tx, {
        actorUserId,
        action: isUpdate ? "QUESTION_BANK_ITEM_UPDATED" : "QUESTION_BANK_ITEM_CREATED",
        resourceType: "question_bank_item",
        resourceId: id,
        metadataSafe: { questionType: input.questionType, isActive: input.isActive },
        now,
      });
      return null;
    });
    if (failure) return err(failure);

    const found = await this.findQuestionsByIds([id]);
    if (!found[0]) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    return ok(found[0]);
  }

  async deleteQuestion(id: string, actorUserId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const now = new Date();
      const [deleted] = await tx
        .update(questionBankItems)
        .set({ deletedAt: now, isActive: false, updatedAt: now })
        .where(and(eq(questionBankItems.id, id), isNull(questionBankItems.deletedAt)))
        .returning({ id: questionBankItems.id });
      if (!deleted) return false;
      await writeAuditLog(tx, {
        actorUserId,
        action: "QUESTION_BANK_ITEM_DELETED",
        resourceType: "question_bank_item",
        resourceId: id,
        metadataSafe: {},
        now,
      });
      return true;
    });
  }

  async restoreQuestion(id: string, actorUserId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const now = new Date();
      const [restored] = await tx
        .update(questionBankItems)
        .set({ deletedAt: null, isActive: true, updatedAt: now })
        .where(eq(questionBankItems.id, id))
        .returning({ id: questionBankItems.id });
      if (!restored) return false;
      await writeAuditLog(tx, {
        actorUserId,
        action: "QUESTION_BANK_ITEM_RESTORED",
        resourceType: "question_bank_item",
        resourceId: id,
        metadataSafe: {},
        now,
      });
      return true;
    });
  }

  // ==========================================================================
  // Listas de Exercícios & Quizzes
  // ==========================================================================

  private async hydrateAssessments(
    rows: readonly (typeof assessments.$inferSelect)[],
  ): Promise<readonly AssessmentRecord[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);

    const [itemRows, ruleRows, catRows, tagRows, linkedCourseRows, discRows] = await Promise.all([
      this.db
        .select()
        .from(assessmentItems)
        .where(inArray(assessmentItems.assessmentId, ids))
        .orderBy(asc(assessmentItems.position)),
      this.db
        .select()
        .from(assessmentRandomRules)
        .where(inArray(assessmentRandomRules.assessmentId, ids))
        .orderBy(asc(assessmentRandomRules.position)),
      this.db
        .select()
        .from(entityCategories)
        .where(
          and(
            eq(entityCategories.entityType, "ASSESSMENT"),
            inArray(entityCategories.entityId, ids),
          ),
        ),
      this.db
        .select()
        .from(entityTags)
        .where(and(eq(entityTags.entityType, "ASSESSMENT"), inArray(entityTags.entityId, ids))),
      this.db
        .select({
          assessmentId: moduleItems.assessmentId,
          moduleId: modules.id,
          productId: courses.productId,
          moduleTitle: modules.titlePt,
          courseTitle: productTranslations.title,
          locale: productTranslations.locale,
        })
        .from(moduleItems)
        .innerJoin(modules, eq(moduleItems.moduleId, modules.id))
        .innerJoin(courses, eq(modules.courseId, courses.id))
        .innerJoin(products, eq(courses.productId, products.id))
        .leftJoin(productTranslations, eq(productTranslations.productId, courses.productId))
        .where(
          and(inArray(moduleItems.assessmentId, ids), isNull(products.deletedAt)),
        ),
      this.db
        .select()
        .from(entityDisciplines)
        .where(
          and(
            eq(entityDisciplines.entityType, "ASSESSMENT"),
            inArray(entityDisciplines.entityId, ids),
          ),
        ),
    ]);

    const questionIds = [...new Set(itemRows.map((i) => i.questionId))];
    const questions = await this.findQuestionsByIds(questionIds);
    const qMap = new Map(questions.map((q) => [q.id, q]));

    const itemsByA = new Map<string, AssessmentItemRecord[]>();
    for (const item of itemRows) {
      const list = itemsByA.get(item.assessmentId) ?? [];
      list.push({
        id: item.id,
        questionId: item.questionId,
        position: item.position,
        points: item.points,
        question: qMap.get(item.questionId),
      });
      itemsByA.set(item.assessmentId, list);
    }

    const rulesByA = new Map<string, AssessmentRandomRuleRecord[]>();
    for (const rule of ruleRows) {
      const list = rulesByA.get(rule.assessmentId) ?? [];
      list.push({
        id: rule.id,
        position: rule.position,
        disciplineId: rule.disciplineId,
        cefrLevels: (rule.cefrLevelsJson ?? []) as readonly CefrLevel[],
        difficulties: (rule.difficultiesJson ?? []) as readonly QuestionDifficulty[],
        questionTypes: (rule.questionTypesJson ?? []) as readonly BankQuestionType[],
        categoryIds: rule.categoryIdsJson ?? [],
        tagIds: rule.tagIdsJson ?? [],
        questionCount: rule.questionCount,
      });
      rulesByA.set(rule.assessmentId, list);
    }

    const catsByA = new Map<string, string[]>();
    for (const c of catRows) {
      const list = catsByA.get(c.entityId) ?? [];
      list.push(c.categoryId);
      catsByA.set(c.entityId, list);
    }

    const tagsByA = new Map<string, string[]>();
    for (const tg of tagRows) {
      const list = tagsByA.get(tg.entityId) ?? [];
      list.push(tg.tagId);
      tagsByA.set(tg.entityId, list);
    }

    const discsByA = new Map<string, string[]>();
    for (const d of discRows) {
      const list = discsByA.get(d.entityId) ?? [];
      list.push(d.disciplineId);
      discsByA.set(d.entityId, list);
    }

    const refsByA = new Map<string, Map<string, AssessmentLinkedReference>>();
    for (const row of linkedCourseRows) {
      if (!row.assessmentId) continue;
      let byTarget = refsByA.get(row.assessmentId);
      if (!byTarget) {
        byTarget = new Map();
        refsByA.set(row.assessmentId, byTarget);
      }
      const key = `${row.productId}:${row.moduleId}`;
      const existing = byTarget.get(key);
      if (!existing || row.locale === "pt") {
        byTarget.set(key, {
          id: row.productId,
          kind: "COURSE",
          title: row.courseTitle ?? row.productId,
          moduleTitle: row.moduleTitle,
        });
      }
    }

    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      selectionMode: row.selectionMode,
      disciplineId: row.disciplineId,
      cefrLevel: row.cefrLevel,
      difficulty: row.difficulty,
      slug: row.slug,
      titlePt: row.titlePt,
      titleIt: row.titleIt,
      descriptionPt: row.descriptionPt,
      descriptionIt: row.descriptionIt,
      passingScorePct: row.passingScorePct,
      showModelAnswerImmediately: row.showModelAnswerImmediately,
      isFreeArea: row.isFreeArea,
      freeAreaUntil: row.freeAreaUntil,
      freeAccessGate: row.freeAccessGate,
      status: row.status,
      items: itemsByA.get(row.id) ?? [],
      randomRules: rulesByA.get(row.id) ?? [],
      categoryIds: catsByA.get(row.id) ?? [],
      tagIds: tagsByA.get(row.id) ?? [],
      disciplineIds: discsByA.get(row.id) ?? [],
      linkedReferences: [...(refsByA.get(row.id)?.values() ?? [])],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    }));
  }

  async listAssessments(includeDeleted = false): Promise<readonly AssessmentRecord[]> {
    const rows = includeDeleted
      ? await this.db.select().from(assessments).orderBy(desc(assessments.updatedAt))
      : await this.db
          .select()
          .from(assessments)
          .where(isNull(assessments.deletedAt))
          .orderBy(desc(assessments.updatedAt));
    return this.hydrateAssessments(rows);
  }

  async findAssessmentById(id: string): Promise<AssessmentRecord | null> {
    const [row] = await this.db
      .select()
      .from(assessments)
      .where(and(eq(assessments.id, id), isNull(assessments.deletedAt)))
      .limit(1);
    if (!row) return null;
    const [hydrated] = await this.hydrateAssessments([row]);
    return hydrated ?? null;
  }

  async findAssessmentBySlug(slug: string): Promise<AssessmentRecord | null> {
    const [row] = await this.db
      .select()
      .from(assessments)
      .where(
        and(
          eq(assessments.slug, slug),
          eq(assessments.status, "PUBLISHED"),
          isNull(assessments.deletedAt),
        ),
      )
      .limit(1);
    if (!row) return null;
    const [hydrated] = await this.hydrateAssessments([row]);
    return hydrated ?? null;
  }

  async upsertAssessment(
    input: UpsertAssessmentInput,
    now: Date,
    actorUserId: string,
  ): Promise<Result<AssessmentRecord, AppError>> {
    const id = input.id ?? generateUuidV7(now.getTime());
    const baseTitle = input.titlePt?.trim() || input.titleIt?.trim() || "lista";
    const slug = input.slug || slugifyEditorialText(baseTitle) || `lista-${id.slice(-6)}`;
    const freeAreaUntil = resolveFreeAreaUntil(input);

    try {
      const failure = await this.db.transaction(async (tx): Promise<AppError | null> => {
        const [existing] = await tx
          .select({ id: assessments.id })
          .from(assessments)
          .where(eq(assessments.id, id))
          .limit(1);
        const isUpdate = Boolean(existing);

        if (existing) {
          await tx
            .update(assessments)
            .set({
              kind: input.kind,
              selectionMode: input.selectionMode,
              disciplineId: input.disciplineId ?? null,
              cefrLevel: input.cefrLevel ?? null,
              difficulty: input.difficulty ?? null,
              slug,
              titlePt: input.titlePt?.trim() || null,
              titleIt: input.titleIt?.trim() || null,
              descriptionPt: input.descriptionPt?.trim() || null,
              descriptionIt: input.descriptionIt?.trim() || null,
              passingScorePct: input.passingScorePct,
              showModelAnswerImmediately: input.showModelAnswerImmediately,
              isFreeArea: input.isFreeArea,
              freeAreaUntil,
              freeAccessGate: input.freeAccessGate,
              status: input.status,
              updatedAt: now,
            })
            .where(eq(assessments.id, id));
        } else {
          await tx.insert(assessments).values({
            id,
            kind: input.kind,
            selectionMode: input.selectionMode,
            disciplineId: input.disciplineId ?? null,
            cefrLevel: input.cefrLevel ?? null,
            difficulty: input.difficulty ?? null,
            slug,
            titlePt: input.titlePt?.trim() || null,
            titleIt: input.titleIt?.trim() || null,
            descriptionPt: input.descriptionPt?.trim() || null,
            descriptionIt: input.descriptionIt?.trim() || null,
            passingScorePct: input.passingScorePct,
            showModelAnswerImmediately: input.showModelAnswerImmediately,
            isFreeArea: input.isFreeArea,
            freeAreaUntil,
            freeAccessGate: input.freeAccessGate,
            status: input.status,
            createdAt: now,
            updatedAt: now,
          });
        }

        await tx.delete(assessmentItems).where(eq(assessmentItems.assessmentId, id));
        if (input.items.length > 0) {
          const seen = new Set<string>();
          const deduped = input.items.filter((i) => {
            if (seen.has(i.questionId)) return false;
            seen.add(i.questionId);
            return true;
          });
          await tx.insert(assessmentItems).values(
            deduped.map((i, idx) => ({
              id: generateUuidV7(now.getTime() + idx),
              assessmentId: id,
              questionId: i.questionId,
              position: i.position || idx + 1,
              points: i.points || 1,
            })),
          );
        }

        await tx.delete(assessmentRandomRules).where(eq(assessmentRandomRules.assessmentId, id));
        if (input.randomRules.length > 0) {
          await tx.insert(assessmentRandomRules).values(
            input.randomRules.map((r, idx) => ({
              id: generateUuidV7(now.getTime() + 100 + idx),
              assessmentId: id,
              position: idx + 1,
              disciplineId: r.disciplineId ?? null,
              cefrLevelsJson: r.cefrLevels,
              difficultiesJson: r.difficulties,
              questionTypesJson: r.questionTypes,
              categoryIdsJson: r.categoryIds,
              tagIdsJson: r.tagIds,
              questionCount: r.questionCount,
            })),
          );
        }

        await tx
          .delete(entityCategories)
          .where(
            and(eq(entityCategories.entityType, "ASSESSMENT"), eq(entityCategories.entityId, id)),
          );
        const uniqueCats = [...new Set(input.categoryIds)];
        if (uniqueCats.length > 0) {
          await tx
            .insert(entityCategories)
            .values(
              uniqueCats.map((categoryId) => ({
                entityType: "ASSESSMENT" as const,
                entityId: id,
                categoryId,
              })),
            )
            .onConflictDoNothing();
        }

        await tx
          .delete(entityTags)
          .where(and(eq(entityTags.entityType, "ASSESSMENT"), eq(entityTags.entityId, id)));
        const uniqueTags = [...new Set(input.tagIds)];
        if (uniqueTags.length > 0) {
          await tx
            .insert(entityTags)
            .values(
              uniqueTags.map((tagId) => ({
                entityType: "ASSESSMENT" as const,
                entityId: id,
                tagId,
              })),
            )
            .onConflictDoNothing();
        }

        const disciplinesRes = await this.replaceDisciplinesInTx(
          tx,
          "ASSESSMENT",
          id,
          input.disciplineIds,
        );
        if (!disciplinesRes.ok) return disciplinesRes.error;

        await writeAuditLog(tx, {
          actorUserId,
          action: isUpdate ? "ASSESSMENT_UPDATED" : "ASSESSMENT_CREATED",
          resourceType: "assessment",
          resourceId: id,
          metadataSafe: { kind: input.kind, status: input.status },
          now,
        });
        return null;
      });
      if (failure) return err(failure);

      const saved = await this.findAssessmentById(id);
      if (!saved) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
      return ok(saved);
    } catch (error) {
      if (isUniqueViolation(error)) {
        return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.slugAlreadyExists"));
      }
      throw error;
    }
  }

  async deleteAssessment(id: string, actorUserId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: assessments.id, slug: assessments.slug })
        .from(assessments)
        .where(and(eq(assessments.id, id), isNull(assessments.deletedAt)))
        .limit(1);
      if (!row) return false;
      const now = new Date();
      await tx
        .update(assessments)
        .set({ slug: tombstoneSlug(row.slug, id), deletedAt: now, updatedAt: now })
        .where(eq(assessments.id, id));
      await writeAuditLog(tx, {
        actorUserId,
        action: "ASSESSMENT_DELETED",
        resourceType: "assessment",
        resourceId: id,
        metadataSafe: {},
        now,
      });
      return true;
    });
  }

  async restoreAssessment(id: string, actorUserId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: assessments.id, slug: assessments.slug })
        .from(assessments)
        .where(eq(assessments.id, id))
        .limit(1);
      if (!row) return false;
      const baseSlug = restoreSlugCandidate(row.slug, id, false);
      const [conflict] = await tx
        .select({ id: assessments.id })
        .from(assessments)
        .where(and(eq(assessments.slug, baseSlug), ne(assessments.id, id)))
        .limit(1);
      const finalSlug = restoreSlugCandidate(row.slug, id, Boolean(conflict));
      const now = new Date();
      await tx
        .update(assessments)
        .set({ slug: finalSlug, deletedAt: null, updatedAt: now })
        .where(eq(assessments.id, id));
      await writeAuditLog(tx, {
        actorUserId,
        action: "ASSESSMENT_RESTORED",
        resourceType: "assessment",
        resourceId: id,
        metadataSafe: {},
        now,
      });
      return true;
    });
  }

  // ==========================================================================
  // Execução, Tentativas & Fila de Correção de Dissertativas
  // ==========================================================================

  /**
   * Resolve o produto do curso informado (relação 1:1 `courses.product_id`).
   *
   * @param courseId UUID do curso vindo do cliente.
   * @returns `productId` do produto não soft-deleted ou `null` se o curso não existir.
   *
   * @example
   * const productId = await repo.findCourseProductId("01950900-0000-7000-8000-000000000120");
   */
  async findCourseProductId(courseId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ productId: courses.productId })
      .from(courses)
      .innerJoin(products, eq(courses.productId, products.id))
      .where(and(eq(courses.id, courseId), isNull(products.deletedAt)))
      .limit(1);
    return row?.productId ?? null;
  }

  /**
   * Verifica se o usuário tem `Entitlement` ativo para o produto (fonte única de autorização).
   *
   * @param userId UUID do usuário autenticado.
   * @param productId UUID do produto do curso.
   * @param now Instante da verificação (comparado com `expires_at`).
   * @returns `true` se existir entitlement `ACTIVE` sem expiração ou com `expires_at > now`.
   *
   * @example
   * const entitled = await repo.hasActiveProductEntitlement(userId, productId, new Date());
   */
  async hasActiveProductEntitlement(userId: string, productId: string, now: Date): Promise<boolean> {
    const rows = await this.db
      .select({ id: entitlements.id })
      .from(entitlements)
      .where(
        and(
          eq(entitlements.userId, userId),
          eq(entitlements.productId, productId),
          eq(entitlements.status, "ACTIVE"),
          or(isNull(entitlements.expiresAt), gt(entitlements.expiresAt, now)),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async createAttempt(input: {
    readonly id: string;
    readonly assessmentId: string;
    readonly courseId: string | null;
    readonly userId: string | null;
    readonly contextMode: "ENROLLED" | "FREE_AREA";
    readonly questionIds: readonly string[];
    readonly now: Date;
  }): Promise<void> {
    await this.db.insert(assessmentAttempts).values({
      id: input.id,
      assessmentId: input.assessmentId,
      courseId: input.courseId,
      userId: input.userId,
      contextMode: input.contextMode,
      questionSnapshotJson: input.questionIds.map((id) => ({ id })),
      answersJson: {},
      startedAt: input.now,
    });
  }

  async findAttemptById(id: string) {
    const [row] = await this.db
      .select()
      .from(assessmentAttempts)
      .where(eq(assessmentAttempts.id, id))
      .limit(1);
    return row ?? null;
  }

  /**
   * Conclui a tentativa (nota, aprovação, respostas) e grava as dissertativas na MESMA
   * transação PostgreSQL: falha na 2ª escrita reverte a conclusão (juliapontes#35).
   *
   * @param input Dados da conclusão + linhas de dissertativas (`CompleteAttemptWithEssayAnswersInput`).
   * @returns Nada — a operação é atômica (tudo ou nada).
   * @throws Propaga o erro do PostgreSQL após o rollback automático da transação.
   *
   * @example
   * await repo.completeAttemptWithEssayAnswers({ attemptId, answers, objectiveScorePct, passed, essayRows, now });
   */
  async completeAttemptWithEssayAnswers(input: CompleteAttemptWithEssayAnswersInput): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(assessmentAttempts)
        .set({
          answersJson: input.answers,
          objectiveScorePct: input.objectiveScorePct,
          passed: input.passed,
          submittedAt: input.now,
        })
        .where(eq(assessmentAttempts.id, input.attemptId));

      if (input.essayRows.length === 0) return;

      await tx
        .insert(assessmentEssayAnswers)
        .values(
          input.essayRows.map((r) => ({
            id: r.id,
            attemptId: r.attemptId,
            questionId: r.questionId,
            userId: r.userId,
            answerText: r.answerText,
            status: r.status,
            createdAt: r.now,
          })),
        )
        .onConflictDoNothing();
    });
  }

  async listEssayQueue(): Promise<readonly AdminEssayQueueItem[]> {
    const rows = await this.db
      .select({
        id: assessmentEssayAnswers.id,
        attemptId: assessmentEssayAnswers.attemptId,
        answerText: assessmentEssayAnswers.answerText,
        status: assessmentEssayAnswers.status,
        grade: assessmentEssayAnswers.grade,
        teacherFeedbackText: assessmentEssayAnswers.teacherFeedbackText,
        createdAt: assessmentEssayAnswers.createdAt,
        studentName: users.name,
        studentEmail: users.email,
        questionPromptPt: questionBankItems.promptPt,
        questionPromptIt: questionBankItems.promptIt,
        assessmentTitlePt: assessments.titlePt,
        assessmentTitleIt: assessments.titleIt,
      })
      .from(assessmentEssayAnswers)
      .innerJoin(users, eq(users.id, assessmentEssayAnswers.userId))
      .innerJoin(questionBankItems, eq(questionBankItems.id, assessmentEssayAnswers.questionId))
      .innerJoin(assessmentAttempts, eq(assessmentAttempts.id, assessmentEssayAnswers.attemptId))
      .innerJoin(assessments, eq(assessments.id, assessmentAttempts.assessmentId))
      .where(inArray(assessmentEssayAnswers.status, ["PENDING_REVIEW", "GRADED"]))
      .orderBy(desc(assessmentEssayAnswers.createdAt))
      .limit(100);

    return rows.map((r) => ({
      id: r.id,
      attemptId: r.attemptId,
      assessmentTitle: r.assessmentTitlePt ?? r.assessmentTitleIt ?? "Lista de exercícios",
      courseTitle: null,
      questionPrompt: r.questionPromptPt ?? r.questionPromptIt ?? "",
      studentName: r.studentName,
      studentEmail: r.studentEmail,
      answerText: r.answerText,
      status: r.status,
      grade: r.grade,
      teacherFeedbackText: r.teacherFeedbackText,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async gradeEssayAnswer(input: {
    readonly answerId: string;
    readonly grade: string | null;
    readonly teacherFeedbackText: string;
    readonly graderUserId: string;
    readonly now: Date;
  }): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(assessmentEssayAnswers)
        .set({
          status: "GRADED",
          grade: input.grade,
          teacherFeedbackText: input.teacherFeedbackText,
          gradedByUserId: input.graderUserId,
          gradedAt: input.now,
        })
        .where(eq(assessmentEssayAnswers.id, input.answerId))
        .returning({ id: assessmentEssayAnswers.id });
      if (!updated) return false;
      await writeAuditLog(tx, {
        actorUserId: input.graderUserId,
        action: "ASSESSMENT_ESSAY_GRADED",
        resourceType: "assessment_essay_answer",
        resourceId: input.answerId,
        metadataSafe: { hasGrade: Boolean(input.grade) },
        now: input.now,
      });
      return true;
    });
  }
}
