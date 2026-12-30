import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string, values?: Record<string, unknown>) => {
    const full = namespace ? `${namespace}.${key}` : key;
    const args = values ? Object.entries(values).map(([name, value]) => `${name}=${String(value)}`).join(",") : "";
    return args ? `${full}|${args}` : full;
  },
}));

import { BulkActionsBar } from "@/components/admin/ui/BulkActionsBar";
import { BulkCheckbox } from "@/components/admin/ui/BulkCheckbox";
import { useBulkSelection } from "@/components/admin/ui/useBulkSelection";

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const UI_DIR = join(REPO_ROOT, "src/components/admin/ui");

function readUiFile(name: string): string {
  return readFileSync(join(UI_DIR, name), "utf8");
}

/** Envolve `BulkActionsBar` com children fixos. */
function BarHarness({ count }: { readonly count: number }) {
  // eslint-disable-next-line react/no-children-prop -- React 19 tipa `children` como prop obrigatória em createElement
  return createElement(BulkActionsBar, {
    count,
    onClear: () => undefined,
    children: createElement("button", { type: "button" }, "ação em lote"),
  });
}

function Probe({ visibleIds }: { readonly visibleIds: readonly string[] }) {
  const sel = useBulkSelection(visibleIds);
  return createElement("output", {
    "data-ids": sel.selectedIds.join(","),
    "data-count": String(sel.count),
    "data-all": String(sel.allSelected),
    "data-has-a": String(sel.isSelected("a")),
  });
}

describe("Kit de lote — componentes (issue #121)", () => {
  it("os três módulos do kit são client components e estão exportados no barrel do ui", () => {
    for (const file of ["useBulkSelection.ts", "BulkCheckbox.tsx", "BulkActionsBar.tsx"]) {
      expect(readUiFile(file).trimStart().startsWith('"use client";'), `${file} precisa de "use client"`).toBe(
        true,
      );
    }
    const barrel = readUiFile("index.ts");
    for (const [symbol, file] of [
      ["useBulkSelection", "./useBulkSelection"],
      ["BulkCheckbox", "./BulkCheckbox"],
      ["BulkActionsBar", "./BulkActionsBar"],
    ] as const) {
      expect(barrel, `index.ts deve exportar ${symbol}`).toContain(`from "${file}"`);
      expect(barrel, `index.ts deve reexportar ${symbol}`).toMatch(new RegExp(`\\b${symbol}\\b`, "u"));
    }
  });

  it("useBulkSelection renderiza com React real (SSR) e expõe o contrato vazio no primeiro render", () => {
    const html = renderToStaticMarkup(createElement(Probe, { visibleIds: ["a", "b"] }));
    expect(html).toContain('data-ids=""');
    expect(html).toContain('data-count="0"');
    expect(html).toContain('data-all="false"');
    expect(html).toContain('data-has-a="false"');
  });

  it("BulkCheckbox renderiza checkbox com aria-label, checked/disabled e estado indeterminado via ref", () => {
    const checkedHtml = renderToStaticMarkup(
      createElement(BulkCheckbox, { checked: true, label: "Selecionar item", onChange: () => undefined }),
    );
    expect(checkedHtml).toContain('type="checkbox"');
    expect(checkedHtml).toContain('aria-label="Selecionar item"');
    expect(checkedHtml).toContain("checked");
    expect(checkedHtml).not.toContain("disabled");

    const indeterminateHtml = renderToStaticMarkup(
      createElement(BulkCheckbox, {
        checked: false,
        indeterminate: true,
        label: "Selecionar todos da página",
        onChange: () => undefined,
        disabled: true,
      }),
    );
    expect(indeterminateHtml).toContain('aria-label="Selecionar todos da página"');
    expect(indeterminateHtml).toContain("disabled");

    // `indeterminate` é propriedade DOM (não atributo): aplicada via ref + effect no cliente.
    const source = readUiFile("BulkCheckbox.tsx");
    expect(source).toContain("useEffect");
    expect(source).toContain("useRef<HTMLInputElement>");
    expect(source).toContain("indeterminate && !checked");
  });

  it("BulkActionsBar não renderiza nada com count 0", () => {
    const html = renderToStaticMarkup(createElement(BarHarness, { count: 0 }));
    expect(html).toBe("");
  });

  it("BulkActionsBar mostra contador i18n, children e botão Limpar em uma region acessível", () => {
    const html = renderToStaticMarkup(createElement(BarHarness, { count: 2 }));
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="adminStudio.bulk.region"');
    expect(html).toContain("adminStudio.bulk.selectedCount|count=2");
    expect(html).toContain("ação em lote");
    expect(html).toContain("adminStudio.bulk.clear");
    expect(html).toContain('type="button"');
  });
});

describe("i18n adminStudio.bulk — PT-BR e IT em paridade (issue #121)", () => {
  const ptBulk = (ptMessages as { adminStudio: { bulk: Record<string, string> } }).adminStudio.bulk;
  const itBulk = (itMessages as { adminStudio: { bulk: Record<string, string> } }).adminStudio.bulk;

  it("expõe exatamente as cinco chaves nos dois idiomas", () => {
    const keys = ["clear", "region", "selectAll", "selectRow", "selectedCount"];
    expect(Object.keys(ptBulk).sort()).toEqual(keys);
    expect(Object.keys(itBulk).sort()).toEqual(keys);
  });

  it("selectedCount preserva o placeholder {count} e os textos estão preenchidos", () => {
    expect(ptBulk.selectedCount).toBe("{count} selecionados");
    expect(itBulk.selectedCount).toBe("{count} selezionati");
    expect(ptBulk.clear).toBe("Limpar seleção");
    expect(itBulk.clear).toBe("Deseleziona");
    expect(ptBulk.selectAll).toBe("Selecionar todos da página");
    expect(itBulk.selectAll).toBe("Seleziona tutti della pagina");
    expect(ptBulk.selectRow).toBe("Selecionar item");
    expect(itBulk.selectRow).toBe("Seleziona elemento");
    for (const bulk of [ptBulk, itBulk]) {
      expect((bulk.region ?? "").trim().length).toBeGreaterThan(0);
    }
  });
});
