// Spec: docs/specs/0015-ux-21-entity-detail-tabs-aria.md
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";

/**
 * Guarda do ARIA do `EntityDetailTabs` (issue #150 · auditoria UX v3, §3 UX-21):
 * o componente assume o padrão radiogroup do `SegmentedControl` (grupo nomeado + rádios com
 * `aria-checked` e roving `tabIndex`) e renderiza o painel da aba ativa em
 * `<section aria-label="<rótulo da aba ativa>">` (região nomeada) — sem `role="tabpanel"`,
 * `role="tab"` nem `role="tablist"`. Nenhum `.tsx` de `src/` pode manter `role="tabpanel"` fora
 * do padrão APG `tablist`/`tab`/`tabpanel` (o `MediaLibraryModal` é o único válido).
 */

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
      (key: string): string =>
        lookup(namespace ? `${namespace}.${key}` : key),
  };
});

import { EntityDetailTabs } from "@/components/admin/teaching/EntityDetailTabs";

const ROOT = resolve(import.meta.dirname, "../..");
const SRC_DIR = join(ROOT, "src");
const ENTITY_DETAIL_TABS = join(ROOT, "src/components/admin/teaching/EntityDetailTabs.tsx");

const TABS = [
  { id: "data", label: "Dados" },
  { id: "prerequisites", label: "Pré-requisitos" },
  { id: "courses", label: "Cursos", disabled: true, tooltip: "Salve o item para configurar…" },
] as const;

/** Renderiza o componente em SSR com o conteúdo de exemplo dentro da aba. */
function renderTabs(overrides: Partial<{ active: string; hint: string }> = {}): string {
  return renderToStaticMarkup(
    createElement(
      EntityDetailTabs,
      { tabs: TABS, active: "data", onChange: () => undefined, ...overrides },
      createElement("p", null, "Conteúdo da aba"),
    ),
  );
}

/** Varre `.tsx` recursiveamente sob `dir`. */
function collectFiles(dir: string, extension: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return collectFiles(full, extension);
    return entry.name.endsWith(extension) ? [full] : [];
  });
}

