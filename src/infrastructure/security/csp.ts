/**
 * Cabeçalho HTTP da CSP e cabeçalho de request usado para propagar o nonce até o render.
 */
export const CSP_HEADER_NAME = "Content-Security-Policy";
export const CSP_NONCE_HEADER = "x-nonce";

const NONCE_PATTERN = /^[A-Za-z0-9+/_-]+={0,2}$/;
const FRAME_SOURCES = [
  "https://www.youtube-nocookie.com",
  "https://open.spotify.com",
  "https://w.soundcloud.com",
  "https://widget.deezer.com",
  "https://challenges.cloudflare.com",
] as const;

export interface CspOptions {
  readonly nonce: string;
  readonly isDev: boolean;
}

/**
 * Gera um nonce criptograficamente aleatório (base64) para uma única resposta HTTP.
 *
 * @returns Nonce compatível com `'nonce-<valor>'` no parser de CSP do Next.js.
 * @throws Nunca lança.
 *
 * @example
 * const nonce = createCspNonce(); // => "8f3a...=="
 */
export function createCspNonce(): string {
  return Buffer.from(crypto.randomUUID()).toString("base64");
}

/**
 * Monta o cabeçalho `Content-Security-Policy` da aplicação com nonce por requisição.
 *
 * `script-src` usa `'nonce-…'` + `'strict-dynamic'` (sem `'unsafe-inline'`); `'unsafe-eval'`
 * e `ws:`/`wss:` entram somente em desenvolvimento. `style-src` mantém `'unsafe-inline'`
 * de forma consciente: componentes React e o `next/image` (`fill`) emitem atributos
 * `style` inline não executáveis; a mitigação de XSS fica concentrada em `script-src`
 * sem `'unsafe-inline'`.
 *
 * @param options.nonce Nonce único da requisição (ver `createCspNonce`).
 * @param options.isDev Ativa exceções exclusivas de desenvolvimento (`'unsafe-eval'`, HMR).
 * @returns Valor completo do cabeçalho CSP.
 * @throws {TypeError} Se o nonce não for compatível com a gramática base64 de CSP.
 *
 * @example
 * buildContentSecurityPolicy({ nonce: "abc123", isDev: false });
 * // => "default-src 'self'; … script-src 'self' 'nonce-abc123' 'strict-dynamic' …"
 */
export function buildContentSecurityPolicy({ nonce, isDev }: CspOptions): string {
  if (!NONCE_PATTERN.test(nonce)) {
    throw new TypeError(`Nonce de CSP inválido: ${JSON.stringify(nonce)}`);
  }

  return [
    "default-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com${isDev ? " 'unsafe-eval'" : ""}`,
    `frame-src ${FRAME_SOURCES.join(" ")}`,
    `connect-src 'self' https://challenges.cloudflare.com${isDev ? " ws: wss:" : ""}`,
  ].join("; ");
}
