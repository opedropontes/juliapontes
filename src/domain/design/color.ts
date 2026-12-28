/**
 * Utilitários de cor do tema configurável (ADR-0011 §4): parsing `#RRGGBB`, luminância
 * relativa e razão de contraste WCAG 2.x. Funções puras usadas no servidor (validação do
 * save) e no cliente (`/admin/aparencia` exibe o ratio de cada par enquanto edita).
 */

/** Canais RGB 0..255 de uma cor hexadecimal. */
export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/**
 * Converte uma cor hexadecimal `#RRGGBB` em canais RGB.
 *
 * @param hex Cor no formato `#RRGGBB` (maiúsculas/minúsculas; espaços externos ignorados).
 * @returns Canais `{ r, g, b }` ou `null` quando o formato não é `#RRGGBB`.
 * @throws Nunca lança.
 * @example
 * parseHex("#1c1917"); // { r: 28, g: 25, b: 23 }
 * parseHex("#fff"); // null
 */
export function parseHex(hex: string): Rgb | null {
  const match = /^#([0-9a-f]{6})$/iu.exec(hex.trim());
  if (!match) return null;
  const n = Number.parseInt(match[1]!, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/**
 * Calcula a luminância relativa WCAG 2.x de uma cor RGB (0 = preto, 1 = branco).
 *
 * @param rgb Canais RGB (0..255).
 * @returns Luminância relativa entre 0 e 1.
 * @throws Nunca lança.
 * @example
 * relativeLuminance({ r: 255, g: 255, b: 255 }); // 1
 */
export function relativeLuminance({ r, g, b }: Rgb): number {
  const linear = (value: number): number => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/**
 * Razão de contraste WCAG entre duas cores hexadecimais (ordem indiferente).
 *
 * @param a Cor `#RRGGBB`.
 * @param b Cor `#RRGGBB`.
 * @returns Razão entre 1 e 21 (ex.: 21 para preto × branco) ou `null` se alguma cor for inválida.
 * @throws Nunca lança.
 * @example
 * contrastRatio("#000000", "#ffffff"); // 21
 * contrastRatio("#bad", "#ffffff"); // null
 */
export function contrastRatio(a: string, b: string): number | null {
  const x = parseHex(a);
  const y = parseHex(b);
  if (!x || !y) return null;
  const [l1, l2] = [relativeLuminance(x), relativeLuminance(y)].sort((p, q) => q - p);
  return (l1! + 0.05) / (l2! + 0.05);
}
