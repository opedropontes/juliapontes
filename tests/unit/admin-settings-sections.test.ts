import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AdminPagedResult, AdminAuditLogRecord, AdminSiteSettingsView } from "@/domain/admin/types";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string, values?: Record<string, unknown>) => {
    const full = namespace ? `${namespace}.${key}` : key;
    const args = values
      ? Object.entries(values)
          .map(([name, value]) => `${name}=${String(value)}`)
          .join(",")
      : "";
    return args ? `${full}|${args}` : full;
  },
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

import { AdminSettingsClient } from "@/components/admin/AdminSettingsClient";
import { AdminToastProvider } from "@/components/admin/ui/AdminToast";

const SETTINGS: AdminSiteSettingsView = {
  whatsappEnabled: true,
  whatsappNumber: "5511999990000",
  whatsappMessagePt: "Olá! Como posso ajudar?",
  whatsappMessageIt: "Ciao! Come posso aiutarti?",
  contactEmail: "contato@juliapontes.com.br",
  resendConfigured: false,
};

const AUDIT_PAGE: AdminPagedResult<AdminAuditLogRecord> = {
  items: [],
  total: 0,
  page: 1,
  pageSize: 15,
};

/** Renderiza o client (SSR) dentro do provider de toasts exigido por `useAdminToast`. */
function renderClient(props: Parameters<typeof AdminSettingsClient>[0]): string {
  return renderToStaticMarkup(
    // eslint-disable-next-line react/no-children-prop -- React 19 tipa `children` como prop obrigatória em createElement
    createElement(AdminToastProvider, {
      children: createElement(AdminSettingsClient, props),
    }),
  );
}

describe("AdminSettingsClient — seções da Fase B3 (WhatsApp e Contato / Registro de Atividades)", () => {
  it("com uma única seção (channels) esconde o switcher e renderiza só o formulário de canais", () => {
    const html = renderClient({
      locale: "pt",
      initialSection: "channels",
      sections: ["channels"],
      initialSettings: SETTINGS,
    });

    expect(html).toContain('id="cfg-wa-number"');
    expect(html).toContain('id="cfg-contact-email"');
    expect(html).toContain("adminStudio.whatsappEnabledLabel");
    // Sem `<aside aria-label=...settingsTitle>`: o switcher não é renderizado.
    expect(html).not.toContain('aria-label="adminStudio.settingsTitle"');
    expect(html).not.toContain('aria-current="page"');
    expect(html).not.toContain("auth.admin.activityTitle");
    expect(html).not.toContain("adminStudio.settingsNavAudit");
    expect(html).not.toContain("adminStudio.settingsNavStock");
  });

  it("com uma única seção (audit) esconde o switcher e renderiza só o registro de atividades", () => {
    const html = renderClient({
      locale: "pt",
      initialSection: "audit",
      sections: ["audit"],
      initialAuditLogsPage: AUDIT_PAGE,
    });

    expect(html).toContain("auth.admin.activityTitle");
    expect(html).toContain("adminStudio.auditFilterPlaceholder");
    expect(html).toContain("<table");
    expect(html).not.toContain('id="cfg-wa-number"');
    expect(html).not.toContain("adminStudio.settingsNavChannels");
    expect(html).not.toContain("adminStudio.settingsTitle");
    expect(html).not.toContain('aria-current="page"');
  });

  it("sem `sections` mostra o switcher com as duas seções restantes e sem a antiga seção de bancos de imagens", () => {
    const html = renderClient({
      locale: "pt",
      initialSettings: SETTINGS,
      initialAuditLogsPage: AUDIT_PAGE,
    });

    expect(html).toContain('aria-label="adminStudio.settingsTitle"');
    expect(html).toContain("adminStudio.settingsNavChannels");
    expect(html).toContain("adminStudio.settingsNavAudit");
    expect(html.match(/aria-current="page"/g) ?? []).toHaveLength(1);
    expect(html).not.toContain("adminStudio.settingsNavStock");
    expect(html).not.toContain("adminStudio.settingsGroupVisual");
    expect(html).not.toContain("stock-provider");
  });

  it("`initialSection=\"audit\"` abre direto no registro de atividades com o switcher visível", () => {
    const html = renderClient({
      locale: "pt",
      initialSection: "audit",
      initialSettings: SETTINGS,
      initialAuditLogsPage: AUDIT_PAGE,
    });

    expect(html).toContain("<table");
    expect(html).toContain('aria-label="adminStudio.settingsTitle"');
    expect(html).not.toContain('id="cfg-wa-number"');
    const activeButton = html.match(/<button[^>]*aria-current="page"[^>]*>.*?<\/button>/u);
    expect(activeButton?.[0]).toContain("adminStudio.settingsNavAudit");
  });

  it("seção inicial fora de `sections` cai na primeira seção permitida", () => {
    const html = renderClient({
      locale: "pt",
      initialSection: "channels",
      sections: ["audit"],
      initialAuditLogsPage: AUDIT_PAGE,
    });

    expect(html).toContain("<table");
    expect(html).not.toContain('id="cfg-wa-number"');
  });
});