describe("UX-21 — ARIA do EntityDetailTabs", () => {
  it("FR-001/FR-003: assume o radiogroup (aria-checked + roving tabIndex) e o painel em <section aria-label>", () => {
    const html = renderTabs({ active: "prerequisites" });
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-label="Abas do item"');

    const activeButton = html.match(/<button[^>]*aria-checked="true"[^>]*>[\s\S]*?<\/button>/u)?.[0] ?? "";
    expect(activeButton).toContain('role="radio"');
    expect(activeButton).toContain('tabindex="0"');
    expect(activeButton).toContain("Pré-requisitos");

    const inactiveButtons = [...html.matchAll(/<button[^>]*aria-checked="false"[^>]*>/gu)].map(
      (match) => match[0],
    );
    expect(inactiveButtons).toHaveLength(2);
    for (const button of inactiveButtons) expect(button).toContain('tabindex="-1"');

    expect(html).toMatch(
      /<section[^>]*aria-label="Pré-requisitos"[^>]*>[\s\S]*?Conteúdo da aba[\s\S]*?<\/section>/u,
    );
    expect(html).not.toContain('role="tabpanel"');
    expect(html).not.toContain('role="tablist"');
    expect(html).not.toContain('role="tab"');
  });

  it("FR-001: a região nomeada acompanha a aba ativa (Dados → Pré-requisitos)", () => {
    const withData = renderTabs({ active: "data" });
    expect(withData).toMatch(/<section[^>]*aria-label="Dados"[^>]*>/u);
    expect(withData).not.toContain('aria-label="Pré-requisitos"');

    const withPrerequisites = renderTabs({ active: "prerequisites" });
    expect(withPrerequisites).toMatch(/<section[^>]*aria-label="Pré-requisitos"[^>]*>/u);
    expect(withPrerequisites).not.toContain('aria-label="Dados"');
  });

  it("FR-003: hint fica em role=note fora da região e a aba desabilitada mantém disabled + tooltip", () => {
    const html = renderTabs({ active: "data", hint: "Salve o item para configurar…" });
    expect(html).toContain('role="note"');
    expect(html).toContain("Salve o item para configurar…");
    expect(html).toMatch(/title="Salve o item para configurar…"[^>]*disabled=""/u);
    expect(html.indexOf('role="note"')).toBeLessThan(html.indexOf("<section"));
  });

  it("FR-003: active inexistente renderiza o conteúdo sem nomear a <section>", () => {
    const html = renderTabs({ active: "desconhecida" });
    expect(html).toContain("Conteúdo da aba");
    expect(html).toContain('role="radiogroup"');
    expect(html).toMatch(/<section(?![^>]*aria-label)[^>]*>[\s\S]*?Conteúdo da aba/u);
    expect(html).not.toContain('aria-label="undefined"');
  });

  it("FR-001: fonte do EntityDetailTabs não declara role=tab/tablist/tabpanel e mantém o SegmentedControl", () => {
    const source = readFileSync(ENTITY_DETAIL_TABS, "utf8");
    expect(source).toContain("SegmentedControl");
    expect(source).toContain("<section");
    expect(source).toContain("aria-label={activeTab?.label}");
    expect(source).not.toMatch(/role=["'](?:tab|tablist|tabpanel)["']/u);
  });

  it("FR-002: nenhum .tsx de src/ tem role=tabpanel fora do padrão tablist/tab — só MediaLibraryModal", () => {
    const withPanel = collectFiles(SRC_DIR, ".tsx")
      .map((abs) => ({
        relative: relative(ROOT, abs).replaceAll("\\", "/"),
        source: readFileSync(abs, "utf8"),
      }))
      .filter((file) => file.source.includes('role="tabpanel"'));

    expect(withPanel.map((file) => file.relative)).toEqual([
      "src/components/admin/MediaLibraryModal.tsx",
    ]);
    for (const file of withPanel) {
      expect(file.source, `${file.relative}: tabpanel exige tablist`).toContain('role="tablist"');
      expect(file.source, `${file.relative}: tabpanel exige role=tab`).toContain('role="tab"');
      expect(file.source, `${file.relative}: tabpanel exige aria-labelledby`).toContain(
        "aria-labelledby",
      );
    }
  });

  it("FR-004: adminStudio.entityTabs.ariaLabel nomeia o grupo em pt e it, sem chaves novas", () => {
    const ptTabs = (ptMessages as { adminStudio: { entityTabs: Record<string, string> } }).adminStudio
      .entityTabs;
    const itTabs = (itMessages as { adminStudio: { entityTabs: Record<string, string> } }).adminStudio
      .entityTabs;
    expect(ptTabs.ariaLabel).toBe("Abas do item");
    expect(itTabs.ariaLabel).toBe("Schede dell'elemento");
    expect(Object.keys(ptTabs).sort()).toEqual([
      "ariaLabel",
      "closeCta",
      "courses",
      "data",
      "lessons",
      "lists",
      "materials",
      "modules",
      "prerequisites",
      "quizzes",
      "saveFirstHint",
    ]);
    expect(Object.keys(itTabs).sort()).toEqual(Object.keys(ptTabs).sort());
  });

  it("FR-006: design-system.md §9 registra a regra UX-21 e cita as guardas", () => {
    const ds = readFileSync(join(ROOT, "docs/design/design-system.md"), "utf8");
    expect(ds).toContain("UX-21");
    expect(ds).toContain("<section aria-label>");
    expect(ds).toContain("tablist`/`tab`/`tabpanel");
    expect(ds).toContain("tests/unit/ux-21-entity-detail-tabs-aria.test.ts");
    expect(ds).toContain("tests/unit/a11y-residual-guard.test.ts");
  });
});
