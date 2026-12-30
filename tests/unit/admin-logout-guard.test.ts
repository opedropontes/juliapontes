import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ADMIN_UI = resolve(import.meta.dirname, "../../src/components/admin");

describe("Logout do Estúdio Administrativo (item 1 do PO)", () => {
  it("o botão encerra a sessão via POST /api/auth/logout e volta ao login", () => {
    const source = readFileSync(resolve(ADMIN_UI, "ui/AdminLogoutButton.tsx"), "utf8");
    expect(source).toContain('fetch("/api/auth/logout", { method: "POST" })');
    expect(source).toContain('router.push("/entrar")');
    expect(source).toContain('router.refresh()');
  });

  it("o shell entrega logoutLabel ao frame; o rail recolhido e o menu de perfil renderizam o botão Sair", () => {
    const shell = readFileSync(resolve(ADMIN_UI, "AdminStudioShell.tsx"), "utf8");
    expect(shell).toContain('logoutLabel={tStudio("shell.logout")}');

    const frame = readFileSync(resolve(ADMIN_UI, "ui/AdminStudioFrame.tsx"), "utf8");
    expect(frame).toContain("readonly logoutLabel: string;");
    // Rail recolhido mantém o logout direto; expandido e mobile usam o AdminProfileMenu (drawer com Sair)
    expect(frame).toMatch(/<AdminLogoutButton\s+label=\{logoutLabel\}/u);
    expect(frame.match(/<AdminProfileMenu/g)?.length ?? 0).toBeGreaterThanOrEqual(2);

    const profileMenu = readFileSync(resolve(ADMIN_UI, "ui/AdminProfileMenu.tsx"), "utf8");
    expect(profileMenu).toContain("<AdminLogoutButton");
    expect(profileMenu).toContain('t("shell.logout")');
  });
});
