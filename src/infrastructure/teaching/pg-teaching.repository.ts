import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { resolveFreeAreaFlags } from "@/domain/content/free-area";
import type { SupportedLocale } from "@/domain/identity/types";
import type {
  ContentLinkRepoInput,
  FormationUpsertRepoInput,
  ModuleUpsertRepoInput,
  PrerequisiteGatePort,
  PrerequisiteRepoInput,
  TeachingRepositoryPort,
} from "@/domain/ports/teaching.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import type { PrerequisiteEdge } from "@/domain/teaching/prerequisite-graph";
import {
  MIN_FORMATION_COURSES,
  type ContentLinkParentType,
  type ContentLinkRecord,
  type FormationCourseLink,
  type FormationRecord,
  type FormationTranslationView,
  type ModuleCourseLink,
  type ModuleLessonLink,
  type ModuleRecord,
  type PrerequisiteRecord,
  type TeachingEntityType,
} from "@/domain/teaching/types";
import { writeAuditLog } from "@/infrastructure/db/audit-log";
import { getDb } from "@/infrastructure/db/client";
import {
  assessmentAttempts,
  assessments,
  contentLinks,
  courseModules,
  courses,
  formationCourses,
  formations,
  formationTranslations,
  lessonProgress,
  lessonTranslations,
  lessons,
  moduleItems,
  moduleLessons,
  modules,
  prerequisites,
  productTranslations,
  questionBankItems,
  supportMaterials,
} from "@/infrastructure/db/schema";

function isUniqueViolation(error: unknown): boolean {
  const errObj = error as { readonly code?: string; readonly cause?: { readonly code?: string } };
  return errObj?.code === "23505" || errObj?.cause?.code === "23505";
}

function isCheckViolation(error: unknown): boolean {
  const errObj = error as { readonly code?: string; readonly cause?: { readonly code?: string } };
  return errObj?.code === "23514" || errObj?.cause?.code === "23514";
}

function toFormationRecord(
  row: typeof formations.$inferSelect,
  translations: readonly FormationTranslationView[],
  coursesLinks: readonly FormationCourseLink[],
): FormationRecord {
  const byLocale: Partial<Record<SupportedLocale, FormationTranslationView>> = {};
  for (const tr of translations) byLocale[tr.locale] = tr;
  return Object.freeze({
    id: row.id,
    slug: row.slug,
    status: row.status,
    position: row.position,
    isFreeArea: row.isFreeArea,
    freeAreaUntil: row.freeAreaUntil,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
    translations: Object.freeze(byLocale),
    courses: Object.freeze(coursesLinks),
  });
}

function toModuleRecord(
  row: typeof modules.$inferSelect,
  lessonLinks: readonly ModuleLessonLink[],
  courseLinks: readonly ModuleCourseLink[],
): ModuleRecord {
  return Object.freeze({
    id: row.id,
    slug: row.slug,
    status: row.status,
    position: row.position,
    titlePt: row.titlePt,
    titleIt: row.titleIt,
    isFreeArea: row.isFreeArea,
    freeAreaUntil: row.freeAreaUntil,
    createdAt: row.createdAt,
    deletedAt: row.deletedAt,
    lessons: Object.freeze(lessonLinks),
    courses: Object.freeze(courseLinks),
  });
}

function toPrerequisiteRecord(row: typeof prerequisites.$inferSelect): PrerequisiteRecord {
  return Object.freeze({
    id: row.id,
    entityType: row.entityType,
    entityId: row.entityId,
    prerequisiteType: row.prerequisiteType,
    prerequisiteId: row.prerequisiteId,
    blocksAccess: row.blocksAccess,
  });
}

/**
 * Adaptador Drizzle/PostgreSQL do Ensino — relações reutilizáveis (Estúdio IA v2, M2,
 * `juliapontes#115`). Toda mutação multi-tabela roda em transação com auditoria
 * (`writeAuditLog`) e as validações de integridade (pai/filho/curso existem, ≥ 2 cursos para
 * publicar) são feitas DENTRO da transação que escreve.
 *
 * @example
 * const repo = new PgTeachingRepository(process.env.DATABASE_URL!);
 * const formations = await repo.listFormations();
 */
export class PgTeachingRepository implements TeachingRepositoryPort, PrerequisiteGatePort {
  constructor(private readonly databaseUrl: string) {}

  private db() {
    return getDb(this.databaseUrl).db;
  }

  // ==========================================================================
  // Formações
  // ==========================================================================

  private async hydrateFormations(
    rows: readonly (typeof formations.$inferSelect)[],
  ): Promise<FormationRecord[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const [trRows, linkRows] = await Promise.all([
      this.db()
        .select()
        .from(formationTranslations)
        .where(inArray(formationTranslations.formationId, ids)),
      this.db()
        .select({
          formationId: formationCourses.formationId,
          courseId: formationCourses.courseId,
          position: formationCourses.position,
          title: productTranslations.title,
          locale: productTranslations.locale,
        })
        .from(formationCourses)
        .innerJoin(courses, eq(formationCourses.courseId, courses.id))
        .leftJoin(productTranslations, eq(productTranslations.productId, courses.productId))
        .where(inArray(formationCourses.formationId, ids))
        .orderBy(asc(formationCourses.position), asc(formationCourses.courseId)),
    ]);

    const trByFormation = new Map<string, FormationTranslationView[]>();
    for (const tr of trRows) {
      const list = trByFormation.get(tr.formationId) ?? [];
      list.push({
        locale: tr.locale,
        title: tr.title,
        summary: tr.summary,
        description: tr.description,
      });
      trByFormation.set(tr.formationId, list);
    }

    const coursesByFormation = new Map<string, Map<string, FormationCourseLink>>();
    for (const link of linkRows) {
      const byCourse = coursesByFormation.get(link.formationId) ?? new Map<string, FormationCourseLink>();
      const current = byCourse.get(link.courseId);
      if (!current) {
        byCourse.set(link.courseId, {
          courseId: link.courseId,
          position: link.position,
          title: link.title,
        });
      } else if (!current.title && link.title) {
        byCourse.set(link.courseId, { ...current, title: link.title });
      }
      coursesByFormation.set(link.formationId, byCourse);
    }

    return rows.map((row) =>
      toFormationRecord(
        row,
        trByFormation.get(row.id) ?? [],
        [...(coursesByFormation.get(row.id)?.values() ?? [])].sort((a, b) => a.position - b.position),
      ),
    );
  }

