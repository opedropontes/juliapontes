import { describe, expect, it } from "vitest";
import { NewsletterService } from "@/application/newsletter/newsletter.service";
import type { AdminPagedResult } from "@/domain/admin/types";
import type { AuthenticatedActor, SupportedLocale, UserRole } from "@/domain/identity/types";
import {
  createNewsletterToken,
  NEWSLETTER_CONFIRM_TOKEN_TTL_MS,
  NEWSLETTER_UNSUBSCRIBE_TOKEN_TTL_MS,
} from "@/domain/newsletter/token";
import type {
  NewsletterAdminFilters,
  NewsletterStatus,
  NewsletterStatusCounts,
  NewsletterSubscriberRecord,
} from "@/domain/newsletter/types";
import type {
  NewsletterEmailPort,
  NewsletterListQuery,
  NewsletterRepositoryPort,
  NewsletterUpsertPendingInput,
  NewsletterUpsertPendingResult,
} from "@/domain/ports/newsletter.ports";
import { err, ok } from "@/domain/shared/result";

const SECRET = "test_newsletter_service_secret_min_32_chars_0";
const APP_URL = "https://app.juliapontes.test";
const NOW = new Date("2026-12-29T12:00:00.000Z");

function makeActor(
  role: UserRole,
  options: { readonly twoFactorVerified?: boolean } = {},
): AuthenticatedActor {
  return {
    sessionId: "session-hash",
    twoFactorEnabled: role === "ADMIN",
    twoFactorVerifiedAt: options.twoFactorVerified ? NOW : null,
    user: {
      id: "01950000-0000-7000-8000-000000000001",
      email: `${role.toLowerCase()}@juliapontes.test`,
      name: "Júlia Pontes",
      passwordHash: "hash",
      role,
      preferredLocale: "pt",
      emailVerifiedAt: NOW,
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

const admin = makeActor("ADMIN", { twoFactorVerified: true });
const adminNo2fa = makeActor("ADMIN", { twoFactorVerified: false });
const editor = makeActor("EDITOR");

/** Repositório em memória com a mesma semântica do adaptador PostgreSQL (unique em lower(email)). */
class FakeNewsletterRepo implements NewsletterRepositoryPort {
  readonly rows = new Map<string, NewsletterSubscriberRecord>();
  upsertCalls = 0;

  private key(email: string): string {
    return email.toLowerCase();
  }

  async findByEmail(email: string): Promise<NewsletterSubscriberRecord | null> {
    return this.rows.get(this.key(email)) ?? null;
  }

  async upsertPending(input: NewsletterUpsertPendingInput): Promise<NewsletterUpsertPendingResult> {
    this.upsertCalls += 1;
    const existing = this.rows.get(this.key(input.email));
    if (!existing) {
      const record: NewsletterSubscriberRecord = Object.freeze({
        id: input.id,
        email: input.email,
        locale: input.locale,
        status: "PENDING",
        consentAt: input.now.toISOString(),
        confirmedAt: null,
        unsubscribedAt: null,
        source: input.source,
      });
      this.rows.set(this.key(input.email), record);
      return { record, needsConfirmation: true };
    }
    if (existing.status === "CONFIRMED") {
      return { record: existing, needsConfirmation: false };
    }
    const next: NewsletterSubscriberRecord = Object.freeze({
      ...existing,
      locale: input.locale,
      status: "PENDING",
      consentAt: input.now.toISOString(),
      confirmedAt: null,
      unsubscribedAt: null,
      source: input.source,
    });
    this.rows.set(this.key(input.email), next);
    return { record: next, needsConfirmation: true };
  }

  async markConfirmed(email: string, now: Date): Promise<NewsletterSubscriberRecord | null> {
    const existing = this.rows.get(this.key(email));
    if (!existing || existing.status !== "PENDING") return null;
    const next: NewsletterSubscriberRecord = Object.freeze({
      ...existing,
      status: "CONFIRMED",
      confirmedAt: now.toISOString(),
    });
    this.rows.set(this.key(email), next);
    return next;
  }

  async markUnsubscribed(email: string, now: Date): Promise<NewsletterSubscriberRecord | null> {
    const existing = this.rows.get(this.key(email));
    if (!existing || existing.status === "UNSUBSCRIBED") return null;
    const next: NewsletterSubscriberRecord = Object.freeze({
      ...existing,
      status: "UNSUBSCRIBED",
      unsubscribedAt: now.toISOString(),
    });
    this.rows.set(this.key(email), next);
    return next;
  }

  async markUnsubscribedById(id: string, now: Date): Promise<NewsletterSubscriberRecord | null> {
    const existing = [...this.rows.values()].find((row) => row.id === id);
    if (!existing) return null;
    if (existing.status === "UNSUBSCRIBED") return existing;
    const next: NewsletterSubscriberRecord = Object.freeze({
      ...existing,
      status: "UNSUBSCRIBED",
      unsubscribedAt: now.toISOString(),
    });
    this.rows.set(this.key(existing.email), next);
    return next;
  }

  async deleteById(id: string): Promise<boolean> {
    const existing = [...this.rows.values()].find((row) => row.id === id);
    if (!existing) return false;
    this.rows.delete(this.key(existing.email));
    return true;
  }

  async list(query: NewsletterListQuery): Promise<AdminPagedResult<NewsletterSubscriberRecord>> {
    const filtered = this.filter(query);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    return {
      items: filtered.slice((page - 1) * pageSize, page * pageSize),
      total: filtered.length,
      page,
      pageSize,
    };
  }

  async countByStatus(): Promise<NewsletterStatusCounts> {
    const all = [...this.rows.values()];
    const count = (status: NewsletterStatus) => all.filter((row) => row.status === status).length;
    return {
      total: all.length,
      pending: count("PENDING"),
      confirmed: count("CONFIRMED"),
      unsubscribed: count("UNSUBSCRIBED"),
    };
  }

  async listAll(filters: NewsletterAdminFilters): Promise<readonly NewsletterSubscriberRecord[]> {
    return this.filter(filters);
  }

  private filter(filters: NewsletterAdminFilters): readonly NewsletterSubscriberRecord[] {
    const search = filters.search?.trim().toLowerCase() ?? "";
    return [...this.rows.values()]
      .filter((row) => (filters.status ? row.status === filters.status : true))
      .filter((row) => (search ? row.email.toLowerCase().includes(search) : true))
      .sort((a, b) => b.consentAt.localeCompare(a.consentAt));
  }
}

function makeService(repo: FakeNewsletterRepo, options: { emailFails?: boolean } = {}) {
  const sent: Array<{ toEmail: string; locale: SupportedLocale; confirmUrl: string }> = [];
  const clock = { now: () => NOW };
  const emailProvider: NewsletterEmailPort = {
    sendNewsletterConfirmationEmail: async (input) => {
      sent.push({ ...input });
      return options.emailFails ? err({ code: "EXTERNAL_PROVIDER_ERROR" as const, httpStatus: 502, messageKey: "errors.unavailable" }) : ok(undefined);
    },
  };
  const service = new NewsletterService({
    repo,
    clock,
    emailProvider,
    tokenSecret: SECRET,
    appUrl: APP_URL,
  });
  return { service, sent, clock };
}

describe("NewsletterService (issue #113)", () => {
  describe("subscribe — double opt-in com upsert PENDING", () => {
    it("normaliza o e-mail, grava PENDING e envia o e-mail com token HMAC na URL de confirmação", async () => {
      const repo = new FakeNewsletterRepo();
      const { service, sent } = makeService(repo);

      const res = await service.subscribe({ email: "  Leitora@Exemplo.COM ", locale: "it", source: "footer" });

      expect(res.ok).toBe(true);
      if (res.ok) expect(res.data).toEqual({ status: "PENDING", confirmationSent: true });
      const row = repo.rows.get("leitora@exemplo.com");
      expect(row).toMatchObject({
        email: "leitora@exemplo.com",
        locale: "it",
        status: "PENDING",
        consentAt: NOW.toISOString(),
        confirmedAt: null,
        unsubscribedAt: null,
        source: "footer",
      });
      expect(sent).toHaveLength(1);
      expect(sent[0]?.toEmail).toBe("leitora@exemplo.com");
      expect(sent[0]?.locale).toBe("it");
      const url = new URL(sent[0]!.confirmUrl);
      expect(url.origin).toBe(APP_URL);
      expect(url.pathname).toBe("/it/newsletter/confirmar");
      const token = url.searchParams.get("token") ?? "";
      expect(token.length).toBeGreaterThan(20);
      // O token emitido confirma o inscrito no serviço.
      const confirmed = await service.confirm(token);
      expect(confirmed.ok).toBe(true);
    });

    it("não rebaixa inscrito CONFIRMED (idempotente e sem reenviar e-mail)", async () => {
      const repo = new FakeNewsletterRepo();
      const { service, sent } = makeService(repo);
      await service.subscribe({ email: "maria@exemplo.com", locale: "pt" });
      const token = new URL(sent[0]!.confirmUrl).searchParams.get("token") ?? "";
      await service.confirm(token);
      sent.length = 0;

      const res = await service.subscribe({ email: "Maria@Exemplo.com", locale: "pt", source: "page" });

      expect(res.ok).toBe(true);
      if (res.ok) expect(res.data).toEqual({ status: "CONFIRMED", confirmationSent: false });
      expect(sent).toHaveLength(0);
      expect(repo.rows.get("maria@exemplo.com")?.status).toBe("CONFIRMED");
      expect(repo.rows.get("maria@exemplo.com")?.source).toBeNull();
    });

    it("reinicia UNSUBSCRIBED para PENDING com novo consent_at e reenvia o e-mail de confirmação", async () => {
      const repo = new FakeNewsletterRepo();
      const { service, sent } = makeService(repo);
      await service.subscribe({ email: "maria@exemplo.com", locale: "pt" });
      const confirmToken = new URL(sent[0]!.confirmUrl).searchParams.get("token") ?? "";
      const confirmed = await service.confirm(confirmToken);
      if (!confirmed.ok) throw new Error("confirm falhou");
      await service.unsubscribe(confirmed.data.unsubscribeToken);
      expect(repo.rows.get("maria@exemplo.com")?.status).toBe("UNSUBSCRIBED");
      sent.length = 0;

      const res = await service.subscribe({ email: "maria@exemplo.com", locale: "it", source: "page" });

      expect(res.ok).toBe(true);
      if (res.ok) expect(res.data).toEqual({ status: "PENDING", confirmationSent: true });
      expect(sent).toHaveLength(1);
      expect(repo.rows.get("maria@exemplo.com")).toMatchObject({
        status: "PENDING",
        locale: "it",
        confirmedAt: null,
        unsubscribedAt: null,
        source: "page",
        consentAt: NOW.toISOString(),
      });
    });

    it("propaga falha do provedor de e-mail sem mascarar o erro", async () => {
      const repo = new FakeNewsletterRepo();
      const { service } = makeService(repo, { emailFails: true });

      const res = await service.subscribe({ email: "maria@exemplo.com", locale: "pt" });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe("EXTERNAL_PROVIDER_ERROR");
        expect(res.error.httpStatus).toBe(502);
      }
    });
  });

  describe("confirm", () => {
    it("PENDING + token válido → CONFIRMED com confirmed_at e devolve token de descadastro de longo prazo", async () => {
      const repo = new FakeNewsletterRepo();
      const { service, sent } = makeService(repo);
      await service.subscribe({ email: "maria@exemplo.com", locale: "pt" });
      const token = new URL(sent[0]!.confirmUrl).searchParams.get("token") ?? "";

      const res = await service.confirm(token);

      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.data.status).toBe("CONFIRMED");
      expect(repo.rows.get("maria@exemplo.com")).toMatchObject({
        status: "CONFIRMED",
        confirmedAt: NOW.toISOString(),
        unsubscribedAt: null,
      });
      const verified = createNewsletterToken(SECRET, {
        email: "maria@exemplo.com",
        purpose: "unsubscribe",
        expiresAt: new Date(NOW.getTime() + NEWSLETTER_UNSUBSCRIBE_TOKEN_TTL_MS),
      });
      expect(res.data.unsubscribeToken).toEqual(verified);
    });

    it("é idempotente para inscrito já CONFIRMED (mesmo token, mesmo resultado)", async () => {
      const repo = new FakeNewsletterRepo();
      const { service, sent } = makeService(repo);
      await service.subscribe({ email: "maria@exemplo.com", locale: "pt" });
      const token = new URL(sent[0]!.confirmUrl).searchParams.get("token") ?? "";
      await service.confirm(token);

      const again = await service.confirm(token);
      expect(again.ok).toBe(true);
    });

    it("rejeita token expirado, adulterado ou de outra finalidade com 400 VALIDATION_ERROR genérico", async () => {
      const repo = new FakeNewsletterRepo();
      const { service } = makeService(repo);
      await service.subscribe({ email: "maria@exemplo.com", locale: "pt" });

      const expired = createNewsletterToken(SECRET, {
        email: "maria@exemplo.com",
        purpose: "confirm",
        expiresAt: new Date(NOW.getTime() - 1),
      });
      const unsubscribe = createNewsletterToken(SECRET, {
        email: "maria@exemplo.com",
        purpose: "unsubscribe",
        expiresAt: new Date(NOW.getTime() + NEWSLETTER_CONFIRM_TOKEN_TTL_MS),
      });

      for (const bad of [expired, unsubscribe, "malformado", createNewsletterToken(SECRET, { email: "outra@exemplo.com", purpose: "confirm", expiresAt: new Date(NOW.getTime() + 60_000) })]) {
        const res = await service.confirm(bad);
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe("VALIDATION_ERROR");
          expect(res.error.httpStatus).toBe(400);
          expect(res.error.messageKey).toBe("newsletter.errors.invalidToken");
        }
      }
    });

    it("não reativa inscrito UNSUBSCRIBED (revogação de consentimento é soberana)", async () => {
      const repo = new FakeNewsletterRepo();
      const { service, sent } = makeService(repo);
      await service.subscribe({ email: "maria@exemplo.com", locale: "pt" });
      const token = new URL(sent[0]!.confirmUrl).searchParams.get("token") ?? "";
      const confirmed = await service.confirm(token);
      if (!confirmed.ok) throw new Error("confirm falhou");
      await service.unsubscribe(confirmed.data.unsubscribeToken);

      const res = await service.confirm(token);

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe("VALIDATION_ERROR");
        expect(res.error.httpStatus).toBe(400);
        expect(res.error.messageKey).toBe("newsletter.errors.unsubscribed");
      }
      expect(repo.rows.get("maria@exemplo.com")?.status).toBe("UNSUBSCRIBED");
    });
  });

  describe("unsubscribe", () => {
    it("token válido → UNSUBSCRIBED com unsubscribed_at; repetição é idempotente", async () => {
      const repo = new FakeNewsletterRepo();
      const { service, sent } = makeService(repo);
      await service.subscribe({ email: "maria@exemplo.com", locale: "pt" });
      const confirmToken = new URL(sent[0]!.confirmUrl).searchParams.get("token") ?? "";
      const confirmed = await service.confirm(confirmToken);
      if (!confirmed.ok) throw new Error("confirm falhou");

      const res = await service.unsubscribe(confirmed.data.unsubscribeToken);
      expect(res.ok).toBe(true);
      if (res.ok) expect(res.data).toEqual({ status: "UNSUBSCRIBED" });
      expect(repo.rows.get("maria@exemplo.com")).toMatchObject({
        status: "UNSUBSCRIBED",
        unsubscribedAt: NOW.toISOString(),
      });

      const again = await service.unsubscribe(confirmed.data.unsubscribeToken);
      expect(again.ok).toBe(true);
    });

    it("rejeita token de confirmação e token expirado com invalidToken", async () => {
      const repo = new FakeNewsletterRepo();
      const { service, sent } = makeService(repo);
      await service.subscribe({ email: "maria@exemplo.com", locale: "pt" });
      const confirmToken = new URL(sent[0]!.confirmUrl).searchParams.get("token") ?? "";

      const res = await service.unsubscribe(confirmToken);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.messageKey).toBe("newsletter.errors.invalidToken");

      const expired = createNewsletterToken(SECRET, {
        email: "maria@exemplo.com",
        purpose: "unsubscribe",
        expiresAt: new Date(NOW.getTime() - 1),
      });
      const res2 = await service.unsubscribe(expired);
      expect(res2.ok).toBe(false);
      if (!res2.ok) expect(res2.error.messageKey).toBe("newsletter.errors.invalidToken");
    });
  });

  describe("listAdmin / exportCsv — RBAC content:manage_newsletter (ADMIN + 2FA)", () => {
    it("bloqueia anônimo (401), EDITOR (403), ADMIN sem 2FA (TWO_FACTOR_REQUIRED) e STUDENT (403)", async () => {
      const repo = new FakeNewsletterRepo();
      const { service } = makeService(repo);
      const query = { page: 1, pageSize: 20 } as const;
      const cases: Array<[AuthenticatedActor | null, string]> = [
        [null, "UNAUTHORIZED"],
        [editor, "FORBIDDEN"],
        [adminNo2fa, "TWO_FACTOR_REQUIRED"],
        [makeActor("STUDENT"), "FORBIDDEN"],
      ];
      for (const [actor, code] of cases) {
        const list = await service.listAdmin(actor, query);
        expect(list.ok).toBe(false);
        if (!list.ok) expect(list.error.code).toBe(code);
        const csv = await service.exportCsv(actor, {});
        expect(csv.ok).toBe(false);
        if (!csv.ok) expect(csv.error.code).toBe(code);
      }
    });

    it("lista paginada com busca/filtro e contadores globais por status", async () => {
      const repo = new FakeNewsletterRepo();
      const { service } = makeService(repo);
      await service.subscribe({ email: "ana@exemplo.com", locale: "pt" });
      await service.subscribe({ email: "bruno@exemplo.com", locale: "it" });
      await service.subscribe({ email: "carla@exemplo.com", locale: "pt" });
      // confirma a Ana; descadastra a Carla
      const confirmToken = createNewsletterToken(SECRET, { email: "ana@exemplo.com", purpose: "confirm", expiresAt: new Date(NOW.getTime() + 60_000) });
      await service.confirm(confirmToken);
      const unsubToken = createNewsletterToken(SECRET, { email: "carla@exemplo.com", purpose: "unsubscribe", expiresAt: new Date(NOW.getTime() + 60_000) });
      await service.unsubscribe(unsubToken);

      const all = await service.listAdmin(admin, { page: 1, pageSize: 20 });
      expect(all.ok).toBe(true);
      if (!all.ok) return;
      expect(all.data.total).toBe(3);
      expect(all.data.counts).toEqual({ total: 3, pending: 1, confirmed: 1, unsubscribed: 1 });

      const filtered = await service.listAdmin(admin, { page: 1, pageSize: 20, search: "ANA", status: "CONFIRMED" });
      expect(filtered.ok).toBe(true);
      if (!filtered.ok) return;
      expect(filtered.data.items.map((row) => row.email)).toEqual(["ana@exemplo.com"]);
      expect(filtered.data.counts.total).toBe(3);
    });

    it("exportCsv gera CSV RFC 4180 com anti-fórmula e nome de arquivo com a data UTC", async () => {
      const repo = new FakeNewsletterRepo();
      const { service } = makeService(repo);
      repo.rows.set("formula@exemplo.com", {
        id: "01950700-0000-7000-8000-000000000001",
        email: "formula@exemplo.com",
        locale: "pt",
        status: "PENDING",
        consentAt: NOW.toISOString(),
        confirmedAt: null,
        unsubscribedAt: null,
        source: '=HYPERLINK("http://evil.test")',
      });
      repo.rows.set("simples@exemplo.com", {
        id: "01950700-0000-7000-8000-000000000002",
        email: "simples@exemplo.com",
        locale: "it",
        status: "CONFIRMED",
        consentAt: NOW.toISOString(),
        confirmedAt: NOW.toISOString(),
        unsubscribedAt: null,
        source: "footer",
      });

      const res = await service.exportCsv(admin, {});

      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.data.filename).toBe("newsletter-inscritos-20261229.csv");
      expect(res.data.contentType).toBe("text/csv; charset=utf-8");
      const lines = res.data.csv.split("\r\n");
      expect(lines[0]).toBe("email,locale,status,source,consent_at,confirmed_at,unsubscribed_at");
      expect(res.data.csv).toContain('"\'=HYPERLINK(""http://evil.test"")"');
      expect(res.data.csv).toContain("simples@exemplo.com,it,CONFIRMED,footer,");
      expect(res.data.csv.endsWith("\r\n")).toBe(true);

      const filtered = await service.exportCsv(admin, { status: "CONFIRMED" });
      expect(filtered.ok).toBe(true);
      if (filtered.ok) {
        expect(filtered.data.csv).toContain("simples@exemplo.com");
        expect(filtered.data.csv).not.toContain("formula@exemplo.com");
      }
    });
  });
});
