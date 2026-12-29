import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";
import { AdminService } from "@/application/admin/admin.service";
import {
  CommercialRuleSelectField,
  resolveInitialCommercialRuleId,
  type CommercialRuleSelectOption,
} from "@/components/admin/ui/CommercialRuleSelectField";
import {
  editorialBlocksToRagMarkdown,
  editorialBlocksToTiptapDoc,
  tiptapDocToEditorialBlocks,
} from "@/domain/content/tiptap-converter";
import type { EditorialBlock } from "@/domain/content/types";
import type { AuthenticatedActor } from "@/domain/identity/types";
import {
  detectMediaFormatByMagicBytes,
  slugifyEditorialText,
  validateMediaUploadBytes,
  validateStockMediaUrl,
} from "@/domain/media/media-security";
import type { UpsertCommercialRuleInput } from "@/application/contracts/admin.contracts";
import type { AdminCommercialRuleRecord } from "@/domain/admin/types";
import type {
  AdminRepositoryPort,
  UpsertCommercialRuleRepoInput,
} from "@/domain/ports/admin.ports";
import { createAppError, err, ok } from "@/domain/shared/result";
import {
  deriveLegacyLanguageLevel,
  formatCourseCefrLevelsLabel,
  normalizeCefrLevels,
  restoreCouponCodeCandidate,
  restoreSlugCandidate,
  tombstoneCouponCode,
  tombstoneSlug,
} from "@/domain/shared/soft-delete";

vi.mock("@/i18n/navigation", async () => {
  const { createElement: h } = await import("react");
  return {
    Link: function MockNavigationLink({
      href,
      className,
      children,
    }: {
      readonly href: string;
      readonly className?: string;
      readonly children?: ReactNode;
    }) {
      return h("a", { href, className }, children);
    },
  };
});

