// Spec: docs/specs/estudio-v3-fase-g-area-gratuita.md
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import itMessages from "../../messages/it.json";

/**
 * Fase G3 (`juliapontes#127` · FR-005): UI da Área Gratuita nas 7 entidades de Ensino —
 * checkbox "Disponível na Área Gratuita" + campo "Válido até" (desabilitado com a flag
 * desligada) nos 6 formulários, badge "Grátis"/"Grátis até DD/MM"/"expirado" nas 6 listagens e
 * payload normalizado (`isFreeArea=false` → `freeAreaUntil=null`).
 */

const ROOT = resolve(import.meta.dirname, "../..");

/** Mock de `next-intl` com os rótulos REAIS de `messages/pt.json` (interpolação `{date}`). */
vi.mock("next-intl", async () => {
  const { default: pt } = await import("../../messages/pt.json");
  const lookup = (path: string): string => {
    let node: unknown = pt;
    for (const part of path.split(".")) {
      if (typeof node !== "object" || node === null) return path;
      node = (node as Record<string, unknown>)[part];
    }
    return typeof node === "string" ? node : path;
  };
  return {
    useTranslations:
      (namespace?: string) =>
      (key: string, values?: Record<string, string | number>): string => {
        const template = lookup(namespace ? `${namespace}.${key}` : key);
        if (!values) return template;
        return template.replace(/\{(\w+)\}/gu, (_, name: string) => String(values[name] ?? `{${name}}`));
      },
  };
});

import { FreeAreaBadge } from "@/components/admin/ui/FreeAreaBadge";
import { FreeAreaFields } from "@/components/admin/ui/FreeAreaFields";
import {
  EMPTY_FREE_AREA_FORM,
  formatFreeAreaShortDate,
  freeAreaBadgeModel,
  freeAreaFormFieldsFrom,
  freeAreaUpsertFields,
} from "@/components/admin/ui/free-area-fields";
import { EMPTY_MODULE_FORM, buildModuleUpsertPayload } from "@/components/admin/teaching/modules-helpers";
import { EMPTY_FORMATION_FORM, buildFormationUpsertPayload } from "@/components/admin/teaching/formations-helpers";

/** Extrai a tag `<input>` de um id presente no markup SSR. */
function inputTag(html: string, id: string): string {
  const match = new RegExp(`<input[^>]*id="${id}"[^>]*>`, "u").exec(html);
  if (!match) throw new Error(`input #${id} ausente no markup`);
  return match[0];
}

describe("Área Gratuita — helpers de formulário e badge (FR-005)", () => {
  // FR-005
  it("freeAreaFormFieldsFrom mapeia registro/nulo para os campos crus do formulário", () => {
    expect(freeAreaFormFieldsFrom(null)).toEqual(EMPTY_FREE_AREA_FORM);
    expect(EMPTY_FREE_AREA_FORM).toEqual({ isFreeArea: false, freeAreaUntil: "" });
    expect(freeAreaFormFieldsFrom({ isFreeArea: true, freeAreaUntil: "2027-12-31" })).toEqual({
      isFreeArea: true,
      freeAreaUntil: "2027-12-31",
    });
    expect(freeAreaFormFieldsFrom({ isFreeArea: true, freeAreaUntil: null })).toEqual({
      isFreeArea: true,
      freeAreaUntil: "",
    });
    expect(freeAreaFormFieldsFrom({})).toEqual(EMPTY_FREE_AREA_FORM);
  });

  // FR-005
  it("freeAreaUpsertFields normaliza: flag desligada ou data vazia gravam freeAreaUntil=null", () => {
    expect(freeAreaUpsertFields({ isFreeArea: false, freeAreaUntil: "2027-12-31" })).toEqual({
      isFreeArea: false,
      freeAreaUntil: null,
    });
    expect(freeAreaUpsertFields({ isFreeArea: true, freeAreaUntil: " 2027-12-31 " })).toEqual({
      isFreeArea: true,
      freeAreaUntil: "2027-12-31",
    });
    expect(freeAreaUpsertFields({ isFreeArea: true, freeAreaUntil: "   " })).toEqual({
      isFreeArea: true,
      freeAreaUntil: null,
    });
  });

  // FR-005
  it("formatFreeAreaShortDate formata a chave YYYY-MM-DD como DD/MM", () => {
    expect(formatFreeAreaShortDate("2027-01-05")).toBe("05/01");
    expect(formatFreeAreaShortDate("2027-12-31")).toBe("31/12");
    expect(formatFreeAreaShortDate("data-invalida")).toBe("data-invalida");
  });

  // FR-005
  it("freeAreaBadgeModel devolve null com a flag desligada, ativo no dia e expirado depois", () => {
    const today = "2027-01-02";
    expect(freeAreaBadgeModel({ isFreeArea: false, freeAreaUntil: "2027-12-31" }, today)).toBeNull();
    expect(freeAreaBadgeModel({ isFreeArea: true, freeAreaUntil: null }, today)).toEqual({
      expired: false,
      untilShort: null,
    });
    // Validade inclusiva: hoje ainda aparece.
    expect(freeAreaBadgeModel({ isFreeArea: true, freeAreaUntil: "2027-01-02" }, today)).toEqual({
      expired: false,
      untilShort: "02/01",
    });
    expect(freeAreaBadgeModel({ isFreeArea: true, freeAreaUntil: "2027-01-01" }, today)).toEqual({
      expired: true,
      untilShort: "01/01",
    });
  });

  // FR-005
  it("payloads de Formação e Módulo carregam isFreeArea/freeAreaUntil normalizados", () => {
    const formation = buildFormationUpsertPayload({
      id: null,
      values: {
        ...EMPTY_FORMATION_FORM,
        slug: "formacao-gratis",
        titlePt: "Formação Grátis",
        summaryPt: "Do zero ao A1.",
        isFreeArea: true,
        freeAreaUntil: "2027-12-31",
      },
    });
    expect(formation.ok).toBe(true);
    if (formation.ok) {
      expect(formation.payload).toMatchObject({ isFreeArea: true, freeAreaUntil: "2027-12-31" });
    }

    const modulePayload = buildModuleUpsertPayload({
      id: null,
      values: {
        ...EMPTY_MODULE_FORM,
        titlePt: "Módulo Grátis",
        titleIt: "Modulo Gratis",
        isFreeArea: false,
        freeAreaUntil: "2027-12-31",
      },
    });
    expect(modulePayload.ok).toBe(true);
    if (modulePayload.ok) {
      expect(modulePayload.payload).toMatchObject({ isFreeArea: false, freeAreaUntil: null });
    }
  });
});

