import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { selectTranslationWithFallback } from "@/domain/content/locale-fallback";
import { maskCpf } from "@/domain/billing/cpf-cnpj";
import type { SupportedLocale } from "@/domain/identity/types";
import type {
  AssignmentSubmissionStatus,
  AssignmentSubmissionView,
  CertificateRecord,
  CourseWorkspaceView,
  EnrolledCourseCardView,
  LessonCommentView,
  LessonDetailView,
  ModuleView,
  PublicCertificateVerification,
  StudentDashboardView,
} from "@/domain/lms/types";
import type {
  AssignmentAccessRecord,
  AttachmentAccessRecord,
  LessonOwnershipRecord,
  LmsRepositoryPort,
  QuizGradingData,
} from "@/domain/ports/lms.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { getDb } from "@/infrastructure/db/client";
import {
  assignments,
  assignmentSubmissions,
  auditLogs,
  certificates,
  courses,
  entitlements,
  lessonAttachments,
  lessonComments,
  lessonCreditLedger,
  lessonProgress,
  lessons,
  lessonTranslations,
  modules,
  products,
  productTranslations,
  quizAttempts,
  quizQuestions,
  quizzes,
  users,
} from "@/infrastructure/db/schema";

function mapCertificate(row: typeof certificates.$inferSelect): CertificateRecord {
  return Object.freeze({
    id: row.id,
    verificationCode: row.verificationCode,
    userId: row.userId,
    courseId: row.courseId,
    studentNameSnapshot: row.studentNameSnapshot,
    studentCpfSnapshot: row.studentCpfSnapshot,
    courseTitleSnapshot: row.courseTitleSnapshot,
    workloadHours: row.workloadHours,
    issuedAt: row.issuedAt,
    revokedAt: row.revokedAt,
  });
}

/**
 * Adaptador Drizzle/PostgreSQL para o módulo `lms`.
 * Toda autorização de curso/anexo/quiz/tarefa consulta diretamente `entitlements` ativos no banco.
 */
export class PgLmsRepository implements LmsRepositoryPort {
  constructor(private readonly databaseUrl: string) {}

  private db() {
    return getDb(this.databaseUrl).db;
  }