describe("Domínio Admin Studio — Conversor Tiptap, Mídia Royalty-Free e Anti-SSRF (Fase 9)", () => {
  it("converte EditorialBlock <-> Tiptap preservando títulos, citações, tabelas de conjugação e mídia segura", () => {
    const source: readonly EditorialBlock[] = [
      { type: "heading", level: 2, text: "Presente de essere" },
      { type: "paragraph", text: "O verbo essere é essencial desde o nível A1." },
      {
        type: "comparisonTable",
        caption: "Conjugação · Essere",
        leftHeader: "Pronome",
        rightHeader: "Forma",
        rows: [
          { left: "io", right: "sono" },
          { left: "tu", right: "sei" },
        ],
      },
      {
        type: "callout",
        tone: "grammar",
        title: "Dica prática",
        text: "Use essere para estados e nacionalidade.",
      },
      {
        type: "media",
        kind: "IMAGE",
        src: "/api/media/01950000-0000-7000-8000-000000000001",
        alt: "Mesa de estudo com caderno",
      },
    ];

    const tiptapDoc = editorialBlocksToTiptapDoc(source);
    expect(tiptapDoc.type).toBe("doc");

    const roundTrip = tiptapDocToEditorialBlocks(tiptapDoc);
    expect(roundTrip.some((b) => b.type === "heading" && b.text === "Presente de essere")).toBe(true);
    expect(roundTrip.some((b) => b.type === "comparisonTable" && b.rows.length === 2)).toBe(true);
    expect(roundTrip.some((b) => b.type === "callout" && b.tone === "grammar")).toBe(true);
    expect(roundTrip.some((b) => b.type === "media" && b.src.startsWith("/api/media/"))).toBe(true);

    const markdown = editorialBlocksToRagMarkdown("Guia Essere", roundTrip);
    expect(markdown).toContain("## Guia Essere");
    expect(markdown).toContain("io | sono");
  });

  it("descarta marcadores de mídia externa (hotlink) no conversor Tiptap", () => {
    const blocks = tiptapDocToEditorialBlocks({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "[MIDIA:IMAGE:https://evil.example/tracker.jpg|alt]" }],
        },
      ],
    });
    expect(blocks.some((b) => b.type === "media")).toBe(false);
  });

  it("valida whitelist oficial de bancos royalty-free e bloqueia HTTP/hosts arbitrários", () => {
    expect(validateStockMediaUrl("https://images.unsplash.com/photo-123").ok).toBe(true);
    expect(validateStockMediaUrl("https://videos.pexels.com/video-123.mp4").ok).toBe(true);
    expect(validateStockMediaUrl("https://cdn.pixabay.com/photo/abc.jpg").ok).toBe(true);

    expect(validateStockMediaUrl("http://images.unsplash.com/photo-123").ok).toBe(false);
    expect(validateStockMediaUrl("https://169.254.169.254/latest/meta-data").ok).toBe(false);
    expect(validateStockMediaUrl("https://evil.example/img.png").ok).toBe(false);
  });

  it("valida magic bytes de imagens/MP4 e rejeita arquivos forjados ou vazios", () => {
    const jpegHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(detectMediaFormatByMagicBytes(jpegHeader)?.mimeType).toBe("image/jpeg");

    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(detectMediaFormatByMagicBytes(pngHeader)?.mimeType).toBe("image/png");

    const fakeScript = new TextEncoder().encode("<script>alert(1)</script>");
    expect(validateMediaUploadBytes(fakeScript).ok).toBe(false);
    expect(validateMediaUploadBytes(new Uint8Array(0)).ok).toBe(false);

    expect(slugifyEditorialText("Consoantes Duplas em Italiano (A1–A2)!")).toBe(
      "consoantes-duplas-em-italiano-a1-a2",
    );
  });

  it("permite pausar, reativar, arquivar e excluir curso (bloqueando exclusão com histórico)", async () => {
    const now = new Date("2026-12-26T20:00:00.000Z");
    const adminActor: AuthenticatedActor = {
      sessionId: "01950000-0000-7000-8000-000000000010",
      twoFactorEnabled: true,
      twoFactorVerifiedAt: now,
      user: {
        id: "01950000-0000-7000-8000-000000000011",
        name: "Júlia Pontes",
        email: "julia@juliapontes.test",
        passwordHash: "hash",
        emailVerifiedAt: now,
        role: "ADMIN",
        preferredLocale: "pt",
        phone: null,
        birthDate: null,
        guardianName: null,
        guardianEmail: null,
        guardianConsentAt: null,
        acceptedTermsAt: now,
        marketingConsentAt: null,
        anonymizedAt: null,
        createdAt: now,
        updatedAt: now,
      },
    };
    const editorActor: AuthenticatedActor = {
      ...adminActor,
      user: { ...adminActor.user, role: "EDITOR" },
    };

    const updateProductStatus = vi.fn().mockResolvedValue(true);
    const deleteProductAndCourse = vi
      .fn()
      .mockResolvedValueOnce(
        err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.courseHasRecordsArchiveInstead")),
      )
      .mockResolvedValueOnce(ok(true));
    const appendAuditLog = vi.fn().mockResolvedValue(undefined);

    const repo = {
      updateProductStatus,
      deleteProductAndCourse,
      appendAuditLog,
    } as unknown as AdminRepositoryPort;

    const service = new AdminService({
      repo,
      storage: {} as never,
      optimizer: {} as never,
      stockMedia: {} as never,
      cipher: {} as never,
      clock: { now: () => now },
      envMediaKeys: {},
      resendConfigured: false,
    });

    const productId = "01950300-0000-7000-8000-000000000055";

    const forbidden = await service.updateProductStatus(editorActor, productId, "DRAFT");
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) expect(forbidden.error.code).toBe("FORBIDDEN");

    const paused = await service.updateProductStatus(adminActor, productId, "DRAFT");
    expect(paused.ok).toBe(true);
    expect(updateProductStatus).toHaveBeenCalledWith(productId, "DRAFT", now);

    const archived = await service.updateProductStatus(adminActor, productId, "ARCHIVED");
    expect(archived.ok).toBe(true);
    expect(updateProductStatus).toHaveBeenCalledWith(productId, "ARCHIVED", now);

    const reactivated = await service.updateProductStatus(adminActor, productId, "PUBLISHED");
    expect(reactivated.ok).toBe(true);
    expect(updateProductStatus).toHaveBeenCalledWith(productId, "PUBLISHED", now);

    const conflictDelete = await service.deleteProductAndCourse(adminActor, productId);
    expect(conflictDelete.ok).toBe(false);
    if (!conflictDelete.ok) {
      expect(conflictDelete.error.httpStatus).toBe(409);
      expect(conflictDelete.error.messageKey).toBe(
        "adminStudio.errors.courseHasRecordsArchiveInstead",
      );
    }

    const cleanDelete = await service.deleteProductAndCourse(adminActor, productId);
    expect(cleanDelete.ok).toBe(true);
    expect(appendAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "PRODUCT_DELETED", resourceId: productId }),
    );
  });

  it("formata níveis CEFR multiselect, tombstona slugs/cupons em soft delete e protege regra padrão", async () => {
    expect(normalizeCefrLevels(["B1", "A1", "B1"])).toEqual(["A1", "B1"]);
    expect(formatCourseCefrLevelsLabel(["A1", "A2", "B1"], "Todos os níveis")).toBe("A1–B1");
    expect(formatCourseCefrLevelsLabel(["A1", "C1"], "Todos os níveis")).toBe("A1, C1");
    expect(formatCourseCefrLevelsLabel([], "Todos os níveis")).toBe("Todos os níveis");
    expect(deriveLegacyLanguageLevel(["B2"])).toBe("B2");
    expect(deriveLegacyLanguageLevel(["A1", "A2"])).toBe("ALL");

    const id = "01950300-0000-7000-8000-abcdef123456";
    const tombSlug = tombstoneSlug("italiano-a1", id);
    expect(tombSlug).toContain("--del-");
    expect(restoreSlugCandidate(tombSlug, id, false)).toBe("italiano-a1");
    expect(restoreSlugCandidate(tombSlug, id, true)).toContain("italiano-a1-restaurado-");

    const tombCode = tombstoneCouponCode("ITALIA10", id);
    expect(tombCode).toContain("__DEL_");
    expect(restoreCouponCodeCandidate(tombCode, id, false)).toBe("ITALIA10");
    expect(restoreCouponCodeCandidate(tombCode, id, true)).toMatch(/^ITALIA10_[A-Z0-9]+$/u);

    const now = new Date("2026-12-26T20:00:00.000Z");
    const adminActor: AuthenticatedActor = {
      sessionId: "01950000-0000-7000-8000-000000000010",
      twoFactorEnabled: true,
      twoFactorVerifiedAt: now,
      user: {
        id: "01950000-0000-7000-8000-000000000011",
        name: "Júlia Pontes",
        email: "julia@juliapontes.test",
        passwordHash: "hash",
        emailVerifiedAt: now,
        role: "ADMIN",
        preferredLocale: "pt",
        phone: null,
        birthDate: null,
        guardianName: null,
        guardianEmail: null,
        guardianConsentAt: null,
        acceptedTermsAt: now,
        marketingConsentAt: null,
        anonymizedAt: null,
        createdAt: now,
        updatedAt: now,
      },
    };

    const defaultRuleId = "01950600-0000-7000-8000-000000000001";
    const extraRuleId = "01950600-0000-7000-8000-000000000002";
    const listCommercialRules = vi.fn().mockResolvedValue([
      {
        id: defaultRuleId,
        name: "Padrão",
        description: null,
        acceptedPaymentMethods: ["PIX", "CREDIT_CARD"],
        maxInstallments: 6,
        minInstallmentCents: 3_000,
        pixDiscountPct: 5,
        isDefault: true,
        isActive: true,
        linkedProductCount: 3,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        deletedAt: null,
      },
      {
        id: extraRuleId,
        name: "À vista",
        description: null,
        acceptedPaymentMethods: ["PIX"],
        maxInstallments: 1,
        minInstallmentCents: 1_000,
        pixDiscountPct: 10,
        isDefault: false,
        isActive: true,
        linkedProductCount: 0,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        deletedAt: null,
      },
    ]);
    const deleteCommercialRule = vi.fn().mockResolvedValue(true);
    const appendAuditLog = vi.fn().mockResolvedValue(undefined);

    const service = new AdminService({
      repo: { listCommercialRules, deleteCommercialRule, appendAuditLog } as unknown as AdminRepositoryPort,
      storage: {} as never,
      optimizer: {} as never,
      stockMedia: {} as never,
      cipher: {} as never,
      clock: { now: () => now },
      envMediaKeys: {},
      resendConfigured: false,
    });

    const blocked = await service.deleteCommercialRule(adminActor, defaultRuleId);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.httpStatus).toBe(409);
      expect(blocked.error.messageKey).toBe("adminStudio.errors.cannotDeleteDefaultRule");
    }

    const allowed = await service.deleteCommercialRule(adminActor, extraRuleId);
    expect(allowed.ok).toBe(true);
    expect(deleteCommercialRule).toHaveBeenCalledWith(extraRuleId, now);
  });
});