  async listFormations(): Promise<readonly FormationRecord[]> {
    const rows = await this.db()
      .select()
      .from(formations)
      .where(isNull(formations.deletedAt))
      .orderBy(asc(formations.position), asc(formations.createdAt), asc(formations.id));
    return this.hydrateFormations(rows);
  }

  async findFormationById(id: string): Promise<FormationRecord | null> {
    const rows = await this.db()
      .select()
      .from(formations)
      .where(eq(formations.id, id))
      .limit(1);
    const hydrated = await this.hydrateFormations(rows);
    return hydrated[0] ?? null;
  }

  async upsertFormation(
    input: FormationUpsertRepoInput,
    actorUserId: string,
  ): Promise<Result<FormationRecord, AppError>> {
    try {
      await this.db().transaction(async (tx) => {
        const [existing] = await tx
          .select({ id: formations.id })
          .from(formations)
          .where(eq(formations.id, input.id))
          .limit(1);
        const isUpdate = Boolean(existing);
        const freeAreaFlags = resolveFreeAreaFlags(input);

        if (existing) {
          await tx
            .update(formations)
            .set({
              slug: input.slug,
              position: input.position,
              updatedAt: input.now,
              ...(freeAreaFlags ?? {}),
            })
            .where(eq(formations.id, input.id));
        } else {
          await tx.insert(formations).values({
            id: input.id,
            slug: input.slug,
            status: "DRAFT",
            position: input.position,
            ...(freeAreaFlags ?? { isFreeArea: false, freeAreaUntil: null }),
            createdAt: input.now,
            updatedAt: input.now,
          });
        }

        for (const tr of input.translations) {
          const [existingTr] = await tx
            .select({ id: formationTranslations.id })
            .from(formationTranslations)
            .where(
              and(
                eq(formationTranslations.formationId, input.id),
                eq(formationTranslations.locale, tr.locale),
              ),
            )
            .limit(1);
          if (existingTr) {
            await tx
              .update(formationTranslations)
              .set({ title: tr.title, summary: tr.summary, description: tr.description })
              .where(eq(formationTranslations.id, existingTr.id));
          } else {
            await tx.insert(formationTranslations).values({
              id: generateUuidV7(input.now.getTime()),
              formationId: input.id,
              locale: tr.locale,
              title: tr.title,
              summary: tr.summary,
              description: tr.description,
            });
          }
        }

        await writeAuditLog(tx, {
          actorUserId,
          action: isUpdate ? "FORMATION_UPDATED" : "FORMATION_CREATED",
          resourceType: "formation",
          resourceId: input.id,
          metadataSafe: { slug: input.slug },
          now: input.now,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.slugAlreadyExists"));
      }
      throw error;
    }

    const saved = await this.findFormationById(input.id);
    if (!saved) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    return ok(saved);
  }

  async deleteFormation(id: string, now: Date, actorUserId: string): Promise<boolean> {
    return this.db().transaction(async (tx) => {
      const [row] = await tx
        .update(formations)
        .set({ deletedAt: now, updatedAt: now })
        .where(and(eq(formations.id, id), isNull(formations.deletedAt)))
        .returning({ id: formations.id });
      if (!row) return false;
      await writeAuditLog(tx, {
        actorUserId,
        action: "FORMATION_DELETED",
        resourceType: "formation",
        resourceId: id,
        metadataSafe: {},
        now,
      });
      return true;
    });
  }

  async addFormationCourse(
    formationId: string,
    courseId: string,
    position: number | null,
    now: Date,
    actorUserId: string,
  ): Promise<Result<FormationRecord, AppError>> {
    const failure = await this.db().transaction(
      async (tx): Promise<AppError | null> => {
        const [formation] = await tx
          .select({ id: formations.id })
          .from(formations)
          .where(and(eq(formations.id, formationId), isNull(formations.deletedAt)))
          .limit(1);
        if (!formation) return createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");

        const [course] = await tx
          .select({ id: courses.id })
          .from(courses)
          .where(eq(courses.id, courseId))
          .limit(1);
        if (!course) return createAppError("NOT_FOUND", 404, "lms.errors.courseNotFound");

        let resolvedPosition = position;
        if (resolvedPosition === null) {
          const [maxRow] = await tx
            .select({ max: sql<number>`coalesce(max(${formationCourses.position}), 0)` })
            .from(formationCourses)
            .where(eq(formationCourses.formationId, formationId));
          resolvedPosition = Number(maxRow?.max ?? 0) + 1;
        }

        await tx
          .insert(formationCourses)
          .values({ formationId, courseId, position: resolvedPosition })
          .onConflictDoUpdate({
            target: [formationCourses.formationId, formationCourses.courseId],
            set: { position: resolvedPosition },
          });

        await writeAuditLog(tx, {
          actorUserId,
          action: "FORMATION_COURSE_ADDED",
          resourceType: "formation",
          resourceId: formationId,
          metadataSafe: { courseId, position: resolvedPosition },
          now,
        });
        return null;
      },
    );
    if (failure) return err(failure);

    const saved = await this.findFormationById(formationId);
    if (!saved) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    return ok(saved);
  }

  async removeFormationCourse(
    formationId: string,
    courseId: string,
    now: Date,
    actorUserId: string,
  ): Promise<Result<FormationRecord, AppError>> {
    const failure = await this.db().transaction(
      async (tx): Promise<AppError | null> => {
        const [formation] = await tx
          .select({ id: formations.id, status: formations.status })
          .from(formations)
          .where(and(eq(formations.id, formationId), isNull(formations.deletedAt)))
          .limit(1)
          .for("update");
        if (!formation) return createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");

        const [link] = await tx
          .select({ courseId: formationCourses.courseId })
          .from(formationCourses)
          .where(
            and(
              eq(formationCourses.formationId, formationId),
              eq(formationCourses.courseId, courseId),
            ),
          )
          .limit(1);
        if (!link) return createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");

        const [countRow] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(formationCourses)
          .where(eq(formationCourses.formationId, formationId));
        const remaining = Number(countRow?.count ?? 0) - 1;
        if (formation.status === "PUBLISHED" && remaining < MIN_FORMATION_COURSES) {
          return createAppError(
            "FORMATION_MIN_COURSES",
            422,
            "teaching.errors.formationMinCourses",
          );
        }

        await tx
          .delete(formationCourses)
          .where(
            and(
              eq(formationCourses.formationId, formationId),
              eq(formationCourses.courseId, courseId),
            ),
          );

        await writeAuditLog(tx, {
          actorUserId,
          action: "FORMATION_COURSE_REMOVED",
          resourceType: "formation",
          resourceId: formationId,
          metadataSafe: { courseId },
          now,
        });
        return null;
      },
    );
    if (failure) return err(failure);

    const saved = await this.findFormationById(formationId);
    if (!saved) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    return ok(saved);
  }

  async reorderFormationCourses(
    formationId: string,
    courseIds: readonly string[],
    now: Date,
    actorUserId: string,
  ): Promise<Result<FormationRecord, AppError>> {
    const failure = await this.db().transaction(
      async (tx): Promise<AppError | null> => {
        const [formation] = await tx
          .select({ id: formations.id })
          .from(formations)
          .where(and(eq(formations.id, formationId), isNull(formations.deletedAt)))
          .limit(1);
        if (!formation) return createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");

        const existing = await tx
          .select({ courseId: formationCourses.courseId })
          .from(formationCourses)
          .where(eq(formationCourses.formationId, formationId));
        const existingSet = new Set(existing.map((r) => r.courseId));
        const unique = [...new Set(courseIds)];
        const sameSet =
          unique.length === existingSet.size && unique.every((id) => existingSet.has(id));
        if (!sameSet) {
          return createAppError("VALIDATION_ERROR", 422, "auth.errors.validationFailed", {
            field: "courseIds",
          });
        }

        for (const [idx, courseId] of unique.entries()) {
          await tx
            .update(formationCourses)
            .set({ position: idx + 1 })
            .where(
              and(
                eq(formationCourses.formationId, formationId),
                eq(formationCourses.courseId, courseId),
              ),
            );
        }

        await writeAuditLog(tx, {
          actorUserId,
          action: "FORMATION_COURSES_REORDERED",
          resourceType: "formation",
          resourceId: formationId,
          metadataSafe: { courseCount: unique.length },
          now,
        });
        return null;
      },
    );
    if (failure) return err(failure);

    const saved = await this.findFormationById(formationId);
    if (!saved) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    return ok(saved);
  }

  async publishFormation(
    formationId: string,
    now: Date,
    actorUserId: string,
  ): Promise<Result<FormationRecord, AppError>> {
    const failure = await this.db().transaction(
      async (tx): Promise<AppError | null> => {
        const [formation] = await tx
          .select({ id: formations.id, status: formations.status })
          .from(formations)
          .where(and(eq(formations.id, formationId), isNull(formations.deletedAt)))
          .limit(1)
          .for("update");
        if (!formation) return createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");

        const [countRow] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(formationCourses)
          .where(eq(formationCourses.formationId, formationId));
        if (Number(countRow?.count ?? 0) < MIN_FORMATION_COURSES) {
          return createAppError(
            "FORMATION_MIN_COURSES",
            422,
            "teaching.errors.formationMinCourses",
          );
        }

        await tx
          .update(formations)
          .set({ status: "PUBLISHED", updatedAt: now })
          .where(eq(formations.id, formationId));

        await writeAuditLog(tx, {
          actorUserId,
          action: "FORMATION_PUBLISHED",
          resourceType: "formation",
          resourceId: formationId,
          metadataSafe: { previousStatus: formation.status },
          now,
        });
        return null;
      },
    );
    if (failure) return err(failure);

    const saved = await this.findFormationById(formationId);
    if (!saved) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    return ok(saved);
  }

  // ==========================================================================
  // Módulos
  // ==========================================================================

  private async hydrateModules(
    rows: readonly (typeof modules.$inferSelect)[],
  ): Promise<ModuleRecord[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);

    const [mlRows, miRows, cmRows] = await Promise.all([
      this.db()
        .select({
          moduleId: moduleLessons.moduleId,
          lessonId: moduleLessons.lessonId,
          position: moduleLessons.position,
        })
        .from(moduleLessons)
        .where(inArray(moduleLessons.moduleId, ids)),
      this.db()
        .select({
          moduleId: moduleItems.moduleId,
          lessonId: moduleItems.lessonId,
          position: moduleItems.position,
        })
        .from(moduleItems)
        .where(and(inArray(moduleItems.moduleId, ids), eq(moduleItems.itemType, "LESSON"))),
      this.db()
        .select({
          moduleId: courseModules.moduleId,
          courseId: courseModules.courseId,
          position: courseModules.position,
          title: productTranslations.title,
          locale: productTranslations.locale,
        })
        .from(courseModules)
        .innerJoin(courses, eq(courseModules.courseId, courses.id))
        .leftJoin(productTranslations, eq(productTranslations.productId, courses.productId))
        .where(inArray(courseModules.moduleId, ids))
        .orderBy(asc(courseModules.position), asc(courseModules.courseId)),
    ]);

    // União canônica (module_lessons) ∪ espelho legado (module_items LESSON), menor posição vence.
    const lessonPosByModule = new Map<string, Map<string, number>>();
    const addLessonLink = (moduleId: string, lessonId: string | null, position: number): void => {
      if (!lessonId) return;
      const byLesson = lessonPosByModule.get(moduleId) ?? new Map<string, number>();
      const current = byLesson.get(lessonId);
      if (current === undefined || position < current) byLesson.set(lessonId, position);
      lessonPosByModule.set(moduleId, byLesson);
    };
    for (const r of mlRows) addLessonLink(r.moduleId, r.lessonId, r.position);
    for (const r of miRows) addLessonLink(r.moduleId, r.lessonId, r.position);

    const allLessonIds = [
      ...new Set([...lessonPosByModule.values()].flatMap((m) => [...m.keys()])),
    ];
    const lessonTrRows =
      allLessonIds.length > 0
        ? await this.db()
            .select({
              lessonId: lessonTranslations.lessonId,
              locale: lessonTranslations.locale,
              title: lessonTranslations.title,
            })
            .from(lessonTranslations)
            .where(inArray(lessonTranslations.lessonId, allLessonIds))
        : [];
    const lessonTitleById = new Map<string, string>();
    for (const tr of lessonTrRows) {
      if (tr.locale === "pt" || !lessonTitleById.has(tr.lessonId)) {
        lessonTitleById.set(tr.lessonId, tr.title);
      }
    }

    const courseLinksByModule = new Map<string, Map<string, ModuleCourseLink>>();
    for (const link of cmRows) {
      const byCourse = courseLinksByModule.get(link.moduleId) ?? new Map<string, ModuleCourseLink>();
      const current = byCourse.get(link.courseId);
      if (!current) {
        byCourse.set(link.courseId, {
          courseId: link.courseId,
          position: link.position,
          title: link.title,
        });
      } else if (!current.title && link.title) {
        byCourse.set(link.courseId, { ...current, title: link.title });
      }
      courseLinksByModule.set(link.moduleId, byCourse);
    }

    return rows.map((row) => {
      const byLesson = lessonPosByModule.get(row.id) ?? new Map<string, number>();
      const lessonLinks: ModuleLessonLink[] = [...byLesson.entries()]
        .map(([lessonId, position]) => ({
          lessonId,
          position,
          title: lessonTitleById.get(lessonId) ?? null,
        }))
        .sort((a, b) => a.position - b.position || a.lessonId.localeCompare(b.lessonId));
      const courseLinks = [...(courseLinksByModule.get(row.id)?.values() ?? [])].sort(
        (a, b) => a.position - b.position || a.courseId.localeCompare(b.courseId),
      );
      return toModuleRecord(row, lessonLinks, courseLinks);
    });
  }

  async listModules(): Promise<readonly ModuleRecord[]> {
    const rows = await this.db()
      .select()
      .from(modules)
      .where(isNull(modules.deletedAt))
      .orderBy(asc(modules.position), asc(modules.createdAt), asc(modules.id));
    return this.hydrateModules(rows);
  }

  async findModuleById(id: string): Promise<ModuleRecord | null> {
    const rows = await this.db().select().from(modules).where(eq(modules.id, id)).limit(1);
    const hydrated = await this.hydrateModules(rows);
    return hydrated[0] ?? null;
  }

  async upsertModule(
    input: ModuleUpsertRepoInput,
    actorUserId: string,
  ): Promise<Result<ModuleRecord, AppError>> {
    try {
      await this.db().transaction(async (tx) => {
        const [existing] = await tx
          .select({ id: modules.id })
          .from(modules)
          .where(eq(modules.id, input.id))
          .limit(1);
        const isUpdate = Boolean(existing);
        const freeAreaFlags = resolveFreeAreaFlags(input);

        if (existing) {
          await tx
            .update(modules)
            .set({
              titlePt: input.titlePt,
              titleIt: input.titleIt,
              slug: input.slug,
              status: input.status,
              position: input.position,
              ...(freeAreaFlags ?? {}),
            })
            .where(eq(modules.id, input.id));
        } else {
          await tx.insert(modules).values({
            id: input.id,
            courseId: null,
            titlePt: input.titlePt,
            titleIt: input.titleIt,
            slug: input.slug,
            status: input.status,
            position: input.position,
            ...(freeAreaFlags ?? { isFreeArea: false, freeAreaUntil: null }),
            createdAt: input.now,
          });
        }

        await writeAuditLog(tx, {
          actorUserId,
          action: isUpdate ? "MODULE_UPDATED" : "MODULE_CREATED",
          resourceType: "module",
          resourceId: input.id,
          metadataSafe: { slug: input.slug, status: input.status },
          now: input.now,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.slugAlreadyExists"));
      }
      throw error;
    }

    const saved = await this.findModuleById(input.id);
    if (!saved) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    return ok(saved);
  }

  async deleteModule(id: string, now: Date, actorUserId: string): Promise<boolean> {
    return this.db().transaction(async (tx) => {
      const [row] = await tx
        .update(modules)
        .set({ deletedAt: now })
        .where(and(eq(modules.id, id), isNull(modules.deletedAt)))
        .returning({ id: modules.id });
      if (!row) return false;
      await writeAuditLog(tx, {
        actorUserId,
        action: "MODULE_DELETED",
        resourceType: "module",
        resourceId: id,
        metadataSafe: {},
        now,
      });
      return true;
    });
  }

  async linkLessonToModule(
    moduleId: string,
    lessonId: string,
    position: number | null,
    now: Date,
    actorUserId: string,
  ): Promise<Result<void, AppError>> {
    const failure = await this.db().transaction(
      async (tx): Promise<AppError | null> => {
        const [moduleRow] = await tx
          .select({ id: modules.id })
          .from(modules)
          .where(and(eq(modules.id, moduleId), isNull(modules.deletedAt)))
          .limit(1);
        if (!moduleRow) return createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");

        const [lessonRow] = await tx
          .select({ id: lessons.id })
          .from(lessons)
          .where(eq(lessons.id, lessonId))
          .limit(1);
        if (!lessonRow) return createAppError("NOT_FOUND", 404, "lms.errors.lessonNotFound");

        let resolvedPosition = position;
        if (resolvedPosition === null) {
          const [mlMax] = await tx
            .select({ max: sql<number>`coalesce(max(${moduleLessons.position}), 0)` })
            .from(moduleLessons)
            .where(eq(moduleLessons.moduleId, moduleId));
          const [miMax] = await tx
            .select({ max: sql<number>`coalesce(max(${moduleItems.position}), 0)` })
            .from(moduleItems)
            .where(
              and(eq(moduleItems.moduleId, moduleId), eq(moduleItems.itemType, "LESSON")),
            );
          resolvedPosition =
            Math.max(Number(mlMax?.max ?? 0), Number(miMax?.max ?? 0)) + 1;
        }

        await tx
          .insert(moduleLessons)
          .values({ moduleId, lessonId, position: resolvedPosition })
          .onConflictDoUpdate({
            target: [moduleLessons.moduleId, moduleLessons.lessonId],
            set: { position: resolvedPosition },
          });

        // Espelha em `module_items` (LESSON) para manter o workspace do curso e o construtor legado.
        const [existingItem] = await tx
          .select({ id: moduleItems.id })
          .from(moduleItems)
          .where(
            and(
              eq(moduleItems.moduleId, moduleId),
              eq(moduleItems.itemType, "LESSON"),
              eq(moduleItems.lessonId, lessonId),
            ),
          )
          .limit(1);
        if (existingItem) {
          await tx
            .update(moduleItems)
            .set({ position: resolvedPosition })
            .where(eq(moduleItems.id, existingItem.id));
        } else {
          await tx.insert(moduleItems).values({
            id: generateUuidV7(now.getTime()),
            moduleId,
            position: resolvedPosition,
            itemType: "LESSON",
            lessonId,
            createdAt: now,
          });
        }

        await writeAuditLog(tx, {
          actorUserId,
          action: "MODULE_LESSON_LINKED",
          resourceType: "module",
          resourceId: moduleId,
          metadataSafe: { lessonId, position: resolvedPosition },
          now,
        });
        return null;
      },
    );
    if (failure) return err(failure);
    return ok(undefined);
  }

  async unlinkLessonFromModule(
    moduleId: string,
    lessonId: string,
    now: Date,
    actorUserId: string,
  ): Promise<Result<void, AppError>> {
    const failure = await this.db().transaction(
      async (tx): Promise<AppError | null> => {
        const [moduleRow] = await tx
          .select({ id: modules.id })
          .from(modules)
          .where(and(eq(modules.id, moduleId), isNull(modules.deletedAt)))
          .limit(1);
        if (!moduleRow) return createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");

        await tx
          .delete(moduleLessons)
          .where(
            and(eq(moduleLessons.moduleId, moduleId), eq(moduleLessons.lessonId, lessonId)),
          );
        await tx
          .delete(moduleItems)
          .where(
            and(
              eq(moduleItems.moduleId, moduleId),
              eq(moduleItems.itemType, "LESSON"),
              eq(moduleItems.lessonId, lessonId),
            ),
          );

        await writeAuditLog(tx, {
          actorUserId,
          action: "MODULE_LESSON_UNLINKED",
          resourceType: "module",
          resourceId: moduleId,
          metadataSafe: { lessonId },
          now,
        });
        return null;
      },
    );
    if (failure) return err(failure);
    return ok(undefined);
  }

  async linkModuleToCourse(
    moduleId: string,
    courseId: string,
    position: number | null,
    now: Date,
    actorUserId: string,
  ): Promise<Result<void, AppError>> {
    const failure = await this.db().transaction(
      async (tx): Promise<AppError | null> => {
        const [moduleRow] = await tx
          .select({ id: modules.id })
          .from(modules)
          .where(and(eq(modules.id, moduleId), isNull(modules.deletedAt)))
          .limit(1);
        if (!moduleRow) return createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");

        const [courseRow] = await tx
          .select({ id: courses.id })
          .from(courses)
          .where(eq(courses.id, courseId))
          .limit(1);
        if (!courseRow) return createAppError("NOT_FOUND", 404, "lms.errors.courseNotFound");

        let resolvedPosition = position;
        if (resolvedPosition === null) {
          const [maxRow] = await tx
            .select({ max: sql<number>`coalesce(max(${courseModules.position}), 0)` })
            .from(courseModules)
            .where(eq(courseModules.courseId, courseId));
          resolvedPosition = Number(maxRow?.max ?? 0) + 1;
        }

        await tx
          .insert(courseModules)
          .values({ courseId, moduleId, position: resolvedPosition })
          .onConflictDoUpdate({
            target: [courseModules.courseId, courseModules.moduleId],
            set: { position: resolvedPosition },
          });

        await writeAuditLog(tx, {
          actorUserId,
          action: "MODULE_COURSE_LINKED",
          resourceType: "module",
          resourceId: moduleId,
          metadataSafe: { courseId, position: resolvedPosition },
          now,
        });
        return null;
      },
    );
    if (failure) return err(failure);
    return ok(undefined);
  }

  async unlinkModuleFromCourse(
    moduleId: string,
    courseId: string,
    now: Date,
    actorUserId: string,
  ): Promise<Result<void, AppError>> {
    const failure = await this.db().transaction(
      async (tx): Promise<AppError | null> => {
        const [moduleRow] = await tx
          .select({ id: modules.id })
          .from(modules)
          .where(and(eq(modules.id, moduleId), isNull(modules.deletedAt)))
          .limit(1);
        if (!moduleRow) return createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound");

        await tx
          .delete(courseModules)
          .where(and(eq(courseModules.courseId, courseId), eq(courseModules.moduleId, moduleId)));

        await writeAuditLog(tx, {
          actorUserId,
          action: "MODULE_COURSE_UNLINKED",
          resourceType: "module",
          resourceId: moduleId,
          metadataSafe: { courseId },
          now,
        });
        return null;
      },
    );
    if (failure) return err(failure);
    return ok(undefined);
  }

  // ==========================================================================
  // Content links
  // ==========================================================================

  async linkContent(
    input: ContentLinkRepoInput,
    actorUserId: string,
  ): Promise<Result<ContentLinkRecord, AppError>> {
    try {
      return await this.db().transaction(async (tx): Promise<Result<ContentLinkRecord, AppError>> => {
        const [inserted] = await tx
          .insert(contentLinks)
          .values({
            id: input.id,
            parentType: input.parentType,
            parentId: input.parentId,
            childType: input.childType,
            childId: input.childId,
            position: input.position,
            createdAt: input.now,
          })
          .returning();
        if (!inserted) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));

        await writeAuditLog(tx, {
          actorUserId,
          action: "CONTENT_LINK_CREATED",
          resourceType: "content_link",
          resourceId: input.id,
          metadataSafe: {
            parentType: input.parentType,
            parentId: input.parentId,
            childType: input.childType,
            childId: input.childId,
          },
          now: input.now,
        });

        return ok(
          Object.freeze({
            id: inserted.id,
            parentType: inserted.parentType,
            parentId: inserted.parentId,
            childType: inserted.childType,
            childId: inserted.childId,
            position: inserted.position,
            createdAt: inserted.createdAt,
          }),
        );
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return err(createAppError("VALIDATION_ERROR", 409, "teaching.errors.contentLinkExists"));
      }
      throw error;
    }
  }

  async unlinkContent(id: string, actorUserId: string): Promise<boolean> {
    return this.db().transaction(async (tx) => {
      const [removed] = await tx
        .delete(contentLinks)
        .where(eq(contentLinks.id, id))
        .returning({ id: contentLinks.id });
      if (!removed) return false;
      await writeAuditLog(tx, {
        actorUserId,
        action: "CONTENT_LINK_REMOVED",
        resourceType: "content_link",
        resourceId: id,
        metadataSafe: {},
      });
      return true;
    });
  }

  async listContentLinks(
    parentType: ContentLinkParentType,
    parentId: string,
  ): Promise<readonly ContentLinkRecord[]> {
    const rows = await this.db()
      .select()
      .from(contentLinks)
      .where(and(eq(contentLinks.parentType, parentType), eq(contentLinks.parentId, parentId)))
      .orderBy(asc(contentLinks.position), asc(contentLinks.createdAt), asc(contentLinks.id));
    return rows.map((row) =>
      Object.freeze({
        id: row.id,
        parentType: row.parentType,
        parentId: row.parentId,
        childType: row.childType,
        childId: row.childId,
        position: row.position,
        createdAt: row.createdAt,
      }),
    );
  }

  // ==========================================================================
  // Pré-requisitos
  // ==========================================================================

  async listPrerequisites(
    entityType: TeachingEntityType,
    entityId: string,
  ): Promise<readonly PrerequisiteRecord[]> {
    const rows = await this.db()
      .select()
      .from(prerequisites)
      .where(and(eq(prerequisites.entityType, entityType), eq(prerequisites.entityId, entityId)))
      .orderBy(asc(prerequisites.prerequisiteType), asc(prerequisites.prerequisiteId));
    return rows.map(toPrerequisiteRecord);
  }

  async findPrerequisiteById(id: string): Promise<PrerequisiteRecord | null> {
    const rows = await this.db()
      .select()
      .from(prerequisites)
      .where(eq(prerequisites.id, id))
      .limit(1);
    const row = rows[0];
    return row ? toPrerequisiteRecord(row) : null;
  }

  async addPrerequisite(
    input: PrerequisiteRepoInput,
    actorUserId: string,
  ): Promise<Result<PrerequisiteRecord, AppError>> {
    try {
      return await this.db().transaction(async (tx): Promise<Result<PrerequisiteRecord, AppError>> => {
        const [inserted] = await tx
          .insert(prerequisites)
          .values({
            id: input.id,
            entityType: input.entityType,
            entityId: input.entityId,
            prerequisiteType: input.prerequisiteType,
            prerequisiteId: input.prerequisiteId,
            blocksAccess: input.blocksAccess,
          })
          .returning();
        if (!inserted) return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));

        await writeAuditLog(tx, {
          actorUserId,
          action: "PREREQUISITE_ADDED",
          resourceType: "prerequisite",
          resourceId: input.id,
          metadataSafe: {
            entityType: input.entityType,
            entityId: input.entityId,
            prerequisiteType: input.prerequisiteType,
            prerequisiteId: input.prerequisiteId,
            blocksAccess: input.blocksAccess,
          },
        });

        return ok(toPrerequisiteRecord(inserted));
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return err(createAppError("VALIDATION_ERROR", 409, "teaching.errors.prerequisiteExists"));
      }
      if (isCheckViolation(error)) {
        return err(createAppError("VALIDATION_ERROR", 422, "teaching.errors.prerequisiteSelf"));
      }
      throw error;
    }
  }

  async removePrerequisite(id: string, actorUserId: string): Promise<boolean> {
    return this.db().transaction(async (tx) => {
      const [removed] = await tx
        .delete(prerequisites)
        .where(eq(prerequisites.id, id))
        .returning({ id: prerequisites.id });
      if (!removed) return false;
      await writeAuditLog(tx, {
        actorUserId,
        action: "PREREQUISITE_REMOVED",
        resourceType: "prerequisite",
        resourceId: id,
        metadataSafe: {},
      });
      return true;
    });
  }

  async listAllPrerequisiteEdges(): Promise<readonly PrerequisiteEdge[]> {
    const rows = await this.db()
      .select({
        entityType: prerequisites.entityType,
        entityId: prerequisites.entityId,
        prerequisiteType: prerequisites.prerequisiteType,
        prerequisiteId: prerequisites.prerequisiteId,
      })
      .from(prerequisites);
    return rows;
  }

  async entityExists(entityType: TeachingEntityType, entityId: string): Promise<boolean> {
    const db = this.db();
    let rows: readonly { id: string }[];
    switch (entityType) {
      case "SUPPORT_MATERIAL":
        rows = await db
          .select({ id: supportMaterials.id })
          .from(supportMaterials)
          .where(and(eq(supportMaterials.id, entityId), isNull(supportMaterials.deletedAt)))
          .limit(1);
        break;
      case "LESSON":
        rows = await db
          .select({ id: lessons.id })
          .from(lessons)
          .where(eq(lessons.id, entityId))
          .limit(1);
        break;
      case "QUESTION":
        rows = await db
          .select({ id: questionBankItems.id })
          .from(questionBankItems)
          .where(and(eq(questionBankItems.id, entityId), isNull(questionBankItems.deletedAt)))
          .limit(1);
        break;
      case "ASSESSMENT":
        rows = await db
          .select({ id: assessments.id })
          .from(assessments)
          .where(and(eq(assessments.id, entityId), isNull(assessments.deletedAt)))
          .limit(1);
        break;
      case "MODULE":
        rows = await db
          .select({ id: modules.id })
          .from(modules)
          .where(and(eq(modules.id, entityId), isNull(modules.deletedAt)))
          .limit(1);
        break;
      case "COURSE":
        rows = await db
          .select({ id: courses.id })
          .from(courses)
          .where(eq(courses.id, entityId))
          .limit(1);
        break;
      case "FORMATION":
        rows = await db
          .select({ id: formations.id })
          .from(formations)
          .where(and(eq(formations.id, entityId), isNull(formations.deletedAt)))
          .limit(1);
        break;
    }
    return rows.length > 0;
  }

  // ==========================================================================
  // Gate de acesso do aluno (PrerequisiteGatePort)
  // ==========================================================================

  private async lessonsForModules(moduleIds: readonly string[]): Promise<readonly string[]> {
    if (moduleIds.length === 0) return [];
    const [mlRows, miRows] = await Promise.all([
      this.db()
        .select({ lessonId: moduleLessons.lessonId })
        .from(moduleLessons)
        .where(inArray(moduleLessons.moduleId, [...moduleIds])),
      this.db()
        .select({ lessonId: moduleItems.lessonId })
        .from(moduleItems)
        .where(
          and(
            inArray(moduleItems.moduleId, [...moduleIds]),
            eq(moduleItems.itemType, "LESSON"),
          ),
        ),
    ]);
    return [
      ...new Set([
        ...mlRows.map((r) => r.lessonId),
        ...miRows.map((r) => r.lessonId).filter((x): x is string => Boolean(x)),
      ]),
    ];
  }

  private async moduleIdsForCourses(courseIds: readonly string[]): Promise<readonly string[]> {
    if (courseIds.length === 0) return [];
    const [cmRows, legacyRows] = await Promise.all([
      this.db()
        .select({ moduleId: courseModules.moduleId })
        .from(courseModules)
        .where(inArray(courseModules.courseId, [...courseIds])),
      this.db()
        .select({ moduleId: modules.id })
        .from(modules)
        .where(and(inArray(modules.courseId, [...courseIds]), isNull(modules.deletedAt))),
    ]);
    return [...new Set([...cmRows.map((r) => r.moduleId), ...legacyRows.map((r) => r.moduleId)])];
  }

  private async lessonsForCourses(courseIds: readonly string[]): Promise<readonly string[]> {
    const moduleIds = await this.moduleIdsForCourses(courseIds);
    return this.lessonsForModules(moduleIds);
  }

  private async lessonsForFormations(formationIds: readonly string[]): Promise<readonly string[]> {
    if (formationIds.length === 0) return [];
    const rows = await this.db()
      .select({ courseId: formationCourses.courseId })
      .from(formationCourses)
      .where(inArray(formationCourses.formationId, [...formationIds]));
    return this.lessonsForCourses([...new Set(rows.map((r) => r.courseId))]);
  }

  async findUnmetBlockingPrerequisites(input: {
    readonly userId: string;
    readonly entityType: TeachingEntityType;
    readonly entityId: string;
  }): Promise<readonly PrerequisiteRecord[]> {
    const rows = await this.db()
      .select()
      .from(prerequisites)
      .where(
        and(
          eq(prerequisites.entityType, input.entityType),
          eq(prerequisites.entityId, input.entityId),
          eq(prerequisites.blocksAccess, true),
        ),
      );
    if (rows.length === 0) return [];

    const lessonIds = rows
      .filter((r) => r.prerequisiteType === "LESSON")
      .map((r) => r.prerequisiteId);
    const assessmentIds = rows
      .filter((r) => r.prerequisiteType === "ASSESSMENT")
      .map((r) => r.prerequisiteId);
    const moduleIds = rows
      .filter((r) => r.prerequisiteType === "MODULE")
      .map((r) => r.prerequisiteId);
    const courseIds = rows
      .filter((r) => r.prerequisiteType === "COURSE")
      .map((r) => r.prerequisiteId);
    const formationIds = rows
      .filter((r) => r.prerequisiteType === "FORMATION")
      .map((r) => r.prerequisiteId);

    // Conjuntos de aulas exigidas por pré-requisitos compostos (módulo/curso/formação).
    const [moduleLessonsIds, courseLessonIds, formationLessonIds] = await Promise.all([
      this.lessonsForModules(moduleIds),
      this.lessonsForCourses(courseIds),
      this.lessonsForFormations(formationIds),
    ]);

    const requiredLessonIds = [
      ...new Set([...lessonIds, ...moduleLessonsIds, ...courseLessonIds, ...formationLessonIds]),
    ];

    const [completedRows, passedRows] = await Promise.all([
      requiredLessonIds.length > 0
        ? this.db()
            .select({ lessonId: lessonProgress.lessonId })
            .from(lessonProgress)
            .where(
              and(
                eq(lessonProgress.userId, input.userId),
                inArray(lessonProgress.lessonId, requiredLessonIds),
                isNotNull(lessonProgress.completedAt),
              ),
            )
        : Promise.resolve([] as { lessonId: string }[]),
      assessmentIds.length > 0
        ? this.db()
            .select({ assessmentId: assessmentAttempts.assessmentId })
            .from(assessmentAttempts)
            .where(
              and(
                eq(assessmentAttempts.userId, input.userId),
                inArray(assessmentAttempts.assessmentId, assessmentIds),
                eq(assessmentAttempts.passed, true),
              ),
            )
        : Promise.resolve([] as { assessmentId: string }[]),
    ]);

    const completedLessonSet = new Set(completedRows.map((r) => r.lessonId));
    const passedAssessmentSet = new Set(passedRows.map((r) => r.assessmentId));

    const lessonsByModule = new Map<string, readonly string[]>();
    for (const moduleId of moduleIds) {
      lessonsByModule.set(
        moduleId,
        await this.lessonsForModules([moduleId]),
      );
    }
    const lessonsByCourse = new Map<string, readonly string[]>();
    for (const courseId of courseIds) {
      lessonsByCourse.set(courseId, await this.lessonsForCourses([courseId]));
    }
    const lessonsByFormation = new Map<string, readonly string[]>();
    for (const formationId of formationIds) {
      lessonsByFormation.set(formationId, await this.lessonsForFormations([formationId]));
    }

    const allCompleted = (ids: readonly string[]): boolean =>
      ids.length === 0 || ids.every((id) => completedLessonSet.has(id));

    const unmet: PrerequisiteRecord[] = [];
    for (const row of rows) {
      let satisfied: boolean;
      switch (row.prerequisiteType) {
        case "LESSON":
          satisfied = completedLessonSet.has(row.prerequisiteId);
          break;
        case "ASSESSMENT":
          satisfied = passedAssessmentSet.has(row.prerequisiteId);
          break;
        case "MODULE":
          satisfied = allCompleted(lessonsByModule.get(row.prerequisiteId) ?? []);
          break;
        case "COURSE":
          satisfied = allCompleted(lessonsByCourse.get(row.prerequisiteId) ?? []);
          break;
        case "FORMATION":
          satisfied = allCompleted(lessonsByFormation.get(row.prerequisiteId) ?? []);
          break;
        // Sem rastreamento de conclusão por aluno nesta fase (DT-06): material/pergunta são advisory.
        case "SUPPORT_MATERIAL":
        case "QUESTION":
          satisfied = true;
          break;
      }
      if (!satisfied) unmet.push(toPrerequisiteRecord(row));
    }
    return unmet;
  }
}
