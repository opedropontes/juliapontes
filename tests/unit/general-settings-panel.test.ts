import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) =>
    namespace ? `${namespace}.${key}` : key,
  useLocale: () => "pt",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt/admin/gerais",
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children }: { readonly children?: unknown }) => children ?? null,
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt/admin/gerais",
}));

import { AdminToastProvider } from "@/components/admin/ui/AdminToast";
import {
  GeneralSettingsPanel,
  parseCorrectionDeadlineInput,
} from "@/components/admin/settings/GeneralSettingsPanel";

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const PANEL_PATH = "src/components/admin/settings/GeneralSettingsPanel.tsx";

/** Renderiza o painel no provider de toasts exigido por `useAdminToast`. */
function renderPanel(initialDays: number): string {
  return renderToStaticMarkup(
    createElement(
      AdminToastProvider,
      null,
      createElement(GeneralSettingsPanel, { initialDays }),
    ),
  );
}

function readPanelSource(): string {
  return readFileSync(join(REPO_ROOT, PANEL_PATH), "utf8");
}

describe("Gerais — GeneralSettingsPanel (Fase D2, #124)", () => {
  it("renderiza o campo numérico 'Prazo de correção' com o valor inicial, range 1..90 e botão Salvar", () => {
    const html = renderPanel(21);

    expect(html).toMatch(/<input[^>]*name="correctionDeadlineDays"[^>]*>/u);
    expect(html).toMatch(/<input[^>]*type="number"[^>]*>/u);
    expect(html).toMatch(/<input[^>]*min="1"[^>]*>/u);
    expect(html).toMatch(/<input[^>]*max="90"[^>]*>/u);
    expect(html).toMatch(/<input[^>]*step="1"[^>]*>/u);
    expect(html).toMatch(/<input[^>]*value="21"[^>]*>/u);

    expect(html).toContain(">adminStudio.settingsGeneral.correctionDeadlineLabel</label>");
    expect(html).toContain("adminStudio.settingsGeneral.correctionDeadlineHint");
    expect(html).toMatch(
      /<button[^>]*type="submit"[^>]*>.*adminStudio\.settingsGeneral\.save.*<\/button>/u,
    );
    // Estado inicial limpo: sem mensagem de erro inline.
    expect(html).not.toContain('role="alert"');
  });

  it("exibe o default 7 dias quando o server component passa o valor padrão", () => {
    const html = renderPanel(7);

    expect(html).toMatch(/<input[^>]*value="7"[^>]*>/u);
  });

  it("liga o label ao input (for/id) e o hint por aria-describedby", () => {
    const html = renderPanel(7);

    const labelFor = html.match(/<label[^>]*\sfor="([^"]+)"/u)?.[1];
    const inputId = html.match(/<input[^>]*\sid="([^"]+)"/u)?.[1];
    expect(labelFor).toBeTruthy();
    expect(inputId).toBe(labelFor);

    const describedBy = html.match(/aria-describedby="([^"]*)"/u)?.[1] ?? "";
    const hintId = html.match(
      /<p[^>]*\sid="([^"]+)"[^>]*>adminStudio\.settingsGeneral\.correctionDeadlineHint/u,
    )?.[1];
    expect(hintId).toBeTruthy();
    expect(describedBy).toContain(hintId);
  });

  it("parseCorrectionDeadlineInput aceita inteiros de 1 a 90 e recusa vazio, fora do range e não inteiros", () => {
    expect(parseCorrectionDeadlineInput("1")).toBe(1);
    expect(parseCorrectionDeadlineInput("21")).toBe(21);
    expect(parseCorrectionDeadlineInput("90")).toBe(90);

    for (const raw of ["", "   ", "0", "91", "-5", "7.5", "abc", "1e2", "0x10"]) {
      expect(parseCorrectionDeadlineInput(raw), `valor inválido: ${JSON.stringify(raw)}`).toBeNull();
    }
  });

  it("fonte: PATCH /api/admin/settings/general via adminApiFetch com { correctionDeadlineDays }, desabilita enquanto salva e dá toast", () => {
    const source = readPanelSource();

    expect(source.trimStart().startsWith('"use client";')).toBe(true);
    expect(source).toContain('from "@/components/admin/ui"');
    expect(source).toContain("useAdminToast");
    expect(source).toContain("adminApiErrorKey");
    expect(source).toContain("adminApiFetch");
    expect(source).toContain("\"/api/admin/settings/general\"");
    expect(source).toContain("method: \"PATCH\"");
    expect(source).toContain("correctionDeadlineDays: parsed");

    // Desabilita campo e botão enquanto o PATCH está em voo.
    expect(source).toContain("disabled={saving}");
    expect(source).toContain("setSaving(true)");
    expect(source).toContain("setSaving(false)");

    // Toasts de sucesso/erro com as keys de adminStudio.settingsGeneral.*.
    expect(source).toContain("pushToast({ tone: \"success\", title: t(\"settingsGeneral.saved\") })");
    expect(source).toContain("pushToast({ tone: \"error\", title: t(\"settingsGeneral.saveError\") })");

    // Range único: constantes do domínio (mesma fonte do contrato Zod).
    expect(source).toContain("MIN_CORRECTION_DEADLINE_DAYS");
    expect(source).toContain("MAX_CORRECTION_DEADLINE_DAYS");
  });
});

describe("i18n de Gerais — adminStudio.settingsGeneral (PT-BR e IT)", () => {
  type Studio = { settingsGeneral: Record<string, string> };
  const ptSettings = (ptMessages as { adminStudio: Studio }).adminStudio.settingsGeneral;
  const itSettings = (itMessages as { adminStudio: Studio }).adminStudio.settingsGeneral;
  const KEYS = [
    "title",
    "subtitle",
    "correctionDeadlineLabel",
    "correctionDeadlineHint",
    "save",
    "saved",
    "saveError",
  ];

  it("define exatamente as 7 chaves nos dois idiomas, sem valores vazios", () => {
    expect(Object.keys(ptSettings).sort()).toEqual([...KEYS].sort());
    expect(Object.keys(itSettings).sort()).toEqual([...KEYS].sort());
    for (const [locale, lang] of [
      ["pt", ptSettings],
      ["it", itSettings],
    ] as const) {
      for (const key of KEYS) {
        expect(lang[key]?.trim().length ?? 0, `${locale}:${key} vazio`).toBeGreaterThan(0);
      }
    }
  });

  it("o rótulo do campo em PT-BR é 'Prazo de correção (dias após a submissão)'", () => {
    expect(ptSettings.correctionDeadlineLabel).toBe("Prazo de correção (dias após a submissão)");
  });
});
