import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MediaProviderKeysState } from "@/components/admin/media/useMediaProviderKeys";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt/admin",
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children }: { readonly children?: ReactNode }) => children ?? null,
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt/admin",
  redirect: vi.fn(),
  getPathname: () => "/pt/admin",
}));

import { StockProvidersPanel } from "@/components/admin/integrations/StockProvidersPanel";

const REPO_ROOT = resolve(import.meta.dirname, "../..");

function readSource(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

const MEDIA_KEYS: MediaProviderKeysState = {
  providers: [
    {
      provider: "UNSPLASH",
      displayName: "Unsplash",
      configured: false,
      source: "NONE",
      keyHint: null,
    },
  ],
  selectedProvider: "UNSPLASH",
  setSelectedProvider: () => undefined,
  apiKey: "",
  setApiKey: () => undefined,
  saving: false,
  saveKey: async () => undefined,
  deleteKey: async () => undefined,
};

describe("Bancos de imagens no hub de Integrações (Fase B3 — #122)", () => {
  it("StockProvidersPanel renderiza a seção acessível 'Bancos de imagens' com o painel de chaves", () => {
    const html = renderToStaticMarkup(
      createElement(StockProvidersPanel, { mediaKeys: MEDIA_KEYS }),
    );

    expect(html).toContain('aria-label="adminStudio.settingsNavStock"');
    expect(html).toContain('id="stock-provider-select"');
    expect(html).toContain('id="stock-provider-key"');
    expect(html).toContain("Unsplash");
  });

  it("é client component e delega ao MediaProvidersManager compartilhado", () => {
    const source = readSource("src/components/admin/integrations/StockProvidersPanel.tsx");

    expect(source.trimStart().startsWith('"use client";')).toBe(true);
    expect(source).toContain('from "@/components/admin/media/MediaProvidersManager"');
    expect(source).toContain("<MediaProvidersManager");
    expect(source).toContain('variant="settings"');
  });

  it("IntegrationsClient importa e renderiza StockProvidersPanel com o mesmo mediaKeys do drawer", () => {
    const source = readSource("src/components/admin/IntegrationsClient.tsx");

    expect(source).toContain('from "@/components/admin/integrations/StockProvidersPanel"');
    expect(source).toMatch(/<StockProvidersPanel[^>]*mediaKeys=\{mediaKeys\}/u);
  });

  it("AdminSettingsClient não mantém mais a seção de bancos de imagens (stock)", () => {
    const source = readSource("src/components/admin/AdminSettingsClient.tsx");

    expect(source).not.toContain("MediaProvidersManager");
    expect(source).not.toContain("useMediaProviderKeys");
    expect(source).not.toContain("settingsNavStock");
    expect(source).not.toContain("initialMediaProviders");
    expect(source).not.toMatch(/"stock"/u);
  });
});
