import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CatalogBillingService } from "@/application/billing/catalog-billing.service";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { AsaasPaymentAdapter } from "@/infrastructure/billing/asaas-payment.adapter";
import { PgCatalogBillingRepository } from "@/infrastructure/billing/pg-catalog-billing.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  cohorts,
  coupons,
  entitlements,
  lessonCreditLedger,
  orders,
  outboxJobs,
  paymentWebhookEvents,
  users,
} from "@/infrastructure/db/schema";
import { SEED_PRODUCT_IDS, seedInitialCatalog } from "@/infrastructure/db/seed-catalog";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";

const databaseUrl = process.env.DATABASE_URL;
const WEBHOOK_SECRET = "whsec_integration_test_secret_32chars_ok";

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — Concorrência de Vagas, Replay Idempotente e Estorno (Fase 5)",
  () => {
    const testUserIds: string[] = [];
    const testCohortId = generateUuidV7();
    const testCouponId = generateUuidV7();
    const testCouponCode = `TEST10_${Date.now().toString(36).toUpperCase()}`;
    const testEventIds: string[] = [];

    function createService(): CatalogBillingService {
      const cipher = new AesSecretCipherAdapter({
        encryptionKey: "integration-billing-enc-key-min-32-chars",
        sessionSecret: "integration-billing-sess-key-min-32-chars",
      });
      return new CatalogBillingService({
        repo: new PgCatalogBillingRepository(databaseUrl!),
        paymentGateway: new AsaasPaymentAdapter({
          apiKey: undefined,
          apiBaseUrl: "https://api-sandbox.asaas.com/v3",
          webhookToken: WEBHOOK_SECRET,
          appUrl: "http://localhost:3000",
          isProductionHttps: false,
        }),
        cipher,
        clock: { now: () => new Date() },
      });
    }

    async function createTestActor(suffix: string): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const userId = generateUuidV7();
      const email = `billing-int-${suffix}-${Date.now()}@juliapontes.test`;
      const now = new Date();
      await db.insert(users).values({
        id: userId,
        name: `Aluno Teste ${suffix}`,
        email,
        role: "STUDENT",
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      testUserIds.push(userId);

      return {
        sessionId: generateUuidV7(),
        twoFactorEnabled: false,
        twoFactorVerifiedAt: null,
        user: {
          id: userId,
          name: `Aluno Teste ${suffix}`,
          email,
          passwordHash: null,
          emailVerifiedAt: now,
          role: "STUDENT",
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

    beforeAll(async () => {
      if (!databaseUrl) return;
      await seedInitialCatalog(databaseUrl);
      const { db } = getDb(databaseUrl);

      // Turma isolada com apenas 2 vagas para o teste de concorrência (STRIDE §1.2)
      await db.insert(cohorts).values({
        id: testCohortId,
        productId: SEED_PRODUCT_IDS.LIVE_COHORT,
        name: "Turma Concorrência Teste",
        maxSeats: 2,
        enrolledCount: 0,
        startsAt: new Date("2027-06-01T22:00:00.000Z"),
        endsAt: new Date("2027-08-01T23:00:00.000Z"),
        meetingProvider: "ZOOM",
        scheduleDescriptionPt: "Quartas 19h",
        scheduleDescriptionIt: "Mercoledì 19:00",
      });

      await db.insert(coupons).values({
        id: testCouponId,
        code: testCouponCode,
        discountType: "PERCENTAGE",
        discountValue: 10,
        maxUses: 50,
        currentUses: 0,
        isActive: true,
      });
    });

    afterAll(async () => {
      if (databaseUrl) {
        const { db } = getDb(databaseUrl);
        if (testEventIds.length > 0) {
          await db
            .delete(paymentWebhookEvents)
            .where(inArray(paymentWebhookEvents.providerEventId, testEventIds));
        }
        if (testUserIds.length > 0) {
          const orderRows = await db
            .select({ id: orders.id })
            .from(orders)
            .where(inArray(orders.userId, testUserIds));
          if (orderRows.length > 0) {
            await db
              .delete(outboxJobs)
              .where(
                inArray(
                  outboxJobs.dedupeKey,
                  orderRows.map((o) => `email:ORDER_PAID:${o.id}`),
                ),
              );
          }
          await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, testUserIds));
          await db.delete(lessonCreditLedger).where(inArray(lessonCreditLedger.userId, testUserIds));
          await db.delete(entitlements).where(inArray(entitlements.userId, testUserIds));
          await db.delete(orders).where(inArray(orders.userId, testUserIds));
          await db.delete(users).where(inArray(users.id, testUserIds));
        }
        await db.delete(cohorts).where(eq(cohorts.id, testCohortId));
        await db.delete(coupons).where(eq(coupons.id, testCouponId));
      }
      await closeDb();
    });

    it("impede overbooking sob 10 checkouts simultâneos numa turma de 2 vagas (SELECT ... FOR UPDATE)", async () => {
      const service = createService();
      const actors = await Promise.all(
        Array.from({ length: 10 }, (_, i) => createTestActor(`race-${i}`)),
      );

      const results = await Promise.all(
        actors.map((actor) =>
          service.createCheckoutSession(
            actor,
            {
              productId: SEED_PRODUCT_IDS.LIVE_COHORT,
              cohortId: testCohortId,
              paymentMethod: "PIX",
              installments: 1,
              billingCustomer: {
                cpfCnpj: "52998224725",
                phone: "11988887777",
              },
              idempotencyKey: randomUUID(),
            },
            "pt",
          ),
        ),
      );

      const succeeded = results.filter((r) => r.ok);
      const conflictFull = results.filter(
        (r) => !r.ok && r.error.code === "CONFLICT_COHORT_FULL",
      );

      expect(succeeded.length).toBe(2);
      expect(conflictFull.length).toBe(8);

      const { db } = getDb(databaseUrl!);
      const cohortRow = await db.select().from(cohorts).where(eq(cohorts.id, testCohortId));
      expect(cohortRow[0]?.enrolledCount).toBe(2);
    });

    it("rejeita webhook forjado (401), garante idempotência em 3× replay (4 créditos exatos) e revoga no estorno", async () => {
      const service = createService();
      const actor = await createTestActor("replay");

      const sessionRes = await service.createCheckoutSession(
        actor,
        {
          productId: SEED_PRODUCT_IDS.PRIVATE_LESSON_PACK,
          couponCode: testCouponCode,
          paymentMethod: "PIX",
          installments: 1,
          billingCustomer: {
            cpfCnpj: "529.982.247-25",
            phone: "(11) 98888-7777",
          },
          idempotencyKey: randomUUID(),
        },
        "pt",
      );
      expect(sessionRes.ok).toBe(true);
      if (!sessionRes.ok) return;

      // Pacote 4 aulas = R$ 560,00 com 10% desconto => R$ 504,00 (50_400 centavos)
      expect(sessionRes.data.order.totalCents).toBe(50_400);
      const providerPaymentId = sessionRes.data.order.providerPaymentId!;
      expect(providerPaymentId).toBeTruthy();

      // 1. Webhook forjado com token inválido => 401 e zero efeito no banco
      const forged = await service.handleAsaasWebhook({
        providedToken: "token_forjado_invalido",
        payload: {
          id: `evt_forged_${Date.now()}`,
          event: "PAYMENT_CONFIRMED",
          payment: { id: providerPaymentId },
        },
        rawPayload: { forged: true },
      });
      expect(forged.ok).toBe(false);
      if (!forged.ok) expect(forged.error.httpStatus).toBe(401);

      const beforePay = await service.getUserAccountBilling(actor, "pt");
      expect(beforePay.entitlements.length).toBe(0);
      expect(beforePay.availableLessonCredits).toBe(0);

      // 2. Replay 3× do mesmo evento válido PAYMENT_CONFIRMED => apenas 1 entitlement e EXATAMENTE +4 créditos
      const paidEventId = `evt_paid_replay_${Date.now()}`;
      testEventIds.push(paidEventId);

      const webhookInput = {
        providedToken: WEBHOOK_SECRET,
        payload: {
          id: paidEventId,
          event: "PAYMENT_CONFIRMED",
          payment: { id: providerPaymentId },
        },
        rawPayload: { id: paidEventId, event: "PAYMENT_CONFIRMED" },
      };

      const first = await service.handleAsaasWebhook(webhookInput);
      const second = await service.handleAsaasWebhook(webhookInput);
      const third = await service.handleAsaasWebhook(webhookInput);

      expect(first.ok && !first.data.duplicate && first.data.creditsAdded === 4).toBe(true);
      expect(second.ok && second.data.duplicate && second.data.creditsAdded === 0).toBe(true);
      expect(third.ok && third.data.duplicate && third.data.creditsAdded === 0).toBe(true);

      const afterPay = await service.getUserAccountBilling(actor, "pt");
      expect(afterPay.entitlements.length).toBe(1);
      expect(afterPay.availableLessonCredits).toBe(4);
      expect(afterPay.recentOrders[0]?.status).toBe("PAID");

      // 3. Estorno (PAYMENT_REFUNDED) => revoga entitlement, estorna os 4 créditos e grava audit_logs
      const refundEventId = `evt_refund_${Date.now()}`;
      testEventIds.push(refundEventId);

      const refunded = await service.handleAsaasWebhook({
        providedToken: WEBHOOK_SECRET,
        payload: {
          id: refundEventId,
          event: "PAYMENT_REFUNDED",
          payment: { id: providerPaymentId },
        },
        rawPayload: { id: refundEventId, event: "PAYMENT_REFUNDED" },
      });
      expect(refunded.ok && refunded.data.nextStatus === "REFUNDED").toBe(true);

      const afterRefund = await service.getUserAccountBilling(actor, "pt");
      expect(afterRefund.entitlements.length).toBe(0);
      expect(afterRefund.availableLessonCredits).toBe(0);
      expect(afterRefund.recentOrders[0]?.status).toBe("REFUNDED");

      const { db } = getDb(databaseUrl!);
      const audits = await db
        .select()
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.actorUserId, actor.user.id),
            eq(auditLogs.resourceType, "order"),
          ),
        );
      const actions = audits.map((a) => a.action);
      expect(actions).toContain("BILLING_ORDER_PAID");
      expect(actions).toContain("BILLING_ORDER_REFUNDED");
    });

    it("enfileira SEND_EMAIL ORDER_PAID uma única vez na confirmação (dedupe em replay do webhook)", async () => {
      const service = createService();
      const repo = new PgCatalogBillingRepository(databaseUrl!);
      const actor = await createTestActor("outbox");

      const sessionRes = await service.createCheckoutSession(
        actor,
        {
          productId: SEED_PRODUCT_IDS.PRIVATE_LESSON_PACK,
          paymentMethod: "PIX",
          installments: 1,
          billingCustomer: { cpfCnpj: "52998224725", phone: "11988887777" },
          idempotencyKey: randomUUID(),
        },
        "pt",
      );
      expect(sessionRes.ok).toBe(true);
      if (!sessionRes.ok) return;

      const orderId = sessionRes.data.order.id;
      const providerPaymentId = sessionRes.data.order.providerPaymentId!;
      const dedupeKey = `email:ORDER_PAID:${orderId}`;
      const { db } = getDb(databaseUrl!);

      const readEmailJobs = () =>
        db.select().from(outboxJobs).where(eq(outboxJobs.dedupeKey, dedupeKey));

      // Nenhum e-mail antes da confirmação do pagamento
      expect(await readEmailJobs()).toHaveLength(0);

      const confirmedEventId = `evt_outbox_paid_${Date.now()}`;
      testEventIds.push(confirmedEventId);
      const confirmed = await service.handleAsaasWebhook({
        providedToken: WEBHOOK_SECRET,
        payload: {
          id: confirmedEventId,
          event: "PAYMENT_CONFIRMED",
          payment: { id: providerPaymentId },
        },
        rawPayload: { id: confirmedEventId, event: "PAYMENT_CONFIRMED" },
      });
      expect(confirmed.ok && !confirmed.data.duplicate && confirmed.data.nextStatus === "PAID").toBe(
        true,
      );

      const afterConfirm = await readEmailJobs();
      expect(afterConfirm).toHaveLength(1);
      expect(afterConfirm[0]?.jobType).toBe("SEND_EMAIL");
      expect(afterConfirm[0]?.payloadJson).toEqual({
        kind: "ORDER_PAID",
        orderId,
        locale: "pt",
      });

      // Contexto consumido pelo worker para montar o e-mail bilíngue de acesso
      const context = await repo.findOrderPaidNotificationContext(orderId);
      expect(context).toMatchObject({
        orderId,
        userId: actor.user.id,
        toEmail: actor.user.email,
        recipientName: actor.user.name,
        locale: "pt",
        productTitle: "Pacote 4 Aulas Particulares 1-a-1 (Online)",
        productType: "PRIVATE_LESSON_PACK",
        totalCents: 56_000,
        paymentMethod: "PIX",
        installments: 1,
      });

      // Replay exato do mesmo evento (2×) → continua exatamente 1 e-mail no outbox
      const replayInput = {
        providedToken: WEBHOOK_SECRET,
        payload: {
          id: confirmedEventId,
          event: "PAYMENT_CONFIRMED",
          payment: { id: providerPaymentId },
        },
        rawPayload: { id: confirmedEventId, event: "PAYMENT_CONFIRMED" },
      };
      const replay1 = await service.handleAsaasWebhook(replayInput);
      const replay2 = await service.handleAsaasWebhook(replayInput);
      expect(replay1.ok && replay1.data.duplicate).toBe(true);
      expect(replay2.ok && replay2.data.duplicate).toBe(true);
      expect(await readEmailJobs()).toHaveLength(1);

      // Evento distinto do provedor para o mesmo pagamento (PAYMENT_RECEIVED):
      // máquina de estados impede nova transição PAID→PAID e a dedupe_key segue única
      const receivedEventId = `evt_outbox_received_${Date.now()}`;
      testEventIds.push(receivedEventId);
      const received = await service.handleAsaasWebhook({
        providedToken: WEBHOOK_SECRET,
        payload: {
          id: receivedEventId,
          event: "PAYMENT_RECEIVED",
          payment: { id: providerPaymentId },
        },
        rawPayload: { id: receivedEventId, event: "PAYMENT_RECEIVED" },
      });
      expect(received.ok && !received.data.duplicate && received.data.nextStatus === "PAID").toBe(
        true,
      );
      expect(await readEmailJobs()).toHaveLength(1);

      // Estorno não gera novo e-mail; o worker ignora o pedido que deixou de estar PAID
      const refundEventId = `evt_outbox_refund_${Date.now()}`;
      testEventIds.push(refundEventId);
      const refunded = await service.handleAsaasWebhook({
        providedToken: WEBHOOK_SECRET,
        payload: {
          id: refundEventId,
          event: "PAYMENT_REFUNDED",
          payment: { id: providerPaymentId },
        },
        rawPayload: { id: refundEventId, event: "PAYMENT_REFUNDED" },
      });
      expect(refunded.ok && refunded.data.nextStatus === "REFUNDED").toBe(true);
      expect(await readEmailJobs()).toHaveLength(1);
      expect(await repo.findOrderPaidNotificationContext(orderId)).toBeNull();

      // Concorrência: 4 webhooks simultâneos com ids distintos para o mesmo pagamento
      // → apenas uma transição PENDING→PAID e exatamente 1 e-mail enfileirado no outbox
      const burstSession = await service.createCheckoutSession(
        actor,
        {
          productId: SEED_PRODUCT_IDS.PRIVATE_LESSON_PACK,
          paymentMethod: "PIX",
          installments: 1,
          billingCustomer: { cpfCnpj: "52998224725", phone: "11988887777" },
          idempotencyKey: randomUUID(),
        },
        "pt",
      );
      expect(burstSession.ok).toBe(true);
      if (!burstSession.ok) return;

      const burstOrderId = burstSession.data.order.id;
      const burstPaymentId = burstSession.data.order.providerPaymentId!;
      const burstEventIds = Array.from(
        { length: 4 },
        (_, i) => `evt_outbox_burst_${Date.now()}_${i}`,
      );
      testEventIds.push(...burstEventIds);

      const burstResults = await Promise.all(
        burstEventIds.map((eventId) =>
          service.handleAsaasWebhook({
            providedToken: WEBHOOK_SECRET,
            payload: {
              id: eventId,
              event: "PAYMENT_CONFIRMED",
              payment: { id: burstPaymentId },
            },
            rawPayload: { id: eventId, event: "PAYMENT_CONFIRMED" },
          }),
        ),
      );
      expect(burstResults.every((r) => r.ok)).toBe(true);

      const burstJobs = await db
        .select()
        .from(outboxJobs)
        .where(eq(outboxJobs.dedupeKey, `email:ORDER_PAID:${burstOrderId}`));
      expect(burstJobs).toHaveLength(1);
      expect(burstJobs[0]?.jobType).toBe("SEND_EMAIL");
    });
  },
);
