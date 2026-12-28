/**
 * Sanitizador de SVG para upload de logo/favicon (ADR-0011 §4 / PO: PNG, WEBP e SVG ≤ 1 MB).
 * SVG é ativo (pode carregar script/href externo), então o upload só aceita documentos que
 * passam por uma allowlist estrita de elementos e atributos — qualquer construção fora da
 * lista reprova o arquivo inteiro (`null` → 400 no upload), em vez de "limpar e torcer".
 */

/** Teto do arquivo SVG no upload de marca (1 MB). */
export const MAX_SVG_UPLOAD_BYTES = 1024 * 1024;

const ALLOWED_ELEMENTS: ReadonlySet<string> = new Set([
  "svg",
  "g",
  "path",
  "circle",
  "rect",
  "line",
  "polyline",
  "polygon",
  "defs",
  "lineargradient",
  "stop",
  "title",
]);

const ALLOWED_ATTRIBUTES: ReadonlySet<string> = new Set([
  "xmlns",
  "viewbox",
  "width",
  "height",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "stroke-dasharray",
  "stroke-dashoffset",
  "opacity",
  "fill-rule",
  "clip-rule",
  "d",
  "points",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "transform",
  "id",
  "class",
  "version",
  "preserveaspectratio",
  "offset",
  "stop-color",
  "stop-opacity",
  "gradientunits",
  "gradienttransform",
  "role",
  "aria-label",
  "aria-hidden",
  "focusable",
]);

