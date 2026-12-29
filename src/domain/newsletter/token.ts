import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Finalidade do token assinado da newsletter: confirmação do double opt-in (`confirm`) ou
 * descadastro (`unsubscribe`). Um token de uma finalidade nunca vale para a outra.
 */
export type NewsletterTokenPurpose = "confirm" | "unsubscribe";

/** TTL do token de confirmação (link enviado no e-mail do double opt-in): 24 horas. */
export const NEWSLETTER_CONFIRM_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

/** TTL do token de descadastro devolvido após a confirmação: 365 dias. */
export const NEWSLETTER_UNSUBSCRIBE_TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000;

const MAX_TOKEN_LENGTH = 4096;
const PURPOSES: ReadonlySet<string> = new Set<NewsletterTokenPurpose>(["confirm", "unsubscribe"]);

interface NewsletterTokenPayload {
  /** E-mail normalizado do inscrito. */
  readonly e: string;
  /** Expiração em segundos Unix (UTC). */
  readonly x: number;
  /** Finalidade do token. */
  readonly p: NewsletterTokenPurpose;
}

/**
 * Assinatura HMAC-SHA256 (base64url) do payload canônico `<finalidade>:<e-mail>:<exp>`.
 *
 * @param secret Segredo HMAC (derivado de `SESSION_SECRET` no container).
 * @param payload Payload já validado.
 * @returns Assinatura em base64url (sem padding).
 * @throws Nunca lança.
 * @example
 * sign("segredo…", { e: "a@b.co", x: 1798555200, p: "confirm" });
 */
function sign(secret: string, payload: NewsletterTokenPayload): string {
  return createHmac("sha256", secret)
    .update(`${payload.p}:${payload.e}:${payload.x}`, "utf8")
    .digest("base64url");
}

/**
 * Emite um token assinado (HMAC-SHA256) para a newsletter, sem estado no banco:
 * `base64url(JSON{e,x,p}) + "." + assinatura`. O token não contém o segredo nem expõe o
 * e-mail em claro na URL.
 *
 * @param secret Segredo HMAC compartilhado (no mínimo 32 caracteres na origem).
 * @param input E-mail (já normalizado), finalidade e instante de expiração.
 * @returns Token opaco seguro para URL (`encodeURIComponent`).
 * @throws Nunca lança.
 * @example
 * const token = createNewsletterToken(secret, {
 *   email: "leitora@exemplo.com",
 *   purpose: "confirm",
 *   expiresAt: new Date(Date.now() + NEWSLETTER_CONFIRM_TOKEN_TTL_MS),
 * });
 * // => "eyJlIjoi...c2ln…"
 */
export function createNewsletterToken(
  secret: string,
  input: {
    readonly email: string;
    readonly purpose: NewsletterTokenPurpose;
    readonly expiresAt: Date;
  },
): string {
  const payload: NewsletterTokenPayload = Object.freeze({
    e: input.email,
    x: Math.floor(input.expiresAt.getTime() / 1000),
    p: input.purpose,
  });
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${encoded}.${sign(secret, payload)}`;
}

/**
 * Resultado da verificação de um token da newsletter. `malformed` = formato inválido;
 * `signature` = assinatura não confere (adulterado/segredo errado); `purpose` = token de
 * outra finalidade; `expired` = expiração atingida.
 */
export type VerifyNewsletterTokenResult =
  | { readonly ok: true; readonly email: string }
  | { readonly ok: false; readonly reason: "malformed" | "signature" | "expired" | "purpose" };

/**
 * Verifica formato, assinatura (comparação em tempo constante), finalidade e expiração de um
 * token da newsletter. A assinatura é conferida antes de revelar finalidade/expiração.
 *
 * @param secret Segredo HMAC usado na emissão.
 * @param token Token recebido (query string ou corpo POST).
 * @param input Finalidade esperada e instante atual do relógio injetado.
 * @returns `{ ok: true, email }` ou `{ ok: false, reason }`.
 * @throws Nunca lança — entradas arbitrárias viram `reason: "malformed"`.
 * @example
 * const res = verifyNewsletterToken(secret, token, { purpose: "confirm", now: new Date() });
 * if (res.ok) logger.info("newsletter.confirm", { email: res.email });
 */
export function verifyNewsletterToken(
  secret: string,
  token: string,
  input: { readonly purpose: NewsletterTokenPurpose; readonly now: Date },
): VerifyNewsletterTokenResult {
  if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
    return Object.freeze({ ok: false, reason: "malformed" });
  }
  const parts = token.split(".");
  if (parts.length !== 2) return Object.freeze({ ok: false, reason: "malformed" });
  const encoded = parts[0] ?? "";
  const signature = parts[1] ?? "";
  if (encoded.length === 0 || signature.length === 0) {
    return Object.freeze({ ok: false, reason: "malformed" });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as unknown;
  } catch {
    return Object.freeze({ ok: false, reason: "malformed" });
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return Object.freeze({ ok: false, reason: "malformed" });
  }
  const raw = parsed as Record<string, unknown>;
  const email = raw.e;
  const exp = raw.x;
  const purpose = raw.p;
  if (
    typeof email !== "string" ||
    email.length === 0 ||
    email.length > 254 ||
    typeof exp !== "number" ||
    !Number.isInteger(exp) ||
    exp <= 0 ||
    typeof purpose !== "string" ||
    !PURPOSES.has(purpose)
  ) {
    return Object.freeze({ ok: false, reason: "malformed" });
  }

  const payload: NewsletterTokenPayload = { e: email, x: exp, p: purpose as NewsletterTokenPurpose };
  const expected = Buffer.from(sign(secret, payload), "utf8");
  const received = Buffer.from(signature, "utf8");
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return Object.freeze({ ok: false, reason: "signature" });
  }
  if (payload.p !== input.purpose) return Object.freeze({ ok: false, reason: "purpose" });
  if (payload.x * 1000 <= input.now.getTime()) return Object.freeze({ ok: false, reason: "expired" });

  return Object.freeze({ ok: true, email: payload.e });
}
