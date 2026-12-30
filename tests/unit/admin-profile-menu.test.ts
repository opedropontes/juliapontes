import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) =>
    namespace ? `${namespace}.${key}` : key,
  useLocale: () => "pt",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children }: { readonly children?: ReactNode }) => children ?? null,
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

import { AdminToastProvider } from "@/components/admin/ui/AdminToast";
import {
  AdminProfileMenu,
  type AdminProfileValues,
} from "@/components/admin/ui/AdminProfileMenu";

const REPO_ROOT = resolve(import.meta.dirname, "../..");

function readSource(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

const PROFILE: AdminProfileValues = {
  name: "Júlia Admin Teste",
  contactEmail: "contato@juliapontes.test",
  phone: "+55 11 98888-7777",
};

function renderMenu(profile: AdminProfileValues = PROFILE): string {
  return renderToStaticMarkup(
    createElement(
      AdminToastProvider,
      null,
      createElement(AdminProfileMenu, {
        initials: "JA",
        name: "Júlia Admin Teste",
        email: "admin@juliapontes.test",
        profile,
        roleBadge: "Admin",
      }),
    ),
  );
}

describe("Perfil em drawer no Estúdio (Fase B4 — #122)", () => {
  it("renderiza o gatilho com iniciais + nome e o SideDrawer com título e campos preenchidos", () => {
    const html = renderMenu();

    // Gatilho: iniciais + nome + papel, abrindo um dialog
    expect(html).toMatch(
      /<button[^>]*aria-haspopup="dialog"[^>]*>.*?JA.*?Júlia Admin Teste.*?Admin.*?<\/button>/u,
    );

    // Drawer lateral (SideDrawer) com título e fechamento traduzidos
    expect(html).toContain('class="jp-side-drawer"');
    expect(html).toContain("adminStudio.profile.title");
    expect(html).toContain('aria-label="adminStudio.profile.close"');

    // Form: name, contactEmail e phone preenchidos com o perfil atual
    expect(html).toMatch(/<input[^>]*name="name"[^>]*value="Júlia Admin Teste"/u);
    expect(html).toMatch(/<input[^>]*name="contactEmail"[^>]*value="contato@juliapontes\.test"/u);
    expect(html).toMatch(/<input[^>]*name="phone"[^>]*value="\+55 11 98888-7777"/u);

    // Rótulos e ações traduzidos
    expect(html).toContain(">adminStudio.profile.name</label>");
    expect(html).toContain(">adminStudio.profile.contactEmail</label>");
    expect(html).toContain(">adminStudio.profile.phone</label>");
    expect(html).toContain(">adminStudio.profile.save<");

    // "Sair" reusa o AdminLogoutButton dentro do drawer
    expect(html).toContain('aria-label="adminStudio.shell.logout"');
  });

  it("exibe os campos de contato vazios quando o perfil ainda não tem e-mail de contato/telefone", () => {
    const html = renderMenu({ name: "Júlia Admin Teste", contactEmail: null, phone: null });

    expect(html).toMatch(/<input[^>]*name="contactEmail"[^>]*value=""/u);
    expect(html).toMatch(/<input[^>]*name="phone"[^>]*value=""/u);
  });

  it("envia PATCH /api/account/profile via adminApiFetch, dá toast e chama router.refresh", () => {
    const source = readSource("src/components/admin/ui/AdminProfileMenu.tsx");

    expect(source.trimStart().startsWith('"use client";')).toBe(true);
    expect(source).toContain('from "./SideDrawer"');
    expect(source).toContain('from "./AdminLogoutButton"');
    expect(source).toContain('from "./admin-api"');
    expect(source).toContain('from "./AdminToast"');
    expect(source).toContain('method: "PATCH"');
    expect(source).toContain('"/api/account/profile"');
    expect(source).toContain("router.refresh()");
    expect(source).toContain("pushToast(");
    expect(source).toContain("<SideDrawer");
    expect(source).toContain("<AdminLogoutButton");
  });

  it("é exportado pelo barril do ui junto com o tipo do perfil", () => {
    const index = readSource("src/components/admin/ui/index.ts");
    expect(index).toContain('from "./AdminProfileMenu"');
    expect(index).toContain("AdminProfileMenu");
    expect(index).toContain("AdminProfileValues");
  });
});
