import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AdminReportsService } from "@/application/admin/admin-reports.service";
import { AdminService } from "@/application/admin/admin.service";
import type { EmailProviderPort } from "@/domain/ports/security.ports";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { ok } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { PgAdminReportsRepository } from "@/infrastructure/admin/pg-admin-reports.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  coupons,
  offerCampaigns,
  orderItems,
  orders,
  products,
  productTranslations,
  subscriptions,
  users,
} from "@/infrastructure/db/schema";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

/**
 * Integração PostgreSQL real dos relatórios comerciais (ADR-0015 — item 11 do PO).
 * Janela isolada em 2030 (mês atual = março/2030 × comparação = 1–15/fev/2030; `NOW` fixo em
 * 2030-03-15T12:00:00Z) para que dados de seed/outros testes em 2026 não interfiram nas somas.
 */
const databaseUrl = process.env.DATABASE_URL;
const NOW = new Date("2030-03-15T12:00:00.000Z");
const DAY = 86_400_000;
const SUFFIX = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
const MARIA_EMAIL = `relmaria-${SUFFIX}@juliapontes.test`;
const JOAO_EMAIL = `reljoao-${SUFFIX}@juliapontes.test`;
const ANA_EMAIL = `relana-${SUFFIX}@juliapontes.test`;
const COUPON_CODE = `BEMV-${SUFFIX}`;
const CAMPAIGN_NAME = `Black ${SUFFIX}`;
const P1_TITLE_PT = `Curso Italiano ${SUFFIX}`;
const P1_TITLE_IT = `Corso Italiano ${SUFFIX}`;
const P2_TITLE_PT = `Curso Português ${SUFFIX}`;
const P2_TITLE_IT = `Corso Portoghese ${SUFFIX}`;
const S1_TITLE_PT = `Clube Mensal ${SUFFIX}`;
const S1_TITLE_IT = `Club Mensile ${SUFFIX}`;
const S2_TITLE_PT = `Clube Anual ${SUFFIX}`;
const S2_TITLE_IT = `Club Annuale ${SUFFIX}`;

