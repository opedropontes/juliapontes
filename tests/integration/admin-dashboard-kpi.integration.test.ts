// Spec: docs/specs/0014-ux-19-kpi-dashboard-delta-periodo.md
import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { orders, users } from "@/infrastructure/db/schema";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

/**
 * Integração PostgreSQL do KPI "Resumo do Mês" (issue #150 · UX-19): receita do mês corrente
 * (`[1º do mês, now]`) × mesmo trecho do mês anterior (`[1º do mês anterior, mesmo dia/hora]`),
 * limites inclusivos, exclusão de não-PAID e o ramo sem finanças (`includeFinance = false`).
 * Janela isolada em 2031 (mês = julho/2031 × comparativo = 1–15/jun/2031; relógio fixo em
 * 2031-07-15T12:00:00Z) para que seed/outros testes (2026, 2030) não interfiram nas somas.
 */
const databaseUrl = process.env.DATABASE_URL;
const NOW = new Date("2031-07-15T12:00:00.000Z");

describe.skipIf(!databaseUrl)("Integração PostgreSQL — KPI \"Resumo do Mês\" com Δ e período (UX-19)", () => {
  const createdUserIds: string[] = [];
  const createdOrderIds: string[] = [];

  function createService(now: Date = NOW): AdminService {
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
      clock: { now: () => now },
      envMediaKeys: {},
      resendConfigured: false,
    });
  }

  async function createActor(
    suffix: string,
    role: UserRole,
    twoFactorVerified = role === "ADMIN",
  ): Promise<AuthenticatedActor> {
    const { db } = getDb(databaseUrl!);
    const now = new Date();
    const id = generateUuidV7();
    const email = `dash-kpi-${suffix}-${Date.now()}@juliapontes.test`;
    await db.insert(users).values({
      id,
      name: `Teste ${suffix}`,
      email,
      role,
      preferredLocale: "pt",
      emailVerifiedAt: now,
    });
    createdUserIds.push(id);

    return {
      sessionId: generateUuidV7(),
      twoFactorEnabled: role === "ADMIN",
      twoFactorVerifiedAt: twoFactorVerified ? now : null,
      user: {
        id,
        name: `Teste ${suffix}`,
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

  /**
   * Insere um pedido sintético no banco de teste (limpo no `afterAll`).
   *
   * @param userId Dono do pedido (FK `orders.user_id`).
   * @param totalCents Valor total em centavos.
   * @param paidAt Momento do pagamento (`null` = pedido sem pagamento).
   * @param status Status do pedido (default `PAID`).
   * @returns Id do pedido criado.
   * @throws Propaga erro do PostgreSQL.
   * @example
   * await insertOrder(admin.user.id, 15000, new Date("2031-07-10T09:00:00.000Z"));
   */
  async function insertOrder(
    userId: string,
    totalCents: number,
    paidAt: Date | null,
    status: "PAID" | "REFUNDED" | "PENDING" = "PAID",
  ): Promise<string> {
    const { db } = getDb(databaseUrl!);
    const id = generateUuidV7();
    await db.insert(orders).values({
      id,
      userId,
      status,
      subtotalCents: totalCents,
      discountCents: 0,
      totalCents,
      paymentMethod: "PIX",
      idempotencyKey: `idem-dash-kpi-${id}`,
      paidAt,
    });
    createdOrderIds.push(id);
    return id;
  }

  afterAll(async () => {
    if (databaseUrl) {
      const { db } = getDb(databaseUrl);
      if (createdOrderIds.length > 0) {
        await db.delete(orders).where(inArray(orders.id, createdOrderIds));
      }
      if (createdUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
      await closeDb();
    }
  });

  // FR-002
  it("soma PAID por paid_at nas janelas do mês corrente e do mesmo trecho do mês anterior, com limites inclusivos", async () => {
    const service = createService();
    const admin = await createActor("admin", "ADMIN");

    // Mês corrente (julho/2031): 15.000 em 10/07 + 5.000 no limite inicial (01/07 00:00 UTC).
    await insertOrder(admin.user.id, 15000, new Date("2031-07-10T09:00:00.000Z"));
    await insertOrder(admin.user.id, 5000, new Date("2031-07-01T00:00:00.000Z"));
    // Comparativo (1–15/jun/2031): 10.000 no limite inicial + 5.000 no limite final (15/06 12:00 UTC).
    await insertOrder(admin.user.id, 10000, new Date("2031-06-01T00:00:00.000Z"));
    await insertOrder(admin.user.id, 5000, new Date("2031-06-15T12:00:00.000Z"));
    // Fora das janelas: 1 ms depois do comparativo, 1 ms depois de now, e status ≠ PAID no mês.
    await insertOrder(admin.user.id, 99999, new Date("2031-06-15T12:00:00.001Z"));
    await insertOrder(admin.user.id, 77777, new Date("2031-07-15T12:00:00.001Z"));
    await insertOrder(admin.user.id, 88888, new Date("2031-07-05T10:00:00.000Z"), "REFUNDED");
    await insertOrder(admin.user.id, 66666, null, "PENDING");

    const res = await service.getDashboard(admin);
    if (!res.ok) throw new Error("dashboard indisponível no teste");
    const snapshot = res.data;

    expect(snapshot.revenueMonthCents).toBe(20000);
    expect(snapshot.revenuePreviousMonthCents).toBe(15000);
    expect(snapshot.revenueMonthDeltaPct).toBe(33.33);
    expect(snapshot.paidOrdersMonthCount).toBe(2);
    expect(snapshot.period).toEqual({
      from: "2031-07-01T00:00:00.000Z",
      to: "2031-07-15T12:00:00.000Z",
      labelKey: "adminStudio.reports.period.currentMonth",
    });
    expect(snapshot.comparison).toEqual({
      from: "2031-06-01T00:00:00.000Z",
      to: "2031-06-15T12:00:00.000Z",
      labelKey: "adminStudio.reports.period.previousMonth",
    });
  });

  // FR-002
  it("não-ADMIN (sem finanças) recebe zeros e delta null, mas mantém período e comparativo resolvidos", async () => {
    const service = createService();
    const editor = await createActor("editor", "EDITOR");
    await insertOrder(editor.user.id, 40000, new Date("2031-07-02T10:00:00.000Z"));
    await insertOrder(editor.user.id, 25000, new Date("2031-06-02T10:00:00.000Z"));

    const res = await service.getDashboard(editor);
    if (!res.ok) throw new Error("dashboard indisponível no teste");

    expect(res.data.revenueMonthCents).toBe(0);
    expect(res.data.revenuePreviousMonthCents).toBe(0);
    expect(res.data.revenueMonthDeltaPct).toBeNull();
    expect(res.data.paidOrdersMonthCount).toBe(0);
    expect(res.data.period.from).toBe("2031-07-01T00:00:00.000Z");
    expect(res.data.comparison.from).toBe("2031-06-01T00:00:00.000Z");
  });

  // FR-001 / FR-002
  it("faz o clamp do comparativo no último dia do mês anterior (31/03 → 28/02) e devolve delta null sem base", async () => {
    const admin = await createActor("clamp", "ADMIN");

    const marchRes = await createService(new Date("2031-03-31T12:00:00.000Z")).getDashboard(admin);
    if (!marchRes.ok) throw new Error("dashboard indisponível no teste");
    expect(marchRes.data.period.from).toBe("2031-03-01T00:00:00.000Z");
    expect(marchRes.data.period.to).toBe("2031-03-31T12:00:00.000Z");
    expect(marchRes.data.comparison.from).toBe("2031-02-01T00:00:00.000Z");
    expect(marchRes.data.comparison.to).toBe("2031-02-28T12:00:00.000Z");

    // Setembro/2031 não tem pedidos nem no mês nem no comparativo (agosto) → sem base anterior.
    const septemberRes = await createService(new Date("2031-09-15T12:00:00.000Z")).getDashboard(admin);
    if (!septemberRes.ok) throw new Error("dashboard indisponível no teste");
    expect(septemberRes.data.revenueMonthCents).toBe(0);
    expect(septemberRes.data.revenuePreviousMonthCents).toBe(0);
    expect(septemberRes.data.revenueMonthDeltaPct).toBeNull();
  });
});
