import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "@/domain/identity/types";

const mocks = vi.hoisted(() => ({
  adminService: { countUnreadContactMessages: vi.fn() },
  adminContainerOk: true,
  getServerSessionActor: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(
    async (arg?: string | { readonly locale?: string; readonly namespace?: string }) => {
      const namespace = typeof arg === "string" ? arg : (arg?.namespace ?? "");
      return (key: string) => (namespace ? `${namespace}.${key}` : key);
    },
  ),
}));

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) =>
    namespace ? `${namespace}.${key}` : key,
  useLocale: () => "pt",
  NextIntlClientProvider: ({ children }: { readonly children?: ReactNode }) => children ?? null,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt/admin",
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children }: { readonly children?: ReactNode }) => children ?? null,
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt/admin",
}));

vi.mock("@/infrastructure/http/auth-http", () => ({
  getServerSessionActor: () => mocks.getServerSessionActor(),
}));

vi.mock("@/infrastructure/bootstrap/admin.container", () => ({
  createAdminContainer: () =>
    mocks.adminContainerOk
      ? { ok: true as const, data: { adminService: mocks.adminService } }
      : { ok: false as const },
}));

import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
import {
  AdminStudioFrame,
  type AdminStudioFrameProps,
} from "@/components/admin/ui/AdminStudioFrame";

const REPO_ROOT = resolve(import.meta.dirname, "../..");

function readSource(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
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
    phone: "+55 11 91111-2222",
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

async function renderShellFrameProps(overrides: {
  readonly actorName?: string;
  readonly actorEmail?: string;
} = {}): Promise<AdminStudioFrameProps> {
  const tree = await AdminStudioShell({
    locale: "pt",
    currentSection: "overview",
    actorRole: "ADMIN",
    actorName: "actorName" in overrides ? overrides.actorName : "Usuária Admin",
    actorEmail: "actorEmail" in overrides ? overrides.actorEmail : "admin@exemplo.com",
    title: "Painel",
    children: null,
  });
  const element = tree as ReactElement<AdminStudioFrameProps>;
  expect(element.type).toBe(AdminStudioFrame);
  return element.props;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.adminContainerOk = true;
  mocks.adminService.countUnreadContactMessages.mockResolvedValue({ ok: true, data: 0 });
});

describe("AdminStudioShell → perfil do ator no drawer (Fase B4 — #122)", () => {
  it("busca o perfil de contato via getServerSessionActor e entrega actorProfile/actorEmail ao frame", async () => {
    const getContactProfile = vi.fn().mockResolvedValue({
      ok: true,
      data: {
        name: "Usuária Admin",
        email: "admin@exemplo.com",
        contactEmail: "contato@exemplo.com",
        phone: "+55 11 90000-0000",
        hasCpf: true,
      },
    });
    mocks.getServerSessionActor.mockResolvedValue({
      container: { identityService: { getContactProfile } },
      actor: ADMIN_ACTOR,
    });
    mocks.adminService.countUnreadContactMessages.mockResolvedValue({ ok: true, data: 2 });

    const props = await renderShellFrameProps();

    expect(getContactProfile).toHaveBeenCalledWith(ADMIN_ACTOR);
    expect(props.actorProfile).toEqual({
      name: "Usuária Admin",
      contactEmail: "contato@exemplo.com",
      phone: "+55 11 90000-0000",
    });
    expect(props.actorEmail).toBe("admin@exemplo.com");
    expect(props.actorLabel).toBe("Usuária Admin");
    expect(props.actorInitials).toBe("UA");
    const messagesItem = props.navGroups
      .flatMap((group) => group.items)
      .find((item) => item.key === "messages");
    expect(messagesItem?.badge).toBe(2);
  });

  it("cai nos dados da sessão quando o container de identidade não está disponível", async () => {
    mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: ADMIN_ACTOR });

    const props = await renderShellFrameProps({ actorName: undefined, actorEmail: undefined });

    expect(props.actorProfile).toEqual({
      name: "Usuária Admin",
      contactEmail: null,
      phone: "+55 11 91111-2222",
    });
    expect(props.actorEmail).toBe("admin@exemplo.com");
    expect(props.actorLabel).toBe("Usuária Admin");
  });

  it("mantém o fallback da sessão quando getContactProfile retorna erro", async () => {
    const getContactProfile = vi.fn().mockResolvedValue({
      ok: false,
      error: { code: "INTERNAL_ERROR", messageKey: "errors.generic" },
    });
    mocks.getServerSessionActor.mockResolvedValue({
      container: { identityService: { getContactProfile } },
      actor: ADMIN_ACTOR,
    });

    const props = await renderShellFrameProps();

    expect(getContactProfile).toHaveBeenCalledTimes(1);
    expect(props.actorProfile).toEqual({
      name: "Usuária Admin",
      contactEmail: null,
      phone: "+55 11 91111-2222",
    });
  });

  it("AdminStudioFrame substitui o bloco estático do ator pelo AdminProfileMenu (rail e drawer mobile)", () => {
    const frame = readSource("src/components/admin/ui/AdminStudioFrame.tsx");

    expect(frame.match(/<AdminProfileMenu/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(frame).toContain("profile={actorProfile}");
    expect(frame).toContain("email={actorEmail}");
    expect(frame).toContain("roleBadge={roleBadge}");
    // O bloco estático antigo (nome + badge sem interação) saiu do rodapé do rail
    expect(frame).not.toContain('text-[var(--admin-text)]">{actorLabel}</span>');
  });
});