  async hasActiveProductEntitlement(
    userId: string,
    productId: string,
    now: Date,
  ): Promise<boolean> {
    const rows = await this.db()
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

  async getStudentDashboard(
    userId: string,
    locale: SupportedLocale,
    now: Date,
  ): Promise<StudentDashboardView> {
    const [activeEntitlements, userCertificates, creditRows] = await Promise.all([
      this.db()
        .select({
          productId: entitlements.productId,
        })
        .from(entitlements)
        .where(
          and(
            eq(entitlements.userId, userId),
            eq(entitlements.status, "ACTIVE"),
            or(isNull(entitlements.expiresAt), gt(entitlements.expiresAt, now)),
          ),
        ),
      this.db()
        .select()
        .from(certificates)
        .where(and(eq(certificates.userId, userId), isNull(certificates.revokedAt)))
        .orderBy(desc(certificates.issuedAt)),
      this.db()
        .select({
          balance: sql<number>`COALESCE(SUM(${lessonCreditLedger.delta}), 0)::int`,
        })
        .from(lessonCreditLedger)
        .where(eq(lessonCreditLedger.userId, userId)),
    ]);

    const productIds = [...new Set(activeEntitlements.map((e) => e.productId))];
    const mappedCerts = userCertificates.map(mapCertificate);
    const certByCourse = new Map(mappedCerts.map((c) => [c.courseId, c]));
    const availableLessonCredits = Math.max(0, Number(creditRows[0]?.balance ?? 0));

    if (productIds.length === 0) {
      return Object.freeze({
        enrolledCourses: Object.freeze([]),
        certificates: Object.freeze(mappedCerts),
        availableLessonCredits,
      });
    }

    const courseRows = await this.db()
      .select({
        course: courses,
        product: products,
      })
      .from(courses)
      .innerJoin(products, eq(courses.productId, products.id))
      .where(inArray(courses.productId, productIds))
      .orderBy(asc(products.position));

    if (courseRows.length === 0) {
      return Object.freeze({
        enrolledCourses: Object.freeze([]),
        certificates: Object.freeze(mappedCerts),
        availableLessonCredits,
      });
    }

    const courseIds = courseRows.map((r) => r.course.id);
    const [prodTranslations, modRows] = await Promise.all([
      this.db()
        .select()
        .from(productTranslations)
        .where(inArray(productTranslations.productId, productIds)),
      this.db()
        .select()
        .from(modules)
        .where(inArray(modules.courseId, courseIds))
        .orderBy(asc(modules.position)),
    ]);

    const moduleIds = modRows.map((m) => m.id);
    const lessonRows =
      moduleIds.length > 0
        ? await this.db()
            .select()
            .from(lessons)
            .where(inArray(lessons.moduleId, moduleIds))
            .orderBy(asc(lessons.position))
        : [];

    const lessonIds = lessonRows.map((l) => l.id);
    const progressRows =
      lessonIds.length > 0
        ? await this.db()
            .select()
            .from(lessonProgress)
            .where(
              and(
                eq(lessonProgress.userId, userId),
                inArray(lessonProgress.lessonId, lessonIds),
              ),
            )
        : [];

    const completedSet = new Set(
      progressRows.filter((p) => p.completedAt !== null).map((p) => p.lessonId),
    );

    const trByProd = new Map<string, (typeof prodTranslations)[number][]>();
    for (const tr of prodTranslations) {
      const list = trByProd.get(tr.productId) ?? [];
      list.push(tr);
      trByProd.set(tr.productId, list);
    }

    const modulesByCourse = new Map<string, (typeof modRows)[number][]>();
    for (const m of modRows) {
      const list = modulesByCourse.get(m.courseId) ?? [];
      list.push(m);
      modulesByCourse.set(m.courseId, list);
    }

    const lessonsByModule = new Map<string, (typeof lessonRows)[number][]>();
    for (const l of lessonRows) {
      const list = lessonsByModule.get(l.moduleId) ?? [];
      list.push(l);
      lessonsByModule.set(l.moduleId, list);
    }

    const enrolledCourses: EnrolledCourseCardView[] = courseRows.map(({ course, product }) => {
      const selected = selectTranslationWithFallback(trByProd.get(product.id) ?? [], locale);
      const courseModules = modulesByCourse.get(course.id) ?? [];
      const orderedLessons = courseModules.flatMap((m) => lessonsByModule.get(m.id) ?? []);
      const totalLessons = orderedLessons.length;
      const completedLessons = orderedLessons.filter((l) => completedSet.has(l.id)).length;
      const progressPct =
        totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;
      const nextLesson =
        orderedLessons.find((l) => !completedSet.has(l.id)) ?? orderedLessons[0] ?? null;

      return Object.freeze({
        courseId: course.id,
        productId: product.id,
        productSlug: selected?.translation.slug ?? "",
        discipline: product.discipline,
        title: selected?.translation.title ?? "Curso",
        subtitle: selected?.translation.subtitle ?? "",
        coverImagePath: product.coverImagePath,
        workloadHours: course.workloadHours,
        totalLessons,
        completedLessons,
        progressPct,
        nextLessonId: nextLesson?.id ?? null,
        certificate: certByCourse.get(course.id) ?? null,
      });
    });

    return Object.freeze({
      enrolledCourses: Object.freeze(enrolledCourses),
      certificates: Object.freeze(mappedCerts),
      availableLessonCredits,
    });
  }

  async findCourseProductId(courseId: string): Promise<string | null> {
    const rows = await this.db()
      .select({ productId: courses.productId })
      .from(courses)
      .where(eq(courses.id, courseId))
      .limit(1);
    return rows[0]?.productId ?? null;
  }

  async getCourseWorkspace(input: {
    readonly courseId: string;
    readonly userId: string;
    readonly requestedLessonId?: string;
    readonly locale: SupportedLocale;
  }): Promise<CourseWorkspaceView | null> {
    const courseRows = await this.db()
      .select({ course: courses, product: products })
      .from(courses)
      .innerJoin(products, eq(courses.productId, products.id))
      .where(eq(courses.id, input.courseId))
      .limit(1);

    const head = courseRows[0];
    if (!head) return null;

    const [prodTranslations, modRows, certRows] = await Promise.all([
      this.db()
        .select()
        .from(productTranslations)
        .where(eq(productTranslations.productId, head.product.id)),
      this.db()
        .select()
        .from(modules)
        .where(eq(modules.courseId, head.course.id))
        .orderBy(asc(modules.position)),
      this.db()
        .select()
        .from(certificates)
        .where(
          and(
            eq(certificates.userId, input.userId),
            eq(certificates.courseId, head.course.id),
            isNull(certificates.revokedAt),
          ),
        )
        .limit(1),
    ]);

    const selectedCourseTr = selectTranslationWithFallback(prodTranslations, input.locale);
    const moduleIds = modRows.map((m) => m.id);
    const lessonRows =
      moduleIds.length > 0
        ? await this.db()
            .select()
            .from(lessons)
            .where(inArray(lessons.moduleId, moduleIds))
            .orderBy(asc(lessons.position))
        : [];

    const lessonIds = lessonRows.map((l) => l.id);
    const [allLessonTrs, progressRows] =
      lessonIds.length > 0
        ? await Promise.all([
            this.db()
              .select()
              .from(lessonTranslations)
              .where(inArray(lessonTranslations.lessonId, lessonIds)),
            this.db()
              .select()
              .from(lessonProgress)
              .where(
                and(
                  eq(lessonProgress.userId, input.userId),
                  inArray(lessonProgress.lessonId, lessonIds),
                ),
              ),
          ])
        : [[], []];

    const completedSet = new Set(
      progressRows.filter((p) => p.completedAt !== null).map((p) => p.lessonId),
    );
    const trByLesson = new Map<string, (typeof allLessonTrs)[number][]>();
    for (const tr of allLessonTrs) {
      const list = trByLesson.get(tr.lessonId) ?? [];
      list.push(tr);
      trByLesson.set(tr.lessonId, list);
    }

    const lessonsByModule = new Map<string, (typeof lessonRows)[number][]>();
    for (const l of lessonRows) {
      const list = lessonsByModule.get(l.moduleId) ?? [];
      list.push(l);
      lessonsByModule.set(l.moduleId, list);
    }

    const mappedModules: ModuleView[] = modRows.map((m) => {
      const mLessons = (lessonsByModule.get(m.id) ?? []).map((l) => {
        const selected = selectTranslationWithFallback(trByLesson.get(l.id) ?? [], input.locale);
        return Object.freeze({
          id: l.id,
          moduleId: l.moduleId,
          position: l.position,
          title: selected?.translation.title ?? `Aula ${l.position}`,
          durationSeconds: l.durationSeconds,
          isFreePreview: l.isFreePreview,
          completed: completedSet.has(l.id),
        });
      });

      return Object.freeze({
        id: m.id,
        position: m.position,
        title: input.locale === "it" ? m.titleIt : m.titlePt,
        lessons: Object.freeze(mLessons),
      });
    });

    const orderedLessonRows = modRows.flatMap((m) => lessonsByModule.get(m.id) ?? []);
    const totalLessons = orderedLessonRows.length;
    const completedLessons = orderedLessonRows.filter((l) => completedSet.has(l.id)).length;
    const progressPct = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

    const activeRow =
      (input.requestedLessonId
        ? orderedLessonRows.find((l) => l.id === input.requestedLessonId)
        : undefined) ??
      orderedLessonRows.find((l) => !completedSet.has(l.id)) ??
      orderedLessonRows[0] ??
      null;

    let activeLesson: LessonDetailView | null = null;
    if (activeRow) {
      const selectedLessonTr = selectTranslationWithFallback(
        trByLesson.get(activeRow.id) ?? [],
        input.locale,
      );

      const [attRows, quizRows, assignRows, commentRows] = await Promise.all([
        this.db()
          .select()
          .from(lessonAttachments)
          .where(eq(lessonAttachments.lessonId, activeRow.id))
          .orderBy(asc(lessonAttachments.createdAt)),
        this.db().select().from(quizzes).where(eq(quizzes.lessonId, activeRow.id)).limit(1),
        this.db().select().from(assignments).where(eq(assignments.lessonId, activeRow.id)).limit(1),
        this.db()
          .select({
            comment: lessonComments,
            authorName: users.name,
            authorRole: users.role,
          })
          .from(lessonComments)
          .innerJoin(users, eq(lessonComments.userId, users.id))
          .where(
            and(
              eq(lessonComments.lessonId, activeRow.id),
              eq(lessonComments.status, "VISIBLE"),
            ),
          )
          .orderBy(asc(lessonComments.createdAt)),
      ]);

      const quizRow = quizRows[0] ?? null;
      let quizView = null;
      if (quizRow) {
        const [qRows, attemptRows] = await Promise.all([
          this.db()
            .select()
            .from(quizQuestions)
            .where(eq(quizQuestions.quizId, quizRow.id))
            .orderBy(asc(quizQuestions.position)),
          this.db()
            .select()
            .from(quizAttempts)
            .where(
              and(eq(quizAttempts.quizId, quizRow.id), eq(quizAttempts.userId, input.userId)),
            )
            .orderBy(desc(quizAttempts.submittedAt))
            .limit(1),
        ]);

        const latest = attemptRows[0] ?? null;
        quizView = Object.freeze({
          id: quizRow.id,
          title: input.locale === "it" ? quizRow.titleIt : quizRow.titlePt,
          passingScorePct: quizRow.passingScorePct,
          questions: Object.freeze(
            qRows.map((q) =>
              Object.freeze({
                id: q.id,
                position: q.position,
                questionType: q.questionType,
                prompt: input.locale === "it" ? q.promptIt : q.promptPt,
                options: Object.freeze(
                  q.optionsJson.map((opt) =>
                    Object.freeze({
                      key: opt.key,
                      label: input.locale === "it" ? opt.labelIt : opt.labelPt,
                    }),
                  ),
                ),
              }),
            ),
          ),
          latestAttempt: latest
            ? Object.freeze({
                id: latest.id,
                scorePct: latest.scorePct,
                passed: latest.passed,
                submittedAt: latest.submittedAt,
              })
            : null,
        });
      }

      const assignRow = assignRows[0] ?? null;
      let assignmentView = null;
      if (assignRow) {
        const subRows = await this.db()
          .select()
          .from(assignmentSubmissions)
          .where(
            and(
              eq(assignmentSubmissions.assignmentId, assignRow.id),
              eq(assignmentSubmissions.userId, input.userId),
            ),
          )
          .orderBy(desc(assignmentSubmissions.submittedAt))
          .limit(1);

        const latestSub = subRows[0] ?? null;
        assignmentView = Object.freeze({
          id: assignRow.id,
          title: input.locale === "it" ? assignRow.titleIt : assignRow.titlePt,
          instructions:
            input.locale === "it" ? assignRow.instructionsIt : assignRow.instructionsPt,
          allowPdfUpload: assignRow.allowPdfUpload,
          allowAudioUpload: assignRow.allowAudioUpload,
          latestSubmission: latestSub
            ? Object.freeze({
                id: latestSub.id,
                submissionText: latestSub.submissionText,
                attachmentFileName: latestSub.attachmentFileName,
                attachmentMimeType: latestSub.attachmentMimeType,
                status: latestSub.status,
                teacherFeedbackText: latestSub.teacherFeedbackText,
                grade: latestSub.grade,
                submittedAt: latestSub.submittedAt,
                gradedAt: latestSub.gradedAt,
              })
            : null,
        });
      }

      activeLesson = Object.freeze({
        id: activeRow.id,
        moduleId: activeRow.moduleId,
        position: activeRow.position,
        title: selectedLessonTr?.translation.title ?? `Aula ${activeRow.position}`,
        summary: selectedLessonTr?.translation.summary ?? "",
        contentNotes: selectedLessonTr?.translation.contentNotes ?? "",
        durationSeconds: activeRow.durationSeconds,
        isFreePreview: activeRow.isFreePreview,
        completed: completedSet.has(activeRow.id),
        videoProvider: activeRow.videoProvider,
        videoExternalId: activeRow.videoExternalId,
        attachments: Object.freeze(
          attRows.map((a) =>
            Object.freeze({
              id: a.id,
              lessonId: a.lessonId,
              title: input.locale === "it" ? a.titleIt : a.titlePt,
              fileName: a.fileName,
              mimeType: a.mimeType,
              fileSizeBytes: a.fileSizeBytes,
              applyWatermark: a.applyWatermark,
            }),
          ),
        ),
        quiz: quizView,
        assignment: assignmentView,
        comments: Object.freeze(
          commentRows.map(({ comment, authorName, authorRole }) =>
            Object.freeze({
              id: comment.id,
              parentCommentId: comment.parentCommentId,
              authorName,
              authorRole,
              body: comment.body,
              answeredByTeacherAt: comment.answeredByTeacherAt,
              createdAt: comment.createdAt,
            }),
          ),
        ),
      });
    }

    return Object.freeze({
      courseId: head.course.id,
      productId: head.product.id,
      discipline: head.product.discipline,
      title: selectedCourseTr?.translation.title ?? "Curso",
      workloadHours: head.course.workloadHours,
      certificateEnabled: head.course.certificateEnabled,
      totalLessons,
      completedLessons,
      progressPct,
      certificate: certRows[0] ? mapCertificate(certRows[0]) : null,
      modules: Object.freeze(mappedModules),
      activeLesson,
      resolvedLocale: input.locale,
    });
  }

  async findLessonOwnership(lessonId: string): Promise<LessonOwnershipRecord | null> {
    const rows = await this.db()
      .select({
        lessonId: lessons.id,
        isFreePreview: lessons.isFreePreview,
        courseId: courses.id,
        productId: courses.productId,
      })
      .from(lessons)
      .innerJoin(modules, eq(lessons.moduleId, modules.id))
      .innerJoin(courses, eq(modules.courseId, courses.id))
      .where(eq(lessons.id, lessonId))
      .limit(1);

    return rows[0] ? Object.freeze(rows[0]) : null;
  }

  async upsertLessonProgress(input: {
    readonly id: string;
    readonly userId: string;
    readonly lessonId: string;
    readonly completed: boolean;
    readonly lastPositionSeconds: number;
    readonly now: Date;
  }): Promise<{ readonly completedLessons: number; readonly totalLessons: number }> {
    await this.db()
      .insert(lessonProgress)
      .values({
        id: input.id,
        userId: input.userId,
        lessonId: input.lessonId,
        completedAt: input.completed ? input.now : null,
        lastPositionSeconds: Math.max(0, input.lastPositionSeconds),
        updatedAt: input.now,
      })
      .onConflictDoUpdate({
        target: [lessonProgress.userId, lessonProgress.lessonId],
        set: {
          completedAt: input.completed ? input.now : null,
          lastPositionSeconds: Math.max(0, input.lastPositionSeconds),
          updatedAt: input.now,
        },
      });

    const ownership = await this.findLessonOwnership(input.lessonId);
    if (!ownership) {
      return { completedLessons: 0, totalLessons: 0 };
    }

    const allCourseLessons = await this.db()
      .select({ id: lessons.id })
      .from(lessons)
      .innerJoin(modules, eq(lessons.moduleId, modules.id))
      .where(eq(modules.courseId, ownership.courseId));

    const ids = allCourseLessons.map((l) => l.id);
    if (ids.length === 0) {
      return { completedLessons: 0, totalLessons: 0 };
    }

    const doneRows = await this.db()
      .select({ id: lessonProgress.id })
      .from(lessonProgress)
      .where(
        and(
          eq(lessonProgress.userId, input.userId),
          inArray(lessonProgress.lessonId, ids),
          sql`${lessonProgress.completedAt} IS NOT NULL`,
        ),
      );

    return {
      completedLessons: doneRows.length,
      totalLessons: ids.length,
    };
  }

  async findAttachmentForAccess(
    attachmentId: string,
    locale: SupportedLocale,
  ): Promise<AttachmentAccessRecord | null> {
    const rows = await this.db()
      .select({
        att: lessonAttachments,
        courseId: courses.id,
        productId: courses.productId,
      })
      .from(lessonAttachments)
      .innerJoin(lessons, eq(lessonAttachments.lessonId, lessons.id))
      .innerJoin(modules, eq(lessons.moduleId, modules.id))
      .innerJoin(courses, eq(modules.courseId, courses.id))
      .where(eq(lessonAttachments.id, attachmentId))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return Object.freeze({
      id: row.att.id,
      lessonId: row.att.lessonId,
      courseId: row.courseId,
      productId: row.productId,
      title: locale === "it" ? row.att.titleIt : row.att.titlePt,
      r2ObjectKey: row.att.r2ObjectKey,
      fileName: row.att.fileName,
      mimeType: row.att.mimeType,
      fileSizeBytes: row.att.fileSizeBytes,
      applyWatermark: row.att.applyWatermark,
    });
  }

  async findQuizForGrading(
    quizId: string,
    locale: SupportedLocale,
  ): Promise<QuizGradingData | null> {
    const rows = await this.db()
      .select({
        quiz: quizzes,
        courseId: courses.id,
        productId: courses.productId,
      })
      .from(quizzes)
      .innerJoin(lessons, eq(quizzes.lessonId, lessons.id))
      .innerJoin(modules, eq(lessons.moduleId, modules.id))
      .innerJoin(courses, eq(modules.courseId, courses.id))
      .where(eq(quizzes.id, quizId))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    const qRows = await this.db()
      .select()
      .from(quizQuestions)
      .where(eq(quizQuestions.quizId, row.quiz.id))
      .orderBy(asc(quizQuestions.position));

    return Object.freeze({
      quizId: row.quiz.id,
      lessonId: row.quiz.lessonId,
      courseId: row.courseId,
      productId: row.productId,
      passingScorePct: row.quiz.passingScorePct,
      questions: Object.freeze(
        qRows.map((q) =>
          Object.freeze({
            id: q.id,
            position: q.position,
            questionType: q.questionType,
            prompt: locale === "it" ? q.promptIt : q.promptPt,
            options: Object.freeze(
              q.optionsJson.map((opt) =>
                Object.freeze({
                  key: opt.key,
                  label: locale === "it" ? opt.labelIt : opt.labelPt,
                }),
              ),
            ),
            correctAnswer: q.correctAnswer,
            explanation: locale === "it" ? q.explanationIt : q.explanationPt,
          }),
        ),
      ),
    });
  }

  async recordQuizAttempt(input: {
    readonly id: string;
    readonly quizId: string;
    readonly userId: string;
    readonly answers: Readonly<Record<string, string>>;
    readonly scorePct: number;
    readonly passed: boolean;
    readonly now: Date;
  }): Promise<void> {
    await this.db().insert(quizAttempts).values({
      id: input.id,
      quizId: input.quizId,
      userId: input.userId,
      answersJson: input.answers,
      scorePct: input.scorePct,
      passed: input.passed,
      submittedAt: input.now,
    });
  }

  async createLessonComment(input: {
    readonly id: string;
    readonly lessonId: string;
    readonly userId: string;
    readonly parentCommentId: string | null;
    readonly body: string;
    readonly isTeacher: boolean;
    readonly status?: "VISIBLE" | "HIDDEN" | "FLAGGED";
    readonly now: Date;
  }): Promise<Result<LessonCommentView, AppError>> {
    const resolvedStatus = input.status ?? "VISIBLE";
    if (input.parentCommentId) {
      const parentRows = await this.db()
        .select()
        .from(lessonComments)
        .where(
          and(
            eq(lessonComments.id, input.parentCommentId),
            eq(lessonComments.lessonId, input.lessonId),
          ),
        )
        .limit(1);

      const parent = parentRows[0];
      if (!parent) {
        return err(createAppError("NOT_FOUND", 404, "lms.errors.commentNotFound"));
      }
      if (parent.parentCommentId !== null) {
        return err(createAppError("VALIDATION_ERROR", 400, "lms.errors.commentDepthLimit"));
      }

      if (input.isTeacher) {
        await this.db()
          .update(lessonComments)
          .set({ answeredByTeacherAt: input.now })
          .where(eq(lessonComments.id, parent.id));
      }
    }

    await this.db().insert(lessonComments).values({
      id: input.id,
      lessonId: input.lessonId,
      userId: input.userId,
      parentCommentId: input.parentCommentId,
      body: input.body,
      status: resolvedStatus,
      answeredByTeacherAt: input.isTeacher ? input.now : null,
      createdAt: input.now,
    });

    const userRows = await this.db()
      .select({ name: users.name, role: users.role })
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1);

    return ok(
      Object.freeze({
        id: input.id,
        parentCommentId: input.parentCommentId,
        authorName: userRows[0]?.name ?? "Estudante",
        authorRole: userRows[0]?.role ?? "STUDENT",
        body: input.body,
        status: resolvedStatus,
        answeredByTeacherAt: input.isTeacher ? input.now : null,
        createdAt: input.now,
      }),
    );
  }

