import { createHash, timingSafeEqual } from "node:crypto";

/** Teto de tamanho do token candidato (bytes UTF-8) aceito na comparação. */
const MAX_CANDIDATE_LENGTH = 512;

/**
 * Extrai o token candidato de `Authorization: Bearer <token>` (precedência) ou do
 * query param `?token=<token>`. Header `Bearer` vazio é rejeitado (não cai para o query).
 *
 * @param authorizationHeader Valor bruto do header `Authorization` (ou `null`).
 * @param queryToken Valor do parâmetro `token` da query string (ou `null`).
 * @returns Token candidato ou `null` quando ausente/vazio/acima de 512 caracteres.
 * @throws Nunca lança.
 * @example
 * extractMetricsToken("Bearer abc123", null); // => "abc123"
 * extractMetricsToken(null, "abc123"); // => "abc123"
 * extractMetricsToken("Bearer   ", "abc123"); // => null
 */
export function extractMetricsToken(
  authorizationHeader: string | null | undefined,
  queryToken: string | null | undefined,
): string | null {
  const header = authorizationHeader?.trim() ?? "";
  if (/^bearer\b/iu.test(header)) {
    const candidate = header.replace(/^bearer\b/iu, "").trim();
    if (candidate.length === 0 || candidate.length > MAX_CANDIDATE_LENGTH) return null;
    return candidate;
  }

  const query = queryToken?.trim() ?? "";
  if (query.length === 0 || query.length > MAX_CANDIDATE_LENGTH) return null;
  return query;
}

/** Compara dois tokens em tempo constante sobre os digests SHA-256 (não vaza tamanho). */
function constantTimeTokenEquals(expected: string, candidate: string): boolean {
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  const candidateDigest = createHash("sha256").update(candidate, "utf8").digest();
  return timingSafeEqual(expectedDigest, candidateDigest);
}

/**
 * Valida a credencial de acesso ao endpoint de métricas contra `METRICS_TOKEN`.
 * Falha fechado: sem `METRICS_TOKEN` configurado (ausente/vazio), nenhum token é aceito.
 * A comparação usa `timingSafeEqual` sobre digests SHA-256 (tempo constante).
 *
 * @param authorizationHeader Valor bruto do header `Authorization` (ou `null`).
 * @param queryToken Valor do parâmetro `token` da query string (ou `null`).
 * @param expectedToken Conteúdo de `METRICS_TOKEN` (pode ser `undefined` em dev).
 * @returns `true` somente quando existe token esperado e o candidato coincide.
 * @throws Nunca lança.
 * @example
 * isMetricsTokenValid("Bearer abc123", null, "abc123"); // => true
 * isMetricsTokenValid(null, null, "abc123"); // => false
 * isMetricsTokenValid("Bearer abc123", null, undefined); // => false
 */
export function isMetricsTokenValid(
  authorizationHeader: string | null | undefined,
  queryToken: string | null | undefined,
  expectedToken: string | null | undefined,
): boolean {
  const expected = expectedToken?.trim() ?? "";
  if (expected.length === 0) return false;
  const candidate = extractMetricsToken(authorizationHeader, queryToken);
  if (!candidate) return false;
  return constantTimeTokenEquals(expected, candidate);
}
