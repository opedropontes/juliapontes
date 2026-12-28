import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgCatalogBillingRepository } from "@/infrastructure/billing/pg-catalog-billing.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { coupons, orders, users } from "@/infrastructure/db/schema";
import { SEED_PRODUCT_IDS, seedInitialCatalog } from "@/infrastructure/db/seed-catalog";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — cupom de uso único por pessoa (item 12)",
  () => {
    const createdUserIds: string[] = [];
    const createdCouponIds: string[] = [];
    const createdOrderIds: string[] = [];

    const repo = new PgCatalogBillingRepository(databaseUrl ?? "");

    async function createUser(suffix: string): Promise<string> {
      const { db } = getDb(databaseUrl!);
      const id = generateUuidV7();
      await db.insert(users).values({
        id,
        name: `Cliente ${suffix}`,
        email: `coupon-single-${suffix}-${Date.now()}@juliapontes.test`,
        role: "STUDENT",
        preferredLocale: "pt",
      });
      createdUserIds.push(id);
      return id;
    }

    function orderInput(
      userId: string,
      couponId: string,
      cpfHash: string,
      idempotencyKey: string,
      now: Date,
    ) {
      const orderId = generateUuidV7(now.getTime());
      createdOrderIds.push(orderId);
      return {
        orderId,
        orderItemId: generateUuidV7(now.getTime()),
        userId,
        productId: SEED_PRODUCT_IDS.RECORDED_COURSE,
        cohortId: null,
        couponId,
        subtotalCents: 49_700,
        discountCents: 4_970,
        totalCents: 44_730,
        paymentMethod: "PIX" as const,
        installments: 1,
        idempotencyKey,
        cpfCnpjEncrypted: "encrypted-cpf",
        cpfHash,
        phone: "11999990000",
        now,
      };
    }

    beforeAll(async () => {
      if (databaseUrl) await seedInitialCatalog(databaseUrl);
    });

    afterAll(async () => {
      if (databaseUrl) {
        const { db } = getDb(databaseUrl);
        if (createdOrderIds.length > 0) {
          await db.delete(orders).where(inArray(orders.id, createdOrderIds));
        }
        if (createdCouponIds.length > 0) {
          await db.delete(coupons).where(inArray(coupons.id, createdCouponIds));
        }
        if (createdUserIds.length > 0) {
          await db.delete(users).where(inArray(users.id, createdUserIds));
        }
        await closeDb();
      }
    });

    it("bloqueia o 2º resgate pelo mesmo usuário e pelo mesmo CPF hash, e libera em pedido FAILED", async () => {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const couponId = generateUuidV7();
      await db.insert(coupons).values({
        id: couponId,
        code: `UNIQ${Date.now().toString(36).toUpperCase()}`,
        discountType: "PERCENTAGE",
        discountValue: 10,
        maxUses: null,
        singleUsePerPerson: true,
        currentUses: 0,
        isActive: true,
        createdAt: now,
      });
      createdCouponIds.push(couponId);

      const userA = await createUser("a");
      const userB = await createUser("b");

      const first = await repo.reserveOrderAtomically(
        orderInput(userA, couponId, "cpf-hash-a", `idem-a1-${now.getTime()}`, now),
      );
      expect(first.ok).toBe(true);

      // Mesmo usuário, mesmo cupom: bloqueado
      const secondSameUser = await repo.reserveOrderAtomically(
        orderInput(userA, couponId, "cpf-hash-a", `idem-a2-${now.getTime()}`, now),
      );
      expect(secondSameUser.ok).toBe(false);
      if (!secondSameUser.ok) {
        expect(secondSameUser.error.code).toBe("COUPON_INVALID");
        expect(secondSameUser.error.messageKey).toBe("billing.errors.couponAlreadyUsedByCustomer");
      }

      // Outro usuário, mesmo CPF hash: bloqueado
      const sameCpf = await repo.reserveOrderAtomically(
        orderInput(userB, couponId, "cpf-hash-a", `idem-b1-${now.getTime()}`, now),
      );
      expect(sameCpf.ok).toBe(false);

      // Outro usuário, outro CPF: permitido (segundo resgate do cupom continua sendo único por pessoa,
      // mas o limite de pessoa é por CPF/usuário — aqui CPF diferente libera)
      const otherCpf = await repo.reserveOrderAtomically(
        orderInput(userB, couponId, "cpf-hash-b", `idem-b2-${now.getTime()}`, now),
      );
      expect(otherCpf.ok).toBe(true);

      // Pedido do usuário A vira FAILED → resgate é liberado e ele pode tentar de novo
      const firstOrderId = createdOrderIds[0]!;
      await repo.markOrderFailedAndReleaseResources(firstOrderId, now);
      const retry = await repo.reserveOrderAtomically(
        orderInput(userA, couponId, "cpf-hash-a", `idem-a3-${now.getTime()}`, now),
      );
      expect(retry.ok).toBe(true);
    });

    it("cupom sem singleUsePerPerson permite múltiplos pedidos do mesmo usuário (respeitando maxUses)", async () => {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const couponId = generateUuidV7();
      await db.insert(coupons).values({
        id: couponId,
        code: `MULTI${Date.now().toString(36).toUpperCase()}`,
        discountType: "PERCENTAGE",
        discountValue: 5,
        maxUses: 5,
        singleUsePerPerson: false,
        currentUses: 0,
        isActive: true,
        createdAt: now,
      });
      createdCouponIds.push(couponId);
      const user = await createUser("multi");

      const one = await repo.reserveOrderAtomically(
        orderInput(user, couponId, "cpf-hash-multi", `idem-m1-${now.getTime()}`, now),
      );
      expect(one.ok).toBe(true);
      const two = await repo.reserveOrderAtomically(
        orderInput(user, couponId, "cpf-hash-multi", `idem-m2-${now.getTime()}`, now),
      );
      expect(two.ok).toBe(true);
    });
  },
);
