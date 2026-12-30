import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "@/domain/identity/types";

const mocks = vi.hoisted(() => ({
  adminService: {
    getSiteSettings: vi.fn(),
    listAuditLogs: vi.fn(),
    getGeneralSettings: vi.fn(),
  },
  containerOk: { admin: true },
  getServerSessionActor: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(
    async (arg?: string | { readonly locale?: string; readonly namespace?: string }) => {
      const namespace = typeof arg === "string" ? arg : (arg?.namespace ?? "");
      return (key: string) => (namespace ? `${namespace}.${key}` : key);
    },
  ),
  setRequestLocale: vi.fn(),
}));

vi.mock("@/infrastructure/http/auth-http", () => ({
  getServerSessionActor: () => mocks.getServerSessionActor(),
}));

vi.mock("@/infrastructure/bootstrap/admin.container", () => ({
  createAdminContainer: () =>
    mocks.containerOk.admin
      ? { ok: true as const, data: { adminService: mocks.adminService } }
      : { ok: false as const },
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children }: { readonly children?: ReactNode }) => children ?? null,
}));

vi.mock("@/components/admin/AdminStudioShell", () => ({
  AdminStudioShell: vi.fn(() => null),
}));

vi.mock("@/components/admin/AdminSettingsClient", () => ({
  AdminSettingsClient: vi.fn(() => null),
}));

vi.mock("@/components/admin/settings/GeneralSettingsPanel", () => ({
  GeneralSettingsPanel: vi.fn(() => null),
}));

vi.mock("@/components/auth/AuthPageShell", () => ({
  AuthPageShell: vi.fn(() => null),
}));

import AdminActivityLogPage from "@/app/[locale]/admin/registro-atividades/page";
import AdminGeneralSettingsPage from "@/app/[locale]/admin/gerais/page";
import AdminWhatsappContactPage from "@/app/[locale]/admin/whatsapp-contato/page";
import { AdminSettingsClient } from "@/components/admin/AdminSettingsClient";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import { GeneralSettingsPanel } from "@/components/admin/settings/GeneralSettingsPanel";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { ErrorRetryCallout } from "@/components/ui/ErrorRetryCallout";

type AnyElement = ReactElement<Record<string, unknown>>;

/** Percorre a árvore de elementos React devolvida por um Server Component sem renderizá-la. */
function collectElements(node: ReactNode): AnyElement[] {
  const found: AnyElement[] = [];
  const visit = (current: ReactNode): void => {
    if (Array.isArray(current)) {
      for (const child of current) visit(child);
      return;
    }
    if (!isValidElement(current)) return;
    const element = current as AnyElement;
    found.push(element);
    visit(element.props["children"] as ReactNode);
  };
  visit(node);
  return found;
}

function findByType(tree: ReactNode, type: unknown): AnyElement[] {
  return collectElements(tree).filter((element) => element.type === type);
}

const ADMIN_ACTOR: AuthenticatedActor = {
  sessionId: "session-hash",
  twoFactorEnabled: true,
  twoFactorVerifiedAt: new Date("2026-12-26T00:00:00.000Z"),
  user: {
    id: "01950000-0000-7000-8000-000000000001",
    email: "admin@exemplo.com",
    name: "Usuária Admin",
    passwordHash: "hash",
    role: "ADMIN",
    preferredLocale: "pt",
    emailVerifiedAt: new Date("2026-12-26T00:00:00.000Z"),
    phone: null,
    birthDate: null,
    guardianName: null,
    guardianEmail: null,
    guardianConsentAt: null,
    acceptedTermsAt: new Date("2026-12-26T00:00:00.000Z"),
    marketingConsentAt: null,
    anonymizedAt: null,
    createdAt: new Date("2026-12-26T00:00:00.000Z"),
    updatedAt: new Date("2026-12-26T00:00:00.000Z"),
  },
};

const ADMIN_NO_2FA: AuthenticatedActor = {
  ...ADMIN_ACTOR,
  twoFactorVerifiedAt: null,
};

const EDITOR_ACTOR: AuthenticatedActor = {
  ...ADMIN_ACTOR,
  twoFactorEnabled: false,
  twoFactorVerifiedAt: null,
  user: {
    ...ADMIN_ACTOR.user,
    id: "01950000-0000-7000-8000-000000000002",
    email: "editor@exemplo.com",
    name: "Editor",
    role: "EDITOR",
  },
};

const SETTINGS = {
  whatsappEnabled: true,
  whatsappNumber: "5511999990000",
  whatsappMessagePt: "Olá!",
  whatsappMessageIt: "Ciao!",
  contactEmail: "contato@juliapontes.com.br",
  resendConfigured: false,
};

