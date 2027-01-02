// Spec: docs/specs/0017-estudio-v3-uiux-navegacao.md
// Spec: docs/specs/0004-ux-08-ux-18-largura-main-campos.md
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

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
  Link: ({ href, children, ...rest }: { readonly href: string; readonly children?: ReactNode }) =>
    createElement("a", { href, ...rest }, children),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt/admin",
}));

import { AdminInlineFormPanel, type AdminInlineFormPanelProps } from "@/components/admin/ui/AdminInlineFormPanel";
import {
  AdminStudioFrame,
  type AdminStudioFrameProps,
} from "@/components/admin/ui/AdminStudioFrame";

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const globalsCss = readFileSync(join(REPO_ROOT, "src/app/globals.css"), "utf8");

const FRAME_PROPS: AdminStudioFrameProps = {
  locale: "pt",
  otherLocale: "it",
  currentSection: "overview",
  currentPath: "/admin",
  brandName: "Júlia Pontes",
  brandSubtitle: "Estúdio",
  roleBadge: "Admin",
  actorInitials: "JP",
  actorLabel: "Júlia Admin",
  actorEmail: "admin@exemplo.com",
  actorProfile: { name: "Júlia Admin", contactEmail: null, phone: null },
  logoutLabel: "Sair",
  navAriaLabel: "Navegação",
  navGroups: [
    {
      id: "overview",
      heading: "Visão geral",
      items: [{ key: "overview", href: "/admin", label: "Painel", iconKey: "overview" }],
    },
  ],
  breadcrumbAriaLabel: "Trilha",
  breadcrumbItems: [{ label: "Painel", href: "/admin" }],
  title: "Painel de Gestão",
  collapseSidebarLabel: "Recolher barra lateral",
  expandSidebarLabel: "Expandir barra lateral",
  menuButtonLabel: "Abrir menu",
  closeMenuLabel: "Fechar menu",
  viewSiteLabel: "Ver site",
  studentAreaLabel: "Área do aluno",
  switchLanguageAriaLabel: "Trocar idioma",
  switchLanguageText: "IT",
  themeLabels: {
    label: "Tema",
    light: "Claro",
    sepia: "Sépia",
    dark: "Escuro",
    system: "Sistema",
  },
  children: createElement("p", null, "Conteúdo"),
};

/**
 * Localiza a tag que contém `classMarker` no HTML e devolve o índice inicial da tag e a
 * lista de classes do atributo `class`.
 */
function tagWithClass(markup: string, classMarker: string): { start: number; classes: string[] } {
  const markerIndex = markup.indexOf(classMarker);
  expect(markerIndex, `classe ${classMarker} ausente no markup`).toBeGreaterThan(-1);
  const classStart = markup.lastIndexOf('class="', markerIndex);
  const classEnd = markup.indexOf('"', classStart + 'class="'.length);
  const raw = markup.slice(classStart + 'class="'.length, classEnd);
  const tagStart = markup.lastIndexOf("<", classStart);
  return { start: tagStart, classes: raw.split(/\s+/u).filter(Boolean) };
}

/**
 * UX-08 (auditoria §3): a coluna de conteúdo do Estúdio (header + `<main>`) não tinha
 * largura máxima — media 1500px@1800 · 1620px@1920 · 2260px@2560 (DS §5: até 1480px).
 * UX-18: os campos `.jp-input` de formulários inline esticavam até ~166ch; passam a
 * respeitar a largura de leitura de 480px (50–75ch, benchmark §8b) via `.jp-inline-form`.
 */
