import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import type { UpsertProductInput } from "@/application/contracts/admin.contracts";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  courses,
  lessonTranslations,
  lessons,
  orderItems,
  orders,
  products,
  productTranslations,
  supportMaterialTranslations,
  supportMaterials,
  users,
} from "@/infrastructure/db/schema";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — Produtos: casca comercial sellable + Pedido 1-N (issue #111)",
  () => {
    const createdProductIds: string[] = [];
    const createdMaterialIds: string[] = [];
    const createdLessonIds: string[] = [];
    const createdOrderIds: string[] = [];
    const createdUserIds: string[] = [];
    const createdAuditIds: string[] = [];

    const cipher = new AesSecretCipherAdapter({
      encryptionKey: "dev_only_integration_encryption_key_min_32_chars",
      sessionSecret: "dev_only_integration_session_secret_min_32_chars",
    });
    const repo = new PgAdminRepository(databaseUrl ?? "");
    const service = new AdminService({
      repo,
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
      clock: { now: () => new Date() },
      envMediaKeys: {},
      resendConfigured: false,
    });

    async function seedActor(): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const id = generateUuidV7();
      const now = new Date();
      await db.insert(users).values({
        id,
        name: "Admin Produtos",
        email: `admin-prod-${id.slice(-8)}@juliapontes.test`,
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
          name: "Admin Produtos",
          email: `admin-prod-${id.slice(-8)}@juliapontes.test`,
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

    function baseInput(suffix: string): UpsertProductInput {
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
        slugPt: `produto-sellable-${suffix}`,
        titlePt: `Produto Sellable ${suffix}`,
        subtitlePt: "Subtítulo válido do produto de teste.",
        slugIt: `prodotto-sellable-${suffix}`,
        titleIt: `Prodotto Sellable ${suffix}`,
        subtitleIt: "Sottotitolo valido del prodotto di test.",
        workloadHours: 10,
        certificateEnabled: true,
      };
    }

    async function seedMaterial(suffix: string): Promise<string> {
      const { db } = getDb(databaseUrl!);
      const id = generateUuidV7();
      await db.insert(supportMaterials).values({
        id,
        legacyDiscipline: "ITALIAN",
        levelLabel: "A1–A2",
        resourceType: "PDF_GUIDE",
        status: "PUBLISHED",
      });
      await db.insert(supportMaterialTranslations).values({
        id: generateUuidV7(),
        materialId: id,
        locale: "pt",
        slug: `material-sellable-${suffix}`,
        title: `Material Sellable ${suffix}`,
        summary: "Resumo do material de teste.",
      });
      createdMaterialIds.push(id);
      return id;
    }

    async function seedLesson(suffix: string): Promise<string> {
      const { db } = getDb(databaseUrl!);
      const id = generateUuidV7();
      await db.insert(lessons).values({ id });
      await db.insert(lessonTranslations).values({
        id: generateUuidV7(),
        lessonId: id,
        locale: "pt",
        title: `Aula Sellable ${suffix}`,
        summary: "Resumo da aula de teste.",
        contentNotes: "Notas da aula de teste.",
      });
      createdLessonIds.push(id);
      return id;
    }

    async function createProduct(
      actor: AuthenticatedActor,
      suffix: string,
      extra: Partial<UpsertProductInput>,
    ): Promise<{ id: string; result: Awaited<ReturnType<typeof service.upsertProductAndCourse>> }> {
      const inputId = generateUuidV7();
      const result = await service.upsertProductAndCourse(actor, {
        ...baseInput(suffix),
        id: inputId,
        ...extra,
      });
      if (result.ok) createdProductIds.push(inputId);
      return { id: inputId, result };
    }

    afterAll(async () => {
      if (!databaseUrl) return;
      const { db } = getDb(databaseUrl);
      if (createdOrderIds.length > 0) {
        await db.delete(orderItems).where(inArray(orderItems.orderId, createdOrderIds));
        await db.delete(orders).where(inArray(orders.id, createdOrderIds));
      }
      if (createdProductIds.length > 0) {
        await db.delete(productTranslations).where(inArray(productTranslations.productId, createdProductIds));
        await db.delete(products).where(inArray(products.id, createdProductIds));
      }
      if (createdLessonIds.length > 0) {
        await db.delete(lessonTranslations).where(inArray(lessonTranslations.lessonId, createdLessonIds));
        await db.delete(lessons).where(inArray(lessons.id, createdLessonIds));
      }
      if (createdMaterialIds.length > 0) {
        await db
          .delete(supportMaterialTranslations)
          .where(inArray(supportMaterialTranslations.materialId, createdMaterialIds));
        await db.delete(supportMaterials).where(inArray(supportMaterials.id, createdMaterialIds));
      }
      if (createdAuditIds.length > 0) {
        await db.delete(auditLogs).where(inArray(auditLogs.id, createdAuditIds));
      }
      if (createdUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
      await closeDb();
    });

    it("SQL de backfill da migração 0023 preenche produtos legados com curso como COURSE/course.id", async () => {
      const { db, pool } = getDb(databaseUrl!);
      const productId = generateUuidV7();
      const courseId = generateUuidV7();
      await db.insert(products).values({
        id: productId,
        productType: "RECORDED_COURSE",
        discipline: "ITALIAN",
        level: "ALL",
        priceCents: 1000,
        status: "PUBLISHED",
      });
      await db.insert(courses).values({ id: courseId, productId });
      createdProductIds.push(productId);

      const migrationSql = readFileSync(
        resolve(import.meta.dirname, "../../drizzle/0023_comercial_products_leads.sql"),
        "utf8",
      );
      const backfill = migrationSql
        .split("--> statement-breakpoint")
        .map((chunk) => chunk.trim())
        .find((chunk) => chunk.includes('UPDATE "products" p'));
      expect(backfill, "statement de backfill ausente na migração 0023").toBeDefined();
      await pool.query(backfill!);

      const rows = await db
        .select({ sellableType: products.sellableType, sellableId: products.sellableId })
        .from(products)
        .where(eq(products.id, productId));
      expect(rows[0]).toEqual({ sellableType: "COURSE", sellableId: courseId });
    });

    it("valida tipo pendente de fase, alvo inexistente e cria produto com MATERIAL/LESSON (1 por entidade)", async () => {
      const actor = await seedActor();
      const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;

      const pending = await createProduct(actor, `form-${suffix}`, {
        sellableType: "FORMATION",
        sellableId: generateUuidV7(),
      });
      expect(pending.result.ok).toBe(false);
      if (!pending.result.ok) expect(pending.result.error.messageKey).toBe("adminStudio.errors.sellableTypeUnavailable");

      const missing = await createProduct(actor, `miss-${suffix}`, {
        sellableType: "MATERIAL",
        sellableId: generateUuidV7(),
      });
      expect(missing.result.ok).toBe(false);
      if (!missing.result.ok) {
        expect(missing.result.error.httpStatus).toBe(422);
        expect(missing.result.error.messageKey).toBe("adminStudio.errors.sellableNotFound");
      }

      const materialId = await seedMaterial(suffix);
      const lessonId = await seedLesson(suffix);
      const materialProduct = await createProduct(actor, `mat-${suffix}`, {
        sellableType: "MATERIAL",
        sellableId: materialId,
      });
      expect(materialProduct.result.ok).toBe(true);
      const lessonProduct = await createProduct(actor, `lesson-${suffix}`, {
        sellableType: "LESSON",
        sellableId: lessonId,
      });
      expect(lessonProduct.result.ok).toBe(true);

      const { db } = getDb(databaseUrl!);
      const rows = await db
        .select({ sellableType: products.sellableType, sellableId: products.sellableId })
        .from(products)
        .where(inArray(products.id, [materialProduct.id, lessonProduct.id]));
      expect(rows).toHaveLength(2);
      expect(rows).toEqual(
        expect.arrayContaining([
          { sellableType: "MATERIAL", sellableId: materialId },
          { sellableType: "LESSON", sellableId: lessonId },
        ]),
      );

      // 1 produto por entidade vendável → 409 PRODUCT_ALREADY_EXISTS (camada de serviço).
      const duplicate = await createProduct(actor, `mat-dup-${suffix}`, {
        sellableType: "MATERIAL",
        sellableId: materialId,
      });
      expect(duplicate.result.ok).toBe(false);
      if (!duplicate.result.ok) {
        expect(duplicate.result.error.code).toBe("PRODUCT_ALREADY_EXISTS");
        expect(duplicate.result.error.httpStatus).toBe(409);
        expect(duplicate.result.error.messageKey).toBe("adminStudio.errors.productAlreadyExists");
      }

      // Corrida: o índice único parcial do banco também barra (repositório direto).
      const raceId = generateUuidV7();
      const race = await repo.upsertProductAndCourse({
        id: raceId,
        productType: "RECORDED_COURSE",
        sellableType: "MATERIAL",
        sellableId: materialId,
        discipline: "ITALIAN",
        level: "ALL",
        cefrLevels: [],
        commercialRuleId: null,
        priceCents: 1000,
        billingInterval: "ONE_TIME",
        maxInstallments: 1,
        creditsGranted: 0,
        includesAiTutor: false,
        status: "PUBLISHED",
        coverImagePath: null,
        slugPt: `race-${suffix}`,
        titlePt: `Race ${suffix}`,
        subtitlePt: "Subtítulo válido do produto de teste.",
        slugIt: `race-it-${suffix}`,
        titleIt: `Race ${suffix}`,
        subtitleIt: "Sottotitolo valido del prodotto di test.",
        workloadHours: 10,
        certificateEnabled: true,
        now: new Date(),
      });
      expect(race.ok).toBe(false);
      if (!race.ok) {
        expect(race.error.code).toBe("PRODUCT_ALREADY_EXISTS");
        expect(race.error.httpStatus).toBe(409);
      }

      // Produto soft-deleted não bloqueia o índice parcial (WHERE deleted_at IS NULL).
      const deleted = await service.deleteProductAndCourse(actor, materialProduct.id);
      expect(deleted.ok).toBe(true);
      const recreated = await createProduct(actor, `mat-re-${suffix}`, {
        sellableType: "MATERIAL",
        sellableId: materialId,
      });
      expect(recreated.result.ok).toBe(true);
    });

    it("sellableType COURSE aponta para curso existente sem criar outro curso; listSellableOptions traz os rótulos", async () => {
      const actor = await seedActor();
      const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;

      const materialId = await seedMaterial(`opt-${suffix}`);
      const product = await createProduct(actor, `opt-${suffix}`, {
        sellableType: "MATERIAL",
        sellableId: materialId,
      });
      expect(product.result.ok).toBe(true);

      const options = await service.listSellableOptions(actor);
      expect(options.ok).toBe(true);
      if (options.ok) {
        expect(options.data.materials.some((m) => m.id === materialId)).toBe(true);
        expect(options.data.materials.find((m) => m.id === materialId)?.labelPt).toContain(
          "Material Sellable",
        );
      }

      // Produto legado (sem sellable) cria a linha de curso normalmente...
      const legacy = await createProduct(actor, `legacy-${suffix}`, {});
      expect(legacy.result.ok).toBe(true);
      const { db } = getDb(databaseUrl!);
      const courseRows = await db
        .select({ id: courses.id })
        .from(courses)
        .where(eq(courses.productId, legacy.id));
      expect(courseRows).toHaveLength(1);
      const courseId = courseRows[0]!.id;

      // ...e passar a apontar sellableType COURSE para esse curso (mesmo produto) não é duplicidade.
      const linked = await service.upsertProductAndCourse(actor, {
        ...baseInput(`legacy-${suffix}-v2`),
        id: legacy.id,
        sellableType: "COURSE",
        sellableId: courseId,
      });
      expect(linked.ok).toBe(true);

      // Outro produto para o mesmo curso → 409; e o produto com sellable não ganha curso próprio.
      const other = await createProduct(actor, `other-${suffix}`, {
        sellableType: "COURSE",
        sellableId: courseId,
      });
      expect(other.result.ok).toBe(false);
      if (!other.result.ok) expect(other.result.error.code).toBe("PRODUCT_ALREADY_EXISTS");

      const listed = await service.listProductsAndCourses(actor);
      expect(listed.ok).toBe(true);
      if (listed.ok) {
        const row = listed.data.find((p) => p.id === legacy.id);
        expect(row?.sellableType).toBe("COURSE");
        expect(row?.sellableId).toBe(courseId);
      }
    });

    it("Pedido 1-N Produtos: um pedido com 2 produtos aparece com os dois títulos em /api/admin/orders", async () => {
      const actor = await seedActor();
      const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
      const p1 = await createProduct(actor, `ord-a-${suffix}`, {});
      const p2 = await createProduct(actor, `ord-b-${suffix}`, {});
      expect(p1.result.ok && p2.result.ok).toBe(true);

      const { db } = getDb(databaseUrl!);
      const studentId = generateUuidV7();
      const now = new Date();
      await db.insert(users).values({
        id: studentId,
        name: `Cliente Pedido ${suffix}`,
        email: `cliente-pedido-${suffix}@juliapontes.test`,
        role: "STUDENT",
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(studentId);

      const orderId = generateUuidV7();
      await db.insert(orders).values({
        id: orderId,
        userId: studentId,
        status: "PAID",
        subtotalCents: 39800,
        discountCents: 0,
        totalCents: 39800,
        paymentMethod: "PIX",
        idempotencyKey: `idem-order-${suffix}`,
        paidAt: now,
      });
      await db.insert(orderItems).values([
        { id: generateUuidV7(), orderId, productId: p1.id, unitPriceCents: 19900, quantity: 1 },
        { id: generateUuidV7(), orderId, productId: p2.id, unitPriceCents: 19900, quantity: 1 },
      ]);
      createdOrderIds.push(orderId);

      const list = await service.listOrders(actor, { search: `cliente-pedido-${suffix}`, page: 1, pageSize: 10 });
      expect(list.ok).toBe(true);
      if (!list.ok) return;
      const row = list.data.items.find((item) => item.id === orderId);
      expect(row).toBeDefined();
      expect(row?.productTitles).toContain(`Produto Sellable ord-a-${suffix}`);
      expect(row?.productTitles).toContain(`Produto Sellable ord-b-${suffix}`);
    });
  },
);
