import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC_ROOT = resolve(import.meta.dirname, "../../src");

function collectSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(full);
    if (!/\.(?:ts|tsx)$/u.test(entry.name)) return [];
    return [full];
  });
}

const sources = new Map(
  collectSourceFiles(SRC_ROOT).map((path) => [
    relative(resolve(SRC_ROOT, ".."), path).replaceAll("\\", "/"),
    readFileSync(path, "utf8"),
  ]),
);

function sourceOf(file: string): string {
  const content = sources.get(file);
  if (content === undefined) throw new Error(`arquivo não encontrado: ${file}`);
  return content;
}

function filesContaining(needle: string): string[] {
  return [...sources.entries()]
    .filter(([, source]) => source.includes(needle))
    .map(([file]) => file)
    .sort();
}

describe("Deduplicação Admin Settings ↔ Integrations (DT-07)", () => {
  it("gestão de chaves de bancos de imagens vive em um único módulo (hook compartilhado)", () => {
    expect(filesContaining("/api/admin/integrations/media/")).toEqual([
      "src/components/admin/media/useMediaProviderKeys.ts",
    ]);
  });

  it("Integrações renderizam o compartilhado MediaProvidersManager (drawer + seção de bancos de imagens)", () => {
    // Fase B3 (#122): a seção de bancos de imagens saiu de Configurações e virou uma seção do
    // hub de Integrações — AdminSettingsClient não mantém mais o painel nem estado de chave.
    const settings = sourceOf("src/components/admin/AdminSettingsClient.tsx");
    expect(
      settings,
      "AdminSettingsClient: não pode mais renderizar bancos de imagens",
    ).not.toContain("MediaProvidersManager");
    expect(settings, "AdminSettingsClient: não pode manter estado local de chave de mídia").not.toMatch(
      /\bmediaApiKey\b|\bselectedMediaProvider\b|\bsavingMediaKey\b/u,
    );

    // O hub de integrações delega o drawer de mídia ao subpainel `integrations/HubDrawers` e a
    // seção inline ao `integrations/StockProvidersPanel` — ambos renderizam o componente
    // compartilhado (DT-07: IntegrationsClient modularizado).
    const integrations = sourceOf("src/components/admin/IntegrationsClient.tsx");
    expect(integrations, "IntegrationsClient: precisa delegar ao subpainel HubDrawers").toContain(
      "/integrations/HubDrawers",
    );
    expect(
      integrations,
      "IntegrationsClient: precisa delegar a seção de bancos de imagens ao StockProvidersPanel",
    ).toContain("/integrations/StockProvidersPanel");
    expect(
      integrations,
      "IntegrationsClient: não pode manter estado local de chave de mídia",
    ).not.toMatch(/\bmediaApiKey\b|\bselectedMediaProvider\b|\bsavingMediaKey\b/u);

    const hubDrawers = sourceOf("src/components/admin/integrations/HubDrawers.tsx");
    expect(hubDrawers, "HubDrawers: precisa importar MediaProvidersManager").toContain(
      'from "@/components/admin/media/MediaProvidersManager"',
    );
    expect(hubDrawers, "HubDrawers: precisa renderizar <MediaProvidersManager").toContain(
      "<MediaProvidersManager",
    );

    const stockPanel = sourceOf("src/components/admin/integrations/StockProvidersPanel.tsx");
    expect(stockPanel, "StockProvidersPanel: precisa importar MediaProvidersManager").toContain(
      'from "@/components/admin/media/MediaProvidersManager"',
    );
    expect(stockPanel, "StockProvidersPanel: precisa renderizar <MediaProvidersManager").toContain(
      "<MediaProvidersManager",
    );

    // Únicos pontos de renderização no admin: drawer de mídia + seção de bancos de imagens.
    expect(
      filesContaining("<MediaProvidersManager").filter(
        (file) => !file.startsWith("src/components/admin/media/"),
      ),
    ).toEqual([
      "src/components/admin/integrations/HubDrawers.tsx",
      "src/components/admin/integrations/StockProvidersPanel.tsx",
    ]);
  });

  it("política de agenda (booking/policy) vive só no hook compartilhado useBookingPolicyForm", () => {
    expect(
      filesContaining("/api/admin/booking/policy").filter((file) =>
        file.startsWith("src/components/"),
      ),
    ).toEqual(["src/components/admin/booking/useBookingPolicyForm.ts"]);
  });

  it("IntegrationsClient e AdminScheduleClient consomem useBookingPolicyForm", () => {
    for (const file of [
      "src/components/admin/IntegrationsClient.tsx",
      "src/components/admin/AdminScheduleClient.tsx",
    ]) {
      const source = sourceOf(file);
      expect(source, `${file}: precisa importar useBookingPolicyForm`).toContain(
        'from "@/components/admin/booking/useBookingPolicyForm"',
      );
      expect(source, `${file}: precisa chamar useBookingPolicyForm(`).toContain(
        "useBookingPolicyForm(",
      );
    }
  });
});
