// Spec: docs/specs/0017-estudio-v3-uiux-navegacao.md
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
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

import * as accordionModule from "@/components/admin/ui/admin-nav-accordion";
import {
  AdminStudioFrame,
  type AdminNavGroup,
  type AdminStudioFrameProps,
} from "@/components/admin/ui/AdminStudioFrame";

/**
 * Accordion da sidebar do Estúdio (spec 0017 · T-B): a abertura de cada grupo é uma regra pura
 * (grupo ativo aberto salvo override da mesma rota; não-ativo só com preferência `true` salva),
 * a preferência explícita mora em `localStorage["jp_admin_nav_groups_v2"]` (`Record<id, boolean>`,
 * `true` aberto / `false` colapsado) e a leitura migra o formato v1 (`{id: true}` = colapsado).
 * O SSR reflete o default sem preferências (só o grupo ativo aberto) via server snapshot.
 */

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const FRAME_PATH = join(REPO_ROOT, "src/components/admin/ui/AdminStudioFrame.tsx");

/** Contrato esperado do módulo puro do accordion (`src/components/admin/ui/admin-nav-accordion.ts`). */
type NavGroupPreferences = Readonly<Record<string, boolean>>;

interface ActiveGroupCollapseOverride {
  readonly groupId: string;
  readonly activeGroupId: string | null;
}

interface NavGroupExpansionInput {
  readonly groupId: string;
  readonly activeGroupId: string | null;
  readonly preferences: NavGroupPreferences;
  readonly collapseOverride?: ActiveGroupCollapseOverride | null;
}

interface AccordionContract {
  readonly NAV_GROUPS_STORAGE_KEY: string;
  readonly LEGACY_NAV_GROUPS_STORAGE_KEY: string;
  parseNavGroupPreferences(rawV2: string | null, rawV1?: string | null): Record<string, boolean>;
  readNavGroupPreferences(
    storage: { getItem(key: string): string | null } | null | undefined,
  ): Record<string, boolean>;
  isNavGroupExpanded(input: NavGroupExpansionInput): boolean;
  reconcileActiveCollapseOverride(
    override: ActiveGroupCollapseOverride | null,
    activeGroupId: string | null,
  ): ActiveGroupCollapseOverride | null;
  setNavGroupPreference(
    current: NavGroupPreferences,
    groupId: string,
    open: boolean,
  ): Record<string, boolean>;
  toggleNavGroup(
    current: NavGroupPreferences,
    groupId: string,
    expanded: boolean,
  ): Record<string, boolean>;
}

const accordion = accordionModule as unknown as Partial<AccordionContract>;

/**
 * Devolve um helper do contrato do accordion exigindo (com asserção legível) que
 * `admin-nav-accordion.ts` o exporte — mantém o RED como falha de asserção, não de import.
 *
 * @param key Nome do símbolo exportado pelo módulo do accordion.
 * @returns O helper tipado pelo contrato.
 * @throws AssertionError (vitest) quando o módulo ainda não exporta o símbolo.
 * @example
 * api("isNavGroupExpanded")({ groupId: "overview", activeGroupId: "overview", preferences: {} }); // true
 */
function api<K extends keyof AccordionContract>(key: K): AccordionContract[K] {
  const value = accordion[key];
  expect(value, `admin-nav-accordion.ts deve exportar ${String(key)}`).toBeDefined();
  return value as AccordionContract[K];
}

