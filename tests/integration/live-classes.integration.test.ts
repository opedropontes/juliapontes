import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LiveClassesService } from "@/application/teaching/live-classes.service";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  courses,
  formationTranslations,
  formations,
  liveClasses,
  products,
  productTranslations,
  users,
} from "@/infrastructure/db/schema";
import { PgLiveClassesRepository } from "@/infrastructure/teaching/pg-live-classes.repository";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — Aulas Ao Vivo M5: live_classes + links + produto + capacidade (issue #119)",
  () => {
    const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const createdUserIds: string[] = [];
    const createdLiveClassIds: string[] = [];
    const createdProductIds: string[] = [];
    const createdCourseIds: string[] = [];
    const createdFormationIds: string[] = [];

    const clock = { now: () => new Date() };
    const repo = new PgLiveClassesRepository(databaseUrl ?? "");
    const service = new LiveClassesService({ repo, clock });

    let admin: AuthenticatedActor;
    let adminNo2fa: AuthenticatedActor;
    let editor: AuthenticatedActor;
    let courseId: string;
    let formationId: string;
    let formationDeletedId: string;

    async function createActor(
      suffix: string,
      role: UserRole,
      twoFactor: boolean,
    ): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const userId = generateUuidV7();
      const email = `liveclass-${suffix}-${runId}@juliapontes.test`;
      await db.insert(users).values({
        id: userId,
        name: `Usuario Aula Ao Vivo ${suffix}`,
        email,
        role,
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(userId);
      return {
        sessionId: generateUuidV7(),
        twoFactorEnabled: twoFactor,
        twoFactorVerifiedAt: twoFactor ? now : null,
        user: {
          id: userId,
          name: `Usuario Aula Ao Vivo ${suffix}`,
          email,
          passwordHash: null,
          emailVerifiedAt: now,
          role,
          preferredLocale: "pt",
          phone: null,
          birthDate: null,
          guardianName: null,
          guardianEmail: null,
          guardianConsentAt: null,
          acceptedTermsAt: now,
          marketingConsentAt: null,
          anonymizedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      };
    }

    async function createProductFixture(sellable?: {
      readonly sellableType: "LIVE_CLASS" | "MATERIAL";
      readonly sellableId: string | null;
    }): Promise<string> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const id = generateUuidV7();
      await db.insert(products).values({
        id,
        productType: "LIVE_COHORT",
        sellableType: sellable?.sellableType ?? null,
        sellableId: sellable?.sellableId ?? null,
        discipline: "ITALIAN",
        priceCents: 9900,
        status: "PUBLISHED",
        createdAt: now,
        updatedAt: now,
      });
      createdProductIds.push(id);
      return id;
    }

    async function createCourseFixture(label: string): Promise<string> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const productId = await createProductFixture();
      const courseId = generateUuidV7();
      const slug = `liveclass-${label}-${runId}`.toLowerCase();
      await db.insert(productTranslations).values([
        {
          id: generateUuidV7(),
          productId,
          locale: "pt",
          slug,
          title: `Curso Aula Ao Vivo ${label} (PT)`,
          subtitle: "Curso de teste",
          description: "Curso de teste",
          highlightsJson: [],
          createdAt: now,
          updatedAt: now,
        },
        {
          id: generateUuidV7(),
          productId,
          locale: "it",
          slug: `${slug}-it`,
          title: `Corso Lezione dal Vivo ${label} (IT)`,
          subtitle: "Corso di test",
          description: "Corso di test",
          highlightsJson: [],
          createdAt: now,
          updatedAt: now,
        },
      ]);
      await db.insert(courses).values({
        id: courseId,
        productId,
        workloadHours: 10,
        certificateEnabled: true,
        createdAt: now,
        updatedAt: now,
      });
      createdCourseIds.push(courseId);
      return courseId;
    }

    async function createFormationFixture(label: string, deleted = false): Promise<string> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const id = generateUuidV7();
      await db.insert(formations).values({
        id,
        slug: `liveclass-form-${label}-${runId}`.toLowerCase(),
        status: "DRAFT",
        position: 0,
        createdAt: now,
        updatedAt: now,
        deletedAt: deleted ? now : null,
      });
      await db.insert(formationTranslations).values({
        id: generateUuidV7(),
        formationId: id,
        locale: "pt",
        title: `Formação Aula Ao Vivo ${label} (PT)`,
        summary: "Resumo",
        description: "",
      });
      createdFormationIds.push(id);
      return id;
    }

    function baseCreate(overrides: Record<string, unknown> = {}) {
      return {
        titlePt: "Aula aberta: pronúncia",
        titleIt: "Lezione aperta: pronuncia",
        descriptionPt: "Encontro ao vivo.",
        descriptionIt: "Incontro dal vivo.",
        startsAt: "2027-03-10T22:30:00.000Z",
        endsAt: "2027-03-10T23:59:00.000Z",
        meetingProvider: "ZOOM" as const,
        meetingUrl: "https://zoom.us/j/123456789",
        maxSeats: 0,
        status: "DRAFT" as const,
        ...overrides,
      };
    }

    async function createLiveClass(overrides: Record<string, unknown> = {}) {
      const res = await service.create(admin, baseCreate(overrides));
      if (!res.ok) throw new Error(`falha ao criar aula: ${res.error.messageKey}`);
      createdLiveClassIds.push(res.data.id);
      return res.data;
    }

    beforeAll(async () => {
      if (!databaseUrl) return;
      admin = await createActor("admin", "ADMIN", true);
      adminNo2fa = await createActor("admin2fa", "ADMIN", false);
      editor = await createActor("editor", "EDITOR", false);
      courseId = await createCourseFixture("a");
      formationId = await createFormationFixture("a");
      formationDeletedId = await createFormationFixture("b", true);
    });

    afterAll(async () => {
      if (!databaseUrl) return;
      const { db } = getDb(databaseUrl);
      if (createdUserIds.length > 0) {
        await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
      }
      if (createdLiveClassIds.length > 0) {
        await db.delete(liveClasses).where(inArray(liveClasses.id, createdLiveClassIds));
      }
      if (createdFormationIds.length > 0) {
        await db.delete(formations).where(inArray(formations.id, createdFormationIds));
      }
      if (createdCourseIds.length > 0) {
        await db.delete(courses).where(inArray(courses.id, createdCourseIds));
      }
      if (createdProductIds.length > 0) {
        await db.delete(products).where(inArray(products.id, createdProductIds));
      }
      if (createdUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
    });

    it("cria aula ao vivo ligada a 1 curso e 1 formação (N-N idempotente) e lista com títulos", async () => {
      const created = await createLiveClass();
      expect(created.status).toBe("DRAFT");
      expect(created.enrolledCount).toBe(0);
      expect(created.links).toEqual([]);

      const linkedCourse = await service.linkCourse(admin, created.id, courseId);
      expect(linkedCourse.ok).toBe(true);
      if (linkedCourse.ok) {
        expect(linkedCourse.data.links).toEqual([
          { linkType: "COURSE", linkId: courseId, title: "Curso Aula Ao Vivo a (PT)" },
        ]);
      }

      const linkedFormation = await service.linkFormation(admin, created.id, formationId);
      expect(linkedFormation.ok).toBe(true);
      if (linkedFormation.ok) {
        expect(linkedFormation.data.links).toEqual([
          { linkType: "COURSE", linkId: courseId, title: "Curso Aula Ao Vivo a (PT)" },
          { linkType: "FORMATION", linkId: formationId, title: "Formação Aula Ao Vivo a (PT)" },
        ]);
      }

      // Idempotente: repetir o vínculo não duplica.
      await service.linkCourse(admin, created.id, courseId);
      const detail = await service.getById(admin, created.id);
      expect(detail.ok).toBe(true);
      if (detail.ok) expect(detail.data.links).toHaveLength(2);

      const list = await service.list(admin);
      expect(list.ok).toBe(true);
      if (list.ok) {
        const ids = list.data.map((item) => item.id);
        expect(ids).toContain(created.id);
        const sorted = [...list.data].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
        expect(ids).toEqual(sorted.map((item) => item.id));
      }

      const unlinked = await service.unlink(admin, created.id, "COURSE", courseId);
      expect(unlinked.ok).toBe(true);
      if (unlinked.ok) {
        expect(unlinked.data.links).toEqual([
          { linkType: "FORMATION", linkId: formationId, title: "Formação Aula Ao Vivo a (PT)" },
        ]);
      }

      const unlinkAgain = await service.unlink(admin, created.id, "COURSE", courseId);
      expect(unlinkAgain.ok).toBe(false);
      if (!unlinkAgain.ok) expect(unlinkAgain.error.code).toBe("NOT_FOUND");
    });

    it("rejeita vínculo com curso/formação inexistente ou formação excluída (404) e aula inexistente", async () => {
      const created = await createLiveClass();
      const missingId = generateUuidV7();

      const noCourse = await service.linkCourse(admin, created.id, missingId);
      expect(noCourse.ok).toBe(false);
      if (!noCourse.ok) {
        expect(noCourse.error.code).toBe("NOT_FOUND");
        expect(noCourse.error.httpStatus).toBe(404);
      }

      const deletedFormation = await service.linkFormation(admin, created.id, formationDeletedId);
      expect(deletedFormation.ok).toBe(false);
      if (!deletedFormation.ok) expect(deletedFormation.error.code).toBe("NOT_FOUND");

      const noClass = await service.linkFormation(admin, missingId, formationId);
      expect(noClass.ok).toBe(false);
      if (!noClass.ok) expect(noClass.error.code).toBe("NOT_FOUND");
    });

    it("avulsa com produto LIVE_CLASS: setProduct vincula, desvincula e valida coerência", async () => {
      const liveClass = await createLiveClass({ titlePt: "Aula avulsa", titleIt: "Lezione singola" });
      const productId = await createProductFixture({
        sellableType: "LIVE_CLASS",
        sellableId: liveClass.id,
      });

      const linked = await service.setProduct(admin, liveClass.id, productId);
      expect(linked.ok).toBe(true);
      if (linked.ok) expect(linked.data.productId).toBe(productId);

      const detail = await service.getById(admin, liveClass.id);
      expect(detail.ok).toBe(true);
      if (detail.ok) expect(detail.data.productId).toBe(productId);

      const unlinked = await service.setProduct(admin, liveClass.id, null);
      expect(unlinked.ok).toBe(true);
      if (unlinked.ok) expect(unlinked.data.productId).toBeNull();

      // Produto genérico (sellable_id nulo) é coerente com qualquer aula ao vivo.
      const genericProduct = await createProductFixture({ sellableType: "LIVE_CLASS", sellableId: null });
      const genericLinked = await service.setProduct(admin, liveClass.id, genericProduct);
      expect(genericLinked.ok).toBe(true);
      if (genericLinked.ok) expect(genericLinked.data.productId).toBe(genericProduct);

      // Criar já com productId coerente (produto genérico LIVE_CLASS) persiste o vínculo.
      const createProduct = await createProductFixture({
        sellableType: "LIVE_CLASS",
        sellableId: null,
      });
      const createdWithProduct = await service.create(
        admin,
        baseCreate({
          titlePt: "Aula com produto",
          titleIt: "Lezione con prodotto",
          productId: createProduct,
        }),
      );
      expect(createdWithProduct.ok).toBe(true);
      if (createdWithProduct.ok) {
        createdLiveClassIds.push(createdWithProduct.data.id);
        expect(createdWithProduct.data.productId).toBe(createProduct);
      }

      // Product criado para OUTRA aula (sellable_id = liveClass.id) é incoerente numa nova aula.
      const mismatchedCreate = await service.create(
        admin,
        baseCreate({ titlePt: "Aula incoerente", titleIt: "Lezione incoerente", productId }),
      );
      expect(mismatchedCreate.ok).toBe(false);
      if (!mismatchedCreate.ok) {
        expect(mismatchedCreate.error.httpStatus).toBe(422);
        expect(mismatchedCreate.error.messageKey).toBe("teaching.errors.liveClassProductInvalid");
      }
    });

    it("setProduct rejeita produto inválido: não LIVE_CLASS, inexistente, incoerente ou já em uso", async () => {
      const classA = await createLiveClass({ titlePt: "Aula A", titleIt: "Lezione A" });
      const classB = await createLiveClass({ titlePt: "Aula B", titleIt: "Lezione B" });
      const classC = await createLiveClass({ titlePt: "Aula C", titleIt: "Lezione C" });

      const materialProduct = await createProductFixture({
        sellableType: "MATERIAL",
        sellableId: null,
      });
      const notLiveClass = await service.setProduct(admin, classA.id, materialProduct);
      expect(notLiveClass.ok).toBe(false);
      if (!notLiveClass.ok) {
        expect(notLiveClass.error.code).toBe("VALIDATION_ERROR");
        expect(notLiveClass.error.httpStatus).toBe(422);
        expect(notLiveClass.error.messageKey).toBe("teaching.errors.liveClassProductInvalid");
      }

      const missing = await service.setProduct(admin, classA.id, generateUuidV7());
      expect(missing.ok).toBe(false);
      if (!missing.ok) expect(missing.error.messageKey).toBe("teaching.errors.liveClassProductInvalid");

      // Produto da aula B não pode ser vinculado à aula A (sellable_id aponta para B).
      const productOfB = await createProductFixture({
        sellableType: "LIVE_CLASS",
        sellableId: classB.id,
      });
      const mismatch = await service.setProduct(admin, classA.id, productOfB);
      expect(mismatch.ok).toBe(false);
      if (!mismatch.ok) expect(mismatch.error.messageKey).toBe("teaching.errors.liveClassProductInvalid");

      // Produto já usado por outra aula ativa (C) não pode ser vinculado à aula B.
      const generic = await createProductFixture({ sellableType: "LIVE_CLASS", sellableId: null });
      const bindC = await service.setProduct(admin, classC.id, generic);
      expect(bindC.ok).toBe(true);
      const inUse = await service.setProduct(admin, classB.id, generic);
      expect(inUse.ok).toBe(false);
      if (!inUse.ok) expect(inUse.error.messageKey).toBe("teaching.errors.liveClassProductInvalid");

      // Produto soft-deleted é recusado.
      const deletedProduct = await createProductFixture({
        sellableType: "LIVE_CLASS",
        sellableId: null,
      });
      const { db } = getDb(databaseUrl!);
      await db
        .update(products)
        .set({ deletedAt: new Date() })
        .where(eq(products.id, deletedProduct));
      const deleted = await service.setProduct(admin, classA.id, deletedProduct);
      expect(deleted.ok).toBe(false);
      if (!deleted.ok) expect(deleted.error.messageKey).toBe("teaching.errors.liveClassProductInvalid");

      const detail = await service.getById(admin, classA.id);
      expect(detail.ok).toBe(true);
      if (detail.ok) expect(detail.data.productId).toBeNull();
    });

    it("capacidade: CHECK físico barra overbooking, service barra maxSeats < inscritos e 0 é ilimitado", async () => {
      const liveClass = await createLiveClass({ maxSeats: 2 });
      const { db } = getDb(databaseUrl!);

      await db
        .update(liveClasses)
        .set({ enrolledCount: 2 })
        .where(eq(liveClasses.id, liveClass.id));

      // CHECK live_classes_enrolled_lte_max_seats (23514) rejeita 3 inscritos em 2 vagas.
      let checkCode: string | undefined;
      try {
        await db
          .update(liveClasses)
          .set({ enrolledCount: 3 })
          .where(eq(liveClasses.id, liveClass.id));
      } catch (error) {
        const errObj = error as { readonly code?: string; readonly cause?: { readonly code?: string } };
        checkCode = errObj.cause?.code ?? errObj.code;
      }
      expect(checkCode).toBe("23514");

      // Service barra reduzir maxSeats abaixo dos inscritos.
      const below = await service.update(admin, liveClass.id, { maxSeats: 1 });
      expect(below.ok).toBe(false);
      if (!below.ok) {
        expect(below.error.code).toBe("VALIDATION_ERROR");
        expect(below.error.httpStatus).toBe(422);
        expect(below.error.messageKey).toBe("teaching.errors.liveClassCapacityExceeded");
      }

      // Igual ao número de inscritos é permitido; 0 vira ilimitado.
      const equal = await service.update(admin, liveClass.id, { maxSeats: 2 });
      expect(equal.ok).toBe(true);
      const unlimited = await service.update(admin, liveClass.id, { maxSeats: 0 });
      expect(unlimited.ok).toBe(true);
      if (unlimited.ok) expect(unlimited.data.maxSeats).toBe(0);

      await db
        .update(liveClasses)
        .set({ enrolledCount: 50 })
        .where(eq(liveClasses.id, liveClass.id));
      const afterUnlimited = await service.getById(admin, liveClass.id);
      expect(afterUnlimited.ok).toBe(true);
      if (afterUnlimited.ok) expect(afterUnlimited.data.enrolledCount).toBe(50);
    });

    it("update revalida janela, persiste campos e soft delete remove da lista mantendo a linha", async () => {
      const liveClass = await createLiveClass();

      const updated = await service.update(admin, liveClass.id, {
        titlePt: "Aula revisada",
        status: "PUBLISHED",
        meetingProvider: "GOOGLE_MEET",
        meetingUrl: "https://meet.google.com/abc-defg-hij",
      });
      expect(updated.ok).toBe(true);
      if (updated.ok) {
        expect(updated.data.titlePt).toBe("Aula revisada");
        expect(updated.data.status).toBe("PUBLISHED");
        expect(updated.data.meetingProvider).toBe("GOOGLE_MEET");
        expect(updated.data.meetingUrl).toBe("https://meet.google.com/abc-defg-hij");
      }

      const badWindow = await service.update(admin, liveClass.id, {
        endsAt: "2027-03-10T22:00:00.000Z",
      });
      expect(badWindow.ok).toBe(false);
      if (!badWindow.ok) {
        expect(badWindow.error.code).toBe("VALIDATION_ERROR");
        expect(badWindow.error.messageKey).toBe("teaching.errors.liveClassInvalidWindow");
      }

      const badStart = await service.update(admin, liveClass.id, {
        startsAt: "2027-03-11T00:00:00.000Z",
      });
      expect(badStart.ok).toBe(false);
      if (!badStart.ok) expect(badStart.error.messageKey).toBe("teaching.errors.liveClassInvalidWindow");

      const removed = await service.remove(admin, liveClass.id);
      expect(removed.ok).toBe(true);

      const afterDelete = await service.getById(admin, liveClass.id);
      expect(afterDelete.ok).toBe(false);
      if (!afterDelete.ok) expect(afterDelete.error.code).toBe("NOT_FOUND");

      const list = await service.list(admin);
      expect(list.ok).toBe(true);
      if (list.ok) expect(list.data.map((item) => item.id)).not.toContain(liveClass.id);

      const { db } = getDb(databaseUrl!);
      const [row] = await db
        .select({ deletedAt: liveClasses.deletedAt })
        .from(liveClasses)
        .where(eq(liveClasses.id, liveClass.id));
      expect(row?.deletedAt).not.toBeNull();

      const removeAgain = await service.remove(admin, liveClass.id);
      expect(removeAgain.ok).toBe(false);
      if (!removeAgain.ok) expect(removeAgain.error.code).toBe("NOT_FOUND");

      const missingUpdate = await service.update(admin, generateUuidV7(), { titlePt: "Fantasma" });
      expect(missingUpdate.ok).toBe(false);
      if (!missingUpdate.ok) expect(missingUpdate.error.code).toBe("NOT_FOUND");

      const missingProduct = await service.setProduct(admin, generateUuidV7(), null);
      expect(missingProduct.ok).toBe(false);
      if (!missingProduct.ok) expect(missingProduct.error.code).toBe("NOT_FOUND");
    });

    it("RBAC: EDITOR recebe 403 FORBIDDEN e ADMIN sem 2FA recebe TWO_FACTOR_REQUIRED", async () => {
      const editorList = await service.list(editor);
      expect(editorList.ok).toBe(false);
      if (!editorList.ok) expect(editorList.error.code).toBe("FORBIDDEN");

      const editorCreate = await service.create(editor, baseCreate());
      expect(editorCreate.ok).toBe(false);
      if (!editorCreate.ok) expect(editorCreate.error.code).toBe("FORBIDDEN");

      const no2fa = await service.create(adminNo2fa, baseCreate());
      expect(no2fa.ok).toBe(false);
      if (!no2fa.ok) expect(no2fa.error.code).toBe("TWO_FACTOR_REQUIRED");

      // Auditoria gravada na mesma transação das mutações do ADMIN.
      const { db } = getDb(databaseUrl!);
      const logs = await db
        .select({ action: auditLogs.action, resourceType: auditLogs.resourceType })
        .from(auditLogs)
        .where(eq(auditLogs.actorUserId, admin.user.id));
      expect(logs.some((log) => log.action === "LIVE_CLASS_CREATED" && log.resourceType === "live_class")).toBe(
        true,
      );
      const linkedLogs = await db
        .select({ action: auditLogs.action })
        .from(auditLogs)
        .where(and(eq(auditLogs.actorUserId, admin.user.id), eq(auditLogs.action, "LIVE_CLASS_DELETED")));
      expect(linkedLogs.length).toBeGreaterThan(0);
    });
  },
);