  async findAssignmentForAccess(assignmentId: string): Promise<AssignmentAccessRecord | null> {
    const rows = await this.db()
      .select({
        assignmentId: assignments.id,
        lessonId: assignments.lessonId,
        allowPdfUpload: assignments.allowPdfUpload,
        allowAudioUpload: assignments.allowAudioUpload,
        courseId: courses.id,
        productId: courses.productId,
      })
      .from(assignments)
      .innerJoin(lessons, eq(assignments.lessonId, lessons.id))
      .innerJoin(modules, eq(lessons.moduleId, modules.id))
      .innerJoin(courses, eq(modules.courseId, courses.id))
      .where(eq(assignments.id, assignmentId))
      .limit(1);

    return rows[0] ? Object.freeze(rows[0]) : null;
  }

  async createAssignmentSubmission(input: {
    readonly id: string;
    readonly assignmentId: string;
    readonly userId: string;
    readonly submissionText: string | null;
    readonly attachmentR2Key: string | null;
    readonly attachmentFileName: string | null;
    readonly attachmentMimeType: string | null;
    readonly attachmentSizeBytes: number | null;
    readonly now: Date;
  }): Promise<AssignmentSubmissionView> {
    await this.db().insert(assignmentSubmissions).values({
      id: input.id,
      assignmentId: input.assignmentId,
      userId: input.userId,
      submissionText: input.submissionText,
      attachmentR2Key: input.attachmentR2Key,
      attachmentFileName: input.attachmentFileName,
      attachmentMimeType: input.attachmentMimeType,
      attachmentSizeBytes: input.attachmentSizeBytes,
      status: "SUBMITTED",
      submittedAt: input.now,
    });

    return Object.freeze({
      id: input.id,
      submissionText: input.submissionText,
      attachmentFileName: input.attachmentFileName,
      attachmentMimeType: input.attachmentMimeType,
      status: "SUBMITTED",
      teacherFeedbackText: null,
      grade: null,
      submittedAt: input.now,
      gradedAt: null,
    });
  }

