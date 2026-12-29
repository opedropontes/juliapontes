import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ADMIN_DIR = resolve(import.meta.dirname, "../../src/components/admin");

function lineCount(path: string): number {
  return readFileSync(path, "utf8").split("\n").length;
}

function collectFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return collectFiles(full);
    return /\.(?:ts|tsx)$/u.test(entry.name) ? [full] : [];
  });
}

describe("Clientes admin divididos em painéis (DT-07)", () => {
  it("os clientes monolíticos restantes viraram orquestradores enxutos (≤ orçamento de linhas)", () => {
    // AdminCommercialClient.tsx saiu na Fase 2 do Estúdio IA v2 (#107): as abas viraram rotas canônicas.
    const budgets: ReadonlyArray<readonly [string, number]> = [
      ["AdminContentClient.tsx", 450],
      ["AdminCoursesClient.tsx", 550],
      ["AdminExercisesClient.tsx", 350],
    ];
    const offenders = budgets
      .map(([file, budget]) => ({ file, lines: lineCount(join(ADMIN_DIR, file)), budget }))
      .filter(({ lines, budget }) => lines > budget)
      .map(({ file, lines, budget }) => `${file}: ${lines} linhas (orçamento ${budget})`);
    expect(offenders).toEqual([]);
  });

  it("cada aba dos clientes admin vive em seu próprio painel", () => {
    const panels = [
      "commercial/CommercialRulesPanel.tsx",
      "commercial/CommercialCampaignsPanel.tsx",
      "commercial/CommercialCouponsPanel.tsx",
      "commercial/CommercialOrdersPanel.tsx",
      "commercial/CommercialContactsPanel.tsx",
      "commercial/CommercialReportsPanel.tsx",
      "commercial/CommercialSubscriptionsPanel.tsx",
      "courses/CoursesCatalogPanel.tsx",
      "courses/CoursesLessonsPanel.tsx",
      "courses/CoursesSubmissionsPanel.tsx",
      "courses/CoursesCommentsPanel.tsx",
      "exercises/ExercisesBankPanel.tsx",
      "exercises/ExercisesListsPanel.tsx",
      "content/ContentBlogPanel.tsx",
      "content/ContentMaterialsPanel.tsx",
      "content/ContentMediaPanel.tsx",
      "content/ContentTaxonomyTab.tsx",
    ];
    const missing = panels.filter((panel) => !existsSync(join(ADMIN_DIR, panel)));
    expect(missing).toEqual([]);
  });

  it("nenhum painel extraído passa de 800 linhas", () => {
    const offenders = collectFiles(ADMIN_DIR)
      .map((path) => ({ file: relative(ADMIN_DIR, path).replaceAll("\\", "/"), lines: lineCount(path) }))
      .filter(({ file, lines }) => /^(?:commercial|courses|exercises|content)\//u.test(file) && lines > 800)
      .map(({ file, lines }) => `${file}: ${lines}`);
    expect(offenders).toEqual([]);
  });
});