const GROUPS: readonly AdminNavGroup[] = [
  {
    id: "overview",
    heading: "Visão geral",
    items: [
      { key: "overview", href: "/admin", label: "Painel do Dia", iconKey: "overview" },
      { key: "agenda", href: "/admin/agenda", label: "Agenda", iconKey: "schedule" },
      { key: "messages", href: "/admin/mensagens", label: "Mensagens", iconKey: "messages" },
      { key: "reports", href: "/admin/relatorios", label: "Relatórios", iconKey: "reports" },
    ],
  },
  {
    id: "teachingContent",
    heading: "Conteúdo",
    items: [
      { key: "formations", href: "/admin/ensino/formacoes", label: "Formação", iconKey: "formations" },
      { key: "courses", href: "/admin/ensino/cursos", label: "Cursos", iconKey: "courses" },
      { key: "modules", href: "/admin/ensino/modulos", label: "Módulos", iconKey: "modules" },
      { key: "lessons", href: "/admin/ensino/aulas", label: "Aulas", iconKey: "lessons" },
      {
        key: "materials",
        href: "/admin/ensino/materiais",
        label: "Material de Apoio",
        iconKey: "materials",
      },
    ],
  },
  {
    id: "teachingAssessments",
    heading: "Avaliações",
    items: [
      {
        key: "assessments",
        href: "/admin/ensino/quizzes",
        label: "Quiz / Lista de Exercícios",
        iconKey: "quiz",
      },
      { key: "questions", href: "/admin/ensino/perguntas", label: "Perguntas", iconKey: "questions" },
      { key: "corrections", href: "/admin/ensino/correcoes", label: "Correções", iconKey: "corrections" },
      { key: "comments", href: "/admin/ensino/comentarios", label: "Comentários", iconKey: "comments" },
    ],
  },
  {
    id: "teachingLive",
    heading: "Ao Vivo",
    items: [
      { key: "live101", href: "/admin/ensino/aulas-101", label: "Aulas 101", iconKey: "day101" },
      {
        key: "liveClasses",
        href: "/admin/ensino/aulas-ao-vivo",
        label: "Aulas Ao Vivo",
        iconKey: "liveClasses",
      },
    ],
  },
  {
    id: "site",
    heading: "Site",
    items: [
      { key: "articles", href: "/admin/site/artigos", label: "Artigos", iconKey: "content" },
      { key: "pages", href: "/admin/site/paginas", label: "Páginas", iconKey: "pages" },
      { key: "media", href: "/admin/site/midia", label: "Mídia", iconKey: "media" },
      { key: "newsletter", href: "/admin/site/newsletter", label: "Newsletter", iconKey: "newsletter" },
      { key: "appearance", href: "/admin/site/aparencia", label: "Aparência", iconKey: "appearance" },
    ],
  },
  {
    id: "commercial",
    heading: "Comercial",
    items: [
      { key: "clients", href: "/admin/comercial/clientes", label: "Clientes", iconKey: "clients" },
      { key: "products", href: "/admin/comercial/produtos", label: "Produtos", iconKey: "products" },
      {
        key: "commercialRules",
        href: "/admin/comercial/condicoes",
        label: "Condições Comerciais",
        iconKey: "commercial",
      },
      { key: "orders", href: "/admin/comercial/pedidos", label: "Pedidos", iconKey: "orders" },
      {
        key: "subscriptions",
        href: "/admin/comercial/assinaturas",
        label: "Assinaturas",
        iconKey: "commercial",
      },
    ],
  },
  {
    id: "marketing",
    heading: "Marketing",
    items: [
      { key: "leads", href: "/admin/comercial/leads", label: "Leads", iconKey: "leads" },
      { key: "coupons", href: "/admin/comercial/cupons", label: "Cupons", iconKey: "commercial" },
      { key: "campaigns", href: "/admin/comercial/campanhas", label: "Campanhas", iconKey: "commercial" },
    ],
  },
  {
    id: "settings",
    heading: "Configurações",
    items: [
      { key: "adminUsers", href: "/admin/usuarios", label: "Usuários do admin", iconKey: "adminUsers" },
      { key: "integrations", href: "/admin/integracoes", label: "Integrações", iconKey: "integrations" },
      {
        key: "whatsappContact",
        href: "/admin/whatsapp-contato",
        label: "WhatsApp e Contato",
        iconKey: "messages",
      },
      {
        key: "activityLog",
        href: "/admin/registro-atividades",
        label: "Registro de Atividades",
        iconKey: "reports",
      },
      { key: "taxonomy", href: "/admin/configuracoes/taxonomia", label: "Taxonomia", iconKey: "taxonomy" },
      { key: "settingsGeneral", href: "/admin/gerais", label: "Gerais", iconKey: "settings" },
    ],
  },
];

const ALL_GROUP_IDS = GROUPS.map((g) => g.id);