describe.skipIf(!databaseUrl)("Integração PostgreSQL — Relatórios comerciais (item 11)", () => {
  const created = {
    users: [] as string[],
    products: [] as string[],
    orders: [] as string[],
    subscriptions: [] as string[],
    coupons: [] as string[],
    campaigns: [] as string[],
  };

  const cipher = new AesSecretCipherAdapter({
    encryptionKey: "dev_only_integration_encryption_key_min_32_chars",
    sessionSecret: "dev_only_integration_session_secret_min_32_chars",
  });
  const reportsRepo = new PgAdminReportsRepository(databaseUrl ?? "");
  const reportsService = new AdminReportsService({
    repo: reportsRepo,
    clock: { now: () => NOW },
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
    clock: { now: () => NOW },
    envMediaKeys: {},
    resendConfigured: false,
    emailProvider: { sendPasswordResetEmail: async () => ok(undefined) } as unknown as EmailProviderPort,
    appUrl: "https://app.juliapontes.test",
  });

  let adminActor: AuthenticatedActor;
  let mariaId = "";
  let joaoId = "";
  let anaId = "";
  let p1 = "";
  let p2 = "";
  let p3 = "";
  let s1 = "";
  let s2 = "";
  let c1 = "";
  let k1 = "";
  const subIds: Record<string, string> = {};

  function makeActor(
    role: "ADMIN" | "EDITOR",
    id: string,
    email: string,
    twoFactorVerified = true,
  ): AuthenticatedActor {
    return {
      sessionId: generateUuidV7(),
      twoFactorEnabled: true,
      twoFactorVerifiedAt: twoFactorVerified ? NOW : null,
      user: {
        id,
        name: "Admin Relatórios",
        email,
        passwordHash: null,
        emailVerifiedAt: NOW,
        role,
        preferredLocale: "pt",
        phone: null,
        birthDate: null,
        guardianName: null,
        guardianEmail: null,
        guardianConsentAt: null,
        acceptedTermsAt: NOW,
        marketingConsentAt: null,
        anonymizedAt: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    };
  }

  async function insertUser(name: string, email: string, role: "STUDENT" | "ADMIN"): Promise<string> {
    const { db } = getDb(databaseUrl!);
    const id = generateUuidV7();
    await db.insert(users).values({
      id,
      name,
      email,
      role,
      preferredLocale: "pt",
      emailVerifiedAt: NOW,
      createdAt: NOW,
      updatedAt: NOW,
    });
    created.users.push(id);
    return id;
  }

  async function insertProduct(input: {
    readonly productType: "RECORDED_COURSE" | "DIGITAL_MATERIAL" | "SUBSCRIPTION_PLAN";
    readonly priceCents: number;
    readonly billingInterval?: "ONE_TIME" | "MONTHLY" | "ANNUAL";
    readonly slug: string;
    readonly titlePt: string;
    readonly titleIt: string;
  }): Promise<string> {
    const { db } = getDb(databaseUrl!);
    const id = generateUuidV7();
    await db.insert(products).values({
      id,
      productType: input.productType,
      discipline: "ITALIAN",
      level: "ALL",
      priceCents: input.priceCents,
      billingInterval: input.billingInterval ?? "ONE_TIME",
      status: "PUBLISHED",
    });
    await db.insert(productTranslations).values([
      {
        id: generateUuidV7(),
        productId: id,
        locale: "pt",
        slug: `${input.slug}-pt`,
        title: input.titlePt,
        subtitle: "Subtítulo do teste",
        description: "Descrição do teste",
        highlightsJson: [],
      },
      {
        id: generateUuidV7(),
        productId: id,
        locale: "it",
        slug: `${input.slug}-it`,
        title: input.titleIt,
        subtitle: "Sottotitolo del test",
        description: "Descrizione del test",
        highlightsJson: [],
      },
    ]);
    created.products.push(id);
    return id;
  }

  async function insertOrder(input: {
    readonly userId: string;
    readonly status: "PAID" | "PENDING" | "FAILED" | "REFUNDED";
    readonly subtotalCents: number;
    readonly discountCents?: number;
    readonly totalCents: number;
    readonly paymentMethod?: "PIX" | "CREDIT_CARD" | "BOLETO";
    readonly createdAt: string;
    readonly paidAt?: string;
    readonly couponId?: string;
    readonly campaignId?: string;
    readonly items: readonly { readonly productId: string; readonly unitPriceCents: number; readonly quantity?: number }[];
  }): Promise<string> {
    const { db } = getDb(databaseUrl!);
    const id = generateUuidV7();
    const createdAt = new Date(input.createdAt);
    await db.insert(orders).values({
      id,
      userId: input.userId,
      couponId: input.couponId ?? null,
      campaignId: input.campaignId ?? null,
      status: input.status,
      subtotalCents: input.subtotalCents,
      discountCents: input.discountCents ?? 0,
      totalCents: input.totalCents,
      paymentMethod: input.paymentMethod ?? "PIX",
      idempotencyKey: `idem-rel-${id}`,
      paidAt: input.paidAt ? new Date(input.paidAt) : null,
      createdAt,
      updatedAt: createdAt,
    });
    for (const item of input.items) {
      await db.insert(orderItems).values({
        id: generateUuidV7(),
        orderId: id,
        productId: item.productId,
        cohortId: null,
        unitPriceCents: item.unitPriceCents,
        quantity: item.quantity ?? 1,
      });
    }
    created.orders.push(id);
    return id;
  }

  async function insertSubscription(input: {
    readonly key: string;
    readonly userId: string;
    readonly productId: string;
    readonly status: "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED";
    readonly createdAt: string;
    readonly updatedAt: string;
    readonly cancelAtPeriodEnd?: boolean;
  }): Promise<string> {
    const { db } = getDb(databaseUrl!);
    const id = generateUuidV7();
    subIds[input.key] = id;
    await db.insert(subscriptions).values({
      id,
      userId: input.userId,
      productId: input.productId,
      provider: "ASAAS",
      providerSubscriptionId: `sub-rel-${SUFFIX}-${input.key}`,
      status: input.status,
      currentPeriodStart: input.createdAt >= "2030-03-01" ? new Date("2030-03-01T00:00:00.000Z") : new Date("2030-02-01T00:00:00.000Z"),
      currentPeriodEnd: new Date("2030-04-01T00:00:00.000Z"),
      cancelAtPeriodEnd: input.cancelAtPeriodEnd ?? false,
      createdAt: new Date(input.createdAt),
      updatedAt: new Date(input.updatedAt),
    });
    created.subscriptions.push(id);
    return id;
  }

  beforeAll(async () => {
    const adminId = await insertUser("Admin Relatórios", `reladmin-${SUFFIX}@juliapontes.test`, "ADMIN");
    adminActor = makeActor("ADMIN", adminId, `reladmin-${SUFFIX}@juliapontes.test`);
    mariaId = await insertUser("Maria Aluna", MARIA_EMAIL, "STUDENT");
    joaoId = await insertUser("João Aluno", JOAO_EMAIL, "STUDENT");
    anaId = await insertUser("Ana Aluna", ANA_EMAIL, "STUDENT");

    p1 = await insertProduct({
      productType: "RECORDED_COURSE",
      priceCents: 80_000,
      slug: `curso-it-${SUFFIX}`,
      titlePt: P1_TITLE_PT,
      titleIt: P1_TITLE_IT,
    });
    p2 = await insertProduct({
      productType: "RECORDED_COURSE",
      priceCents: 50_000,
      slug: `curso-pt-${SUFFIX}`,
      titlePt: P2_TITLE_PT,
      titleIt: P2_TITLE_IT,
    });
    p3 = await insertProduct({
      productType: "DIGITAL_MATERIAL",
      priceCents: 10_000,
      slug: `material-${SUFFIX}`,
      titlePt: `Material Digital ${SUFFIX}`,
      titleIt: `Materiale Digitale ${SUFFIX}`,
    });
    s1 = await insertProduct({
      productType: "SUBSCRIPTION_PLAN",
      priceCents: 9_970,
      billingInterval: "MONTHLY",
      slug: `clube-mensal-${SUFFIX}`,
      titlePt: S1_TITLE_PT,
      titleIt: S1_TITLE_IT,
    });
    s2 = await insertProduct({
      productType: "SUBSCRIPTION_PLAN",
      priceCents: 120_000,
      billingInterval: "ANNUAL",
      slug: `clube-anual-${SUFFIX}`,
      titlePt: S2_TITLE_PT,
      titleIt: S2_TITLE_IT,
    });

    const { db } = getDb(databaseUrl!);
    c1 = generateUuidV7();
    await db.insert(coupons).values({
      id: c1,
      code: COUPON_CODE,
      discountType: "FIXED_CENTS",
      discountValue: 8_000,
      isActive: true,
    });
    created.coupons.push(c1);
    k1 = generateUuidV7();
    await db.insert(offerCampaigns).values({
      id: k1,
      name: CAMPAIGN_NAME,
      discountType: "FIXED_CENTS",
      discountValue: 10_000,
      startsAt: new Date("2030-02-25T00:00:00.000Z"),
      endsAt: new Date("2030-03-20T00:00:00.000Z"),
      isActive: true,
    });
    created.campaigns.push(k1);

    // --- Pedidos: março/2030 (período atual, janela 03-01 00:00 → 03-15 12:00) ---
    await insertOrder({
      userId: mariaId, status: "PAID", subtotalCents: 80_000, discountCents: 8_000, totalCents: 72_000,
      createdAt: "2030-03-02T09:00:00.000Z", paidAt: "2030-03-02T10:00:00.000Z", couponId: c1,
      items: [{ productId: p1, unitPriceCents: 80_000 }],
    });
    await insertOrder({
      userId: mariaId, status: "PAID", subtotalCents: 50_000, totalCents: 50_000, paymentMethod: "CREDIT_CARD",
      createdAt: "2030-03-05T09:00:00.000Z", paidAt: "2030-03-05T10:00:00.000Z",
      items: [{ productId: p2, unitPriceCents: 50_000 }],
    });
    await insertOrder({
      userId: joaoId, status: "PAID", subtotalCents: 130_000, discountCents: 10_000, totalCents: 120_000,
      createdAt: "2030-03-10T09:00:00.000Z", paidAt: "2030-03-10T10:00:00.000Z", campaignId: k1,
      items: [
        { productId: p1, unitPriceCents: 80_000 },
        { productId: p2, unitPriceCents: 50_000 },
      ],
    });
    await insertOrder({
      userId: anaId, status: "PAID", subtotalCents: 10_000, totalCents: 10_000,
      createdAt: "2030-03-12T09:00:00.000Z", paidAt: "2030-03-12T10:00:00.000Z",
      items: [{ productId: p3, unitPriceCents: 10_000 }],
    });
    await insertOrder({
      userId: anaId, status: "PAID", subtotalCents: 20_000, totalCents: 20_000, paymentMethod: "BOLETO",
      createdAt: "2030-03-14T09:00:00.000Z", paidAt: "2030-03-14T10:00:00.000Z",
      items: [{ productId: p3, unitPriceCents: 10_000, quantity: 2 }],
    });
    await insertOrder({
      userId: joaoId, status: "REFUNDED", subtotalCents: 50_000, totalCents: 50_000,
      createdAt: "2030-03-08T09:00:00.000Z", paidAt: "2030-03-08T10:00:00.000Z",
      items: [{ productId: p2, unitPriceCents: 50_000 }],
    });
    await insertOrder({
      userId: mariaId, status: "PENDING", subtotalCents: 80_000, totalCents: 80_000,
      createdAt: new Date(NOW.getTime() - 12 * DAY).toISOString(),
      items: [{ productId: p1, unitPriceCents: 80_000 }],
    });
    await insertOrder({
      userId: anaId, status: "FAILED", subtotalCents: 10_000, totalCents: 10_000,
      createdAt: "2030-03-11T09:00:00.000Z",
      items: [{ productId: p3, unitPriceCents: 10_000 }],
    });
    await insertOrder({
      userId: joaoId, status: "PENDING", subtotalCents: 50_000, totalCents: 50_000,
      createdAt: "2030-03-15T08:00:00.000Z", // 4 h antes de NOW → ainda não é abandono (> 24 h)
      items: [{ productId: p2, unitPriceCents: 50_000 }],
    });

    // --- Pedidos: fevereiro/2030 (comparação, janela 02-01 00:00 → 02-15 12:00) ---
    await insertOrder({
      userId: mariaId, status: "PAID", subtotalCents: 80_000, totalCents: 80_000,
      createdAt: "2030-02-05T09:00:00.000Z", paidAt: "2030-02-05T10:00:00.000Z",
      items: [{ productId: p1, unitPriceCents: 80_000 }],
    });
    await insertOrder({
      userId: anaId, status: "PAID", subtotalCents: 20_000, totalCents: 20_000,
      createdAt: "2030-02-06T09:00:00.000Z", paidAt: "2030-02-06T10:00:00.000Z",
      items: [{ productId: p3, unitPriceCents: 10_000, quantity: 2 }],
    });
    await insertOrder({
      userId: joaoId, status: "PAID", subtotalCents: 100_000, totalCents: 100_000,
      createdAt: "2030-02-10T09:00:00.000Z", paidAt: "2030-02-10T10:00:00.000Z",
      items: [{ productId: p2, unitPriceCents: 50_000, quantity: 2 }],
    });

    // --- Pedido fora de ambos os períodos (janeiro/2030) — deve ser ignorado ---
    await insertOrder({
      userId: mariaId, status: "PAID", subtotalCents: 500_000, totalCents: 500_000,
      createdAt: "2030-01-15T09:00:00.000Z", paidAt: "2030-01-15T10:00:00.000Z",
      items: [{ productId: p1, unitPriceCents: 500_000 }],
    });

    // --- Assinaturas recorrentes ---
    await insertSubscription({
      key: "SUB1", userId: mariaId, productId: s1, status: "ACTIVE",
      createdAt: "2030-01-10T09:00:00.000Z", updatedAt: "2030-01-10T09:00:00.000Z",
    });
    await insertSubscription({
      key: "SUB2", userId: joaoId, productId: s2, status: "ACTIVE", cancelAtPeriodEnd: true,
      createdAt: "2030-02-05T09:00:00.000Z", updatedAt: "2030-02-05T09:00:00.000Z",
    });
    await insertSubscription({
      key: "SUB3", userId: anaId, productId: s1, status: "CANCELED",
      createdAt: "2030-01-20T09:00:00.000Z", updatedAt: "2030-03-08T10:00:00.000Z",
    });
    await insertSubscription({
      key: "SUB4", userId: anaId, productId: s2, status: "TRIALING",
      createdAt: "2030-03-06T09:00:00.000Z", updatedAt: "2030-03-06T09:00:00.000Z",
    });
    await insertSubscription({
      key: "SUB5", userId: joaoId, productId: s1, status: "PAST_DUE",
      createdAt: "2030-01-25T09:00:00.000Z", updatedAt: "2030-02-01T10:00:00.000Z",
    });
  });

  afterAll(async () => {
    if (!databaseUrl) return;
    const { db } = getDb(databaseUrl);
    if (created.orders.length > 0) {
      await db.delete(orderItems).where(inArray(orderItems.orderId, created.orders));
      await db.delete(orders).where(inArray(orders.id, created.orders));
    }
    if (created.subscriptions.length > 0) {
      await db.delete(subscriptions).where(inArray(subscriptions.id, created.subscriptions));
    }
    if (created.coupons.length > 0) {
      await db.delete(coupons).where(inArray(coupons.id, created.coupons));
    }
    if (created.campaigns.length > 0) {
      await db.delete(offerCampaigns).where(inArray(offerCampaigns.id, created.campaigns));
    }
    if (created.products.length > 0) {
      await db.delete(productTranslations).where(inArray(productTranslations.productId, created.products));
      await db.delete(products).where(inArray(products.id, created.products));
    }
    if (created.users.length > 0) {
      await db.delete(users).where(inArray(users.id, created.users));
    }
    await closeDb();
  });

  it("overview (R1/R4/R6): totais de vendas, conversão do checkout, Δ% e série diária", async () => {
    const res = await reportsService.getOverview(adminActor, {
      period: { preset: "current_month" },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const data = res.data;

    expect(data.period).toEqual({
      from: "2030-03-01T00:00:00.000Z",
      to: "2030-03-15T12:00:00.000Z",
      labelKey: "adminStudio.reports.period.currentMonth",
    });
    expect(data.comparison).toEqual({
      from: "2030-02-01T00:00:00.000Z",
      to: "2030-02-15T12:00:00.000Z",
      labelKey: "adminStudio.reports.period.previousMonth",
    });
    expect(data.granularity).toBe("day");

    expect(data.metrics.grossRevenueCents).toEqual({ value: 272_000, previous: 200_000, deltaPct: 36 });
    expect(data.metrics.netRevenueCents).toEqual({ value: 222_000, previous: 200_000, deltaPct: 11 });
    expect(data.metrics.paidOrdersCount).toEqual({ value: 5, previous: 3, deltaPct: 66.67 });
    expect(data.metrics.averageTicketCents).toEqual({ value: 54_400, previous: 66_667, deltaPct: -18.4 });
    expect(data.metrics.discountsCents).toEqual({ value: 18_000, previous: 0, deltaPct: null });
    expect(data.metrics.refundsCents).toEqual({ value: 50_000, previous: 0, deltaPct: null });
    expect(data.metrics.chargebacksCents).toEqual({ value: 0, previous: 0, deltaPct: null });
    expect(data.metrics.createdOrdersCount).toEqual({ value: 9, previous: 3, deltaPct: 200 });
    expect(data.metrics.paidCreatedOrdersCount).toEqual({ value: 5, previous: 3, deltaPct: 66.67 });
    expect(data.metrics.conversionRatePct).toEqual({ value: 55.56, previous: 100, deltaPct: -44.44 });
    expect(data.metrics.failedOrdersCount).toEqual({ value: 1, previous: 0, deltaPct: null });
    expect(data.metrics.pendingOrdersCount).toEqual({ value: 2, previous: 0, deltaPct: null });
    expect(data.metrics.abandonedPendingCount).toEqual({ value: 1, previous: 0, deltaPct: null });

    expect(data.series).toEqual([
      { bucket: "2030-03-02", revenueCents: 72_000, paidOrdersCount: 1 },
      { bucket: "2030-03-05", revenueCents: 50_000, paidOrdersCount: 1 },
      { bucket: "2030-03-10", revenueCents: 120_000, paidOrdersCount: 1 },
      { bucket: "2030-03-12", revenueCents: 10_000, paidOrdersCount: 1 },
      { bucket: "2030-03-14", revenueCents: 20_000, paidOrdersCount: 1 },
    ]);
  });

  it("overview: período sem dados (junho/2019) devolve zeros e série vazia", async () => {
    const res = await reportsService.getOverview(adminActor, {
      period: { preset: "month", month: 6, year: 2019 },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.metrics.grossRevenueCents).toEqual({ value: 0, previous: 0, deltaPct: null });
    expect(res.data.metrics.conversionRatePct).toEqual({ value: 0, previous: 0, deltaPct: null });
    expect(res.data.metrics.paidOrdersCount).toEqual({ value: 0, previous: 0, deltaPct: null });
    expect(res.data.series).toEqual([]);
  });

  it("sales (R2): receita por produto com unidades, participação e Δ% vs comparação", async () => {
    const res = await reportsService.getSalesByProduct(adminActor, {
      period: { preset: "current_month" },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.metrics.productRevenueCents).toEqual({ value: 290_000, previous: 200_000, deltaPct: 45 });
    expect(res.data.metrics.unitsSold).toEqual({ value: 7, previous: 5, deltaPct: 40 });
    expect(res.data.products).toEqual([
      {
        productId: p1,
        titlePt: P1_TITLE_PT,
        titleIt: P1_TITLE_IT,
        revenueCents: 160_000,
        unitsSold: 2,
        ordersCount: 2,
        sharePct: 55.17,
        previousRevenueCents: 80_000,
        deltaPct: 100,
      },
      {
        productId: p2,
        titlePt: P2_TITLE_PT,
        titleIt: P2_TITLE_IT,
        revenueCents: 100_000,
        unitsSold: 2,
        ordersCount: 2,
        sharePct: 34.48,
        previousRevenueCents: 100_000,
        deltaPct: 0,
      },
      {
        productId: p3,
        titlePt: `Material Digital ${SUFFIX}`,
        titleIt: `Materiale Digitale ${SUFFIX}`,
        revenueCents: 30_000,
        unitsSold: 3,
        ordersCount: 2,
        sharePct: 10.34,
        previousRevenueCents: 20_000,
        deltaPct: 50,
      },
    ]);
  });

  it("subscriptions (R7/R8): MRR/ARR, base, novas/canceladas, churn e coortes", async () => {
    const res = await reportsService.getSubscriptionsReport(adminActor, {
      period: { preset: "current_month" },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.metrics.mrrCents).toEqual({ value: 19_970, previous: 29_940, deltaPct: -33.3 });
    expect(res.data.metrics.arrCents).toEqual({ value: 239_640, previous: 359_280, deltaPct: -33.3 });
    expect(res.data.metrics.activeSubscriptionsCount).toEqual({ value: 2, previous: 3, deltaPct: -33.33 });
    expect(res.data.metrics.trialingSubscriptionsCount).toEqual({ value: 1, previous: 0, deltaPct: null });
    expect(res.data.metrics.pastDueSubscriptionsCount).toEqual({ value: 1, previous: 1, deltaPct: 0 });
    expect(res.data.metrics.cancelAtPeriodEndCount).toEqual({ value: 1, previous: 1, deltaPct: 0 });
    expect(res.data.metrics.newSubscriptionsCount).toEqual({ value: 1, previous: 1, deltaPct: 0 });
    expect(res.data.metrics.canceledSubscriptionsCount).toEqual({ value: 1, previous: 0, deltaPct: null });
    expect(res.data.metrics.churnRatePct).toEqual({ value: 33.33, previous: 0, deltaPct: null });
    expect(res.data.metrics.canceledMrrCents).toEqual({ value: 9_970, previous: 0, deltaPct: null });
    expect(res.data.metrics.revenueChurnRatePct).toEqual({ value: 33.3, previous: 0, deltaPct: null });

    const cohorts2030 = res.data.cohorts.filter((cohort) => cohort.month.startsWith("2030-"));
    expect(cohorts2030).toEqual([
      { month: "2030-01", total: 3, active: 1, retentionPct: 33.33 },
      { month: "2030-02", total: 1, active: 1, retentionPct: 100 },
      { month: "2030-03", total: 1, active: 0, retentionPct: 0 },
    ]);
  });

  it("abc (R10 clientes): classifica A/B/C por acumulado e compara com o período anterior", async () => {
    const res = await reportsService.getAbcCurve(adminActor, {
      dimension: "customer",
      period: { preset: "current_month" },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.dimension).toBe("customer");
    expect(res.data.metrics.totalRevenueCents).toEqual({ value: 272_000, previous: 200_000, deltaPct: 36 });
    expect(res.data.metrics.entitiesCount).toEqual({ value: 3, previous: 3, deltaPct: 0 });
    expect(res.data.classes).toEqual([
      { abcClass: "A", entitiesCount: 2, revenueCents: 242_000, sharePct: 88.97 },
      { abcClass: "B", entitiesCount: 1, revenueCents: 30_000, sharePct: 11.03 },
      { abcClass: "C", entitiesCount: 0, revenueCents: 0, sharePct: 0 },
    ]);
    expect(res.data.items).toEqual([
      {
        rank: 1, entityId: mariaId, name: "Maria Aluna", email: MARIA_EMAIL,
        titlePt: null, titleIt: null, revenueCents: 122_000, ordersCount: 2,
        sharePct: 44.85, cumulativePct: 44.85, abcClass: "A",
        previousRevenueCents: 80_000, deltaPct: 52.5,
      },
      {
        rank: 2, entityId: joaoId, name: "João Aluno", email: JOAO_EMAIL,
        titlePt: null, titleIt: null, revenueCents: 120_000, ordersCount: 1,
        sharePct: 44.12, cumulativePct: 88.97, abcClass: "A",
        previousRevenueCents: 100_000, deltaPct: 20,
      },
      {
        rank: 3, entityId: anaId, name: "Ana Aluna", email: ANA_EMAIL,
        titlePt: null, titleIt: null, revenueCents: 30_000, ordersCount: 2,
        sharePct: 11.03, cumulativePct: 100, abcClass: "B",
        previousRevenueCents: 20_000, deltaPct: 50,
      },
    ]);
  });

  it("abc (R11 produtos): itens de pedidos PAID (unit × qty) classificados A/B", async () => {
    const res = await reportsService.getAbcCurve(adminActor, {
      dimension: "product",
      period: { preset: "current_month" },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.metrics.totalRevenueCents).toEqual({ value: 290_000, previous: 200_000, deltaPct: 45 });
    expect(res.data.metrics.entitiesCount).toEqual({ value: 3, previous: 3, deltaPct: 0 });
    expect(res.data.classes).toEqual([
      { abcClass: "A", entitiesCount: 2, revenueCents: 260_000, sharePct: 89.66 },
      { abcClass: "B", entitiesCount: 1, revenueCents: 30_000, sharePct: 10.34 },
      { abcClass: "C", entitiesCount: 0, revenueCents: 0, sharePct: 0 },
    ]);
    expect(
      res.data.items.map((item) => ({
        rank: item.rank,
        entityId: item.entityId,
        name: item.name,
        titlePt: item.titlePt,
        titleIt: item.titleIt,
        email: item.email,
        revenueCents: item.revenueCents,
        ordersCount: item.ordersCount,
        sharePct: item.sharePct,
        cumulativePct: item.cumulativePct,
        abcClass: item.abcClass,
        previousRevenueCents: item.previousRevenueCents,
        deltaPct: item.deltaPct,
      })),
    ).toEqual([
      {
        rank: 1, entityId: p1, name: P1_TITLE_PT, titlePt: P1_TITLE_PT, titleIt: P1_TITLE_IT, email: null,
        revenueCents: 160_000, ordersCount: 2, sharePct: 55.17, cumulativePct: 55.17, abcClass: "A",
        previousRevenueCents: 80_000, deltaPct: 100,
      },
      {
        rank: 2, entityId: p2, name: P2_TITLE_PT, titlePt: P2_TITLE_PT, titleIt: P2_TITLE_IT, email: null,
        revenueCents: 100_000, ordersCount: 2, sharePct: 34.48, cumulativePct: 89.66, abcClass: "A",
        previousRevenueCents: 100_000, deltaPct: 0,
      },
      {
        rank: 3, entityId: p3, name: `Material Digital ${SUFFIX}`, titlePt: `Material Digital ${SUFFIX}`,
        titleIt: `Materiale Digitale ${SUFFIX}`, email: null,
        revenueCents: 30_000, ordersCount: 2, sharePct: 10.34, cumulativePct: 100, abcClass: "B",
        previousRevenueCents: 20_000, deltaPct: 50,
      },
    ]);
  });

  it("coupons (R5): desempenho de cupom e campanha nos pedidos PAID do período", async () => {
    const res = await reportsService.getCouponsReport(adminActor, {
      period: { preset: "current_month" },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.metrics.couponOrdersCount).toEqual({ value: 1, previous: 0, deltaPct: null });
    expect(res.data.metrics.couponDiscountCents).toEqual({ value: 8_000, previous: 0, deltaPct: null });
    expect(res.data.metrics.couponRevenueCents).toEqual({ value: 72_000, previous: 0, deltaPct: null });
    expect(res.data.metrics.couponRevenueSharePct).toEqual({ value: 26.47, previous: 0, deltaPct: null });
    expect(res.data.coupons).toEqual([
      {
        couponId: c1,
        code: COUPON_CODE,
        ordersCount: 1,
        discountCents: 8_000,
        revenueCents: 72_000,
        averageTicketCents: 72_000,
        previousRevenueCents: 0,
        deltaPct: null,
      },
    ]);
    expect(res.data.campaigns).toEqual([
      {
        campaignId: k1,
        name: CAMPAIGN_NAME,
        ordersCount: 1,
        discountCents: 10_000,
        revenueCents: 120_000,
        averageTicketCents: 120_000,
        previousRevenueCents: 0,
        deltaPct: null,
      },
    ]);
  });

  it("export CSV real: abc-customer do mês atual com filename e cabeçalho/linhas", async () => {
    const res = await reportsService.exportCsv(adminActor, {
      kind: "abc-customer",
      format: "csv",
      period: { preset: "current_month" },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.filename).toBe("relatorio-abc-customer-20300301-20300315.csv");
    expect(res.data.contentType).toBe("text/csv; charset=utf-8");
    const lines = res.data.csv.split("\r\n");
    expect(lines[0]).toBe(
      "rank,user_id,name,email,revenue_cents,orders_count,share_pct,cumulative_pct,abc_class,previous_revenue_cents,delta_pct",
    );
    expect(lines[1]).toBe(
      `1,${mariaId},Maria Aluna,${MARIA_EMAIL},122000,2,44.85,44.85,A,80000,52.5`,
    );
    expect(lines).toHaveLength(5); // cabeçalho + 3 linhas + vazio final
  });

  it("listSubscriptions (T11.2): busca, filtro por status, paginação e títulos PT/IT", async () => {
    const all = await adminService.listSubscriptions(adminActor, {
      search: SUFFIX,
      page: 1,
      pageSize: 10,
    });
    expect(all.ok).toBe(true);
    if (!all.ok) return;
    expect(all.data.total).toBe(5);
    expect(all.data.items.map((item) => item.id)).toEqual([
      subIds.SUB4,
      subIds.SUB2,
      subIds.SUB5,
      subIds.SUB3,
      subIds.SUB1,
    ]);

    const sub2 = all.data.items.find((item) => item.id === subIds.SUB2);
    expect(sub2).toMatchObject({
      userId: joaoId,
      userName: "João Aluno",
      userEmail: JOAO_EMAIL,
      productId: s2,
      productTitlePt: S2_TITLE_PT,
      productTitleIt: S2_TITLE_IT,
      status: "ACTIVE",
      priceCents: 120_000,
      billingInterval: "ANNUAL",
      cancelAtPeriodEnd: true,
      currentPeriodStart: "2030-02-01T00:00:00.000Z",
      currentPeriodEnd: "2030-04-01T00:00:00.000Z",
      createdAt: "2030-02-05T09:00:00.000Z",
      updatedAt: "2030-02-05T09:00:00.000Z",
    });
    expect(all.data.items.find((item) => item.id === subIds.SUB4)).toMatchObject({
      productId: s2,
      productTitlePt: S2_TITLE_PT,
      status: "TRIALING",
      priceCents: 120_000,
    });

    const canceled = await adminService.listSubscriptions(adminActor, {
      search: SUFFIX,
      status: "CANCELED",
    });
    expect(canceled.ok && canceled.data.total).toBe(1);
    if (canceled.ok) expect(canceled.data.items[0]?.id).toBe(subIds.SUB3);

    const active = await adminService.listSubscriptions(adminActor, {
      search: SUFFIX,
      status: "ACTIVE",
    });
    expect(active.ok && active.data.total).toBe(2);

    const byProduct = await adminService.listSubscriptions(adminActor, {
      search: S1_TITLE_PT,
      page: 1,
      pageSize: 10,
    });
    expect(byProduct.ok && byProduct.data.total).toBe(3);
    if (byProduct.ok) {
      expect(byProduct.data.items.map((item) => item.id).sort()).toEqual(
        [subIds.SUB1, subIds.SUB3, subIds.SUB5].sort(),
      );
    }

    const page1 = await adminService.listSubscriptions(adminActor, {
      search: SUFFIX,
      page: 1,
      pageSize: 2,
    });
    expect(page1.ok && page1.data.total).toBe(5);
    if (page1.ok) expect(page1.data.items).toHaveLength(2);
    const page3 = await adminService.listSubscriptions(adminActor, {
      search: SUFFIX,
      page: 3,
      pageSize: 2,
    });
    expect(page3.ok && page3.data.items.map((item) => item.id)).toEqual([subIds.SUB1]);
    const page4 = await adminService.listSubscriptions(adminActor, {
      search: SUFFIX,
      page: 4,
      pageSize: 2,
    });
    expect(page4.ok && page4.data.items).toEqual([]);

    const editor = makeActor("EDITOR", generateUuidV7(), `editor-${SUFFIX}@juliapontes.test`);
    const forbidden = await adminService.listSubscriptions(editor, { search: SUFFIX });
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) expect(forbidden.error.code).toBe("FORBIDDEN");

    const no2fa = makeActor("ADMIN", adminActor.user.id, adminActor.user.email, false);
    const twoFactor = await adminService.listSubscriptions(no2fa, { search: SUFFIX });
    expect(twoFactor.ok).toBe(false);
    if (!twoFactor.ok) expect(twoFactor.error.code).toBe("TWO_FACTOR_REQUIRED");

    const anonymous = await adminService.listSubscriptions(null, { search: SUFFIX });
    expect(anonymous.ok).toBe(false);
    if (!anonymous.ok) expect(anonymous.error.code).toBe("UNAUTHORIZED");
  });
});
