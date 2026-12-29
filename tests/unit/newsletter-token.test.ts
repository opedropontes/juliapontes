import { describe, expect, it } from "vitest";
import {
  createNewsletterToken,
  NEWSLETTER_CONFIRM_TOKEN_TTL_MS,
  NEWSLETTER_UNSUBSCRIBE_TOKEN_TTL_MS,
  verifyNewsletterToken,
} from "@/domain/newsletter/token";

const SECRET = "test_newsletter_token_secret_min_32_chars_0000";
const NOW = new Date("2026-12-29T12:00:00.000Z");
const EMAIL = "leitora@juliapontes.test";

describe("Token assinado da newsletter (HMAC-SHA256 — issue #113)", () => {
  it("cria e verifica um token de confirmação com e-mail normalizado e expiração futura", () => {
    const token = createNewsletterToken(SECRET, {
      email: EMAIL,
      purpose: "confirm",
      expiresAt: new Date(NOW.getTime() + NEWSLETTER_CONFIRM_TOKEN_TTL_MS),
    });

    expect(token).not.toContain(EMAIL);
    const verified = verifyNewsletterToken(SECRET, token, { purpose: "confirm", now: NOW });
    expect(verified).toEqual({ ok: true, email: EMAIL });
  });

  it("rejeita token expirado (24h de confirmação / 365 dias de descadastro)", () => {
    const confirmToken = createNewsletterToken(SECRET, {
      email: EMAIL,
      purpose: "confirm",
      expiresAt: new Date(NOW.getTime() + NEWSLETTER_CONFIRM_TOKEN_TTL_MS),
    });
    const afterConfirm = new Date(NOW.getTime() + NEWSLETTER_CONFIRM_TOKEN_TTL_MS + 1);
    expect(verifyNewsletterToken(SECRET, confirmToken, { purpose: "confirm", now: afterConfirm })).toEqual({
      ok: false,
      reason: "expired",
    });

    const unsubscribeToken = createNewsletterToken(SECRET, {
      email: EMAIL,
      purpose: "unsubscribe",
      expiresAt: new Date(NOW.getTime() + NEWSLETTER_UNSUBSCRIBE_TOKEN_TTL_MS),
    });
    const afterUnsubscribe = new Date(NOW.getTime() + NEWSLETTER_UNSUBSCRIBE_TOKEN_TTL_MS + 1);
    expect(
      verifyNewsletterToken(SECRET, unsubscribeToken, { purpose: "unsubscribe", now: afterUnsubscribe }),
    ).toEqual({ ok: false, reason: "expired" });
  });

  it("rejeita assinatura adulterada (payload ou segredo trocados)", () => {
    const token = createNewsletterToken(SECRET, {
      email: EMAIL,
      purpose: "confirm",
      expiresAt: new Date(NOW.getTime() + 60_000),
    });
    const [payload, signature] = token.split(".") as [string, string];
    const forged = Buffer.from(
      JSON.stringify({ e: "outra@juliapontes.test", x: Math.floor(NOW.getTime() / 1000) + 60, p: "confirm" }),
      "utf8",
    ).toString("base64url");

    expect(verifyNewsletterToken(SECRET, `${forged}.${signature}`, { purpose: "confirm", now: NOW })).toEqual({
      ok: false,
      reason: "signature",
    });
    expect(verifyNewsletterToken(`${SECRET}x`, token, { purpose: "confirm", now: NOW })).toEqual({
      ok: false,
      reason: "signature",
    });
    expect(payload.length).toBeGreaterThan(0);
  });

  it("não aceita token de confirmação como token de descadastro (e vice-versa)", () => {
    const confirmToken = createNewsletterToken(SECRET, {
      email: EMAIL,
      purpose: "confirm",
      expiresAt: new Date(NOW.getTime() + 60_000),
    });
    expect(verifyNewsletterToken(SECRET, confirmToken, { purpose: "unsubscribe", now: NOW })).toEqual({
      ok: false,
      reason: "purpose",
    });

    const unsubscribeToken = createNewsletterToken(SECRET, {
      email: EMAIL,
      purpose: "unsubscribe",
      expiresAt: new Date(NOW.getTime() + 60_000),
    });
    expect(verifyNewsletterToken(SECRET, unsubscribeToken, { purpose: "confirm", now: NOW })).toEqual({
      ok: false,
      reason: "purpose",
    });
  });

  it("rejeita token malformado, vazio ou com payload inválido sem lançar", () => {
    for (const bad of ["", "sem-ponto", "a.b.c", ".", "../../etc/passwd", `${Buffer.from("{}").toString("base64url")}.x`]) {
      const res = verifyNewsletterToken(SECRET, bad, { purpose: "confirm", now: NOW });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(["malformed", "signature"]).toContain(res.reason);
    }
    const huge = "a".repeat(5000);
    expect(verifyNewsletterToken(SECRET, huge, { purpose: "confirm", now: NOW })).toEqual({
      ok: false,
      reason: "malformed",
    });
  });
});
