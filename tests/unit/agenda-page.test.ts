import { isValidElement, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgendaEvent } from "@/domain/admin/agenda";
import type { AuthenticatedActor } from "@/domain/identity/types";

const mocks = vi.hoisted(() => ({
  agendaService: { getAgendaEvents: vi.fn() },
  containerOk: { agenda: true },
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

vi.mock("@/infrastructure/bootstrap/agenda.container", () => ({
  createAgendaContainer: () =>
    mocks.containerOk.agenda
      ? { ok: true as const, data: { agendaService: mocks.agendaService } }
      : { ok: false as const },
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children }: { readonly children?: ReactNode }) => children ?? null,
}));

vi.mock("@/components/admin/AdminStudioShell", () => ({
  AdminStudioShell: vi.fn(() => null),
}));

vi.mock("@/components/admin/agenda/AgendaClient", () => ({
  AgendaClient: vi.fn(() => null),
}));

vi.mock("@/components/auth/AuthPageShell", () => ({
  AuthPageShell: vi.fn(() => null),
}));

import AdminAgendaPage from "@/app/[locale]/admin/agenda/page";
import { AgendaClient } from "@/components/admin/agenda/AgendaClient";
import { AdminStudioShell } from "@/components/admin/AdminStudioShell";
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

const NOW = new Date("2026-12-30T12:00:00.000Z"); // quarta-feira, 09:00 em São Paulo
const WEEK_FROM = "2026-12-28T03:00:00.000Z";
const WEEK_TO = "2027-01-04T02:59:59.999Z";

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

const ADMIN_NO_2FA: AuthenticatedActor = { ...ADMIN_ACTOR, twoFactorVerifiedAt: null };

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

const STUDENT_ACTOR: AuthenticatedActor = {
  ...ADMIN_ACTOR,
  twoFactorEnabled: false,
  twoFactorVerifiedAt: null,
  user: {
    ...ADMIN_ACTOR.user,
    id: "01950000-0000-7000-8000-000000000003",
    email: "aluna@exemplo.com",
    name: "Aluna",
    role: "STUDENT",
  },
};

const EVENTS: readonly AgendaEvent[] = [
  {
    id: "lesson101:01950a00-0000-7000-8000-000000000101",
    kind: "LESSON_101",
    title: "Maria Rossi",
    startsAt: "2026-12-29T14:00:00.000Z",
    href: "/admin/ensino/aulas-101",
  },
  {
    id: "correction:01950a00-0000-7000-8000-000000000301",
    kind: "CORRECTION_DUE",
    title: "Maria Rossi — Redação 3",
    startsAt: "2026-12-31T12:00:00.000Z",
    href: "/admin/ensino/correcoes",
    overdue: true,
  },
];

const FAILURE = { ok: false as const, error: { code: "INTERNAL_ERROR", messageKey: "errors.generic" } };

/** Props de página `[locale]` com `searchParams` da Agenda. */
function pageProps(
  locale: "pt" | "it" = "pt",
  search: { readonly view?: string; readonly date?: string } = {},
): {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ view?: string; date?: string }>;
} {
  return { params: Promise.resolve({ locale }), searchParams: Promise.resolve(search) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  mocks.containerOk.agenda = true;
  mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: ADMIN_ACTOR });
  mocks.agendaService.getAgendaEvents.mockResolvedValue({ ok: true, data: EVENTS });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Estúdio IA v3 — Fase D4: página /admin/agenda (semana/mês)", () => {
  it("ADMIN com 2FA: resolve a semana de hoje em São Paulo (seg 00:00 → dom 23:59:59.999) e passa events/view/anchorIso ao AgendaClient", async () => {
    const tree = await AdminAgendaPage(pageProps("pt"));

    expect(mocks.agendaService.getAgendaEvents).toHaveBeenCalledTimes(1);
    expect(mocks.agendaService.getAgendaEvents).toHaveBeenCalledWith(ADMIN_ACTOR, {
      fromIso: WEEK_FROM,
      toIso: WEEK_TO,
    });

    const shells = findByType(tree, AdminStudioShell);
    expect(shells).toHaveLength(1);
    expect(shells[0]?.props["currentSection"]).toBe("agenda");
    expect(shells[0]?.props["title"]).toBe("adminStudio.agenda.title");
    expect(shells[0]?.props["subtitle"]).toBe("adminStudio.agenda.subtitle");

    const clients = findByType(tree, AgendaClient);
    expect(clients).toHaveLength(1);
    expect(clients[0]?.props["events"]).toEqual(EVENTS);
    expect(clients[0]?.props["view"]).toBe("week");
    expect(clients[0]?.props["anchorIso"]).toBe("2026-12-30");
    expect(findByType(tree, ErrorRetryCallout)).toHaveLength(0);
  });

  it("searchParams view=month & date=2026-12-15: consulta o mês civil em São Paulo e abre o AgendaClient em 'month'", async () => {
    const tree = await AdminAgendaPage(pageProps("pt", { view: "month", date: "2026-12-15" }));

    expect(mocks.agendaService.getAgendaEvents).toHaveBeenCalledWith(ADMIN_ACTOR, {
      fromIso: "2026-12-01T03:00:00.000Z",
      toIso: "2027-01-01T02:59:59.999Z",
    });

    const clients = findByType(tree, AgendaClient);
    expect(clients).toHaveLength(1);
    expect(clients[0]?.props["view"]).toBe("month");
    expect(clients[0]?.props["anchorIso"]).toBe("2026-12-15");
    expect(clients[0]?.props["events"]).toEqual(EVENTS);
  });

  it("searchParams inválidos (view=year, date=2026-02-30) caem no default seguro: semana de hoje em São Paulo", async () => {
    const tree = await AdminAgendaPage(pageProps("pt", { view: "year", date: "2026-02-30" }));

    expect(mocks.agendaService.getAgendaEvents).toHaveBeenCalledWith(ADMIN_ACTOR, {
      fromIso: WEEK_FROM,
      toIso: WEEK_TO,
    });
    const clients = findByType(tree, AgendaClient);
    expect(clients[0]?.props["view"]).toBe("week");
    expect(clients[0]?.props["anchorIso"]).toBe("2026-12-30");
  });

  it("falha do getAgendaEvents mostra ErrorRetryCallout (sem AgendaClient)", async () => {
    mocks.agendaService.getAgendaEvents.mockResolvedValue(FAILURE);

    const tree = await AdminAgendaPage(pageProps("pt"));

    expect(findByType(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findByType(tree, AgendaClient)).toHaveLength(0);
    expect(findByType(tree, AdminStudioShell)).toHaveLength(1);
  });

  it("container indisponível mostra ErrorRetryCallout sem chamar o serviço", async () => {
    mocks.containerOk.agenda = false;

    const tree = await AdminAgendaPage(pageProps("pt"));

    expect(findByType(tree, ErrorRetryCallout)).toHaveLength(1);
    expect(findByType(tree, AgendaClient)).toHaveLength(0);
    expect(mocks.agendaService.getAgendaEvents).not.toHaveBeenCalled();
  });

  it("sem sessão redireciona para o login preservando locale e next", async () => {
    mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: null });

    await expect(AdminAgendaPage(pageProps("pt"))).rejects.toThrow(
      "NEXT_REDIRECT:/pt/entrar?next=%2Fadmin%2Fagenda",
    );
    await expect(AdminAgendaPage(pageProps("it"))).rejects.toThrow(
      "NEXT_REDIRECT:/it/entrar?next=%2Fadmin%2Fagenda",
    );
    expect(mocks.agendaService.getAgendaEvents).not.toHaveBeenCalled();
  });

  it("ADMIN sem 2FA redireciona para a verificação em duas etapas", async () => {
    mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: ADMIN_NO_2FA });

    await expect(AdminAgendaPage(pageProps("pt"))).rejects.toThrow(
      "NEXT_REDIRECT:/pt/2fa?next=admin",
    );
    expect(mocks.agendaService.getAgendaEvents).not.toHaveBeenCalled();
  });

  it("EDITOR (admin:access_studio) acessa a Agenda e recebe a lista vazia do serviço", async () => {
    mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: EDITOR_ACTOR });
    mocks.agendaService.getAgendaEvents.mockResolvedValue({ ok: true, data: [] });

    const tree = await AdminAgendaPage(pageProps("pt"));

    expect(mocks.agendaService.getAgendaEvents).toHaveBeenCalledWith(EDITOR_ACTOR, {
      fromIso: WEEK_FROM,
      toIso: WEEK_TO,
    });
    const clients = findByType(tree, AgendaClient);
    expect(clients).toHaveLength(1);
    expect(clients[0]?.props["events"]).toEqual([]);
    expect(findByType(tree, ErrorRetryCallout)).toHaveLength(0);
  });

  it("STUDENT (sem admin:access_studio) recebe AuthPageShell de acesso negado sem chamar o serviço", async () => {
    mocks.getServerSessionActor.mockResolvedValue({ container: null, actor: STUDENT_ACTOR });

    const tree = await AdminAgendaPage(pageProps("pt"));

    expect(findByType(tree, AuthPageShell)).toHaveLength(1);
    expect(findByType(tree, AdminStudioShell)).toHaveLength(0);
    expect(mocks.agendaService.getAgendaEvents).not.toHaveBeenCalled();
  });
});