  async gradeAssignmentSubmission(input: {
    readonly submissionId: string;
    readonly teacherUserId: string;
    readonly status: Extract<AssignmentSubmissionStatus, "GRADED" | "RESUBMISSION_REQUESTED">;
    readonly teacherFeedbackText: string;
    readonly grade: string | null;
    readonly now: Date;
  }): Promise<Result<AssignmentSubmissionView, AppError>> {
    return this.db().transaction(async (tx) => {
      const updated = await tx
        .update(assignmentSubmissions)
        .set({
          status: input.status,
          teacherFeedbackText: input.teacherFeedbackText,
          grade: input.grade,
          gradedAt: input.now,
        })
        .where(eq(assignmentSubmissions.id, input.submissionId))
        .returning();

      const row = updated[0];
      if (!row) {
        return err(createAppError("NOT_FOUND", 404, "lms.errors.submissionNotFound"));
      }

      await tx.insert(auditLogs).values({
        id: generateUuidV7(input.now.getTime()),
        actorUserId: input.teacherUserId,
        action: "LMS_ASSIGNMENT_GRADED",
        resourceType: "assignment_submission",
        resourceId: row.id,
        metadataSafe: { status: input.status, hasGrade: Boolean(input.grade) },
        ipHash: null,
        createdAt: input.now,
      });

      return ok(
        Object.freeze({
          id: row.id,
          submissionText: row.submissionText,
          attachmentFileName: row.attachmentFileName,
          attachmentMimeType: row.attachmentMimeType,
          status: row.status,
          teacherFeedbackText: row.teacherFeedbackText,
          grade: row.grade,
          submittedAt: row.submittedAt,
          gradedAt: row.gradedAt,
        }),
      );
    });
  }