describe("UX-08 — largura máxima de 1480px na coluna de conteúdo do Estúdio", () => {
  it("FR-001: a coluna que envolve header e <main> tem max-w-[1480px] + mx-auto e vive ao lado do rail", () => {
    const markup = renderToStaticMarkup(createElement(AdminStudioFrame, FRAME_PROPS));

    const column = tagWithClass(markup, "max-w-[1480px]");
    expect(column.classes).toContain("mx-auto");
    expect(column.classes).toContain("flex-1");
    expect(column.classes).toContain("min-w-0");

    const asideEnd = markup.indexOf("</aside>");
    const header = markup.indexOf("<header", column.start);
    const mainIndex = markup.indexOf('<main id="conteudo-principal"');
    expect(asideEnd).toBeGreaterThan(-1);
    expect(mainIndex).toBeGreaterThan(-1);
    // O rail fica fora da coluna limitada; header e main ficam dentro dela.
    expect(column.start).toBeGreaterThan(asideEnd);
    expect(header).toBeGreaterThan(column.start);
    expect(header).toBeLessThan(mainIndex);
  });

  it("FR-006 (spec 0017): o rail lateral preserva as larguras 240px/72px (sem regressão no colapso)", () => {
    const markup = renderToStaticMarkup(createElement(AdminStudioFrame, FRAME_PROPS));
    const frame = readFileSync(
      join(REPO_ROOT, "src/components/admin/ui/AdminStudioFrame.tsx"),
      "utf8",
    );
    // Expandido no SSR: 240px no markup; colapsado (localStorage/focusMode): 72px no frame.
    expect(markup).toContain("w-[240px]");
    expect(frame).toContain('collapsed ? "w-[72px]" : "w-[240px]"');
    // O contêiner externo do Estúdio continua ocupando 100% da viewport (o teto é só na coluna).
    expect(markup).toMatch(/<div class="flex w-full min-w-0 gap-4 p-3 sm:p-4 lg:gap-5 lg:p-5"/u);
    expect(frame).toContain("max-w-[1480px]");
  });
});

describe("UX-14 (spec 0017 · FR-006) — rail de 72px sem resquício de 76px", () => {
  it("FR-006: o rail colapsado tem 72px (w-[72px]) e nenhum arquivo de src/ cita 76px (comentários inclusos)", () => {
    const frame = readFileSync(
      join(REPO_ROOT, "src/components/admin/ui/AdminStudioFrame.tsx"),
      "utf8",
    );
    expect(frame).toContain("w-[72px]");
    expect(frame).not.toContain("76px");

    const srcDir = join(REPO_ROOT, "src");
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) return walk(full);
        return /\.(?:ts|tsx|css|svg)$/u.test(entry.name) ? [full] : [];
      });
    const offenders = walk(srcDir)
      .filter((file) => readFileSync(file, "utf8").includes("76px"))
      .map((file) => relative(REPO_ROOT, file).replaceAll("\\", "/"));
    expect(offenders).toEqual([]);
  });
});

describe("UX-18 — largura de leitura (480px) nos campos de formulário inline", () => {
  it("FR-002: globals.css limita .jp-input dentro de .jp-admin-studio .jp-inline-form a 480px (50–75ch)", () => {
    const rule = /\.jp-admin-studio\s+\.jp-inline-form\s+\.jp-input\s*\{([^}]*)\}/u.exec(
      globalsCss,
    );
    expect(rule, "regra .jp-admin-studio .jp-inline-form .jp-input ausente em globals.css").not.toBeNull();
    const maxWidth = /max-width:\s*(\d+)px\s*;/u.exec(rule![1]!);
    expect(maxWidth, "a regra precisa declarar max-width em px").not.toBeNull();
    const px = Number(maxWidth![1]);
    // 50–75ch: em text-body (14px, 1ch≈8,4px) 320–630px; o teto do benchmark §8b é 480px.
    expect(px).toBeGreaterThanOrEqual(320);
    expect(px).toBeLessThanOrEqual(480);
  });

  it("FR-002: AdminInlineFormPanel marca o <form> com jp-inline-form (escopo da regra)", () => {
    const panelProps: AdminInlineFormPanelProps = {
      title: "Novo item",
      onSubmit: () => undefined,
      onCancel: () => undefined,
      cancelLabel: "Cancelar",
      submitLabel: "Salvar",
      children: createElement("input", { id: "campo", className: "jp-input", type: "text" }),
    };
    const markup = renderToStaticMarkup(createElement(AdminInlineFormPanel, panelProps));
    expect(markup).toMatch(/<form[^>]*\bclass="[^"]*\bjp-inline-form\b[^"]*"/u);
    expect(markup).toContain('class="jp-input"');
  });
});
