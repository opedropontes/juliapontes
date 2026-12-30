import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC_ROOT = resolve(import.meta.dirname, "../../src");

const CONTAINER_MODULES = [
  "admin",
  "agenda",
  "ai-tutor",
  "assessments",
  "billing",
  "booking",
  "content",
  "identity",
  "lms",
  "taxonomy",
  "teaching",
] as const;

function collectTs(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return collectTs(full);
    return entry.name.endsWith(".ts") || entry.name.endsWith(".tsx") ? [full] : [];
  });
}

function read(relPath: string): string {
  return readFileSync(join(SRC_ROOT, relPath), "utf8");
}

function exists(relPath: string): boolean {
  return existsSync(join(SRC_ROOT, relPath));
}

const applicationFiles = collectTs(join(SRC_ROOT, "application")).map((abs) => ({
  rel: relative(SRC_ROOT, abs).replaceAll("\\", "/"),
  source: readFileSync(abs, "utf8"),
}));

const projectFiles = collectTs(SRC_ROOT).map((abs) => ({
  rel: relative(SRC_ROOT, abs).replaceAll("\\", "/"),
  source: readFileSync(abs, "utf8"),
}));

/**
 * Guarda estrutural da issue #54 (Squad Audit 26/12 — arq F6/F10/F11/F13):
 * - `VideoProviderPort` deixa de ser órfã e o player consome a URL resolvida pela porta;
 * - composição hexagonal sai de `src/application` e vai para `src/infrastructure/bootstrap`;
 * - `assessments` e `taxonomy` passam a depender de portas, não de classes `Pg*`;
 * - `ClockPort` ganha adaptador de sistema.
 */
describe("Arquitetura hexagonal: portas, bootstrap e player (issue #54)", () => {
  it("src/application não importa adaptadores concretos de src/infrastructure", () => {
    const offenders = applicationFiles
      .filter((f) => /from\s+["']@\/infrastructure\//u.test(f.source))
      .map((f) => f.rel);
    expect(offenders).toEqual([]);
  });

  it("composição hexagonal vive em src/infrastructure/bootstrap (nenhum container em src/application)", () => {
    const strayContainers = applicationFiles
      .filter((f) => f.rel.endsWith("/container.ts"))
      .map((f) => f.rel);
    expect(strayContainers).toEqual([]);

    for (const mod of CONTAINER_MODULES) {
      expect(exists(`infrastructure/bootstrap/${mod}.container.ts`), `${mod}.container.ts`).toBe(true);
    }
  });

  it("VideoProviderPort deixa de ser órfã: o player recebe a URL resolvida pela porta", () => {
    const player = read("components/editorial/VideoPlayerFrame.tsx");
    expect(player).not.toMatch(/youtube-nocookie\.com/u);
    expect(player).not.toMatch(/YOUTUBE_ID_REGEX/u);
    expect(player).toMatch(/embedUrl/u);

    const gratisPage = read("app/[locale]/gratis/page.tsx");
    expect(gratisPage).toContain("buildPrivacyEmbedUrl");

    const coursePage = read("app/[locale]/aluno/cursos/[courseId]/page.tsx");
    expect(coursePage).toContain("buildPrivacyEmbedUrl");
  });

  it("a validação do ID do YouTube não fica duplicada entre player, parser e adaptador", () => {
    const regexLiteral = /\/\^\[A-Za-z0-9_-\]\{11\}\$\/u/u;
    const hits = projectFiles.filter((f) => regexLiteral.test(f.source)).map((f) => f.rel);
    expect(hits).toEqual(["domain/media/media-embed.ts"]);
  });

  it("ClockPort tem adaptador de sistema e containers não instanciam relógio inline", () => {
    expect(exists("infrastructure/clock/system-clock.adapter.ts")).toBe(true);
    const clock = read("infrastructure/clock/system-clock.adapter.ts");
    expect(clock).toMatch(/class SystemClockAdapter implements ClockPort/u);
    expect(clock).toMatch(/now\(\): Date/u);

    for (const mod of CONTAINER_MODULES) {
      const container = read(`infrastructure/bootstrap/${mod}.container.ts`);
      expect(container, `${mod}.container.ts não deve instanciar clock inline`).not.toContain(
        "now: () => new Date()",
      );
      expect(container, `${mod}.container.ts deve usar SystemClockAdapter`).toContain("SystemClockAdapter");
    }
  });

  it("assessments e taxonomy dependem de portas de repositório, não de classes Pg", () => {
    const services: readonly (readonly [string, string])[] = [
      ["application/assessments/assessments.service.ts", "AssessmentsRepositoryPort"],
      ["application/taxonomy/taxonomy.service.ts", "TaxonomyRepositoryPort"],
    ];
    for (const [file, portName] of services) {
      const src = read(file);
      expect(src, `${file} deve depender de ${portName}`).toContain(portName);
      expect(src, `${file} não deve importar infrastructure`).not.toMatch(/@\/infrastructure\//u);
    }

    expect(exists("domain/ports/assessments.ports.ts")).toBe(true);
    expect(exists("domain/ports/taxonomy.ports.ts")).toBe(true);
  });

  it("containers expõem portas, não classes concretas, para vídeo e OAuth", () => {
    expect(read("infrastructure/bootstrap/content.container.ts")).toMatch(/videoProvider:\s*VideoProviderPort/u);
    expect(read("infrastructure/bootstrap/identity.container.ts")).toMatch(/googleOAuth:\s*OAuthProviderPort/u);
  });
});
