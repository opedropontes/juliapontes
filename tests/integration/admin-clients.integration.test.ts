import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { ok } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  entitlements,
  lessonCreditLedger,
  orderItems,
  orders,
  passwordResetTokens,
  products,
  productTranslations,
  users,
} from "@/infrastructure/db/schema";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";
import type { EmailProviderPort } from "@/domain/ports/security.ports";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)("Integração PostgreSQL — Clientes: alunos e gratuitos (item 6 do PO)", () => {
  const createdUserIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdOrderIds: string[] = [];
  const auditIds: string[] = [];

  const cipher = new AesSecretCipherAdapter({
    encryptionKey: "dev_only_integration_encryption_key_min_32_chars",
    sessionSecret: "dev_only_integration_session_secret_min_32_chars",
  });
  const repo = new PgAdminRepository(databaseUrl ?? "");

  const ctx = { clientIp: "127.0.0.1", origin: "http://localhost:3001", userAgent: "vitest-admin-clients" };

  async function createProfile(): Promise<AdminService> {
    const sent: Array<{ toEmail: string; resetUrl: string }> = [];
    sentEmails = sent;
    const emailProvider = {
      sendPasswordResetEmail: async (input: { readonly toEmail: string; readonly resetUrl: string }) => {
        sent.push({ toEmail: input.toEmail, resetUrl: input.resetUrl });
        return ok(undefined);
      },
    } as unknown as EmailProviderPort;
    return new AdminService({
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
      emailProvider,
      appUrl: "https://app.juliapontes.test",
    });
  }

  let sentEmails: Array<{ toEmail: string; resetUrl: string }> = [];

  async function createAdminActor(): Promise<AuthenticatedActor> {
    const { db } = getDb(databaseUrl!);
    const now = new Date();
    const id = generateUuidV7();
    const email = `clients-admin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@juliapontes.test`;
    await db.insert(users).values({
      id,
      name: "Admin Clientes",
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
        name: "Admin Clientes",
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

  async function createProduct(suffix: string): Promise<{ productId: string; title: string }> {
    const { db } = getDb(databaseUrl!);
    const productId = generateUuidV7();
    const title = `Curso Clientes ${suffix}`;
    await db.insert(products).values({
      id: productId,
      productType: "RECORDED_COURSE",
      discipline: "ITALIAN",
      level: "ALL",
      priceCents: 49_700,
      creditsGranted: 2,
      status: "PUBLISHED",
    });
    await db.insert(productTranslations).values({
      id: generateUuidV7(),
      productId,
      locale: "pt",
      slug: `curso-clientes-${suffix}`,
      title,
      subtitle: "Subtítulo do curso de teste",
      description: "Descrição do curso de teste",
      highlightsJson: [],
    });
    createdProductIds.push(productId);
    return { productId, title };
  }

  afterAll(async () => {
    if (!databaseUrl) return;
    const { db } = getDb(databaseUrl);
    if (createdOrderIds.length > 0) {
      await db.delete(orderItems).where(inArray(orderItems.orderId, createdOrderIds));
      await db.delete(orders).where(inArray(orders.id, createdOrderIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(entitlements).where(inArray(entitlements.userId, createdUserIds));
      await db.delete(lessonCreditLedger).where(inArray(lessonCreditLedger.userId, createdUserIds));
      await db.delete(passwordResetTokens).where(inArray(passwordResetTokens.userId, createdUserIds));
      if (auditIds.length > 0) await db.delete(auditLogs).where(inArray(auditLogs.id, auditIds));
    }
    if (createdProductIds.length > 0) {
      await db.delete(productTranslations).where(inArray(productTranslations.productId, createdProductIds));
      await db.delete(products).where(inArray(products.id, createdProductIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await closeDb();
  });

  it("cria cliente (FREE), concede matrícula manual (STUDENT), lista com filtro/busca e revoga", async () => {
    const service = await createProfile();
    const admin = await createAdminActor();
    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const clientEmail = `cliente-${suffix}@juliapontes.test`;
    const { productId, title } = await createProduct(suffix);

    // CPF inválido → 400 antes de gravar
    const badCpf = await service.createClient(
      admin,
      { name: "Cliente CPF Ruim", email: `bad-${suffix}@juliapontes.test`, cpf: "111.111.111-11", locale: "pt" },
      ctx,
    );
    expect(badCpf.ok).toBe(false);
    if (!badCpf.ok) {
      expect(badCpf.error.httpStatus).toBe(400);
      expect(badCpf.error.messageKey).toBe("auth.errors.cpfInvalid");
    }

    // Criação manual (convite por e-mail, CPF cifrado, sem senha)
    const created = await service.createClient(
      admin,
      {
        name: `Maria Cliente ${suffix}`,
        email: clientEmail,
        phone: "+55 (11) 99999-0000",
        cpf: "529.982.247-25",
        locale: "pt",
      },
      ctx,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdUserIds.push(created.data.id);
    expect(created.data.kind).toBe("FREE");
    expect(created.data.email).toBe(clientEmail);

    const { db } = getDb(databaseUrl!);
    const userRow = await db.select().from(users).where(eq(users.id, created.data.id));
    expect(userRow[0]?.role).toBe("STUDENT");
    expect(userRow[0]?.passwordHash).toBeNull();
    expect(userRow[0]?.emailVerifiedAt).toBeNull();
    expect(userRow[0]?.cpfCnpjEncrypted).not.toBeNull();
    expect(userRow[0]?.cpfCnpjEncrypted).not.toContain("52998224725");
    const decrypted = cipher.decrypt(userRow[0]!.cpfCnpjEncrypted!);
    expect(decrypted.ok && decrypted.data).toBe("52998224725");

    const tokens = await db
      .select({ id: passwordResetTokens.id })
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, created.data.id));
    expect(tokens.length).toBe(1);
    expect(sentEmails.some((m) => m.toEmail === clientEmail && m.resetUrl.includes("/pt/redefinir-senha?token="))).toBe(
      true,
    );

    // E-mail duplicado (case-insensitive) → 409
    const dup = await service.createClient(
      admin,
      { name: "Outra Pessoa", email: clientEmail.toUpperCase(), cpf: "529.982.247-25", locale: "pt" },
      ctx,
    );
    expect(dup.ok).toBe(false);
    if (!dup.ok) {
      expect(dup.error.httpStatus).toBe(409);
      expect(dup.error.messageKey).toBe("adminStudio.clients.errors.emailTaken");
    }

    // Lista: busca por nome/telefone/e-mail, filtro FREE e STUDENT
    const freeList = await service.listClients(admin, {
      search: suffix,
      type: "FREE",
      page: 1,
      pageSize: 10,
    });
    expect(freeList.ok).toBe(true);
    if (freeList.ok) {
      expect(freeList.data.items.some((c) => c.id === created.data.id && c.kind === "FREE")).toBe(true);
    }
    const studentListBefore = await service.listClients(admin, {
      search: clientEmail,
      type: "STUDENT",
      page: 1,
      pageSize: 10,
    });
    expect(studentListBefore.ok).toBe(true);
    if (studentListBefore.ok) expect(studentListBefore.data.total).toBe(0);

    const byPhone = await service.listClients(admin, { search: "99999-0000", type: "ALL", page: 1, pageSize: 50 });
    expect(byPhone.ok).toBe(true);
    if (byPhone.ok) expect(byPhone.data.items.some((c) => c.id === created.data.id)).toBe(true);

    // Concede acesso (matrícula manual) → vira STUDENT e detalhe lista o entitlement
    const granted = await service.grantManualEnrollment(
      admin,
      { userId: created.data.id, productId, cohortId: null, grantCredits: 0 },
      ctx,
    );
    expect(granted.ok).toBe(true);

    const studentList = await service.listClients(admin, {
      search: clientEmail,
      type: "STUDENT",
      page: 1,
      pageSize: 10,
    });
    expect(studentList.ok).toBe(true);
    if (studentList.ok) {
      const row = studentList.data.items.find((c) => c.id === created.data.id);
      expect(row?.kind).toBe("STUDENT");
      expect(row?.activeEntitlementsCount).toBe(1);
      expect(row?.creditBalance).toBe(2);
    }
    const freeListAfter = await service.listClients(admin, {
      search: clientEmail,
      type: "FREE",
      page: 1,
      pageSize: 10,
    });
    expect(freeListAfter.ok).toBe(true);
    if (freeListAfter.ok) expect(freeListAfter.data.total).toBe(0);

    // Pedido resumido aparece no detalhe
    const orderId = generateUuidV7();
    createdOrderIds.push(orderId);
    await db.insert(orders).values({
      id: orderId,
      userId: created.data.id,
      status: "PAID",
      subtotalCents: 49_700,
      discountCents: 0,
      totalCents: 49_700,
      paymentMethod: "PIX",
      idempotencyKey: `idem-clients-${suffix}`,
      paidAt: new Date(),
    });
    await db.insert(orderItems).values({
      id: generateUuidV7(),
      orderId,
      productId,
      cohortId: null,
      unitPriceCents: 49_700,
      quantity: 1,
    });

    const detail = await service.getClientDetail(admin, created.data.id, "pt");
    expect(detail.ok).toBe(true);
    if (detail.ok) {
      expect(detail.data.kind).toBe("STUDENT");
      expect(detail.data.phone).toBe("+55 (11) 99999-0000");
      expect(detail.data.creditBalance).toBe(2);
      expect(detail.data.entitlements).toHaveLength(1);
      expect(detail.data.entitlements[0]).toMatchObject({
        productId,
        productTitle: title,
        sourceType: "MANUAL_GRANT",
        status: "ACTIVE",
      });
      expect(detail.data.orders).toHaveLength(1);
      expect(detail.data.orders[0]).toMatchObject({ id: orderId, status: "PAID", productTitles: title });
      const entitlementId = detail.data.entitlements[0]!.id;

      // Revoga → volta a FREE e detalhe mantém o entitlement como REVOKED
      const revoked = await service.updateEntitlementStatus(admin, entitlementId, "REVOKED", ctx);
      expect(revoked.ok).toBe(true);

      const detailAfter = await service.getClientDetail(admin, created.data.id, "pt");
      expect(detailAfter.ok).toBe(true);
      if (detailAfter.ok) {
        expect(detailAfter.data.kind).toBe("FREE");
        expect(detailAfter.data.entitlements[0]?.status).toBe("REVOKED");
      }
      const freeAfterRevoke = await service.listClients(admin, {
        search: clientEmail,
        type: "FREE",
        page: 1,
        pageSize: 10,
      });
      expect(freeAfterRevoke.ok).toBe(true);
      if (freeAfterRevoke.ok) expect(freeAfterRevoke.data.total).toBe(1);
    }

    // Detalhe de inexistente/ inválido / não-cliente → 404
    const unknown = await service.getClientDetail(admin, generateUuidV7(), "pt");
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error.httpStatus).toBe(404);
    const adminAsClient = await service.getClientDetail(admin, admin.user.id, "pt");
    expect(adminAsClient.ok).toBe(false);
    if (!adminAsClient.ok) expect(adminAsClient.error.httpStatus).toBe(404);

    // Auditoria
    const auditRows = await db
      .select({ id: auditLogs.id, action: auditLogs.action })
      .from(auditLogs)
      .where(eq(auditLogs.actorUserId, admin.user.id));
    auditIds.push(...auditRows.map((r) => r.id));
    expect(auditRows.some((r) => r.action === "CLIENT_CREATED")).toBe(true);
  });
});