  async getCourseCompletionStatus(
    userId: string,
    courseId: string,
    locale: SupportedLocale,
  ): Promise<{
    readonly courseId: string;
    readonly productId: string;
    readonly courseTitle: string;
    readonly workloadHours: number;
    readonly certificateEnabled: boolean;
    readonly totalLessons: number;
    readonly completedLessons: number;
  } | null> {
    const courseRows = await this.db()
      .select({ course: courses, product: products })
      .from(courses)
      .innerJoin(products, eq(courses.productId, products.id))
      .where(eq(courses.id, courseId))
      .limit(1);

    const head = courseRows[0];
    if (!head) return null;

    const [prodTrs, allCourseLessons] = await Promise.all([
      this.db()
        .select()
        .from(productTranslations)
        .where(eq(productTranslations.productId, head.product.id)),
      this.db()
        .select({ id: lessons.id })
        .from(lessons)
        .innerJoin(modules, eq(lessons.moduleId, modules.id))
        .where(eq(modules.courseId, head.course.id)),
    ]);

    const lessonIds = allCourseLessons.map((l) => l.id);
    const doneRows =
      lessonIds.length > 0
        ? await this.db()
            .select({ id: lessonProgress.id })
            .from(lessonProgress)
            .where(
              and(
                eq(lessonProgress.userId, userId),
                inArray(lessonProgress.lessonId, lessonIds),
                sql`${lessonProgress.completedAt} IS NOT NULL`,
              ),
            )
        : [];

    const selected = selectTranslationWithFallback(prodTrs, locale);

    return Object.freeze({
      courseId: head.course.id,
      productId: head.product.id,
      courseTitle: selected?.translation.title ?? "Curso",
      workloadHours: head.course.workloadHours,
      certificateEnabled: head.course.certificateEnabled,
      totalLessons: lessonIds.length,
      completedLessons: doneRows.length,
    });
  }