describe("FreeAreaFields — checkbox 'Disponível na Área Gratuita' + 'Válido até' (FR-005)", () => {
  // FR-005
  it("flag desligada: checkbox 24px presente e campo de data desabilitado", () => {
    const html = renderToStaticMarkup(
      createElement(FreeAreaFields, {
        idPrefix: "formation",
        isFreeArea: false,
        freeAreaUntil: "",
        onIsFreeAreaChange: () => undefined,
        onFreeAreaUntilChange: () => undefined,
      }),
    );
    expect(html).toContain("Disponível na Área Gratuita");
    expect(html).toContain("Válido até");
    const checkbox = inputTag(html, "formation-free-area");
    expect(checkbox).toContain('type="checkbox"');
    expect(checkbox).toContain("h-6 w-6");
    expect(checkbox).not.toContain("checked");
    const date = inputTag(html, "formation-free-area-until");
    expect(date).toContain('type="date"');
    expect(date).toContain("disabled");
  });

  // FR-005
  it("flag ligada: checkbox marcado e campo de data habilitado com a validade atual", () => {
    const html = renderToStaticMarkup(
      createElement(FreeAreaFields, {
        idPrefix: "module",
        isFreeArea: true,
        freeAreaUntil: "2027-12-31",
        onIsFreeAreaChange: () => undefined,
        onFreeAreaUntilChange: () => undefined,
      }),
    );
    expect(inputTag(html, "module-free-area")).toContain("checked");
    const date = inputTag(html, "module-free-area-until");
    expect(date).not.toContain("disabled");
    expect(date).toContain('value="2027-12-31"');
  });

  // FR-005
  it("disabled desliga checkbox e data (salvamento em andamento)", () => {
    const html = renderToStaticMarkup(
      createElement(FreeAreaFields, {
        idPrefix: "lesson",
        isFreeArea: true,
        freeAreaUntil: "",
        disabled: true,
        onIsFreeAreaChange: () => undefined,
        onFreeAreaUntilChange: () => undefined,
      }),
    );
    expect(inputTag(html, "lesson-free-area")).toContain("disabled");
    expect(inputTag(html, "lesson-free-area-until")).toContain("disabled");
  });
});