describe("Homologação item 2 — Condição comercial sem 'Herdar padrão' e padrão pré-selecionada", () => {
  const defaultRule: CommercialRuleSelectOption = {
    id: "01950600-0000-7000-8000-000000000001",
    name: "Condição Padrão da Escola",
    isDefault: true,
  };
  const extraRule: CommercialRuleSelectOption = {
    id: "01950600-0000-7000-8000-000000000002",
    name: "À vista",
    isDefault: false,
  };

  function renderRuleField(
    rules: readonly CommercialRuleSelectOption[],
    value: string,
  ): string {
    return renderToStaticMarkup(
      createElement(CommercialRuleSelectField, {
        selectId: "prod-commercial-rule",
        label: "Condição comercial",
        rules,
        value,
        onValueChange: () => undefined,
        defaultBadgeLabel: "Padrão da escola",
        emptyHint: "Nenhuma condição comercial cadastrada",
        manageRulesLabel: "Gerenciar condições",
      }),
    );
  }

  it("pré-seleciona a condição padrão ao criar/editar sem oferecer a opção 'Herdar…'", () => {
    expect(resolveInitialCommercialRuleId([extraRule, defaultRule])).toBe(defaultRule.id);
    expect(resolveInitialCommercialRuleId([defaultRule, extraRule])).toBe(defaultRule.id);
    expect(resolveInitialCommercialRuleId([defaultRule, extraRule], extraRule.id)).toBe(
      extraRule.id,
    );
    expect(resolveInitialCommercialRuleId([defaultRule, extraRule], "regra-removida")).toBe(
      defaultRule.id,
    );
    expect(resolveInitialCommercialRuleId([])).toBe("");

    const markup = renderRuleField([defaultRule, extraRule], defaultRule.id);
    expect(markup).not.toContain('value=""');
    expect(markup).not.toMatch(/Herdar/iu);
    expect(markup).toContain(
      `<option value="${defaultRule.id}" selected="">Condição Padrão da Escola (Padrão da escola)</option>`,
    );
    expect(markup).toContain(`<option value="${extraRule.id}">À vista</option>`);
    expect(markup).not.toMatch(/<select[^>]*\sdisabled=""/u);
    expect(markup).not.toContain("/admin/comercial");
  });

  it("desabilita o campo e exibe aviso com link para /admin/comercial/condicoes quando não há regra", () => {
    const markup = renderRuleField([], "");
    expect(markup).toMatch(/<select[^>]*\sdisabled=""/u);
    expect(markup).toContain('href="/admin/comercial/condicoes"');
    expect(markup).toContain("Nenhuma condição comercial cadastrada.");
    expect(markup).toContain("Gerenciar condições");
    expect(markup).not.toContain("<option");
    expect(markup).not.toMatch(/Herdar/iu);
  });
});