  async findOrCreateCertificate(input: {
    readonly id: string;
    readonly verificationCode: string;
    readonly userId: string;
    readonly courseId: string;
    readonly studentNameSnapshot: string;
    readonly studentCpfSnapshot: string | null;
    readonly courseTitleSnapshot: string;
    readonly workloadHours: number;
    readonly now: Date;
  }): Promise<CertificateRecord> {
    return this.db().transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(certificates)
        .where(
          and(
            eq(certificates.userId, input.userId),
            eq(certificates.courseId, input.courseId),
          ),
        )
        .limit(1);

      if (existing[0]) {
        return mapCertificate(existing[0]);
      }

      const inserted = await tx
        .insert(certificates)
        .values({
          id: input.id,
          verificationCode: input.verificationCode,
          userId: input.userId,
          courseId: input.courseId,
          studentNameSnapshot: input.studentNameSnapshot,
          studentCpfSnapshot: input.studentCpfSnapshot,
          courseTitleSnapshot: input.courseTitleSnapshot,
          workloadHours: input.workloadHours,
          issuedAt: input.now,
        })
        .onConflictDoNothing()
        .returning();

      if (inserted[0]) {
        await tx.insert(auditLogs).values({
          id: generateUuidV7(input.now.getTime()),
          actorUserId: input.userId,
          action: "LMS_CERTIFICATE_ISSUED",
          resourceType: "certificate",
          resourceId: inserted[0].id,
          metadataSafe: { verificationCode: inserted[0].verificationCode },
          ipHash: null,
          createdAt: input.now,
        });
        return mapCertificate(inserted[0]);
      }

      const refetched = await tx
        .select()
        .from(certificates)
        .where(
          and(
            eq(certificates.userId, input.userId),
            eq(certificates.courseId, input.courseId),
          ),
        )
        .limit(1);

      return mapCertificate(refetched[0]!);
    });
  }

  async findCertificateById(certificateId: string): Promise<CertificateRecord | null> {
    const rows = await this.db()
      .select()
      .from(certificates)
      .where(eq(certificates.id, certificateId))
      .limit(1);
    return rows[0] ? mapCertificate(rows[0]) : null;
  }

  async verifyCertificateByCode(code: string): Promise<PublicCertificateVerification | null> {
    const rows = await this.db()
      .select()
      .from(certificates)
      .where(eq(certificates.verificationCode, code))
      .limit(1);

    const cert = rows[0];
    if (!cert) return null;

    return Object.freeze({
      valid: cert.revokedAt === null,
      verificationCode: cert.verificationCode,
      studentName: cert.studentNameSnapshot,
      studentCpfMasked: cert.studentCpfSnapshot ? maskCpf(cert.studentCpfSnapshot) : null,
      courseTitle: cert.courseTitleSnapshot,
      workloadHours: cert.workloadHours,
      issuedAt: cert.issuedAt,
      issuer: "Júlia Pontes",
    });
  }
}
