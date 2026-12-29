import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";

/**
 * Guarda da Fase 2 do Estúdio IA v2 (#107): Mensagens e Relatórios fora do Comercial —
 * o orquestrador antigo `AdminCommercialClient` e o que só ele consumia saíram do repo,
 * cada painel comercial é renderizado pela sua rota canônica e as chaves i18n órfãs das
 * abas extintas não voltam.
 */

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const SRC_DIR = join(REPO_ROOT, "src");

/**
 * Lista recursivamente arquivos `.ts`/`.tsx` de um diretório.
 *
 * @param dir Caminho absoluto do diretório a varrer.
 * @returns Caminhos absolutos encontrados.
 * @throws Propaga erro de leitura do sistema de arquivos se `dir` não existir.
 * @example
 * collectSourceFiles(join(REPO_ROOT, "src")).length; // => dezenas de arquivos
 */
function collectSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(full);
    return /\.(?:ts|tsx)$/u.test(entry.name) ? [full] : [];
  });
}

const sources = new Map(
  collectSourceFiles(SRC_DIR).map((abs) => [
    relative(REPO_ROOT, abs).replaceAll("\\", "/"),
    readFileSync(abs, "utf8"),
  ]),
);

/**
 * Lê um caminho pontilhado de um objeto de mensagens i18n.
 *
 * @param source Objeto de mensagens (`messages/pt.json` ou `messages/it.json`).
 * @param path Caminho pontilhado, ex.: `"adminStudio.tabContacts"`.
 * @returns Valor encontrado ou `undefined` quando a chave não existe.
 * @throws Nunca lança.
 * @example
 * readMessagePath(ptMessages, "adminStudio.tabOrders"); // => "Pedidos"
 */
function readMessagePath(source: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (current, segment) =>
        current && typeof current === "object"
          ? (current as Record<string, unknown>)[segment]
          : undefined,
      source,
    );
}

const DEAD_FILES = [
  "src/components/admin/AdminCommercialClient.tsx",
  "src/components/admin/commercial/CommercialStudentsPanel.tsx",
  "src/components/admin/commercial/useCommercialPagedLists.ts",
] as const;

describe("Estúdio IA v2, Fase 2 — limpeza do orquestrador comercial (#107)", () => {
  it("remove o código morto do orquestrador antigo (client, painel de alunos e hook paginado)", () => {
    const stillThere = DEAD_FILES.filter((file) => existsSync(join(REPO_ROOT, file)));
    expect(stillThere).toEqual([]);
  });

  it("nenhum arquivo em src/ referencia o orquestrador, o painel de alunos ou o hook removidos", () => {
    const offenders = [...sources.entries()]
      .filter(([, source]) =>
        /\bAdminCommercialClient\b|\buseCommercialPagedLists\b|\bCommercialStudentsPanel\b/u.test(source),
      )
      .map(([file]) => file);
    expect(offenders).toEqual([]);
  });

  it("cada painel comercial é renderizado pela sua rota canônica", () => {
    const expectedHosts: ReadonlyArray<readonly [string, string]> = [
      ["src/app/[locale]/admin/mensagens/page.tsx", "CommercialContactsClient"],
      ["src/app/[locale]/admin/relatorios/page.tsx", "CommercialReportsPanel"],
      ["src/app/[locale]/admin/comercial/condicoes/page.tsx", "CommercialRulesClient"],
      ["src/app/[locale]/admin/comercial/campanhas/page.tsx", "CommercialCampaignsClient"],
      ["src/app/[locale]/admin/comercial/cupons/page.tsx", "CommercialCouponsClient"],
      ["src/app/[locale]/admin/comercial/pedidos/page.tsx", "CommercialOrdersClient"],
      ["src/app/[locale]/admin/comercial/assinaturas/page.tsx", "CommercialSubscriptionsPanel"],
    ];
    for (const [page, component] of expectedHosts) {
      expect(sources.get(page), `${page} deve renderizar ${component}`).toContain(component);
    }
  });

  it("as páginas de Mensagens e Relatórios exigem as permissões corretas", () => {
    expect(sources.get("src/app/[locale]/admin/mensagens/page.tsx")).toContain(
      "billing:manage_finance_settings",
    );
    expect(sources.get("src/app/[locale]/admin/relatorios/page.tsx")).toContain(
      "reports:view_commercial",
    );
  });

  it("remove as chaves i18n órfãs das abas extintas em pt.json e it.json", () => {
    const orphanPaths = [
      "adminStudio.commercialTitle",
      "adminStudio.tabContacts",
      "adminStudio.tabStudents",
      "adminStudio.commercialRules.tabLabel",
      "adminStudio.campaigns.tabLabel",
      "adminStudio.confirmRevokeMessage",
      "adminStudio.emptyStudents",
      "adminStudio.extraCreditsLabel",
      "adminStudio.grantAccessCta",
      "adminStudio.manualEnrollTitle",
      "adminStudio.productSelectLabel",
      "adminStudio.revokeAccessCta",
      "adminStudio.searchStudentsPlaceholder",
      "adminStudio.studentSelectLabel",
      "adminStudio.toggleManualEnrollCta",
      "adminStudio.table.nameEmail",
      "adminStudio.table.profile",
      "adminStudio.table.credits",
      "adminStudio.table.activeAccesses",
    ];
    for (const [locale, messages] of [
      ["pt", ptMessages],
      ["it", itMessages],
    ] as const) {
      for (const path of orphanPaths) {
        expect(readMessagePath(messages, path), `${locale}: ${path} é órfã e deve sair`).toBeUndefined();
      }
    }
  });

  it("mantém as chaves i18n ainda usadas por outras telas do Estúdio", () => {
    const keptPaths = [
      "adminStudio.commercialSubtitle",
      "adminStudio.tabCoupons",
      "adminStudio.tabOrders",
      "adminStudio.navMessages",
      "adminStudio.navReports",
      "adminStudio.navSubscriptions",
    ];
    for (const [locale, messages] of [
      ["pt", ptMessages],
      ["it", itMessages],
    ] as const) {
      for (const path of keptPaths) {
        expect(readMessagePath(messages, path), `${locale}: ${path} continua em uso`).toBeTruthy();
      }
    }
  });
});
