/**
 * Serialização CSV dos relatórios comerciais (RFC 4180) com proteção contra injeção de
 * fórmulas em planilhas (STRIDE/Tampering — campos de texto iniciados por `=`, `+`, `-`, `@`,
 * tab ou CR recebem prefixo `'`).
 */

/** Coluna de um CSV de relatório: cabeçalho fixo + extrator tipado do valor da linha. */
export interface ReportCsvColumn<T> {
  readonly header: string;
  readonly value: (row: T) => string | number | null | undefined;
}

const FORMULA_PREFIX = /^[=+\-@\t\r]/u;
const NEEDS_QUOTING = /[",\r\n]/u;

function formatCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  let text = value;
  if (FORMULA_PREFIX.test(text)) text = `'${text}`;
  if (NEEDS_QUOTING.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

/**
 * Serializa linhas como CSV com cabeçalho, separador vírgula, linhas terminadas em CRLF e
 * quebra de linha final. Valores numéricos finitos saem sem aspas e sem prefixo de fórmula;
 * `null`/`undefined`/não finitos viram célula vazia.
 *
 * @param columns Definição das colunas (cabeçalho + extrator) na ordem do arquivo.
 * @param rows Linhas a exportar.
 * @returns Conteúdo CSV completo (cabeçalho sempre presente, mesmo sem linhas).
 * @throws Nunca lança.
 * @example
 * toCsv([{ header: "Produto", value: (r: { nome: string }) => r.nome }], [{ nome: "Curso, nível 1" }]);
 * // "Produto\r\n\"Curso, nível 1\"\r\n"
 */
export function toCsv<T>(columns: readonly ReportCsvColumn<T>[], rows: readonly T[]): string {
  const header = columns.map((column) => formatCell(column.header)).join(",");
  const lines = rows.map((row) => columns.map((column) => formatCell(column.value(row))).join(","));
  return `${[header, ...lines].join("\r\n")}\r\n`;
}