describe("Homologação item 11 — Condição Padrão da Escola não pode ser removida nem desativada", () => {
  const now = new Date("2026-12-26T23:00:00.000Z");
  const adminActor: AuthenticatedActor = {
    sessionId: "01950000-0000-7000-8000-000000000010",
    twoFactorEnabled: true,
    twoFactorVerifiedAt: now,
    user: {
      id: "01950000-0000-7000-8000-000000000011",
      name: "Júlia Pontes",
      email: "julia@juliapontes.test",
      passwordHash: "hash",
      emailVerifiedAt: now,
      role: "ADMIN",
      preferredLocale: "pt",
      phone: null,
      birthDate: null,
      guardianName: null,
      guardianEmail: null,
      guardianConsentAt: null,
      acceptedTermsAt: now,
      marketingConsentAt: null,
      anonymizedAt: null,
      createdAt: now,
      updatedAt: now,
    },
  };
  const defaultRuleId = "01950600-0000-7000-8000-000000000001";
  const extraRuleId = "01950600-0000-7000-8000-000000000002";

  const defaultRule: AdminCommercialRuleRecord = {
    id: defaultRuleId,
    name: "Condição Padrão da Escola",
    description: null,
    acceptedPaymentMethods: ["PIX", "CREDIT_CARD"],
    maxInstallments: 6,
    minInstallmentCents: 3_000,
    pixDiscountPct: 5,
    isDefault: true,
    isActive: true,
    linkedProductsCount: 3,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    deletedAt: null,
  };
  const extraRule: AdminCommercialRuleRecord = {
    ...defaultRule,
    id: extraRuleId,
    name: "À vista",
    acceptedPaymentMethods: ["PIX"],
    maxInstallments: 1,
    minInstallmentCents: 1_000,
    pixDiscountPct: 10,
    isDefault: false,
    linkedProductsCount: 0,
  };
  const defaultRuleInput: UpsertCommercialRuleInput = {
    id: defaultRuleId,
    name: "Condição Padrão da Escola",
    description: null,
    acceptedPaymentMethods: ["PIX", "CREDIT_CARD"],
    maxInstallments: 6,
    minInstallmentCents: 3_000,
    pixDiscountPct: 5,
    isDefault: true,
    isActive: true,
  };

  function createService() {
    const listCommercialRules = vi.fn().mockResolvedValue([defaultRule, extraRule]);
    const upsertCommercialRule = vi.fn(async (input: UpsertCommercialRuleRepoInput) =>
      ok<AdminCommercialRuleRecord>({
        id: input.id,
        name: input.name,
        description: input.description,
        acceptedPaymentMethods: [...input.acceptedPaymentMethods],
        maxInstallments: input.maxInstallments,
        minInstallmentCents: input.minInstallmentCents,
        pixDiscountPct: input.pixDiscountPct,
        isDefault: input.isDefault,
        isActive: input.isActive,
        linkedProductsCount: 0,
        createdAt: input.now.toISOString(),
        updatedAt: input.now.toISOString(),
        deletedAt: null,
      }),
    );
    const appendAuditLog = vi.fn().mockResolvedValue(undefined);
    const service = new AdminService({
      repo: {
        listCommercialRules,
        upsertCommercialRule,
        appendAuditLog,
      } as unknown as AdminRepositoryPort,
      storage: {} as never,
      optimizer: {} as never,
      stockMedia: {} as never,
      cipher: {} as never,
      clock: { now: () => now },
      envMediaKeys: {},
      resendConfigured: false,
    });
    return { service, listCommercialRules, upsertCommercialRule, appendAuditLog };
  }

  it("recusa desmarcar a condição padrão (isDefault: false) sem chamar o repositório", async () => {
    const { service, upsertCommercialRule, appendAuditLog } = createService();

    const blocked = await service.upsertCommercialRule(adminActor, {
      ...defaultRuleInput,
      isDefault: false,
    });

    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe("VALIDATION_ERROR");
      expect(blocked.error.httpStatus).toBe(409);
      expect(blocked.error.messageKey).toBe("adminStudio.errors.cannotUnsetDefaultRule");
    }
    expect(upsertCommercialRule).not.toHaveBeenCalled();
    expect(appendAuditLog).not.toHaveBeenCalled();
  });

  it("recusa desativar a condição padrão (isActive: false) sem chamar o repositório", async () => {
    const { service, upsertCommercialRule } = createService();

    const blocked = await service.upsertCommercialRule(adminActor, {
      ...defaultRuleInput,
      isActive: false,
    });

    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe("VALIDATION_ERROR");
      expect(blocked.error.httpStatus).toBe(409);
      expect(blocked.error.messageKey).toBe("adminStudio.errors.cannotUnsetDefaultRule");
    }
    expect(upsertCommercialRule).not.toHaveBeenCalled();
  });

  it("permite manter a condição padrão e promover outra condição a padrão (troca)", async () => {
    const { service, upsertCommercialRule } = createService();

    const kept = await service.upsertCommercialRule(adminActor, {
      ...defaultRuleInput,
      name: "Condição Padrão da Escola (revisada)",
    });
    expect(kept.ok).toBe(true);
    expect(upsertCommercialRule).toHaveBeenCalledTimes(1);

    const swapped = await service.upsertCommercialRule(adminActor, {
      ...defaultRuleInput,
      id: extraRuleId,
      name: "À vista",
      acceptedPaymentMethods: ["PIX"],
      maxInstallments: 1,
      minInstallmentCents: 1_000,
      pixDiscountPct: 10,
      isDefault: true,
    });
    expect(swapped.ok).toBe(true);
    expect(upsertCommercialRule).toHaveBeenCalledTimes(2);
    expect(upsertCommercialRule).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ id: extraRuleId, isDefault: true, isActive: true }),
    );
  });

  it("permite criar uma nova condição não padrão sem consultar regras existentes", async () => {
    const { service, listCommercialRules, upsertCommercialRule } = createService();

    const created = await service.upsertCommercialRule(adminActor, {
      ...defaultRuleInput,
      id: undefined,
      name: "Nova condição",
      isDefault: false,
    });

    expect(created.ok).toBe(true);
    expect(listCommercialRules).not.toHaveBeenCalled();
    expect(upsertCommercialRule).toHaveBeenCalledTimes(1);
  });

  it("define em PT e IT a mensagem de bloqueio e o texto de apoio da condição padrão", () => {
    expect(ptMessages.adminStudio.errors.cannotUnsetDefaultRule.length).toBeGreaterThan(0);
    expect(itMessages.adminStudio.errors.cannotUnsetDefaultRule.length).toBeGreaterThan(0);
    expect(ptMessages.adminStudio.commercialRules.isDefaultLockedHint.length).toBeGreaterThan(0);
    expect(itMessages.adminStudio.commercialRules.isDefaultLockedHint.length).toBeGreaterThan(0);
  });
});

