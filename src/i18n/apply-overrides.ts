/**
 * Aplica overrides de textos da UI (`site_texts`, chave pontuada → string) sobre o
 * dicionário base do next-intl (`messages/<locale>.json`).
 *
 * Regras (ADR-0011 §2):
 * - só substitui folhas que já existem como `string` no dicionário base (chave
 *   desconhecida, caminho que atravessa objeto/array ou nó não-string é ignorado);
 * - valor vazio ou só com espaços é ignorado (remoção de override é feita no banco);
 * - o dicionário base nunca é mutado (`structuredClone`).
 *
 * @param base Dicionário base do locale (ex.: `messages/pt.json`).
 * @param overrides Mapa `chave pontuada → valor` vindo da tabela `site_texts`.
 * @returns Novo dicionário com os overrides aplicados; `base` permanece intacto.
 * @throws Nunca lança para dicionários/overrides válidos (objetos simples).
 * @example
 * applyMessageOverrides({ nav: { catalog: "Cursos" } }, { "nav.catalog": "Cursos e Materiais" });
 * // => { nav: { catalog: "Cursos e Materiais" } }
 */
export function applyMessageOverrides(
  base: Readonly<Record<string, unknown>>,
  overrides: Readonly<Record<string, string>>,
): Record<string, unknown> {
  const out = structuredClone(base) as Record<string, unknown>;

  for (const [key, value] of Object.entries(overrides)) {
    if (!value.trim()) continue;
    const parts = key.split(".").filter((part) => part.length > 0);
    if (parts.length === 0) continue;

    let node: Record<string, unknown> = out;
    let reachable = true;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const next = node[parts[i]!];
      if (typeof next !== "object" || next === null || Array.isArray(next)) {
        reachable = false;
        break;
      }
      node = next as Record<string, unknown>;
    }
    if (!reachable) continue;

    const leaf = parts[parts.length - 1]!;
    if (typeof node[leaf] !== "string") continue;
    node[leaf] = value;
  }

  return out;
}