const NAME_PATTERN = /^[A-Za-z][A-Za-z0-9:-]*$/u;
const ATTR_NAME_PATTERN = /^[A-Za-z_:][A-Za-z0-9_.:-]*$/u;
const LOCAL_URL_PATTERN = /url\(\s*#[A-Za-z_][\w:.-]*\s*\)/gu;
const NAMED_ENTITIES = /&(?:amp|lt|gt|quot|apos);/gu;
const NUMERIC_ENTITIES = /&#(?:\d{1,7}|x[0-9a-f]{1,6});/giu;

function isSafeAttributeValue(name: string, value: string): boolean {
  if (/[<>]/u.test(value)) return false;
  if (/javascript:|vbscript:|expression\s*\(|@import/iu.test(value)) return false;
  if (/url\s*\(/iu.test(value)) {
    const withoutLocal = value.replace(LOCAL_URL_PATTERN, "");
    if (/url\s*\(/iu.test(withoutLocal)) return false;
  }
  // Entidades fora das pré-definidas/numeradas poderiam virar XXE/expansão — rejeita.
  const withoutEntities = value.replace(NAMED_ENTITIES, "").replace(NUMERIC_ENTITIES, "");
  if (withoutEntities.includes("&")) return false;
  if (name === "xmlns" && value !== "http://www.w3.org/2000/svg" && value !== "http://www.w3.org/1999/xlink") {
    return false;
  }
  return true;
}

interface ParsedTag {
  readonly name: string;
  readonly attributes: readonly (readonly [string, string])[];
  readonly selfClosing: boolean;
  readonly end: number;
}

function parseOpeningTag(input: string, start: number): ParsedTag | null {
  let i = start + 1;
  const nameStart = i;
  while (i < input.length && /[A-Za-z0-9:-]/u.test(input[i]!)) i += 1;
  const name = input.slice(nameStart, i);
  if (!NAME_PATTERN.test(name)) return null;

  const attributes: Array<readonly [string, string]> = [];
  for (;;) {
    while (i < input.length && /\s/u.test(input[i]!)) i += 1;
    if (i >= input.length) return null;
    if (input[i] === ">") return { name, attributes, selfClosing: false, end: i + 1 };
    if (input[i] === "/" && input[i + 1] === ">") {
      return { name, attributes, selfClosing: true, end: i + 2 };
    }
    const attrStart = i;
    while (i < input.length && /[A-Za-z0-9_.:-]/u.test(input[i]!)) i += 1;
    const attrName = input.slice(attrStart, i);
    if (!ATTR_NAME_PATTERN.test(attrName)) return null;
    while (i < input.length && /\s/u.test(input[i]!)) i += 1;
    if (input[i] !== "=") return null;
    i += 1;
    while (i < input.length && /\s/u.test(input[i]!)) i += 1;
    const quote = input[i];
    if (quote !== '"' && quote !== "'") return null;
    i += 1;
    const valueStart = i;
    while (i < input.length && input[i] !== quote) i += 1;
    if (i >= input.length) return null;
    const value = input.slice(valueStart, i);
    i += 1;
    attributes.push([attrName, value]);
  }
}

/**
 * Valida e normaliza um SVG enviado como logo/favicon: remove BOM, prólogo XML e comentários
 * e aceita somente elementos/atributos da allowlist (sem `<script>`, `<foreignObject>`,
 * `<style>`, eventos `on*`, `href`/`xlink:href` ou `url()` remoto).
 *
 * @param svg Conteúdo textual do arquivo SVG.
 * @returns O SVG validado (sem prólogo/comentários) ou `null` quando fora da allowlist/malformado.
 * @throws Nunca lança.
 * @example
 * sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0"/></svg>');
 * // "<svg …><path d=\"M0 0\"/></svg>"
 * sanitizeSvg('<svg onload="alert(1)"/>'); // null
 */
export function sanitizeSvg(svg: string): string | null {
  if (typeof svg !== "string" || svg.length === 0) return null;

  let cleaned = svg.replace(/^\uFEFF/u, "").trim();
  // Só remove a declaração XML (`<?xml version…?>`); `<?xml-stylesheet`/outras PIs são reprovadas.
  if (/^<\?xml(?:\s|\?>)/u.test(cleaned)) {
    const prologEnd = cleaned.indexOf("?>");
    if (prologEnd < 0) return null;
    cleaned = cleaned.slice(prologEnd + 2).trim();
  }
  cleaned = cleaned.replace(/<!--[\s\S]*?-->/gu, "").trim();
  if (cleaned.toLowerCase().startsWith("<!") || cleaned.includes("<!") || cleaned.includes("<?")) {
    return null;
  }
  if (!/^<svg[\s>]/iu.test(cleaned)) return null;

  const stack: string[] = [];
  let rootClosed = false;
  let i = 0;
  while (i < cleaned.length) {
    const lt = cleaned.indexOf("<", i);
    const text = lt < 0 ? cleaned.slice(i) : cleaned.slice(i, lt);
    const insideTitle = stack[stack.length - 1] === "title";
    if (!insideTitle && text.trim().length > 0) return null;
    if (lt < 0) break;

    if (cleaned[lt + 1] === "/") {
      const closeMatch = /^<\/([A-Za-z][A-Za-z0-9:-]*)\s*>/u.exec(cleaned.slice(lt));
      if (!closeMatch) return null;
      const closing = closeMatch[1]!;
      if (stack[stack.length - 1]?.toLowerCase() !== closing.toLowerCase()) return null;
      stack.pop();
      if (stack.length === 0) rootClosed = true;
      i = lt + closeMatch[0].length;
      continue;
    }

    if (rootClosed) return null;
    const tag = parseOpeningTag(cleaned, lt);
    if (!tag) return null;
    const tagLower = tag.name.toLowerCase();
    if (!ALLOWED_ELEMENTS.has(tagLower)) return null;
    if (stack.length === 0 && (tagLower !== "svg" || rootClosed || cleaned.slice(0, lt).trim() !== "")) {
      return null;
    }
    for (const [attrName, value] of tag.attributes) {
      const attrLower = attrName.toLowerCase();
      if (attrLower.startsWith("on") || !ALLOWED_ATTRIBUTES.has(attrLower)) return null;
      if (!isSafeAttributeValue(attrLower, value)) return null;
    }
    if (tag.selfClosing) {
      if (stack.length === 0) rootClosed = true;
    } else {
      stack.push(tagLower);
    }
    i = tag.end;
  }

  if (!rootClosed || stack.length !== 0) return null;
  return cleaned;
}
