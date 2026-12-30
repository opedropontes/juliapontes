import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";

/** Spec versionada em `docs/specs/<slug>.md`. */
export interface SpecDoc {
  readonly slug: string;
  readonly content: string;
}

/** Resultado da auditoria de rastreabilidade (erros em texto legível). */
export interface SpecAudit {
  readonly errors: readonly string[];
}

const STATUS_RE = /^status:\s*["']?([a-z-]+)["']?\s*$/mu;

/**
 * Lê `status:` do frontmatter YAML raso (default `draft`).
 *
 * @param content Conteúdo completo do arquivo da spec.
 * @returns `draft` | `approved` | `implemented` (ou `draft` se ausente).
 * @throws Nunca lança.
 * @example
 * specStatus("---\nstatus: approved\n---\n"); // => "approved"
 */
export function specStatus(content: string): string {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/u.exec(content)?.[1] ?? "";
  return STATUS_RE.exec(fm)?.[1] ?? "draft";
}

/**
 * Extrai os ids `FR-###` únicos (na ordem de aparição) citados na spec.
 *
 * @param content Conteúdo do arquivo da spec.
 * @returns Lista de ids (ex.: `["FR-001","FR-002"]`).
 * @throws Nunca lança.
 * @example
 * extractFrIds("- **FR-001**: …\n- **FR-001**: …"); // => ["FR-001"]
 */
export function extractFrIds(content: string): string[] {
  return [...new Set(content.match(/FR-\d{3}\b/gu) ?? [])];
}

const CLARIFICATION_RE = /NEEDS CLARIFICATION/u;
const RESOLVED_CLARIFICATION_RE = /^\s*[-*]\s*\[[xX]\]/u;

/**
 * Lista as linhas de `NEEDS CLARIFICATION` ainda pendentes: as que não têm o checkbox `[x]`
 * do template (`- [x] NEEDS CLARIFICATION: … → resolvida: …` conta como resolvida no Gate 1).
 *
 * @param content Conteúdo completo do arquivo da spec.
 * @returns Linhas pendentes (vazio quando todas foram resolvidas).
 * @throws Nunca lança.
 * @example
 * pendingClarifications("- [x] NEEDS CLARIFICATION: prazo? → resolvida: 30 dias"); // => []
 * pendingClarifications("- NEEDS CLARIFICATION: prazo?"); // => ["- NEEDS CLARIFICATION: prazo?"]
 */
export function pendingClarifications(content: string): readonly string[] {
  return content
    .split(/\r?\n/u)
    .filter((line) => CLARIFICATION_RE.test(line) && !RESOLVED_CLARIFICATION_RE.test(line));
}

/**
 * Um FR está coberto quando algum arquivo de teste cita o id **e** o slug da spec
 * (cabeçalho `// Spec: docs/specs/<slug>.md`, ou o slug no caminho do arquivo).
 */
export function isCovered(frId: string, slug: string, testFiles: ReadonlyMap<string, string>): boolean {
  for (const [path, text] of testFiles) {
    if (text.includes(frId) && (text.includes(slug) || path.includes(slug))) return true;
  }
  return false;
}

/**
 * Audita uma spec contra o corpus de testes: frontmatter, FR ids, dúvidas e cobertura.
 *
 * @param spec Spec a auditar.
 * @param testFiles Mapa caminho → conteúdo de todos os arquivos de teste.
 * @returns Lista de erros; vazia = conforme.
 * @throws Nunca lança.
 * @example
 * auditSpec({ slug: "x", content: "---\nstatus: approved\n---\n- FR-001" }, new Map()); // => { errors: ["x: FR-001 sem teste …"] }
 */
export function auditSpec(spec: SpecDoc, testFiles: ReadonlyMap<string, string>): SpecAudit {
  const errors: string[] = [];
  if (!/^---\r?\n/u.test(spec.content)) errors.push(`${spec.slug}: frontmatter ausente`);
  const frs = extractFrIds(spec.content);
  if (frs.length === 0) errors.push(`${spec.slug}: nenhum requisito FR-### encontrado`);
  const status = specStatus(spec.content);
  if (status !== "draft" && pendingClarifications(spec.content).length > 0) {
    errors.push(`${spec.slug}: NEEDS CLARIFICATION pendente em spec ${status}`);
  }
  if (status === "approved" || status === "implemented") {
    for (const fr of frs) {
      if (!isCovered(fr, spec.slug, testFiles)) {
        errors.push(`${spec.slug}: ${fr} sem teste que cite o FR e o slug da spec`);
      }
    }
  }
  return { errors };
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

/**
 * Carrega `docs/specs/*.md` (ignora arquivos com `_` e `README.md`) e todos os testes `.ts/.tsx/.mts`.
 *
 * @param docsDir Diretório `docs/specs`.
 * @param testsDir Diretório `tests` (varre recursivamente).
 * @returns `{ specs, testFiles }`.
 * @throws Propaga erro de fs se um diretório não existir.
 * @example
 * loadRepo(join(import.meta.dirname, "../../docs/specs"), join(import.meta.dirname, ".."));
 */
export function loadRepo(
  docsDir: string,
  testsDir: string,
): { specs: SpecDoc[]; testFiles: Map<string, string> } {
  const specs: SpecDoc[] = readdirSync(docsDir)
    .filter((f) => f.endsWith(".md") && !f.startsWith("_") && f !== "README.md")
    .map((f) => ({ slug: basename(f, ".md"), content: readFileSync(join(docsDir, f), "utf8") }));
  const testFiles = new Map<string, string>();
  for (const full of walk(testsDir)) {
    if (/\.(?:ts|tsx|mts)$/u.test(full)) {
      testFiles.set(full.replaceAll("\\", "/"), readFileSync(full, "utf8"));
    }
  }
  return { specs, testFiles };
}