/** Diretório raiz dos componentes do Estúdio Administrativo, resolvido a partir deste teste. */
const ADMIN_COMPONENTS_DIR = resolve(import.meta.dirname, "../../src/components/admin");

/**
 * Lista recursivamente os arquivos `.tsx` de um diretório de componentes.
 *
 * @param dir Caminho absoluto do diretório a varrer.
 * @returns Caminhos absolutos dos arquivos `.tsx` encontrados.
 * @throws Propaga erro de leitura do sistema de arquivos se o diretório não existir.
 *
 * @example
 * listAdminComponentFiles(ADMIN_COMPONENTS_DIR); // => [".../AdminStudioShell.tsx", ...]
 */
function listAdminComponentFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) return listAdminComponentFiles(fullPath);
    return entry.name.endsWith(".tsx") ? [fullPath] : [];
  });
}

/**
 * Achata a árvore de mensagens do next-intl em um conjunto de chaves pontuadas.
 *
 * @param tree Objeto JSON de mensagens (`messages/pt.json` ou `messages/it.json`).
 * @param prefix Prefixo acumulado da recursão (uso interno).
 * @returns Conjunto de chaves completas, ex.: `adminStudio.exercises.addOptionCta`.
 * @throws Nunca lança para JSON válido já importado.
 *
 * @example
 * flattenMessageKeys({ adminStudio: { saveCta: "Salvar" } }).has("adminStudio.saveCta");
 * // => true
 */
