import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  contactMessages,
  entitlements,
  lessonCreditLedger,
  orderItems,
  orders,
  products,
  productTranslations,
  users,
} from "@/infrastructure/db/schema";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — paginação real das listagens administrativas (#38)",
  () => {
    const createdUserIds: string[] = [];
    const createdProductIds: string[] = [];
    const createdOrderIds: string[] = [];
    const createdContactIds: string[] = [];
    const createdAuditLogIds: string[] = [];
    const createdEntitlementIds: string[] = [];

    function createService(): AdminService {
      return new AdminService({
        repo: new PgAdminRepository(databaseUrl!),
        storage: new CloudflareR2StorageAdapter({
          accountId: undefined,
          accessKeyId: undefined,
          secretAccessKey: undefined,
          bucket: undefined,
          isProductionHttps: false,
        }),
        optimizer: new SharpImageOptimizerAdapter(),
        stockMedia: new StockMediaHttpAdapter(false),
        cipher: new AesSecretCipherAdapter({
          encryptionKey: "dev_only_integration_encryption_key_min_32_chars",
          sessionSecret: "dev_only_integration_session_secret_min_32_chars",
        }),
        clock: { now: () => new Date() },
        envMediaKeys: {},
        resendConfigured: false,
      });
    }

    afterAll(async () => {
      if (databaseUrl) {
        const { db } = getDb(databaseUrl);
        if (createdOrderIds.length > 0) {
          await db.delete(orderItems).where(inArray(orderItems.orderId, createdOrderIds));
          await db.delete(orders).where(inArray(orders.id, createdOrderIds));
        }
        if (createdEntitlementIds.length > 0) {
          await db.delete(entitlements).where(inArray(entitlements.id, createdEntitlementIds));
        }
        if (createdUserIds.length > 0) {
          await db.delete(lessonCreditLedger).where(inArray(lessonCreditLedger.userId, createdUserIds));
        }
        if (createdProductIds.length > 0) {
          await db.delete(productTranslations).where(inArray(productTranslations.productId, createdProductIds));
          await db.delete(products).where(inArray(products.id, createdProductIds));
        }
        if (createdContactIds.length > 0) {
          await db.delete(contactMessages).where(inArray(contactMessages.id, createdContactIds));
        }
        if (createdAuditLogIds.length > 0) {
          await db.delete(auditLogs).where(inArray(auditLogs.id, createdAuditLogIds));
        }
        if (createdUserIds.length > 0) {
          await db.delete(users).where(inArray(users.id, createdUserIds));
        }
      }
      await closeDb();
    });

    it("encontra registros antigos por ILIKE e pagina com total real (alunos, pedidos, contatos e auditoria)", async () => {
      const { db } = getDb(databaseUrl!);
      const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
      const oldToken = `zuleica antiga ${suffix}`;
      const productToken = `corso${suffix}`;
      const contactToken = `contato${suffix}`;
      const auditToken = `OLD_LEGACY_${suffix}`;
      const resourceToken = `legacyres${suffix}`;
      const recentAuditAction = `RECENT_AUDIT_${suffix}`;

      // Ator ADMIN com 2FA verificado (exigido por audit:read_logs e billing:manage_finance_settings).
      const adminId = generateUuidV7();
      const adminEmail = `admin-pag-${suffix}@juliapontes.test`;
      const now = new Date();
      await db.insert(users).values({
        id: adminId,
        name: `Admin Paginação ${suffix}`,
        email: adminEmail,
        role: "ADMIN",
        preferredLocale: "pt",
        emailVerifiedAt: now,
        createdAt: now,
        updatedAt: now,
      });
      createdUserIds.push(adminId);
      const adminActor: AuthenticatedActor = {
        sessionId: generateUuidV7(),
        twoFactorEnabled: true,
        twoFactorVerifiedAt: now,
        user: {
          id: adminId,
          name: `Admin Paginação ${suffix}`,
          email: adminEmail,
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

      // Produto com traduções PT/IT para validar joins por página.
      const productId = generateUuidV7();
      await db.insert(products).values({
        id: productId,
        productType: "RECORDED_COURSE",
        priceCents: 19900,
        status: "PUBLISHED",
      });
      createdProductIds.push(productId);
      await db.insert(productTranslations).values([
        {
          id: generateUuidV7(),
          productId,
          locale: "pt",
          slug: `curso-antigo-${suffix}-pt`,
          title: `Corso ${productToken} PT`,
          subtitle: "Curso antigo para teste de busca",
          description: "Descrição do curso antigo",
          highlightsJson: [],
        },
        {
          id: generateUuidV7(),
          productId,
          locale: "it",
          slug: `curso-antigo-${suffix}-it`,
          title: `Corso ${productToken} IT`,
          subtitle: "Corso antico per test",
          description: "Descrizione del corso antico",
          highlightsJson: [],
        },
      ]);

      // 14 alunas recentes + 1 aluna antiga (2020) que fica fora da 1ª página.
      const fillerIds: string[] = [];
      for (let i = 0; i < 14; i++) {
        const id = generateUuidV7();
        const createdAt = new Date(now.getTime() - i * 1000);
        await db.insert(users).values({
          id,
          name: `Aluna Recente ${suffix} ${i}`,
          email: `recente.${suffix}.${i}@juliapontes.test`,
          role: "STUDENT",
          preferredLocale: "pt",
          emailVerifiedAt: createdAt,
          createdAt,
          updatedAt: createdAt,
        });
        fillerIds.push(id);
        createdUserIds.push(id);
      }

      const oldStudentId = generateUuidV7();
      const oldStudentEmail = `antiga.${suffix}@juliapontes.test`;
      const oldStudentCreatedAt = new Date("2020-01-15T10:00:00.000Z");
      await db.insert(users).values({
        id: oldStudentId,
        name: `Zuleica Antiga ${suffix}`,
        email: oldStudentEmail,
        role: "STUDENT",
        preferredLocale: "pt",
        emailVerifiedAt: oldStudentCreatedAt,
        createdAt: oldStudentCreatedAt,
        updatedAt: oldStudentCreatedAt,
      });
      createdUserIds.push(oldStudentId);

      const entitlementId = generateUuidV7();
      await db.insert(entitlements).values({
        id: entitlementId,
        userId: oldStudentId,
        productId,
        sourceType: "MANUAL_GRANT",
        sourceId: entitlementId,
        status: "ACTIVE",
        grantedAt: oldStudentCreatedAt,
        grantedByAdminId: adminId,
      });
      createdEntitlementIds.push(entitlementId);
      await db.insert(lessonCreditLedger).values({
        id: generateUuidV7(),
        userId: oldStudentId,
        delta: 3,
        reason: "ADMIN_MANUAL_GRANT",
        referenceId: entitlementId,
        createdAt: oldStudentCreatedAt,
      });

      // 12 pedidos recentes (empurram o pedido de 2020 para fora da 1ª página) + 1 pedido antigo com item.
      for (let i = 0; i < 12; i++) {
        const orderId = generateUuidV7();
        const createdAt = new Date(now.getTime() - i * 1000);
        await db.insert(orders).values({
          id: orderId,
          userId: fillerIds[i]!,
          status: "PENDING",
          subtotalCents: 5000,
          totalCents: 5000,
          paymentMethod: "PIX",
          idempotencyKey: generateUuidV7(),
          createdAt,
          updatedAt: createdAt,
        });
        createdOrderIds.push(orderId);
      }
      const oldOrderId = generateUuidV7();
      const oldOrderCreatedAt = new Date("2020-02-01T10:00:00.000Z");
      await db.insert(orders).values({
        id: oldOrderId,
        userId: oldStudentId,
        status: "PAID",
        subtotalCents: 19900,
        totalCents: 19900,
        paymentMethod: "PIX",
        idempotencyKey: generateUuidV7(),
        paidAt: oldOrderCreatedAt,
        createdAt: oldOrderCreatedAt,
        updatedAt: oldOrderCreatedAt,
      });
      createdOrderIds.push(oldOrderId);
      await db.insert(orderItems).values({
        id: generateUuidV7(),
        orderId: oldOrderId,
        productId,
        unitPriceCents: 19900,
        quantity: 1,
      });

      // 12 mensagens recentes + 1 mensagem antiga.
      for (let i = 0; i < 12; i++) {
        const id = generateUuidV7();
        const createdAt = new Date(now.getTime() - i * 1000);
        await db.insert(contactMessages).values({
          id,
          name: `Contato Recente ${suffix} ${i}`,
          email: `contato.${suffix}.${i}@juliapontes.test`,
          locale: "pt",
          subject: `Assunto recente ${i}`,
          message: `Mensagem recente ${i}`,
          ipHash: "test-ip-hash",
          createdAt,
        });
        createdContactIds.push(id);
      }
      const oldContactId = generateUuidV7();
      const oldContactCreatedAt = new Date("2020-03-01T10:00:00.000Z");
      await db.insert(contactMessages).values({
        id: oldContactId,
        name: `Mensagem Antiga ${suffix}`,
        email: `antiga.${suffix}@juliapontes.test`,
        locale: "pt",
        subject: `Dúvida antiga ${contactToken}`,
        message: `Texto enviado há muito tempo ${contactToken}`,
        ipHash: "test-ip-hash",
        createdAt: oldContactCreatedAt,
      });
      createdContactIds.push(oldContactId);

      // 15 logs recentes + 1 log antigo.
      for (let i = 0; i < 15; i++) {
        const id = generateUuidV7();
        const createdAt = new Date(now.getTime() - i * 1000);
        await db.insert(auditLogs).values({
          id,
          actorUserId: adminId,
          action: recentAuditAction,
          resourceType: "user",
          resourceId: null,
          metadataSafe: { sequence: i },
          ipHash: null,
          createdAt,
        });
        createdAuditLogIds.push(id);
      }
      const oldAuditId = generateUuidV7();
      const oldAuditCreatedAt = new Date("2020-04-01T10:00:00.000Z");
      await db.insert(auditLogs).values({
        id: oldAuditId,
        actorUserId: adminId,
        action: auditToken,
        resourceType: resourceToken,
        resourceId: oldStudentId,
        metadataSafe: { legacy: true },
        ipHash: null,
        createdAt: oldAuditCreatedAt,
      });
      createdAuditLogIds.push(oldAuditId);

      const service = createService();

      // ---------- ALUNOS ----------
      // Escopo pela sufixo único do teste para não sofrer interferência de escritas paralelas.
      const firstPage = await service.listStudents(adminActor, "pt", {
        search: suffix,
        page: 1,
        pageSize: 10,
      });
      expect(firstPage.ok).toBe(true);
      if (!firstPage.ok) return;
      expect(firstPage.data.page).toBe(1);
      expect(firstPage.data.pageSize).toBe(10);
      expect(firstPage.data.items.length).toBe(10);
      // 14 alunas recentes + 1 aluna antiga + 1 admin do teste = 16 registros com o sufixo.
      expect(firstPage.data.total).toBe(16);
      expect(firstPage.data.items.some((s) => s.id === oldStudentId)).toBe(false);
      const firstPageIds = firstPage.data.items.map((s) => s.id);

      const secondPage = await service.listStudents(adminActor, "pt", {
        search: suffix,
        page: 2,
        pageSize: 10,
      });
      expect(secondPage.ok).toBe(true);
      if (!secondPage.ok) return;
      expect(secondPage.data.total).toBe(firstPage.data.total);
      expect(secondPage.data.items.length).toBe(6);
      expect(secondPage.data.items.some((s) => firstPageIds.includes(s.id))).toBe(false);
      expect(secondPage.data.items.some((s) => s.id === oldStudentId)).toBe(true);

      // Busca por registro antigo retorna o registro (nome, e-mail e case-insensitive).
      const byName = await service.listStudents(adminActor, "pt", {
        search: `zuleica antiga ${suffix}`,
        page: 1,
        pageSize: 10,
      });
      expect(byName.ok).toBe(true);
      if (!byName.ok) return;
      expect(byName.data.total).toBe(1);
      const foundOld = byName.data.items[0];
      expect(foundOld?.id).toBe(oldStudentId);
      expect(foundOld?.creditBalance).toBe(3);
      expect(foundOld?.activeEntitlements).toHaveLength(1);
      expect(foundOld?.activeEntitlements[0]?.productTitle).toBe(`Corso ${productToken} PT`);

      const byEmail = await service.listStudents(adminActor, "pt", {
        search: oldStudentEmail.toUpperCase(),
        page: 1,
        pageSize: 10,
      });
      expect(byEmail.ok && byEmail.data.items[0]?.id).toBe(oldStudentId);

      const byLocaleIt = await service.listStudents(adminActor, "it", {
        search: oldToken,
        page: 1,
        pageSize: 10,
      });
      expect(byLocaleIt.ok && byLocaleIt.data.items[0]?.activeEntitlements[0]?.productTitle).toBe(
        `Corso ${productToken} IT`,
      );

      // Curinga `%` deve ser tratado como literal (sem casar com "Zuleica Antiga ...").
      const wildcard = await service.listStudents(adminActor, "pt", {
        search: `Zuleica%Antiga ${suffix}`,
        page: 1,
        pageSize: 10,
      });
      expect(wildcard.ok && wildcard.data.total).toBe(0);

      // ---------- PEDIDOS ----------
      const ordersPage1 = await service.listOrders(adminActor, {
        search: suffix,
        page: 1,
        pageSize: 10,
      });
      expect(ordersPage1.ok).toBe(true);
      if (!ordersPage1.ok) return;
      expect(ordersPage1.data.items.length).toBe(10);
      expect(ordersPage1.data.total).toBe(13);
      expect(ordersPage1.data.items.some((o) => o.id === oldOrderId)).toBe(false);

      const ordersPage2 = await service.listOrders(adminActor, {
        search: suffix,
        page: 2,
        pageSize: 10,
      });
      expect(ordersPage2.ok).toBe(true);
      if (ordersPage2.ok) {
        expect(ordersPage2.data.total).toBe(13);
        expect(ordersPage2.data.items.length).toBe(3);
        const page1Ids = new Set(ordersPage1.data.items.map((o) => o.id));
        expect(ordersPage2.data.items.some((o) => page1Ids.has(o.id))).toBe(false);
        expect(ordersPage2.data.items.some((o) => o.id === oldOrderId)).toBe(true);
      }

      const oldOrderByStudent = await service.listOrders(adminActor, {
        search: `zuleica antiga ${suffix}`,
        page: 1,
        pageSize: 10,
      });
      expect(oldOrderByStudent.ok).toBe(true);
      if (oldOrderByStudent.ok) {
        expect(oldOrderByStudent.data.total).toBe(1);
        expect(oldOrderByStudent.data.items[0]?.id).toBe(oldOrderId);
        expect(oldOrderByStudent.data.items[0]?.productTitles).toBe(`Corso ${productToken} PT`);
        expect(oldOrderByStudent.data.items[0]?.status).toBe("PAID");
      }

      // Busca pelo título do produto (EXISTS em order_items × product_translations).
      const oldOrderByProduct = await service.listOrders(adminActor, {
        search: productToken,
        page: 1,
        pageSize: 10,
      });
      expect(oldOrderByProduct.ok && oldOrderByProduct.data.items[0]?.id).toBe(oldOrderId);

      const paidFilter = await service.listOrders(adminActor, {
        search: oldToken,
        status: "PAID",
        page: 1,
        pageSize: 10,
      });
      expect(paidFilter.ok && paidFilter.data.total).toBe(1);
      const pendingFilter = await service.listOrders(adminActor, {
        search: oldToken,
        status: "PENDING",
        page: 1,
        pageSize: 10,
      });
      expect(pendingFilter.ok && pendingFilter.data.total).toBe(0);

      // ---------- MENSAGENS DE CONTATO ----------
      const contactsPage1 = await service.listContactMessages(adminActor, {
        search: suffix,
        page: 1,
        pageSize: 10,
      });
      expect(contactsPage1.ok).toBe(true);
      if (!contactsPage1.ok) return;
      expect(contactsPage1.data.items.length).toBe(10);
      expect(contactsPage1.data.total).toBe(13);
      expect(contactsPage1.data.items.some((m) => m.id === oldContactId)).toBe(false);

      const oldContact = await service.listContactMessages(adminActor, {
        search: contactToken,
        page: 1,
        pageSize: 10,
      });
      expect(oldContact.ok && oldContact.data.total).toBe(1);
      if (oldContact.ok) expect(oldContact.data.items[0]?.id).toBe(oldContactId);

      const contactsPage2 = await service.listContactMessages(adminActor, {
        search: suffix,
        page: 2,
        pageSize: 10,
      });
      if (contactsPage2.ok) {
        const page1Ids = new Set(contactsPage1.data.items.map((m) => m.id));
        expect(contactsPage2.data.total).toBe(13);
        expect(contactsPage2.data.items.length).toBe(3);
        expect(contactsPage2.data.items.some((m) => page1Ids.has(m.id))).toBe(false);
        expect(contactsPage2.data.items.some((m) => m.id === oldContactId)).toBe(true);
      }

      // ---------- AUDITORIA ----------
      const logsPage1 = await service.listAuditLogs(adminActor, {
        search: recentAuditAction,
        page: 1,
        pageSize: 10,
      });
      expect(logsPage1.ok).toBe(true);
      if (!logsPage1.ok) return;
      expect(logsPage1.data.items.length).toBe(10);
      expect(logsPage1.data.total).toBe(15);
      expect(logsPage1.data.items.some((l) => l.id === oldAuditId)).toBe(false);

      // Filtro de ação roda no SQL antes do LIMIT: acha o log antigo mesmo com 15 recentes.
      const oldLogByAction = await service.listAuditLogs(adminActor, {
        search: auditToken.toLowerCase(),
        page: 1,
        pageSize: 10,
      });
      expect(oldLogByAction.ok).toBe(true);
      if (oldLogByAction.ok) {
        expect(oldLogByAction.data.total).toBe(1);
        expect(oldLogByAction.data.items[0]?.id).toBe(oldAuditId);
        expect(oldLogByAction.data.items[0]?.actorEmail).toBe(adminEmail);
      }

      const oldLogByResource = await service.listAuditLogs(adminActor, {
        search: resourceToken,
        page: 1,
        pageSize: 10,
      });
      expect(oldLogByResource.ok && oldLogByResource.data.items[0]?.id).toBe(oldAuditId);

      const recentLogs = await service.listAuditLogs(adminActor, {
        search: recentAuditAction,
        page: 2,
        pageSize: 10,
      });
      expect(recentLogs.ok).toBe(true);
      if (recentLogs.ok) {
        expect(recentLogs.data.total).toBe(15);
        expect(recentLogs.data.items.length).toBe(5);
        const page1Ids = new Set(logsPage1.data.items.map((l) => l.id));
        expect(recentLogs.data.items.some((l) => page1Ids.has(l.id))).toBe(false);
      }

      // Confere persistência do índice criado pela migração 0011.
      const indexRows = await db.execute<{ indexname: string }>(
        sql`select indexname from pg_indexes where indexname in ('users_created_at_idx','audit_logs_created_at_idx','orders_created_at_idx')`,
      );
      const names = indexRows.rows.map((r) => r.indexname);
      expect(names).toEqual(
        expect.arrayContaining([
          "users_created_at_idx",
          "audit_logs_created_at_idx",
          "orders_created_at_idx",
        ]),
      );

      // Garante que o aluno antigo continua acessível por id direto (sanidade do seed).
      const [oldRow] = await db.select().from(users).where(eq(users.id, oldStudentId));
      expect(oldRow?.email).toBe(oldStudentEmail);

      // O snapshot do dashboard continua devolvendo `recentAuditLogs` como lista (máx. 12).
      const dashboard = await service.getDashboard(adminActor);
      expect(dashboard.ok).toBe(true);
      if (dashboard.ok) {
        expect(Array.isArray(dashboard.data.recentAuditLogs)).toBe(true);
        expect(dashboard.data.recentAuditLogs.length).toBeLessThanOrEqual(12);
      }
    });
  },
);