describe("FreeAreaBadge — badge de gratuidade nas listagens (FR-005)", () => {
  // FR-005
  it("não renderiza nada quando o item não está na Área Gratuita", () => {
    const html = renderToStaticMarkup(
      createElement(FreeAreaBadge, { isFreeArea: false, freeAreaUntil: "2027-12-31", todayIso: "2027-01-02" }),
    );
    expect(html).toBe("");
  });

  // FR-005
  it("mostra 'Grátis' sem validade e 'Grátis até DD/MM' com validade vigente (hoje conta)", () => {
    const noDate = renderToStaticMarkup(
      createElement(FreeAreaBadge, { isFreeArea: true, freeAreaUntil: null, todayIso: "2027-01-02" }),
    );
    expect(noDate).toContain("Grátis");
    expect(noDate).not.toContain("expirado");

    const future = renderToStaticMarkup(
      createElement(FreeAreaBadge, { isFreeArea: true, freeAreaUntil: "2027-12-31", todayIso: "2027-01-02" }),
    );
    expect(future).toContain("Grátis até 31/12");
    expect(future).not.toContain("expirado");

    const today = renderToStaticMarkup(
      createElement(FreeAreaBadge, { isFreeArea: true, freeAreaUntil: "2027-01-02", todayIso: "2027-01-02" }),
    );
    expect(today).toContain("Grátis até 02/01");
    expect(today).not.toContain("expirado");
  });

  // FR-005
  it("mostra 'expirado' quando a validade já passou", () => {
    const html = renderToStaticMarkup(
      createElement(FreeAreaBadge, { isFreeArea: true, freeAreaUntil: "2027-01-01", todayIso: "2027-01-02" }),
    );
    expect(html).toContain("Grátis até 01/01");
    expect(html).toContain("expirado");
  });

  // FR-005
  it("mensagens da Área Gratuita existem em PT e IT (paridade dos novos rótulos)", () => {
    for (const key of [
      "freeAreaToggleLabel",
      "freeAreaUntilLabel",
      "freeAreaUntilHint",
      "freeAreaBadgeFree",
      "freeAreaBadgeUntil",
      "freeAreaBadgeExpired",
    ] as const) {
      expect(itMessages.adminStudio[key], `it.json adminStudio.${key}`).toBeTruthy();
    }
    expect(itMessages.adminStudio.freeAreaBadgeUntil).toContain("{date}");
    expect(itMessages.adminStudio.freeAreaBadgeExpired).toContain("{date}");
  });
});

describe("FR-005 — wiring: 6 formulários e 6 listagens usam os componentes da Área Gratuita", () => {
  const FORMS = [
    "src/components/admin/teaching/FormationForm.tsx",
    "src/components/admin/courses/CourseProductForm.tsx",
    "src/components/admin/teaching/ModuleForm.tsx",
    "src/components/admin/courses/CoursesLessonForm.tsx",
    "src/components/admin/content/ContentMaterialForm.tsx",
    "src/components/admin/exercises/ExercisesAssessmentForm.tsx",
  ] as const;
  const LISTS = [
    "src/components/admin/teaching/FormationsPanel.tsx",
    "src/components/admin/courses/CoursesCatalogPanel.tsx",
    "src/components/admin/teaching/ModulesPanel.tsx",
    "src/components/admin/courses/CoursesLessonsPanel.tsx",
    "src/components/admin/content/ContentMaterialsPanel.tsx",
    "src/components/admin/exercises/ExercisesListsPanel.tsx",
  ] as const;
  const PAYLOADS = [
    "src/components/admin/teaching/formations-helpers.ts",
    "src/components/admin/teaching/modules-helpers.ts",
    "src/components/admin/courses/useCourseProductForm.ts",
    "src/components/admin/courses/CoursesLessonForm.tsx",
    "src/components/admin/content/useContentMaterialForm.ts",
    "src/components/admin/exercises/ExercisesAssessmentForm.tsx",
  ] as const;

  // FR-005
  it("cada formulário renderiza FreeAreaFields e cada listagem renderiza FreeAreaBadge", () => {
    for (const file of FORMS) {
      const source = readFileSync(join(ROOT, file), "utf8");
      expect(source, `${file} deve renderizar <FreeAreaFields>`).toContain("<FreeAreaFields");
    }
    for (const file of LISTS) {
      const source = readFileSync(join(ROOT, file), "utf8");
      expect(source, `${file} deve renderizar <FreeAreaBadge>`).toContain("<FreeAreaBadge");
    }
  });

  // FR-005
  it("cada payload de criar/editar envia isFreeArea/freeAreaUntil via freeAreaUpsertFields", () => {
    for (const file of PAYLOADS) {
      const source = readFileSync(join(ROOT, file), "utf8");
      expect(source, `${file} deve normalizar as flags com freeAreaUpsertFields`).toContain(
        "freeAreaUpsertFields(",
      );
    }
  });
});