function flattenMessageKeys(
  tree: Readonly<Record<string, unknown>>,
  prefix = "",
): Set<string> {
  const keys = new Set<string>();
  for (const [key, value] of Object.entries(tree)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      for (const nested of flattenMessageKeys(value as Readonly<Record<string, unknown>>, fullKey)) {
        keys.add(nested);
      }
    } else {
      keys.add(fullKey);
    }
  }
  return keys;
}

/**
 * Extrai as chaves i18n estáticas usadas por um componente via `useTranslations(...)`.
 * Chamadas dinâmicas (template literal com `${...}` ou argumento não literal) são ignoradas.
 *
 * @param source Conteúdo textual do arquivo `.tsx`.
 * @returns Chaves completas (`namespace.chave`) com o nome da variável tradutora.
 * @throws Nunca lança; apenas expressões estáticas são consideradas.
 *
 * @example
 * collectAdminTranslationKeys('const t = useTranslations("adminStudio"); t("saveCta")');
 * // => [{ key: "adminStudio.saveCta", translator: "t" }]
 */
function collectAdminTranslationKeys(
  source: string,
): Array<{ readonly key: string; readonly translator: string }> {
  const bindings = source.matchAll(
    /(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*useTranslations\(\s*(?:["'`]([^"'`]*)["'`])?\s*\)/gu,
  );
  const used: Array<{ readonly key: string; readonly translator: string }> = [];
  for (const [, translator, namespace = ""] of bindings) {
    if (!translator) continue;
    const escaped = translator.replace(/\$/gu, "\\$");
    const callPattern = new RegExp(
      "(?<![.\\w$])" + escaped + "\\(\\s*([\"'`])([^\"'`]*)\\1",
      "gu",
    );
    for (const call of source.matchAll(callPattern)) {
      const rawKey = call[2];
      if (!rawKey || rawKey.includes("${")) continue;
      used.push({ key: namespace ? `${namespace}.${rawKey}` : rawKey, translator });
    }
  }
  return used;
}

describe("Guarda de regressão i18n — componentes do Estúdio Administrativo (homologação Fase 9)", () => {
  it("toda chave usada em src/components/admin/**/*.tsx existe em messages/pt.json e messages/it.json", () => {
    const ptKeys = flattenMessageKeys(ptMessages as unknown as Record<string, unknown>);
    const itKeys = flattenMessageKeys(itMessages as unknown as Record<string, unknown>);
    const files = listAdminComponentFiles(ADMIN_COMPONENTS_DIR);
    expect(files.length).toBeGreaterThan(10);

    const usedKeys = new Set<string>();
    const missing: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const { key, translator } of collectAdminTranslationKeys(source)) {
        usedKeys.add(key);
        const absentIn = [
          ptKeys.has(key) ? null : "pt",
          itKeys.has(key) ? null : "it",
        ].filter((locale): locale is "pt" | "it" => locale !== null);
        if (absentIn.length > 0) {
          missing.push(
            `${relative(ADMIN_COMPONENTS_DIR, file)} [${translator}] → ${key} (ausente em: ${absentIn.join(", ")})`,
          );
        }
      }
    }

    // Garante que a varredura reconheceu o volume real de chaves (não é um regex quebrado).
    expect(usedKeys.size).toBeGreaterThan(400);
    expect(missing).toEqual([]);
  });
});
