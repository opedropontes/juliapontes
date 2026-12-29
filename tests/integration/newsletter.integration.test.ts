import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { NewsletterService } from "@/application/newsletter/newsletter.service";
import type { AuthenticatedActor, SupportedLocale } from "@/domain/identity/types";
import type { NewsletterEmailPort } from "@/domain/ports/newsletter.ports";
import { ok } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { newsletterSubscribers } from "@/infrastructure/db/schema";
import { PgNewsletterRepository } from "@/infrastructure/newsletter/pg-newsletter.repository";

const databaseUrl = process.env.DATABASE_URL;
const TOKEN_SECRET = "integration_newsletter_secret_min_32_chars_0";
const APP_URL = "https://app.juliapontes.test";
const EMAIL_PREFIX = "newsletter-it-";

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — Newsletter (issue #113)",
  () => {
    let currentNow = new Date("2026-12-29T15:00:00.000Z");
    const sent: Array<{ toEmail: string; locale: SupportedLocale; confirmUrl: string }> = [];

    const repo = new PgNewsletterRepository(databaseUrl ?? "");
    const emailProvider: NewsletterEmailPort = {
      sendNewsletterConfirmationEmail: async (input) => {
        sent.push({ ...input });
        return ok(undefined);
      },
    };
    const service = new NewsletterService({
      repo,
      clock: { now: () => currentNow },
      emailProvider,
      tokenSecret: TOKEN_SECRET,
      appUrl: APP_URL,
    });

    function makeActor(role: "ADMIN" | "EDITOR", twoFactorVerified = true): AuthenticatedActor {
      const now = new Date();
      return {
        sessionId: generateUuidV7(),
        twoFactorEnabled: role === "ADMIN",
        twoFactorVerifiedAt: twoFactorVerified ? now : null,
        user: {
          id: generateUuidV7(),
          name: role === "ADMIN" ? "Admin Newsletter" : "Editor Newsletter",
          email: `${role.toLowerCase()}-newsletter-${Date.now()}@juliapontes.test`,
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

    const admin = makeActor("ADMIN");
    const adminNo2fa = makeActor("ADMIN", false);
    const editor = makeActor("EDITOR");

    function text(n: number): string {
      return `${EMAIL_PREFIX}${n}-${generateUuidV7().slice(-8)}@juliapontes.test`;
    }

    beforeEach(() => {
      sent.length = 0;
      currentNow = new Date("2026-12-29T15:00:00.000Z");
    });

    afterAll(async () => {
      if (!databaseUrl) return;
      const { db } = getDb(databaseUrl);
      await db
        .delete(newsletterSubscribers)
        .where(sql`lower(${newsletterSubscribers.email}) LIKE ${`${EMAIL_PREFIX}%`}`);
      await closeDb();
    });

    it("subscribe grava PENDING no banco e o token do e-mail confirma (CONFIRMED + confirmed_at)", async () => {
      const email = text(1);
      const sub = await service.subscribe({ email: `  ${email.toUpperCase()} `, locale: "it", source: "footer" });

      expect(sub.ok).toBe(true);
      if (sub.ok) expect(sub.data).toEqual({ status: "PENDING", confirmationSent: true });
      expect(sent).toHaveLength(1);
      expect(sent[0]?.toEmail).toBe(email);

      const row = await repo.findByEmail(email);
      expect(row).toMatchObject({
        email,
        locale: "it",
        status: "PENDING",
        confirmedAt: null,
        unsubscribedAt: null,
        source: "footer",
        consentAt: currentNow.toISOString(),
      });

      const url = new URL(sent[0]!.confirmUrl);
      expect(url.pathname).toBe("/it/newsletter/confirmar");
      const token = url.searchParams.get("token") ?? "";
      currentNow = new Date("2026-12-29T16:30:00.000Z");
      const confirmed = await service.confirm(token);
      expect(confirmed.ok).toBe(true);

      const after = await repo.findByEmail(email);
      expect(after).toMatchObject({
        status: "CONFIRMED",
        confirmedAt: "2026-12-29T16:30:00.000Z",
        unsubscribedAt: null,
      });
    });

    it("índice único funcional lower(email): caixa diferente não cria segunda linha (e o DB rejeita duplicata direta)", async () => {
      const email = text(2);
      await service.subscribe({ email: email.toUpperCase(), locale: "pt" });
      await service.subscribe({ email: email.toLowerCase(), locale: "pt" });

      const { db } = getDb(databaseUrl!);
      const rows = await db
        .select({ count: sql<number>`COUNT(*)::int` })
        .from(newsletterSubscribers)
        .where(sql`lower(${newsletterSubscribers.email}) = ${email}`);
      expect(Number(rows[0]?.count ?? 0)).toBe(1);

      let duplicateError: unknown;
      try {
        await db.insert(newsletterSubscribers).values({
          id: generateUuidV7(),
          email: email.toUpperCase(),
          locale: "pt",
          status: "PENDING",
        });
      } catch (error) {
        duplicateError = error;
      }
      const cause = (duplicateError as { cause?: { code?: string; constraint?: string } } | undefined)?.cause;
      expect(cause?.code).toBe("23505");
      expect(cause?.constraint).toBe("newsletter_subscribers_email_unique_idx");
    });

    it("CONFIRMED não é rebaixado pelo POST público; UNSUBSCRIBED reinicia para PENDING com novo consentimento", async () => {
      const email = text(3);
      await service.subscribe({ email, locale: "pt" });
      const confirmToken = new URL(sent[0]!.confirmUrl).searchParams.get("token") ?? "";
      const confirmed = await service.confirm(confirmToken);
      if (!confirmed.ok) throw new Error("confirm falhou");

      sent.length = 0;
      const repeat = await service.subscribe({ email, locale: "pt", source: "page" });
      expect(repeat.ok).toBe(true);
      if (repeat.ok) expect(repeat.data).toEqual({ status: "CONFIRMED", confirmationSent: false });
      expect(sent).toHaveLength(0);
      expect((await repo.findByEmail(email))?.status).toBe("CONFIRMED");

      currentNow = new Date("2026-12-29T18:00:00.000Z");
      const unsub = await service.unsubscribe(confirmed.data.unsubscribeToken);
      expect(unsub.ok).toBe(true);
      expect(await repo.findByEmail(email)).toMatchObject({
        status: "UNSUBSCRIBED",
        unsubscribedAt: "2026-12-29T18:00:00.000Z",
      });

      // Link de confirmação antigo não reativa um descadastrado (revogação soberana).
      const stale = await service.confirm(confirmToken);
      expect(stale.ok).toBe(false);
      if (!stale.ok) {
        expect(stale.error.code).toBe("VALIDATION_ERROR");
        expect(stale.error.messageKey).toBe("newsletter.errors.unsubscribed");
      }

      currentNow = new Date("2026-12-29T19:00:00.000Z");
      const again = await service.subscribe({ email, locale: "it", source: "footer" });
      expect(again.ok).toBe(true);
      if (again.ok) expect(again.data).toEqual({ status: "PENDING", confirmationSent: true });
      expect(sent).toHaveLength(1);
      expect(await repo.findByEmail(email)).toMatchObject({
        status: "PENDING",
        locale: "it",
        source: "footer",
        consentAt: "2026-12-29T19:00:00.000Z",
        confirmedAt: null,
        unsubscribedAt: null,
      });
    });

    it("unsubscribe é idempotente e token de finalidade errada é recusado", async () => {
      const email = text(4);
      await service.subscribe({ email, locale: "pt" });
      const confirmToken = new URL(sent[0]!.confirmUrl).searchParams.get("token") ?? "";
      const confirmed = await service.confirm(confirmToken);
      if (!confirmed.ok) throw new Error("confirm falhou");

      const wrongPurpose = await service.unsubscribe(confirmToken);
      expect(wrongPurpose.ok).toBe(false);
      if (!wrongPurpose.ok) expect(wrongPurpose.error.messageKey).toBe("newsletter.errors.invalidToken");

      expect((await service.unsubscribe(confirmed.data.unsubscribeToken)).ok).toBe(true);
      expect((await service.unsubscribe(confirmed.data.unsubscribeToken)).ok).toBe(true);
      expect((await repo.findByEmail(email))?.status).toBe("UNSUBSCRIBED");
    });

    it("listAdmin: paginação/busca/status no banco + contadores; exportCsv com anti-fórmula; RBAC", async () => {
      const suffix = generateUuidV7().slice(-8);
      const prefix = `${EMAIL_PREFIX}list-${suffix}`;
      const emails = [`${prefix}-ana@juliapontes.test`, `${prefix}-bruno@juliapontes.test`, `${prefix}-carla@juliapontes.test`];
      await service.subscribe({ email: emails[0]!, locale: "pt", source: '=HYPERLINK("http://evil.test")' });
      await service.subscribe({ email: emails[1]!, locale: "it" });
      await service.subscribe({ email: emails[2]!, locale: "pt" });

      const confirmToken = new URL(sent[0]!.confirmUrl).searchParams.get("token") ?? "";
      await service.confirm(confirmToken);

      const onlyOurPrefix = await service.exportCsv(admin, { search: prefix, status: "CONFIRMED" });
      expect(onlyOurPrefix.ok).toBe(true);
      if (!onlyOurPrefix.ok) return;
      const csvLines = onlyOurPrefix.data.csv.trimEnd().split("\r\n");
      expect(csvLines[0]).toBe("email,locale,status,source,consent_at,confirmed_at,unsubscribed_at");
      expect(csvLines).toHaveLength(2);
      expect(csvLines[1]).toContain(emails[0]!);
      expect(csvLines[1]).toContain('"\'=HYPERLINK(""http://evil.test"")"');

      const page = await service.listAdmin(admin, { page: 1, pageSize: 2, search: prefix });
      expect(page.ok).toBe(true);
      if (!page.ok) return;
      expect(page.data.total).toBe(3);
      expect(page.data.items).toHaveLength(2);
      expect(page.data.counts.total).toBeGreaterThanOrEqual(3);

      const pending = await service.listAdmin(admin, { page: 1, pageSize: 20, search: prefix, status: "PENDING" });
      expect(pending.ok).toBe(true);
      if (pending.ok) {
        expect(pending.data.total).toBe(2);
        expect(pending.data.items.every((row) => row.status === "PENDING")).toBe(true);
      }

      const editorRes = await service.listAdmin(editor, { page: 1, pageSize: 20 });
      expect(editorRes.ok).toBe(false);
      if (!editorRes.ok) expect(editorRes.error.code).toBe("FORBIDDEN");

      const no2fa = await service.listAdmin(adminNo2fa, { page: 1, pageSize: 20 });
      expect(no2fa.ok).toBe(false);
      if (!no2fa.ok) expect(no2fa.error.code).toBe("TWO_FACTOR_REQUIRED");
    });
  },
);
