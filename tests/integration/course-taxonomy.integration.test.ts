import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import type { UpsertProductInput } from "@/application/contracts/admin.contracts";
import { TaxonomyService } from "@/application/taxonomy/taxonomy.service";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  categories,
  courses,
  disciplines,
  entityCategories,
  entityDisciplines,
  entityTags,
  products,
  tags,
  users,
} from "@/infrastructure/db/schema";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";
import { PgTaxonomyRepository } from "@/infrastructure/taxonomy/pg-taxonomy.repository";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — taxonomia N-N do curso no upsert de produto (issue #117)",
  () => {
    const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const createdUserIds: string[] = [];
    const createdProductIds: string[] = [];
    const createdDisciplineIds: string[] = [];
    const createdCategoryIds: string[] = [];
    const createdTagIds: string[] = [];
    const createdEntityIds: string[] = [];

    const clock = { now: () => new Date() };
    const cipher = new AesSecretCipherAdapter({
      encryptionKey: "dev_only_integration_encryption_key_min_32_chars",
      sessionSecret: "dev_only_integration_session_secret_min_32_chars",
    });

    const adminService = new AdminService({
      repo: new PgAdminRepository(databaseUrl ?? ""),
      storage: new CloudflareR2StorageAdapter({
        accountId: undefined,
        accessKeyId: undefined,
        secretAccessKey: undefined,
        bucket: undefined,
        isProductionHttps: false,
      }),
      optimizer: new SharpImageOptimizerAdapter(),
      stockMedia: new StockMediaHttpAdapter(false),
      cipher,
      clock,
      envMediaKeys: {},
      resendConfigured: false,
    });
    const taxonomyService = new TaxonomyService(
      new PgTaxonomyRepository(databaseUrl ?? ""),
      clock,
    );

    async function createAdmin(): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const id = generateUuidV7();
      const email = `course-tax-${runId}-${Math.random().toString(36).slice(2, 8)}@juliapontes.test`;
      await db.insert(users).values({
        id,
        name: "Admin Taxonomia do Curso",
        email,
        role: "ADMIN",
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(id);
      return {
        sessionId: generateUuidV7(),
        twoFactorEnabled: true,
        twoFactorVerifiedAt: now,
        user: {
          id,
          name: "Admin Taxonomia do Curso",
          email,
          passwordHash: null,
          emailVerifiedAt: now,
          role: "ADMIN",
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

    function buildProductInput(overrides: Partial<UpsertProductInput> = {}): UpsertProductInput {
      const tag = `${runId}-${Math.random().toString(36).slice(2, 6)}`;
      return {
        productType: "RECORDED_COURSE",
        discipline: "ITALIAN",
        level: "ALL",
        cefrLevels: [],
        commercialRuleId: null,
        priceCents: 19900,
        billingInterval: "ONE_TIME",
        maxInstallments: 1,
        creditsGranted: 0,
        includesAiTutor: false,
        status: "PUBLISHED",
        coverImagePath: null,
        slugPt: `curso-tax-${tag}`,
        titlePt: `Curso Tax ${tag}`,
        subtitlePt: "Curso de teste da taxonomia N-N.",
        slugIt: `corso-tax-${tag}`,
        titleIt: `Corso Tax ${tag}`,
        subtitleIt: "Corso di test della tassonomia N-N.",
        workloadHours: 10,
        certificateEnabled: true,
        ...overrides,
      };
    }

    async function taxonomyFixtures(admin: AuthenticatedActor) {
      const tag = `${runId}-${Math.random().toString(36).slice(2, 6)}`;
      const d1 = await taxonomyService.upsertDiscipline(admin, {
        slug: `disc-course-a-${tag}`,
        namePt: "Disciplina Curso A",
        nameIt: "Disciplina Corso A",
        position: 1,
        isActive: true,
      });
      const d2 = await taxonomyService.upsertDiscipline(admin, {
        slug: `disc-course-b-${tag}`,
        namePt: "Disciplina Curso B",
        nameIt: "Disciplina Corso B",
        position: 2,
        isActive: true,
      });
      const root = await taxonomyService.upsertCategory(admin, {
        slug: `cat-course-root-${tag}`,
        namePt: "Categoria Raiz",
        nameIt: "Categoria Radice",
        position: 1,
      });
      expect(d1.ok && d2.ok && root.ok).toBe(true);
      if (!d1.ok || !d2.ok || !root.ok) throw new Error("fixtures de taxonomia falharam");
      createdDisciplineIds.push(d1.data.id, d2.data.id);
      createdCategoryIds.push(root.data.id);

      const child = await taxonomyService.upsertCategory(admin, {
        slug: `cat-course-child-${tag}`,
        namePt: "Categoria Filha",
        nameIt: "Categoria Figlia",
        position: 1,
        parentId: root.data.id,
      });
      expect(child.ok).toBe(true);
      if (!child.ok) throw new Error("categoria filha falhou");
      createdCategoryIds.push(child.data.id);

      const tg = await taxonomyService.createTag(admin, {
        slug: `tag-course-${tag}`,
        namePt: "Palavra Curso",
        nameIt: "Parola Corso",
      });
      expect(tg.ok).toBe(true);
      if (!tg.ok) throw new Error("tag falhou");
      createdTagIds.push(tg.data.id);

      return { d1: d1.data.id, d2: d2.data.id, root: root.data.id, child: child.data.id, tag: tg.data.id };
    }

    afterAll(async () => {
      if (!databaseUrl) return;
      const { db } = getDb(databaseUrl);
      if (createdEntityIds.length > 0) {
        await db
          .delete(entityCategories)
          .where(inArray(entityCategories.entityId, createdEntityIds));
        await db.delete(entityTags).where(inArray(entityTags.entityId, createdEntityIds));
        await db
          .delete(entityDisciplines)
          .where(inArray(entityDisciplines.entityId, createdEntityIds));
      }
      if (createdProductIds.length > 0) {
        await db.delete(products).where(inArray(products.id, createdProductIds));
      }
      if (createdDisciplineIds.length > 0) {
        await db
          .delete(entityDisciplines)
          .where(inArray(entityDisciplines.disciplineId, createdDisciplineIds));
        await db.delete(disciplines).where(inArray(disciplines.id, createdDisciplineIds));
      }
      if (createdCategoryIds.length > 0) {
        await db.delete(entityCategories).where(inArray(entityCategories.categoryId, createdCategoryIds));
        await db.delete(categories).where(inArray(categories.id, createdCategoryIds));
      }
      if (createdTagIds.length > 0) {
        await db.delete(entityTags).where(inArray(entityTags.tagId, createdTagIds));
        await db.delete(tags).where(inArray(tags.id, createdTagIds));
      }
      if (createdUserIds.length > 0) {
        await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
      await closeDb();
    });

    it("grava categoryIds/disciplineIds/tagIds N-N no COURSE e a listagem devolve o conjunto", async () => {
      const admin = await createAdmin();
      const fx = await taxonomyFixtures(admin);
      const saved = await adminService.upsertProductAndCourse(
        admin,
        buildProductInput({
          categoryIds: [fx.root, fx.child, fx.root],
          disciplineIds: [fx.d1, fx.d2],
          tagIds: [fx.tag],
        }),
      );
      expect(saved.ok).toBe(true);
      if (!saved.ok) return;
      const productId = saved.data;
      createdProductIds.push(productId);

      const { db } = getDb(databaseUrl!);
      const [courseRow] = await db
        .select({ id: courses.id })
        .from(courses)
        .where(eq(courses.productId, productId));
      expect(courseRow?.id).toBeTruthy();
      if (!courseRow) return;
      createdEntityIds.push(courseRow.id);

      const discRows = await db
        .select({ disciplineId: entityDisciplines.disciplineId })
        .from(entityDisciplines)
        .where(
          and(
            eq(entityDisciplines.entityType, "COURSE"),
            eq(entityDisciplines.entityId, courseRow.id),
          ),
        );
      expect(discRows.map((r) => r.disciplineId).sort()).toEqual([fx.d1, fx.d2].sort());

      const catRows = await db
        .select({ categoryId: entityCategories.categoryId })
        .from(entityCategories)
        .where(
          and(eq(entityCategories.entityType, "COURSE"), eq(entityCategories.entityId, courseRow.id)),
        );
      expect(catRows.map((r) => r.categoryId).sort()).toEqual([fx.root, fx.child].sort());

      const tagRows = await db
        .select({ tagId: entityTags.tagId })
        .from(entityTags)
        .where(and(eq(entityTags.entityType, "COURSE"), eq(entityTags.entityId, courseRow.id)));
      expect(tagRows.map((r) => r.tagId)).toEqual([fx.tag]);

      const listed = await adminService.listProductsAndCourses(admin);
      expect(listed.ok).toBe(true);
      if (!listed.ok) return;
      const item = listed.data.find((p) => p.id === productId);
      expect(item).toBeTruthy();
      expect([...(item?.categoryIds ?? [])].sort()).toEqual([fx.root, fx.child].sort());
      expect([...(item?.disciplineIds ?? [])].sort()).toEqual([fx.d1, fx.d2].sort());
      expect(item?.tagIds).toEqual([fx.tag]);
    });

    it("upsert sem os campos preserva os vínculos; arrays vazios limpam", async () => {
      const admin = await createAdmin();
      const fx = await taxonomyFixtures(admin);
      const first = await adminService.upsertProductAndCourse(
        admin,
        buildProductInput({
          categoryIds: [fx.root],
          disciplineIds: [fx.d1],
          tagIds: [fx.tag],
        }),
      );
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      const productId = first.data;
      createdProductIds.push(productId);
      const { db } = getDb(databaseUrl!);
      const [courseRow] = await db
        .select({ id: courses.id })
        .from(courses)
        .where(eq(courses.productId, productId));
      if (!courseRow) return;
      createdEntityIds.push(courseRow.id);

      // Atualização sem taxonomia (ex.: formulário comercial de produtos): nada é apagado.
      const second = await adminService.upsertProductAndCourse(
        admin,
        buildProductInput({ id: productId }),
      );
      expect(second.ok).toBe(true);
      const kept = await adminService.listProductsAndCourses(admin);
      if (kept.ok) {
        const item = kept.data.find((p) => p.id === productId);
        expect(item?.categoryIds).toEqual([fx.root]);
        expect(item?.disciplineIds).toEqual([fx.d1]);
        expect(item?.tagIds).toEqual([fx.tag]);
      }

      // Arrays vazios limpam o conjunto.
      const cleared = await adminService.upsertProductAndCourse(
        admin,
        buildProductInput({ id: productId, categoryIds: [], disciplineIds: [], tagIds: [] }),
      );
      expect(cleared.ok).toBe(true);
      const after = await adminService.listProductsAndCourses(admin);
      if (after.ok) {
        const item = after.data.find((p) => p.id === productId);
        expect(item?.categoryIds).toEqual([]);
        expect(item?.disciplineIds).toEqual([]);
        expect(item?.tagIds).toEqual([]);
      }
    });

    it("disciplina inexistente → 422 disciplineNotFound e vínculos anteriores preservados", async () => {
      const admin = await createAdmin();
      const fx = await taxonomyFixtures(admin);
      const first = await adminService.upsertProductAndCourse(
        admin,
        buildProductInput({ disciplineIds: [fx.d1] }),
      );
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      const productId = first.data;
      createdProductIds.push(productId);
      const { db } = getDb(databaseUrl!);
      const [courseRow] = await db
        .select({ id: courses.id })
        .from(courses)
        .where(eq(courses.productId, productId));
      if (!courseRow) return;
      createdEntityIds.push(courseRow.id);

      const invalid = await adminService.upsertProductAndCourse(
        admin,
        buildProductInput({ id: productId, disciplineIds: [generateUuidV7()] }),
      );
      expect(invalid.ok).toBe(false);
      if (!invalid.ok) {
        expect(invalid.error.code).toBe("VALIDATION_ERROR");
        expect(invalid.error.httpStatus).toBe(422);
        expect(invalid.error.messageKey).toBe("adminStudio.errors.disciplineNotFound");
      }

      const rows = await db
        .select({ disciplineId: entityDisciplines.disciplineId })
        .from(entityDisciplines)
        .where(
          and(
            eq(entityDisciplines.entityType, "COURSE"),
            eq(entityDisciplines.entityId, courseRow.id),
          ),
        );
      expect(rows.map((r) => r.disciplineId)).toEqual([fx.d1]);
    });

    it("produto sem linha em courses (PRIVATE_LESSON_PACK) grava a taxonomia como PRODUCT", async () => {
      const admin = await createAdmin();
      const fx = await taxonomyFixtures(admin);
      const saved = await adminService.upsertProductAndCourse(
        admin,
        buildProductInput({
          productType: "PRIVATE_LESSON_PACK",
          creditsGranted: 4,
          categoryIds: [fx.root],
          disciplineIds: [fx.d2],
          tagIds: [fx.tag],
        }),
      );
      expect(saved.ok).toBe(true);
      if (!saved.ok) return;
      const productId = saved.data;
      createdProductIds.push(productId);
      createdEntityIds.push(productId);

      const { db } = getDb(databaseUrl!);
      const catRows = await db
        .select({ categoryId: entityCategories.categoryId })
        .from(entityCategories)
        .where(
          and(eq(entityCategories.entityType, "PRODUCT"), eq(entityCategories.entityId, productId)),
        );
      expect(catRows.map((r) => r.categoryId)).toEqual([fx.root]);

      const listed = await adminService.listProductsAndCourses(admin);
      if (listed.ok) {
        const item = listed.data.find((p) => p.id === productId);
        expect(item?.categoryIds).toEqual([fx.root]);
        expect(item?.disciplineIds).toEqual([fx.d2]);
        expect(item?.tagIds).toEqual([fx.tag]);
      }
    });
  },
);