const FRAME_PROPS: AdminStudioFrameProps = {
  locale: "pt",
  otherLocale: "it",
  currentSection: "materials",
  currentPath: "/admin/ensino/materiais",
  brandName: "Júlia Pontes",
  brandSubtitle: "Estúdio",
  roleBadge: "Admin",
  actorInitials: "JP",
  actorLabel: "Júlia Admin",
  actorEmail: "admin@exemplo.com",
  actorProfile: { name: "Júlia Admin", contactEmail: null, phone: null },
  logoutLabel: "Sair",
  navAriaLabel: "Navegação",
  navGroups: GROUPS,
  breadcrumbAriaLabel: "Trilha",
  breadcrumbItems: [{ label: "Painel", href: "/admin" }],
  title: "Material de Apoio",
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
 * Extrai o trecho de um elemento `<tag ...>...</tag>` do HTML de SSR.
 *
 * @param html Markup completo do `renderToStaticMarkup`.
 * @param tag Nome da tag (minúsculas) a recortar (ex.: `"aside"`).
 * @returns O trecho do elemento ou string vazia quando ausente.
 * @throws Nunca lança.
 * @example
 * sliceElement(html, "dialog");
 */
function sliceElement(html: string, tag: string): string {
  const start = html.indexOf(`<${tag}`);
  const end = html.indexOf(`</${tag}>`, start);
  return start === -1 || end === -1 ? "" : html.slice(start, end + tag.length + 3);
}

describe("Accordion da sidebar do Estúdio — spec 0017 (preferências v2)", () => {
  describe("FR-003: regra pura de abertura por rota ativa (isNavGroupExpanded)", () => {
    it("FR-003: sem preferência, só o grupo ativo nasce aberto e os outros 7 colapsados", () => {
      const isOpen = api("isNavGroupExpanded");
      const base = { activeGroupId: "overview", preferences: {} };
      expect(isOpen({ ...base, groupId: "overview" })).toBe(true);
      for (const id of ALL_GROUP_IDS.filter((g) => g !== "overview")) {
        expect(isOpen({ ...base, groupId: id }), id).toBe(false);
      }
    });

    it("FR-003: activeGroupId null (rota fora da árvore) — todos os grupos colapsados sem preferência", () => {
      const isOpen = api("isNavGroupExpanded");
      for (const id of ALL_GROUP_IDS) {
        expect(isOpen({ groupId: id, activeGroupId: null, preferences: {} }), id).toBe(false);
      }
    });

    it("FR-003: preferência explícita true abre grupo não-ativo; false mantém fechado", () => {
      const isOpen = api("isNavGroupExpanded");
      expect(
        isOpen({ groupId: "settings", activeGroupId: "overview", preferences: { settings: true } }),
      ).toBe(true);
      expect(
        isOpen({ groupId: "settings", activeGroupId: "overview", preferences: { settings: false } }),
      ).toBe(false);
      expect(isOpen({ groupId: "settings", activeGroupId: null, preferences: { settings: true } })).toBe(
        true,
      );
    });

    it("FR-003: grupo ativo abre sempre ao entrar na rota, mesmo com preferência false salva", () => {
      const isOpen = api("isNavGroupExpanded");
      expect(
        isOpen({
          groupId: "teachingContent",
          activeGroupId: "teachingContent",
          preferences: { teachingContent: false },
        }),
      ).toBe(true);
    });

    it("FR-003/FR-004: override de recolhimento fecha o grupo ativo enquanto a rota ativa não muda", () => {
      const isOpen = api("isNavGroupExpanded");
      const collapseOverride = { groupId: "teachingContent", activeGroupId: "teachingContent" };
      expect(
        isOpen({
          groupId: "teachingContent",
          activeGroupId: "teachingContent",
          preferences: { teachingContent: false },
          collapseOverride,
        }),
      ).toBe(false);
      // Override de outro grupo não afeta o grupo ativo.
      expect(
        isOpen({
          groupId: "overview",
          activeGroupId: "overview",
          preferences: {},
          collapseOverride: { groupId: "settings", activeGroupId: "overview" },
        }),
      ).toBe(true);
      // Override registrado para outra rota ativa não fecha o grupo ativo atual.
      expect(
        isOpen({
          groupId: "overview",
          activeGroupId: "overview",
          preferences: {},
          collapseOverride: { groupId: "overview", activeGroupId: "teachingContent" },
        }),
      ).toBe(true);
    });

    it("FR-004: trocar para a rota de outro grupo descarta o override — ao voltar, o grupo reabre", () => {
      const reconcile = api("reconcileActiveCollapseOverride");
      const isOpen = api("isNavGroupExpanded");
      const overrideAfterClick = {
        groupId: "teachingContent",
        activeGroupId: "teachingContent",
      } as const;

      // Navegar dentro do mesmo grupo ativo mantém o override (continua recolhido).
      expect(reconcile(overrideAfterClick, "teachingContent")).toEqual(overrideAfterClick);

      // Trocar para outro grupo ativo descarta o override; ao voltar, sem override, reabre.
      const afterLeaving = reconcile(overrideAfterClick, "overview");
      expect(afterLeaving).toBeNull();
      expect(
        isOpen({
          groupId: "teachingContent",
          activeGroupId: "teachingContent",
          preferences: { teachingContent: false },
          collapseOverride: afterLeaving,
        }),
      ).toBe(true);

      expect(reconcile(null, "overview")).toBeNull();
    });
  });

  describe("FR-003: rota ativa → grupo (activeNavGroupId com os 8 grupos do FR-001)", () => {
    const active = (section: string, path: string): string | null =>
      (
        accordionModule as unknown as {
          activeNavGroupId(
            groups: readonly AdminNavGroup[],
            currentSection: string,
            currentPath: string,
          ): string | null;
        }
      ).activeNavGroupId(GROUPS, section, path);

    it("FR-003: mapeia as rotas dos casos de borda da spec para o grupo correto", () => {
      expect(active("overview", "/admin")).toBe("overview");
      expect(active("materials", "/admin/ensino/materiais")).toBe("teachingContent");
      expect(active("assessments", "/admin/ensino/quizzes")).toBe("teachingAssessments");
      expect(active("live101", "/admin/ensino/aulas-101")).toBe("teachingLive");
      expect(active("articles", "/admin/site/artigos")).toBe("site");
      expect(active("leads", "/admin/comercial/leads")).toBe("marketing");
      expect(active("adminUsers", "/admin/usuarios")).toBe("settings");
    });

    it("FR-003: seção desconhecida cai no href da rota e rota fora da árvore devolve null", () => {
      expect(active("desconhecida", "/admin/ensino/quizzes")).toBe("teachingAssessments");
      expect(active("desconhecida", "/admin/ensino/cursos/01950300-abc")).toBe("teachingContent");
      expect(active("desconhecida", "/admin/rota-inexistente")).toBeNull();
      expect(active("overview", "/admin")).toBe("overview");
      // /admin não é prefixo universal das demais rotas
      expect(active("desconhecida", "/admin/mensagens")).toBe("overview");
    });
  });

  describe("FR-003: SSR reflete o default (server snapshot sem preferências)", () => {
    it("FR-003: /admin/ensino/materiais — só 'Conteúdo' aberto na sidebar e no drawer, os outros 7 com hidden", () => {
      const html = renderToStaticMarkup(createElement(AdminStudioFrame, FRAME_PROPS));
      const aside = sliceElement(html, "aside");
      const dialog = sliceElement(html, "dialog");

      for (const [region, ids, name] of [
        [aside, ALL_GROUP_IDS, "aside"],
        [dialog, ALL_GROUP_IDS.map((id) => `mobile-${id}`), "dialog"],
      ] as const) {
        expect(region, `${name} ausente no SSR`).not.toBe("");
        const buttons = [...region.matchAll(/<button\b[^>]*>/gu)].map((m) => m[0]);
        const groupButtons = buttons.filter((b) => b.includes("nav-group"));
        expect(groupButtons, `${name}: nº de botões de grupo`).toHaveLength(8);
        const expanded = groupButtons.filter((b) => b.includes('aria-expanded="true"'));
        expect(expanded, `${name}: só 1 grupo aberto no SSR`).toHaveLength(1);
        const idPrefix = name === "dialog" ? "nav-group-mobile-" : "nav-group-";
        expect(expanded[0]).toContain(`${idPrefix}teachingContent`);
        expect(expanded[0]).toContain(`aria-controls="${idPrefix}`);
        expect(groupButtons.filter((b) => b.includes('aria-expanded="false"'))).toHaveLength(7);
        for (const id of ids) {
          expect(region, `${name}: ul#nav-group-${id} ausente`).toContain(`id="nav-group-${id}"`);
        }
        // O grupo ativo não tem hidden; os outros 7 têm.
        expect(region).toMatch(
          new RegExp(`id="nav-group-${name === "dialog" ? "mobile-" : ""}teachingContent"[^>]*>`, "u"),
        );
        expect(region).not.toMatch(
          new RegExp(`id="nav-group-${name === "dialog" ? "mobile-" : ""}teachingContent"[^>]*\\shidden`, "u"),
        );
        for (const id of ALL_GROUP_IDS.filter((g) => g !== "teachingContent")) {
          expect(region).toMatch(
            new RegExp(`id="nav-group-${name === "dialog" ? "mobile-" : ""}${id}"[^>]*\\shidden`, "u"),
          );
        }
      }
    });

    it("FR-003: rota fora da árvore (activeGroupId null) — todos os 8 grupos colapsados no SSR", () => {
      const html = renderToStaticMarkup(
        createElement(AdminStudioFrame, {
          ...FRAME_PROPS,
          currentSection: "freeArea",
          currentPath: "/admin/rota-inexistente",
        }),
      );
      const aside = sliceElement(html, "aside");
      const groupButtons = [...aside.matchAll(/<button\b[^>]*>/gu)]
        .map((m) => m[0])
        .filter((b) => b.includes("nav-group"));
      expect(groupButtons).toHaveLength(8);
      expect(groupButtons.filter((b) => b.includes('aria-expanded="true"'))).toHaveLength(0);
      for (const id of ALL_GROUP_IDS) {
        expect(aside).toMatch(new RegExp(`id="nav-group-${id}"[^>]*\\shidden`, "u"));
      }
    });

    it("FR-003: o estado dos grupos vem de useSyncExternalStore com server snapshot (sem hydration mismatch)", () => {
      const frame = readFileSync(FRAME_PATH, "utf8");
      const calls = [...frame.matchAll(/useSyncExternalStore\(([\s\S]*?)\)\s*;/gu)].map((m) => m[1] ?? "");
      const threeArgCalls = calls.filter((args) => args.split(",").filter((a) => a.trim()).length === 3);
      expect(threeArgCalls.length, "useSyncExternalStore(subscribe, snapshot, serverSnapshot)").toBeGreaterThanOrEqual(2);
      // Server snapshot devolve o estado default (objeto vazio/sem preferências).
      expect(frame).toMatch(/function\s+\w*ServerSnapshot\w*\s*\(\s*\)[^{]*\{\s*return\s+(EMPTY\w+|\{\})\s*;?\s*\}/u);
    });
  });

  describe("FR-004: interação e persistência em jp_admin_nav_groups_v2", () => {
    it("FR-004: chaves de storage — v2 ativa e v1 legada", () => {
      expect(accordionModule.NAV_GROUPS_STORAGE_KEY).toBe("jp_admin_nav_groups_v2");
      expect(api("LEGACY_NAV_GROUPS_STORAGE_KEY")).toBe("jp_admin_nav_groups_v1");
    });

    it("FR-004: setNavGroupPreference grava true/false explícitos, preserva os demais e não muta a entrada", () => {
      const set = api("setNavGroupPreference");
      expect(set({}, "settings", true)).toEqual({ settings: true });
      expect(set({ site: true }, "settings", true)).toEqual({ site: true, settings: true });
      expect(set({ site: true, settings: true }, "settings", false)).toEqual({
        site: true,
        settings: false,
      });
      const original = { site: true };
      expect(set(original, "overview", false)).toEqual({ site: true, overview: false });
      expect(original).toEqual({ site: true });
    });

    it("FR-004: toggleNavGroup grava a preferência oposta ao estado efetivo atual", () => {
      const toggle = api("toggleNavGroup");
      // colapsado → clique abre
      expect(toggle({}, "settings", false)).toEqual({ settings: true });
      // aberto → clique fecha (false é persistido, não apagado)
      expect(toggle({ settings: true }, "settings", true)).toEqual({ settings: false });
      // preserva outros grupos e permite múltiplos abertos
      expect(toggle({ site: true }, "settings", false)).toEqual({ site: true, settings: true });
      expect(toggle({ site: true, settings: true }, "settings", true)).toEqual({
        site: true,
        settings: false,
      });
    });

    it("FR-004: múltiplos grupos abertos são permitidos (preferências true convivem com o grupo ativo)", () => {
      const isOpen = api("isNavGroupExpanded");
      const preferences = { overview: true, settings: true, site: true };
      expect(isOpen({ groupId: "overview", activeGroupId: "overview", preferences })).toBe(true);
      expect(isOpen({ groupId: "settings", activeGroupId: "overview", preferences })).toBe(true);
      expect(isOpen({ groupId: "site", activeGroupId: "overview", preferences })).toBe(true);
      expect(isOpen({ groupId: "marketing", activeGroupId: "overview", preferences })).toBe(false);
    });

    it("FR-004: sincroniza entre abas pelo evento storage da chave v2 (ignora a chave v1)", () => {
      const frame = readFileSync(FRAME_PATH, "utf8");
      expect(frame).toMatch(/addEventListener\(\s*["']storage["']/u);
      expect(frame).toMatch(/removeEventListener\(\s*["']storage["']/u);
      expect(frame).toMatch(/event\.key\s*(?:!==|===)\s*NAV_GROUPS_STORAGE_KEY|NAV_GROUPS_STORAGE_KEY\s*(?:!==|===)\s*event\.key/u);
      expect(frame, "o listener de storage não pode reagir à chave legada v1").not.toMatch(
        /event\.key[^\n]{0,120}LEGACY_NAV_GROUPS_STORAGE_KEY/u,
      );
    });
  });

  describe("FR-005: migração v1→v2 e robustez do parse", () => {
    it("FR-005: parseNavGroupPreferences lê o v2 mantendo true e false explícitos", () => {
      const parse = api("parseNavGroupPreferences");
      expect(parse('{"settings":true,"overview":false}', null)).toEqual({
        settings: true,
        overview: false,
      });
      expect(parse(null, null)).toEqual({});
    });

    it("FR-005: v2 ausente + v1 {'teachingContent':true,'site':false} migra só teachingContent:false", () => {
      const parse = api("parseNavGroupPreferences");
      expect(parse(null, '{"teachingContent":true,"site":false}')).toEqual({
        teachingContent: false,
      });
      expect(parse(null, '{"overview":true,"settings":true}')).toEqual({
        overview: false,
        settings: false,
      });
    });

    it("FR-005: se o v2 existe, ele manda — o v1 é ignorado mesmo quando o v2 é lixo", () => {
      const parse = api("parseNavGroupPreferences");
      expect(parse('{"site":true}', '{"settings":true}')).toEqual({ site: true });
      expect(parse("{oops", '{"settings":true}')).toEqual({});
      expect(parse("[]", '{"settings":true}')).toEqual({});
      expect(parse("null", '{"settings":true}')).toEqual({});
    });

    it("FR-005: lixo em v1 e em v2 degrada para o default sem lançar", () => {
      const parse = api("parseNavGroupPreferences");
      expect(parse("{oops", null)).toEqual({});
      expect(parse(JSON.stringify(["teachingContent"]), null)).toEqual({});
      expect(parse("null", null)).toEqual({});
      expect(parse("42", null)).toEqual({});
      expect(parse("{}", null)).toEqual({});
      expect(parse(null, "{oops")).toEqual({});
      expect(parse(null, JSON.stringify(["settings"]))).toEqual({});
      expect(parse(null, '{"site":"yes","overview":1,"settings":null,"teachingLive":true}')).toEqual({
        teachingLive: false,
      });
    });

    it("FR-005: em v2 só entradas booleanas valem; as inválidas são descartadas", () => {
      const parse = api("parseNavGroupPreferences");
      expect(
        parse('{"teachingContent":true,"site":"yes","overview":1,"settings":null,"marketing":false}', null),
      ).toEqual({ teachingContent: true, marketing: false });
      expect(parse('{"site":"yes","overview":1}', null)).toEqual({});
    });

    it("FR-005: readNavGroupPreferences lê v2 e migra v1 do storage; storage nulo ou que lança degrada para {}", () => {
      const read = api("readNavGroupPreferences");
      const storageOf = (entries: Record<string, string>) => ({
        getItem: (key: string): string | null => entries[key] ?? null,
      });
      expect(read(storageOf({ jp_admin_nav_groups_v2: '{"settings":true}' }))).toEqual({
        settings: true,
      });
      expect(read(storageOf({ jp_admin_nav_groups_v1: '{"teachingContent":true}' }))).toEqual({
        teachingContent: false,
      });
      expect(read(null)).toEqual({});
      expect(read(undefined)).toEqual({});
      expect(read({ getItem: () => { throw new Error("SecurityError: storage bloqueado"); } })).toEqual({});
    });

    it("FR-005: todo acesso a localStorage em src/components/admin fica dentro de função e de try/catch (nunca no SSR)", () => {
      const problems = adminSources().flatMap((source) => unguardedLocalStorageAccesses(source.text, source.rel));
      expect(problems).toEqual([]);
    });
  });
});

/** Arquivo-fonte do admin (caminho relativo ao repo + conteúdo). */
interface AdminSource {
  readonly rel: string;
  readonly text: string;
}

/**
 * Lista recursivamente os arquivos `.ts`/`.tsx` sob `src/components/admin`.
 *
 * @param dir Diretório a varrer (padrão: `src/components/admin`).
 * @param out Acumulador interno da recursão.
 * @returns Lista de `{ rel, text }` relativa à raiz do repo.
 * @throws Propaga erro de leitura do sistema de arquivos se o diretório não existir.
 * @example
 * adminSources().filter((s) => s.text.includes("role=\"tooltip\"")); // fontes com tooltip
 */
function adminSources(
  dir = join(REPO_ROOT, "src/components/admin"),
  out: AdminSource[] = [],
): AdminSource[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      adminSources(full, out);
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      out.push({
        rel: full.replaceAll("\\", "/").replace(`${REPO_ROOT.replaceAll("\\", "/")}/`, ""),
        text: readFileSync(full, "utf8"),
      });
    }
  }
  return out;
}

/**
 * Encontra acessos a `localStorage` (leitura/escrita) fora de `try/catch` ou em escopo de módulo
 * (SSR) via AST do TypeScript. A spec 0017 exige `try/catch` em todo acesso e nunca no SSR.
 *
 * @param source Conteúdo textual de um arquivo `.ts`/`.tsx`.
 * @param fileName Nome do arquivo usado no parse (diagnóstico).
 * @returns Descrições `arquivo:linha` dos acessos irregulares (vazio = conforme).
 * @throws Nunca lança para TypeScript/TSX sintaticamente válidos.
 * @example
 * unguardedLocalStorageAccesses(readFileSync(framePath, "utf8"), "AdminStudioFrame.tsx"); // => []
 */
function unguardedLocalStorageAccesses(source: string, fileName: string): string[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const problems: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAccessExpression(node)) {
      const owner = node.expression.getText(sf);
      if (owner === "localStorage" || owner === "window.localStorage") {
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
        if (!isInsideFunction(node)) {
          problems.push(`${fileName}:${line}: acesso a ${owner}.${node.name.text} em escopo de módulo (SSR)`);
        } else if (!isInsideTryBlock(node)) {
          problems.push(`${fileName}:${line}: acesso a ${owner}.${node.name.text} fora de try/catch`);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return problems;
}

/**
 * Indica se o nó está dentro de alguma função (declaração, expressão, arrow ou método).
 *
 * @param node Nó do AST do TypeScript (com `parent` ligado).
 * @returns `true` quando há um nó de função entre o nó e o `SourceFile`.
 * @throws Nunca lança.
 * @example
 * isInsideFunction(nodeDoGetItem); // true
 */
function isInsideFunction(node: ts.Node): boolean {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isFunctionLike(current)) return true;
  }
  return false;
}

/**
 * Indica se o nó está dentro do bloco `try` de um `TryStatement` (do mesmo escopo de função).
 *
 * @param node Nó do AST do TypeScript (com `parent` ligado).
 * @returns `true` quando o nó pertence ao `tryBlock` de algum `TryStatement`.
 * @throws Nunca lança.
 * @example
 * isInsideTryBlock(nodeDoSetItem); // true
 */
function isInsideTryBlock(node: ts.Node): boolean {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isFunctionLike(current)) return false;
    if (ts.isTryStatement(current) && current.tryBlock.getStart() <= node.getStart() && current.tryBlock.getEnd() >= node.getEnd()) {
      return true;
    }
  }
  return false;
}