const AUDIT_PAGE = { items: [], total: 0, page: 1, pageSize: 15 };

const FAILURE = { ok: false as const, error: { code: "INTERNAL_ERROR", messageKey: "errors.generic" } };

/** Props `params` de uma página de rota `[locale]`. */
function localeParams(locale: "pt" | "it" = "pt"): { params: Promise<{ locale: string }> } {
  return { params: Promise.resolve({ locale }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.containerOk.admin = true;
  mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: ADMIN_ACTOR });
  mocks.adminService.getSiteSettings.mockResolvedValue({ ok: true, data: SETTINGS });
  mocks.adminService.listAuditLogs.mockResolvedValue({ ok: true, data: AUDIT_PAGE });
  mocks.adminService.getGeneralSettings.mockResolvedValue({
    ok: true,
    data: { correctionDeadlineDays: 21 },
  });
});

describe("Estúdio IA v3 — B3: páginas novas finas (whatsapp-contato / registro-atividades / gerais)", () => {
  it("whatsapp-contato: ADMIN com 2FA renderiza AdminSettingsClient só com a seção channels", async () => {
    const tree = await AdminWhatsappContactPage(localeParams("pt"));

    const clients = findByType(tree, AdminSettingsClient);
    expect(clients).toHaveLength(1);
    expect(clients[0]?.props["initialSection"]).toBe("channels");
    expect(clients[0]?.props["sections"]).toEqual(["channels"]);
    expect(clients[0]?.props["initialSettings"]).toEqual(SETTINGS);

    const shells = findByType(tree, AdminStudioShell);
    expect(shells).toHaveLength(1);
    expect(shells[0]?.props["currentSection"]).toBe("whatsappContact");
    expect(shells[0]?.props["title"]).toBe("adminStudio.navWhatsappContact");
    expect(shells[0]?.props["subtitle"]).toBe("adminStudio.whatsappContactSubtitle");
    expect(findByType(tree, ErrorRetryCallout)).toHaveLength(0);
    expect(mocks.adminService.getSiteSettings).toHaveBeenCalledTimes(1);
  });

  it("whatsapp-contato: falha ao carregar as configurações mostra ErrorRetryCallout (sem client)", async () => {
    mocks.adminService.getSiteSettings.mockResolvedValue(FAILURE);

    const tree = await AdminWhatsappContactPage(localeParams("pt"));

    expect(findByType(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findByType(tree, AdminSettingsClient)).toHaveLength(0);
  });

  it("whatsapp-contato: sem sessão redireciona para o login preservando locale e next", async () => {
    mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: null });

    await expect(AdminWhatsappContactPage(localeParams("pt"))).rejects.toThrow(
      "NEXT_REDIRECT:/pt/entrar?next=%2Fadmin%2Fwhatsapp-contato",
    );
    await expect(AdminWhatsappContactPage(localeParams("it"))).rejects.toThrow(
      "NEXT_REDIRECT:/it/entrar?next=%2Fadmin%2Fwhatsapp-contato",
    );
  });

  it("whatsapp-contato: ADMIN sem 2FA redireciona para a verificação em duas etapas", async () => {
    mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: ADMIN_NO_2FA });

    await expect(AdminWhatsappContactPage(localeParams("pt"))).rejects.toThrow(
      "NEXT_REDIRECT:/pt/2fa?next=admin",
    );
  });

  it("whatsapp-contato: EDITOR (sem settings:manage_site) recebe AuthPageShell de acesso negado", async () => {
    mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: EDITOR_ACTOR });

    const tree = await AdminWhatsappContactPage(localeParams("pt"));

    expect(findByType(tree, AuthPageShell)).toHaveLength(1);
    expect(findByType(tree, AdminSettingsClient)).toHaveLength(0);
    expect(mocks.adminService.getSiteSettings).not.toHaveBeenCalled();
  });

  it("registro-atividades: ADMIN com 2FA renderiza AdminSettingsClient só com a seção audit", async () => {
    const tree = await AdminActivityLogPage(localeParams("pt"));

    const clients = findByType(tree, AdminSettingsClient);
    expect(clients).toHaveLength(1);
    expect(clients[0]?.props["initialSection"]).toBe("audit");
    expect(clients[0]?.props["sections"]).toEqual(["audit"]);
    expect(clients[0]?.props["initialAuditLogsPage"]).toEqual(AUDIT_PAGE);

    const shells = findByType(tree, AdminStudioShell);
    expect(shells).toHaveLength(1);
    expect(shells[0]?.props["currentSection"]).toBe("activityLog");
    expect(shells[0]?.props["title"]).toBe("adminStudio.navActivityLog");
    expect(shells[0]?.props["subtitle"]).toBe("adminStudio.activityLogSubtitle");
    expect(findByType(tree, ErrorRetryCallout)).toHaveLength(0);
    expect(mocks.adminService.listAuditLogs).toHaveBeenCalledTimes(1);
    expect(mocks.adminService.getSiteSettings).not.toHaveBeenCalled();
  });

  it("registro-atividades: falha na trilha de auditoria mostra ErrorRetryCallout (sem client)", async () => {
    mocks.adminService.listAuditLogs.mockResolvedValue(FAILURE);

    const tree = await AdminActivityLogPage(localeParams("pt"));

    expect(findByType(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findByType(tree, AdminSettingsClient)).toHaveLength(0);
  });

  it("registro-atividades: sem sessão redireciona para o login preservando locale e next", async () => {
    mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: null });

    await expect(AdminActivityLogPage(localeParams("pt"))).rejects.toThrow(
      "NEXT_REDIRECT:/pt/entrar?next=%2Fadmin%2Fregistro-atividades",
    );
    await expect(AdminActivityLogPage(localeParams("it"))).rejects.toThrow(
      "NEXT_REDIRECT:/it/entrar?next=%2Fadmin%2Fregistro-atividades",
    );
  });

  it("gerais: ADMIN com 2FA busca getGeneralSettings(actor) e renderiza GeneralSettingsPanel com initialDays", async () => {
    const tree = await AdminGeneralSettingsPage(localeParams("pt"));

    const shells = findByType(tree, AdminStudioShell);
    expect(shells).toHaveLength(1);
    expect(shells[0]?.props["currentSection"]).toBe("generalSettings");
    expect(shells[0]?.props["title"]).toBe("adminStudio.settingsGeneral.title");
    expect(shells[0]?.props["subtitle"]).toBe("adminStudio.settingsGeneral.subtitle");

    const panels = findByType(tree, GeneralSettingsPanel);
    expect(panels).toHaveLength(1);
    expect(panels[0]?.props["initialDays"]).toBe(21);
    expect(findByType(tree, ErrorRetryCallout)).toHaveLength(0);
    expect(mocks.adminService.getGeneralSettings).toHaveBeenCalledTimes(1);
    expect(mocks.adminService.getGeneralSettings).toHaveBeenCalledWith(ADMIN_ACTOR);
  });

  it("gerais: falha ao carregar o setting mostra ErrorRetryCallout (sem painel)", async () => {
    mocks.adminService.getGeneralSettings.mockResolvedValue(FAILURE);

    const tree = await AdminGeneralSettingsPage(localeParams("pt"));

    expect(findByType(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findByType(tree, GeneralSettingsPanel)).toHaveLength(0);
  });

  it("gerais: container indisponível mostra ErrorRetryCallout sem chamar o serviço", async () => {
    mocks.containerOk.admin = false;

    const tree = await AdminGeneralSettingsPage(localeParams("pt"));

    expect(findByType(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findByType(tree, GeneralSettingsPanel)).toHaveLength(0);
    expect(mocks.adminService.getGeneralSettings).not.toHaveBeenCalled();
  });

  it("gerais: sem sessão redireciona para o login preservando locale e next", async () => {
    mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: null });

    await expect(AdminGeneralSettingsPage(localeParams("pt"))).rejects.toThrow(
      "NEXT_REDIRECT:/pt/entrar?next=%2Fadmin%2Fgerais",
    );
    await expect(AdminGeneralSettingsPage(localeParams("it"))).rejects.toThrow(
      "NEXT_REDIRECT:/it/entrar?next=%2Fadmin%2Fgerais",
    );
  });

  it("gerais: ADMIN sem 2FA redireciona para a verificação em duas etapas", async () => {
    mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: ADMIN_NO_2FA });

    await expect(AdminGeneralSettingsPage(localeParams("pt"))).rejects.toThrow(
      "NEXT_REDIRECT:/pt/2fa?next=admin",
    );
    expect(mocks.adminService.getGeneralSettings).not.toHaveBeenCalled();
  });

  it("gerais: EDITOR (sem settings:manage_site) recebe AuthPageShell de acesso negado", async () => {
    mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: EDITOR_ACTOR });

    const tree = await AdminGeneralSettingsPage(localeParams("pt"));

    expect(findByType(tree, AuthPageShell)).toHaveLength(1);
    expect(findByType(tree, AdminStudioShell)).toHaveLength(0);
    expect(mocks.adminService.getGeneralSettings).not.toHaveBeenCalled();
  });
});
