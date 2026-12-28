/**
 * Achata os dicionários next-intl PT/IT em folhas `chave pontuada → string`, base para a
 * tela `/admin/textos` (item 3 do PO / ADR-0011 §2). Valores que não são string
 * (números, arrays, objetos) são ignorados — o next-intl só aceita texto nas folhas editáveis.
 *
 * @param pt Dicionário PT (`messages/pt.json`).
 * @param it Dicionário IT (`messages/it.json`).
 * @returns Folhas ordenadas por chave; `it` ausente vira string vazia (paridade garantida por teste).
 * @throws Nunca lança para objetos simples (JSON válido).
 * @example
 * collectSiteTextLeaves({ nav: { catalog: "Cursos" } }, { nav: { catalog: "Corsi" } });
 * // => [{ key: "nav.catalog", namespace: "nav", pt: "Cursos", it: "Corsi" }]
 */
export interface SiteTextLeaf {
  readonly key: string;
  readonly namespace: string;
  readonly pt: string;
  readonly it: string;
}

function collectStrings(
  node: Readonly<Record<string, unknown>>,
  prefix: string,
  acc: Map<string, string>,
): void {
  for (const [key, value] of Object.entries(node)) {
    if (value === null || value === undefined) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") {
      acc.set(path, value);
    } else if (typeof value === "object" && !Array.isArray(value)) {
      collectStrings(value as Readonly<Record<string, unknown>>, path, acc);
    }
  }
}

export function collectSiteTextLeaves(
  pt: Readonly<Record<string, unknown>>,
  it: Readonly<Record<string, unknown>>,
): readonly SiteTextLeaf[] {
  const ptLeaves = new Map<string, string>();
  const itLeaves = new Map<string, string>();
  collectStrings(pt, "", ptLeaves);
  collectStrings(it, "", itLeaves);

  return Object.freeze(
    [...ptLeaves.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, ptValue]) =>
        Object.freeze({
          key,
          namespace: key.split(".")[0] ?? key,
          pt: ptValue,
          it: itLeaves.get(key) ?? "",
        }),
      ),
  );
}
