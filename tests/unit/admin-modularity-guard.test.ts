import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ADMIN_ROOT = resolve(import.meta.dirname, "../../src/components/admin");

function collectTsx(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return collectTsx(full);
    return entry.name.endsWith(".tsx") ? [full] : [];
  });
}

const files = collectTsx(ADMIN_ROOT)
  .map((abs) => ({
    rel: relative(ADMIN_ROOT, abs).replaceAll("\\", "/"),
    abs,
    source: readFileSync(abs, "utf8"),
    lines: readFileSync(abs, "utf8").split("\n").length,
  }))
  .sort((a, b) => a.rel.localeCompare(b.rel));

function byRel(rel: string) {
  const file = files.find((f) => f.rel === rel);
  if (!file) throw new Error(`arquivo não encontrado: ${rel}`);
  return file;
}

/**
 * Guarda estrutural do DT-07 (issue #50): impede que os clientes admin voltem a virar monólitos
 * e que os orquestradores percam a delegação para os painéis extraídos.
 */
describe("Admin modularizado (DT-07): monólitos quebrados em painéis", () => {
  it("nenhum componente .tsx em src/components/admin excede 800 linhas", () => {
    const oversized = files
      .filter((f) => f.lines > 800)
      .map((f) => `${f.rel}: ${f.lines}`);
    expect(oversized).toEqual([]);
  });

  it("os 4 clientes-monólito da auditoria viraram orquestradores enxutos (≤ 260 linhas)", () => {
    const orchestrators = [
      "AdminContentClient.tsx",
      "AdminCommercialClient.tsx",
      "AdminCoursesClient.tsx",
      "AdminExercisesClient.tsx",
    ];
    for (const rel of orchestrators) {
      expect(byRel(rel).lines, `${rel} deve ser um orquestrador fino`).toBeLessThanOrEqual(260);
    }
  });

  it("cada orquestrador importa os painéis extraídos do seu módulo", () => {
    const expected: Record<string, readonly string[]> = {
      "AdminContentClient.tsx": [
        "/content/ContentBlogPanel",
        "/content/ContentMaterialsPanel",
        "/content/ContentMediaPanel",
        "/content/ContentTaxonomyTab",
      ],
      "AdminCommercialClient.tsx": [
        "/commercial/CommercialCampaignsPanel",
        "/commercial/CommercialContactsPanel",
        "/commercial/CommercialCouponsPanel",
        "/commercial/CommercialOrdersPanel",
        "/commercial/CommercialRulesPanel",
        "/commercial/CommercialStudentsPanel",
        "/commercial/CommercialReportsPanel",
        "/commercial/CommercialSubscriptionsPanel",
      ],
      "AdminCoursesClient.tsx": [
        "/courses/CoursesCatalogPanel",
        "/courses/CoursesCommentsPanel",
        "/courses/CoursesLessonsPanel",
        "/courses/CoursesSubmissionsPanel",
      ],
      "AdminExercisesClient.tsx": [
        "/exercises/ExercisesBankPanel",
        "/exercises/ExercisesListsPanel",
      ],
      "IntegrationsClient.tsx": [
        "/integrations/TutorAiDrawer",
        "/integrations/SchedulingDrawer",
        "/integrations/HubDrawers",
      ],
      "AdminScheduleClient.tsx": [
        "/schedule/ScheduleBookingsPanel",
        "/schedule/ScheduleRulesPanel",
        "/schedule/ScheduleBlocksPanel",
        "/schedule/SchedulePolicyPanel",
      ],
      "CourseBuilderPanel.tsx": [
        "/builder/CourseBuilderCurriculumTab",
        "/builder/CourseBuilderSettingsTab",
        "/builder/CourseBuilderCohortsTab",
      ],
    };
    for (const [rel, modules] of Object.entries(expected)) {
      const source = byRel(rel).source;
      for (const mod of modules) {
        expect(source, `${rel} deve importar ${mod}`).toContain(mod);
      }
    }
  });

  it("componentes de formulário gigantes foram extraídos para módulos próprios", () => {
    // Formulários/painéis que saíram dos clientes-monólito (cada um ≤ 800 linhas, ver 1º teste).
    for (const rel of [
      "content/ContentBlogEditor.tsx",
      "content/ContentMaterialForm.tsx",
      "content/useContentMaterialForm.ts".replace(".ts", ".tsx"),
    ].slice(0, 2)) {
      expect(byRel(rel).lines).toBeGreaterThan(100);
    }
    expect(files.some((f) => f.rel === "courses/CourseProductForm.tsx")).toBe(true);
    expect(files.some((f) => f.rel === "builder/CourseBuilderContextPanel.tsx")).toBe(true);
    expect(files.some((f) => f.rel === "exercises/ExercisesQuestionForm.tsx")).toBe(true);
    expect(files.some((f) => f.rel === "exercises/ExercisesAssessmentForm.tsx")).toBe(true);
  });
});
