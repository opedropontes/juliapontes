import { describe, expect, it } from "vitest";
import {
  newsletterConfirmQuerySchema,
  newsletterExportQuerySchema,
  newsletterListQuerySchema,
  newsletterSubscribeSchema,
  newsletterTokenSchema,
  parseNewsletterConfirmQueryFromSearchParams,
  parseNewsletterExportQueryFromSearchParams,
  parseNewsletterListQueryFromSearchParams,
} from "@/application/contracts/newsletter.contracts";

describe("Contratos Schema-First da Newsletter (issue #113)", () => {
  describe("newsletterSubscribeSchema (POST /api/newsletter/subscribe)", () => {
    it("aceita e-mail válido com locale padrão pt e source opcional", () => {
      const parsed = newsletterSubscribeSchema.parse({ email: "  Leitora@Exemplo.com  " });
      expect(parsed).toEqual({ email: "Leitora@Exemplo.com", locale: "pt" });
    });

    it("rejeita e-mail inválido, locale desconhecido e campos extras", () => {
      expect(newsletterSubscribeSchema.safeParse({ email: "sem-arroba" }).success).toBe(false);
      expect(newsletterSubscribeSchema.safeParse({ email: "a@b.co", locale: "en" }).success).toBe(false);
      expect(
        newsletterSubscribeSchema.safeParse({ email: "a@b.co", admin: true }).success,
      ).toBe(false);
      expect(
        newsletterSubscribeSchema.safeParse({ email: "a@b.co", source: "x".repeat(81) }).success,
      ).toBe(false);
    });

    it("aceita source do rodapé/página e locale it", () => {
      expect(
        newsletterSubscribeSchema.parse({ email: "a@b.co", locale: "it", source: "footer" }),
      ).toEqual({ email: "a@b.co", locale: "it", source: "footer" });
    });
  });

  describe("newsletterTokenSchema / newsletterConfirmQuerySchema", () => {
    it("exige token com comprimento mínimo e rejeita campos extras", () => {
      expect(newsletterTokenSchema.safeParse({ token: "curto" }).success).toBe(false);
      expect(newsletterTokenSchema.safeParse({ token: "x".repeat(5000) }).success).toBe(false);
      expect(
        newsletterTokenSchema.safeParse({ token: "t".repeat(40), extra: 1 }).success,
      ).toBe(false);
      expect(newsletterTokenSchema.safeParse({ token: "t".repeat(40) }).success).toBe(true);
    });

    it("parseNewsletterConfirmQueryFromSearchParams: ausência de token vira erro de validação", () => {
      const missing = parseNewsletterConfirmQueryFromSearchParams({ get: () => null });
      expect(missing.success).toBe(false);
      const valid = parseNewsletterConfirmQueryFromSearchParams({
        get: (name) => (name === "token" ? "t".repeat(40) : null),
      });
      expect(valid.success).toBe(true);
      expect(newsletterConfirmQuerySchema.safeParse({ token: "t".repeat(40) }).success).toBe(true);
      expect(newsletterConfirmQuerySchema.safeParse({ token: "t".repeat(40), extra: "x" }).success).toBe(false);
    });
  });

  describe("newsletterListQuerySchema (GET /api/admin/newsletter)", () => {
    it("aplica defaults page=1/pageSize=20 e coage strings da query", () => {
      expect(newsletterListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
      expect(
        newsletterListQuerySchema.parse({ page: "2", pageSize: "50", status: "CONFIRMED", search: "maria" }),
      ).toEqual({ page: 2, pageSize: 50, status: "CONFIRMED", search: "maria" });
    });

    it("rejeita status inválido, pageSize > 100, page < 1 e parâmetro extra", () => {
      expect(newsletterListQuerySchema.safeParse({ status: "ACTIVE" }).success).toBe(false);
      expect(newsletterListQuerySchema.safeParse({ pageSize: "101" }).success).toBe(false);
      expect(newsletterListQuerySchema.safeParse({ page: "0" }).success).toBe(false);
      expect(newsletterListQuerySchema.safeParse({ foo: "bar" }).success).toBe(false);
    });

    it("parseNewsletterListQueryFromSearchParams ignora params ausentes", () => {
      const sp = new URLSearchParams("page=3&status=PENDING&search=ana");
      const parsed = parseNewsletterListQueryFromSearchParams(sp);
      expect(parsed.success && parsed.data).toEqual({
        page: 3,
        pageSize: 20,
        status: "PENDING",
        search: "ana",
      });
    });
  });

  describe("newsletterExportQuerySchema (GET /api/admin/newsletter/export)", () => {
    it("aceita os filtros opcionais e rejeita parâmetros extras", () => {
      expect(newsletterExportQuerySchema.parse({})).toEqual({});
      expect(
        newsletterExportQuerySchema.parse({ search: "ana", status: "UNSUBSCRIBED" }),
      ).toEqual({ search: "ana", status: "UNSUBSCRIBED" });
      expect(newsletterExportQuerySchema.safeParse({ page: "1" }).success).toBe(false);
    });

    it("parseNewsletterExportQueryFromSearchParams monta o objeto de filtros", () => {
      const parsed = parseNewsletterExportQueryFromSearchParams(
        new URLSearchParams("search=maria&status=CONFIRMED"),
      );
      expect(parsed.success && parsed.data).toEqual({ search: "maria", status: "CONFIRMED" });
    });
  });
});
