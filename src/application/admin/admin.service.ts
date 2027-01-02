import type {
  CreateAdminUserDto,
  CreateClientInput,
  CreateCouponInput,
  CreateModuleInput,
  ImportStockMediaInput,
  ManualEnrollmentInput,
  ModerateCommentInput,
  StockMediaSearchQuery,
  UpdateSiteSettingsInput,
  UpsertBlogPostInput,
  UpsertCohortInput,
  UpsertCommercialRuleInput,
  UpsertFreeResourceInput,
  UpsertLessonInput,
  UpsertLibraryLessonInput,
  UpdateAdminUserDto,
  UpdateSiteTextsInput,
  UpsertInstitutionalPageInput,
  UpsertNavigationItemInput,
  UpsertOfferCampaignInput,
  UpsertProductInput,
} from "@/application/contracts/admin.contracts";
import type { RequestContext } from "@/application/identity/identity.service";
import { maskApiKey } from "@/domain/ai-tutor/types";
import { isValidCpfOrCnpj, stripDocumentDigits } from "@/domain/billing/cpf-cnpj";
import { isConfigOnlySellableType, isPendingSellableType } from "@/domain/catalog/sellable";
import type {
  AdminAuditLogRecord,
  AdminAuditLogsQuery,
  AdminBlogPostRecord,
  AdminClientDetailRecord,
  AdminClientRecord,
  AdminClientsQuery,
  AdminCohortSummary,
  AdminCommentModerationItem,
  AdminCommercialRuleRecord,
  AdminContactMessageRecord,
  AdminContactMessagesQuery,
  AdminCouponRecord,
  AdminDashboardSnapshot,
  AdminFreeResourceRecord,
  AdminInstitutionalPageRecord,
  AdminInstitutionalPagesQuery,
  AdminLibraryLessonRecord,
  AdminLibraryLessonsQuery,
  AdminNavigationItemRecord,
  AdminOfferCampaignRecord,
  AdminOrderSummary,
  AdminOrdersQuery,
  AdminPagedResult,
  AdminPaginationQuery,
  AdminProductCourseSummary,
  AdminSellableOptions,
  AdminSiteSettingsView,
  AdminSiteTextChange,
  AdminSiteTextsQuery,
  AdminSiteTextsSaveResult,
  AdminSiteTextsView,
  AdminStudentRecord,
  AdminStudentsQuery,
  AdminSubmissionQueueItem,
  AdminSubscriptionRecord,
  AdminSubscriptionsQuery,
  AdminTeamMemberRecord,
  AdminTeamQuery,
  MediaAssetRecord,
  MediaProviderKeyStatus,
  StockMediaProvider,
  StockMediaSearchResult,
} from "@/domain/admin/types";
import {
  GENERAL_SETTINGS_KEY,
  parseStoredGeneralSettings,
  type GeneralSettings,
} from "@/domain/admin/general-settings";
import {
  computeEditorialMetrics,
  richTextDocToRagMarkdown,
  type RichTextDoc,
} from "@/domain/content/rich-doc";
import { collectSiteTextLeaves } from "@/domain/content/site-texts";
import { parseStoredUiTheme } from "@/domain/content/theme";
import { editorialBlocksToRagMarkdown } from "@/domain/content/tiptap-converter";
import type { ContentStatus, UiThemeConfig } from "@/domain/content/types";
import { findContrastViolations } from "@/domain/design/theme-contrast";
import { assertPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor, SupportedLocale, UserRole } from "@/domain/identity/types";
import {
  slugifyEditorialText,
  validateMediaUploadBytes,
} from "@/domain/media/media-security";
import { sanitizeSvg } from "@/domain/media/svg-sanitizer";
import type {
  AdminRepositoryPort,
  ImageOptimizerPort,
  StockMediaProviderPort,
} from "@/domain/ports/admin.ports";
import type { ObjectStoragePort } from "@/domain/ports/content.ports";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { EmailProviderPort, SecretCipherPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { deriveLegacyLanguageLevel, normalizeCefrLevels } from "@/domain/shared/soft-delete";
import { generateUuidV7, isValidUuid } from "@/domain/shared/uuid";
import itMessages from "../../../messages/it.json";
import ptMessages from "../../../messages/pt.json";

export interface AdminServiceDeps {
  readonly repo: AdminRepositoryPort;
  readonly storage: ObjectStoragePort & {
    deleteObject?(key: string): Promise<Result<void, AppError>>;
  };
  readonly optimizer: ImageOptimizerPort;
  readonly stockMedia: StockMediaProviderPort;
  readonly cipher: SecretCipherPort;
  readonly clock: ClockPort;
  readonly envMediaKeys: Readonly<Partial<Record<StockMediaProvider, string | undefined>>>;
  readonly resendConfigured: boolean;
  readonly emailProvider?: EmailProviderPort;
  readonly appUrl?: string;
}

const STOCK_PROVIDER_NAMES: Readonly<Record<StockMediaProvider, string>> = {
  UNSPLASH: "Unsplash",
  PEXELS: "Pexels",
  PIXABAY: "Pixabay",
};

/** Folhas editáveis de `messages/*.json` (defaults versionados — base do `site_texts`). */
const DEFAULT_SITE_TEXT_LEAVES = collectSiteTextLeaves(
  ptMessages as Readonly<Record<string, unknown>>,
  itMessages as Readonly<Record<string, unknown>>,
);
const DEFAULT_SITE_TEXT_KEYS: ReadonlySet<string> = new Set(
  DEFAULT_SITE_TEXT_LEAVES.map((leaf) => leaf.key),
);
const SITE_TEXT_NAMESPACES: readonly string[] = Object.freeze(
  [...new Set(DEFAULT_SITE_TEXT_LEAVES.map((leaf) => leaf.namespace))].sort((a, b) =>
    a.localeCompare(b),
  ),
);

/** Teto de 1 MB para os assets de marca (logo/favicon — ADR-0011 §4). */
const BRAND_ASSET_MAX_BYTES = 1024 * 1024;
/** Formatos aceitos como logo/favicon: PNG, WEBP e SVG (já sanitizado no upload). */
const BRAND_ASSET_MIME_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/webp",
  "image/svg+xml",
]);

/**
 * Casos de uso do Estúdio Administrativo (Fase 9 — Issues #10 e #26).
 * - Toda ação executa `assertPermission(actor, ...)` na camada de aplicação (defesa em profundidade);
 * - `EDITOR` acessa Blog, Área Gratuita, Biblioteca de Mídia e Moderação de Comentários;
 * - Somente `ADMIN` com 2FA verificado acessa Cursos/Produtos, Comercial, Cupons, Matrículas Manuais,
 *   Configurações, Segredos de Mídia e Registro de Auditoria.
 */
export class AdminService {
  constructor(private readonly deps: AdminServiceDeps) {}

  private async logAudit(
    actor: AuthenticatedActor,
    action: string,
    resourceType: string,
    resourceId: string | null,
    metadataSafe: Readonly<Record<string, unknown>>,
    reqCtx?: RequestContext,
  ): Promise<void> {
    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(this.deps.clock.now().getTime()),
      actorUserId: actor.user.id,
      action,
      resourceType,
      resourceId,
      metadataSafe,
      ipHash: reqCtx ? this.deps.cipher.hmacHex(reqCtx.clientIp) : null,
    });
  }

  private async resolveStockMediaApiKeys(): Promise<{
    readonly effectiveKeys: Partial<Record<StockMediaProvider, string>>;
    readonly statuses: readonly MediaProviderKeyStatus[];
  }> {
    const storedRows = await this.deps.repo.listMediaIntegrationSecrets();
    const map = new Map(storedRows.map((r) => [r.provider, r]));
    const effectiveKeys: Partial<Record<StockMediaProvider, string>> = {};
    const statuses: MediaProviderKeyStatus[] = [];

    for (const provider of ["UNSPLASH", "PEXELS", "PIXABAY"] as const) {
      const stored = map.get(provider);
      if (stored?.apiKeyEncrypted) {
        const decrypted = this.deps.cipher.decrypt(stored.apiKeyEncrypted);
        if (decrypted.ok && decrypted.data.trim()) {
          effectiveKeys[provider] = decrypted.data.trim();
          statuses.push({
            provider,
            displayName: STOCK_PROVIDER_NAMES[provider],
            configured: true,
            source: "DATABASE",
            keyHint: stored.keyHint ?? maskApiKey(decrypted.data),
          });
          continue;
        }
      }

      const envVal = this.deps.envMediaKeys[provider]?.trim();
      if (envVal) {
        effectiveKeys[provider] = envVal;
        statuses.push({
          provider,
          displayName: STOCK_PROVIDER_NAMES[provider],
          configured: true,
          source: "ENV",
          keyHint: maskApiKey(envVal),
        });
        continue;
      }

      statuses.push({
        provider,
        displayName: STOCK_PROVIDER_NAMES[provider],
        configured: false,
        source: "NONE",
        keyHint: null,
      });
    }

    return { effectiveKeys, statuses };
  }

  // ==========================================================================
  // Dashboard & Auditoria
  // ==========================================================================

  async getDashboard(
    actor: AuthenticatedActor | null,
  ): Promise<Result<AdminDashboardSnapshot, AppError>> {
    const auth = assertPermission(actor, "admin:access_studio");
    if (!auth.ok) return auth;
    const includeFinance = auth.data.user.role === "ADMIN";
    const snapshot = await this.deps.repo.getDashboardSnapshot(
      this.deps.clock.now(),
      includeFinance,
    );
    return ok(snapshot);
  }

  /**
   * Lista a trilha de auditoria paginada no servidor (busca em ação, recurso ou e-mail do ator).
   *
   * @param actor Ator autenticado; exige `audit:read_logs` (ADMIN com 2FA).
   * @param query Busca textual + paginação (`page`/`pageSize`).
   * @returns Página de logs com `total` para a paginação da API.
   * @throws Nunca lança — erros de RBAC/2FA retornam `err` (`FORBIDDEN`/`TWO_FACTOR_REQUIRED`).
   * @example
   * const res = await adminService.listAuditLogs(admin2fa, { search: "COUPON", page: 1, pageSize: 15 });
   * if (res.ok) logger.info("audit.list", { total: res.data.total, items: res.data.items.length });
   */
  async listAuditLogs(
    actor: AuthenticatedActor | null,
    query: AdminAuditLogsQuery = {},
  ): Promise<Result<AdminPagedResult<AdminAuditLogRecord>, AppError>> {
    const auth = assertPermission(actor, "audit:read_logs");
    if (!auth.ok) return auth;
    const page = await this.deps.repo.listAuditLogs(query);
    return ok(page);
  }

  // ==========================================================================
  // Blog Bilíngue + Toggle Tutor IA
  // ==========================================================================

  async listBlogPosts(
    actor: AuthenticatedActor | null,
    includeDeleted = false,
  ): Promise<Result<readonly AdminBlogPostRecord[], AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listBlogPosts(includeDeleted));
  }

  async upsertBlogPost(
    actor: AuthenticatedActor | null,
    input: UpsertBlogPostInput,
    reqCtx?: RequestContext,
  ): Promise<Result<AdminBlogPostRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const id = input.id ?? generateUuidV7(now.getTime());
    const primaryTr = input.pt ?? input.it!;
    const primaryRich = primaryTr.richContent as RichTextDoc | null | undefined;
    const ragMarkdown = primaryRich
      ? richTextDocToRagMarkdown(primaryTr.title, primaryRich)
      : editorialBlocksToRagMarkdown(primaryTr.title, primaryTr.content);
    const readingMinutes = primaryRich
      ? computeEditorialMetrics(primaryRich).readingMinutes
      : input.readingMinutes;

    const saved = await this.deps.repo.upsertBlogPost({
      id,
      discipline: input.discipline,
      disciplineId: input.disciplineId ?? null,
      status: input.status,
      isFreeArea: input.isFreeArea,
      freeAccessGate: input.freeAccessGate,
      categoryIds: input.categoryIds,
      tagIds: input.tagIds,
      coverImagePath: input.coverImagePath || null,
      readingMinutes,
      authorUserId: auth.data.user.id,
      indexInTutor: input.indexInTutor,
      ragTitle: primaryTr.title,
      ragMarkdown,
      ragLocale: input.pt ? "pt" : "it",
      pt: input.pt
        ? {
            slug: input.pt.slug,
            title: input.pt.title,
            excerpt: input.pt.excerpt,
            content: input.pt.content,
            richContent: (input.pt.richContent as Readonly<Record<string, unknown>> | null) ?? null,
            seoTitle: input.pt.seoTitle || null,
            seoDescription: input.pt.seoDescription || null,
          }
        : undefined,
      it: input.it
        ? {
            slug: input.it.slug,
            title: input.it.title,
            excerpt: input.it.excerpt,
            content: input.it.content,
            richContent: (input.it.richContent as Readonly<Record<string, unknown>> | null) ?? null,
            seoTitle: input.it.seoTitle || null,
            seoDescription: input.it.seoDescription || null,
          }
        : undefined,
      now,
    });
    if (!saved.ok) return saved;

    await this.logAudit(
      auth.data,
      input.id ? "BLOG_POST_UPDATED" : "BLOG_POST_CREATED",
      "blog_post",
      saved.data.id,
      {
        status: saved.data.status,
        discipline: saved.data.discipline,
        indexInTutor: saved.data.indexInTutor,
      },
      reqCtx,
    );

    return saved;
  }

  async deleteBlogPost(
    actor: AuthenticatedActor | null,
    postId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const deleted = await this.deps.repo.deleteBlogPost(postId, this.deps.clock.now());
    if (!deleted) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(auth.data, "BLOG_POST_DELETED", "blog_post", postId, {}, reqCtx);
    return ok(undefined);
  }

  async restoreBlogPost(
    actor: AuthenticatedActor | null,
    postId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    const restored = await this.deps.repo.restoreBlogPost(postId, this.deps.clock.now());
    if (!restored) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(auth.data, "BLOG_POST_RESTORED", "blog_post", postId, {}, reqCtx);
    return ok(undefined);
  }

  /**
   * Publica (`PUBLISHED`) ou despublica (`DRAFT`) um artigo ativo em lote, mantendo o
   * documento do Tutor IA coerente e auditando `BLOG_POST_UPDATED` com o status aplicado.
   *
   * @param actor Ator autenticado; exige `content:manage_blog`.
   * @param postId Id do artigo (UUID); id inválido/inexistente ou na Lixeira retorna 404 `NOT_FOUND`.
   * @param status Status editorial alvo (`PUBLISHED` ou `DRAFT`).
   * @param reqCtx Contexto da requisição para auditoria.
   * @returns `ok(undefined)` quando o status foi aplicado (idempotente no mesmo status).
   * @throws Nunca lança — erros retornam `err`.
   * @example
   * const res = await adminService.setBlogPostStatus(editor, postId, "PUBLISHED", ctx);
   */
  async setBlogPostStatus(
    actor: AuthenticatedActor | null,
    postId: string,
    status: "PUBLISHED" | "DRAFT",
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_blog");
    if (!auth.ok) return auth;
    if (!isValidUuid(postId)) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    const updated = await this.deps.repo.updateBlogPostStatus(postId, status, this.deps.clock.now());
    if (!updated) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(auth.data, "BLOG_POST_UPDATED", "blog_post", postId, { status }, reqCtx);
    return ok(undefined);
  }

  // ==========================================================================
  // Páginas institucionais (ADR-0011 — item 2 do PO)
  // ==========================================================================

  /**
   * Lista páginas institucionais paginadas no servidor (busca por slug/título/resumo).
   *
   * @param actor Ator autenticado; exige `content:manage_pages` (ADMIN com 2FA ou EDITOR).
   * @param query Busca textual (`search`), paginação (`page`/`pageSize`) e `includeDeleted` (Lixeira).
   * @returns Página de registros com `total` para a paginação da API.
   * @throws Nunca lança — erros de RBAC/2FA retornam `err` (`FORBIDDEN`/`TWO_FACTOR_REQUIRED`).
   * @example
   * const res = await adminService.listInstitutionalPages(editor, { search: "imprensa", page: 1, pageSize: 10 });
   * if (res.ok) logger.info("pages.list", { total: res.data.total });
   */
  async listInstitutionalPages(
    actor: AuthenticatedActor | null,
    query: AdminInstitutionalPagesQuery = {},
  ): Promise<Result<AdminPagedResult<AdminInstitutionalPageRecord>, AppError>> {
    const auth = assertPermission(actor, "content:manage_pages");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listInstitutionalPages(query));
  }

  /**
   * Cria ou atualiza uma página institucional: slug único compartilhado entre PT e IT,
   * status editorial e traduções normalizadas (títulos/resumos aparados, SEO vazio → `null`).
   *
   * @param actor Ator autenticado; exige `content:manage_pages` (ADMIN com 2FA ou EDITOR).
   * @param input Contrato `upsertInstitutionalPageContractSchema` (ao menos PT ou IT).
   * @param reqCtx Contexto da requisição para auditoria (IP hash).
   * @returns Registro salvo com traduções; conflito de slug retorna `err` 409.
   * @throws Nunca lança — erros de RBAC/validação/repositório retornam `err`.
   * @example
   * const res = await adminService.upsertInstitutionalPage(editor, { slug: "imprensa", status: "PUBLISHED", pt }, ctx);
   */
  async upsertInstitutionalPage(
    actor: AuthenticatedActor | null,
    input: UpsertInstitutionalPageInput,
    reqCtx?: RequestContext,
  ): Promise<Result<AdminInstitutionalPageRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_pages");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const id = input.id ?? generateUuidV7(now.getTime());
    const toRepoTranslation = (
      tr: NonNullable<UpsertInstitutionalPageInput["pt"]>,
    ): {
      readonly title: string;
      readonly summary: string;
      readonly richContent: Readonly<Record<string, unknown>> | null;
      readonly seoTitle: string | null;
      readonly seoDescription: string | null;
    } => ({
      title: tr.title.trim(),
      summary: tr.summary.trim(),
      richContent: (tr.richContent as Readonly<Record<string, unknown>> | null | undefined) ?? null,
      seoTitle: tr.seoTitle?.trim() || null,
      seoDescription: tr.seoDescription?.trim() || null,
    });

    const saved = await this.deps.repo.upsertInstitutionalPage({
      id,
      slug: input.slug,
      status: input.status,
      pt: input.pt ? toRepoTranslation(input.pt) : undefined,
      it: input.it ? toRepoTranslation(input.it) : undefined,
      now,
    });
    if (!saved.ok) return saved;

    await this.logAudit(
      auth.data,
      input.id ? "INSTITUTIONAL_PAGE_UPDATED" : "INSTITUTIONAL_PAGE_CREATED",
      "institutional_page",
      saved.data.id,
      { status: saved.data.status, slug: saved.data.slug },
      reqCtx,
    );

    return saved;
  }

  /**
   * Exclui logicamente (soft delete) uma página institucional, liberando o slug para reuso
   * e registrando auditoria `INSTITUTIONAL_PAGE_DELETED`.
   *
   * @param actor Ator autenticado; exige `content:manage_pages`.
   * @param pageId Id da página (UUID); id inválido ou inexistente retorna 404 `NOT_FOUND`.
   * @param reqCtx Contexto da requisição para auditoria.
   * @returns `ok(undefined)` quando a página foi excluída.
   * @throws Nunca lança — erros retornam `err`.
   * @example
   * const res = await adminService.deleteInstitutionalPage(editor, pageId, ctx);
   */
  async deleteInstitutionalPage(
    actor: AuthenticatedActor | null,
    pageId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_pages");
    if (!auth.ok) return auth;
    if (!isValidUuid(pageId)) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    const deleted = await this.deps.repo.deleteInstitutionalPage(pageId, this.deps.clock.now());
    if (!deleted) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(
      auth.data,
      "INSTITUTIONAL_PAGE_DELETED",
      "institutional_page",
      pageId,
      {},
      reqCtx,
    );
    return ok(undefined);
  }

  /**
   * Restaura uma página institucional da Lixeira (limpa `deleted_at` e devolve o slug original
   * ou variante segura), registrando auditoria `INSTITUTIONAL_PAGE_RESTORED`.
   *
   * @param actor Ator autenticado; exige `content:manage_pages`.
   * @param pageId Id da página (UUID); id inválido ou inexistente retorna 404 `NOT_FOUND`.
   * @param reqCtx Contexto da requisição para auditoria.
   * @returns `ok(undefined)` quando a página foi restaurada.
   * @throws Nunca lança — erros retornam `err`.
   * @example
   * const res = await adminService.restoreInstitutionalPage(editor, pageId, ctx);
   */
  async restoreInstitutionalPage(
    actor: AuthenticatedActor | null,
    pageId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_pages");
    if (!auth.ok) return auth;
    if (!isValidUuid(pageId)) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    const restored = await this.deps.repo.restoreInstitutionalPage(pageId, this.deps.clock.now());
    if (!restored) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(
      auth.data,
      "INSTITUTIONAL_PAGE_RESTORED",
      "institutional_page",
      pageId,
      {},
      reqCtx,
    );
    return ok(undefined);
  }

  /**
   * Publica (`PUBLISHED`) ou despublica (`DRAFT`) uma página institucional ativa em lote,
   * auditando `INSTITUTIONAL_PAGE_UPDATED` com o status aplicado.
   *
   * @param actor Ator autenticado; exige `content:manage_pages`.
   * @param pageId Id da página (UUID); id inválido/inexistente ou na Lixeira retorna 404 `NOT_FOUND`.
   * @param status Status editorial alvo (`PUBLISHED` ou `DRAFT`).
   * @param reqCtx Contexto da requisição para auditoria.
   * @returns `ok(undefined)` quando o status foi aplicado (idempotente no mesmo status).
   * @throws Nunca lança — erros retornam `err`.
   * @example
   * const res = await adminService.setInstitutionalPageStatus(editor, pageId, "PUBLISHED", ctx);
   */
  async setInstitutionalPageStatus(
    actor: AuthenticatedActor | null,
    pageId: string,
    status: "PUBLISHED" | "DRAFT",
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_pages");
    if (!auth.ok) return auth;
    if (!isValidUuid(pageId)) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    const updated = await this.deps.repo.updateInstitutionalPageStatus(
      pageId,
      status,
      this.deps.clock.now(),
    );
    if (!updated) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(
      auth.data,
      "INSTITUTIONAL_PAGE_UPDATED",
      "institutional_page",
      pageId,
      { status },
      reqCtx,
    );
    return ok(undefined);
  }

  // ==========================================================================
  // Textos da UI e menus (ADR-0011 — item 3 do PO)
  // ==========================================================================

  /**
   * Lista as folhas de texto da UI (defaults PT/IT de `messages/*.json` + overrides do
   * banco) com filtro opcional por namespace e busca textual (chave, PT ou IT).
   *
   * @param actor Ator autenticado; exige `content:manage_site_ui` (ADMIN com 2FA).
   * @param query Filtros `namespace` e `search` (ambos opcionais).
   * @returns `{ items, namespaces }` — `namespaces` sempre traz todos os 30 namespaces.
   * @throws Nunca lança — erros de RBAC/2FA retornam `err` (`FORBIDDEN`/`TWO_FACTOR_REQUIRED`).
   * @example
   * const res = await adminService.listSiteTexts(admin2fa, { namespace: "nav", search: "blog" });
   */
  async listSiteTexts(
    actor: AuthenticatedActor | null,
    query: AdminSiteTextsQuery = {},
  ): Promise<Result<AdminSiteTextsView, AppError>> {
    const auth = assertPermission(actor, "content:manage_site_ui");
    if (!auth.ok) return auth;

    const overrides = await this.deps.repo.listSiteTextOverrides();
    const overrideMap = new Map<string, string>();
    for (const override of overrides) {
      overrideMap.set(`${override.locale}:${override.key}`, override.value);
    }

    const namespace = query.namespace?.trim();
    const search = query.search?.trim().toLowerCase();
    const items = DEFAULT_SITE_TEXT_LEAVES.filter((leaf) => {
      if (namespace && leaf.namespace !== namespace) return false;
      if (!search) return true;
      return (
        leaf.key.toLowerCase().includes(search) ||
        leaf.pt.toLowerCase().includes(search) ||
        leaf.it.toLowerCase().includes(search)
      );
    }).map((leaf) => ({
      key: leaf.key,
      namespace: leaf.namespace,
      defaultPt: leaf.pt,
      defaultIt: leaf.it,
      overridePt: overrideMap.get(`pt:${leaf.key}`) ?? null,
      overrideIt: overrideMap.get(`it:${leaf.key}`) ?? null,
    }));

    return ok({ items, namespaces: SITE_TEXT_NAMESPACES });
  }

  /**
   * Salva overrides de textos da UI em lote (transação única): valor preenchido faz upsert;
   * `null`/branco remove o override (volta ao default). Chave fora de `messages/*.json` → 400.
   *
   * @param actor Ator autenticado; exige `content:manage_site_ui` (ADMIN com 2FA).
   * @param input Contrato `updateSiteTextsContractSchema` (1..200 alterações).
   * @param reqCtx Contexto da requisição para auditoria (IP hash).
   * @returns `{ updated, removed }` com a contagem real de overrides gravados/removidos.
   * @throws Nunca lança — erros de RBAC/validação retornam `err`.
   * @example
   * const res = await adminService.saveSiteTexts(admin2fa, {
   *   updates: [{ key: "nav.catalog", locale: "pt", value: "Cursos e Materiais" }],
   * }, ctx);
   */
  async saveSiteTexts(
    actor: AuthenticatedActor | null,
    input: UpdateSiteTextsInput,
    reqCtx?: RequestContext,
  ): Promise<Result<AdminSiteTextsSaveResult, AppError>> {
    const auth = assertPermission(actor, "content:manage_site_ui");
    if (!auth.ok) return auth;

    const changes: AdminSiteTextChange[] = [];
    for (const update of input.updates) {
      const key = update.key.trim();
      if (!DEFAULT_SITE_TEXT_KEYS.has(key)) {
        return err(
          createAppError("VALIDATION_ERROR", 400, "adminStudio.texts.errors.unknownKey"),
        );
      }
      const trimmed = update.value?.trim() ?? "";
      changes.push({
        key,
        locale: update.locale,
        value: trimmed.length > 0 ? trimmed : null,
      });
    }

    const result = await this.deps.repo.applySiteTextChanges(
      changes,
      auth.data.user.id,
      this.deps.clock.now(),
    );
    await this.logAudit(
      auth.data,
      "SITE_TEXTS_UPDATED",
      "site_texts",
      null,
      { updated: result.updated, removed: result.removed },
      reqCtx,
    );
    return ok(result);
  }

  /**
   * Lista os itens de menu do cabeçalho/rodapé (visíveis e ocultos) para o Estúdio.
   *
   * @param actor Ator autenticado; exige `content:manage_site_ui` (ADMIN com 2FA).
   * @returns Itens ordenados por posição.
   * @throws Nunca lança — erros de RBAC/2FA retornam `err`.
   * @example
   * const res = await adminService.listNavigationItems(admin2fa);
   */
  async listNavigationItems(
    actor: AuthenticatedActor | null,
  ): Promise<Result<readonly AdminNavigationItemRecord[], AppError>> {
    const auth = assertPermission(actor, "content:manage_site_ui");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listNavigationItems());
  }

  /**
   * Cria (sem `id`) ou atualiza (com `id`) um item de menu do cabeçalho/rodapé e registra
   * auditoria `NAVIGATION_ITEM_CREATED`/`NAVIGATION_ITEM_UPDATED`.
   *
   * @param actor Ator autenticado; exige `content:manage_site_ui` (ADMIN com 2FA).
   * @param input Contrato `upsertNavigationItemContractSchema` (flags `showInHeader`/`showInFooter`).
   * @param reqCtx Contexto da requisição para auditoria (IP hash).
   * @returns Item persistido.
   * @throws Nunca lança — erros de RBAC retornam `err`.
   * @example
   * const res = await adminService.upsertNavigationItem(admin2fa, {
   *   showInHeader: true, showInFooter: false, href: "/cursos", labelPt: "Cursos",
   *   labelIt: "Corsi", position: 2,
   * }, ctx);
   */
  async upsertNavigationItem(
    actor: AuthenticatedActor | null,
    input: UpsertNavigationItemInput,
    reqCtx?: RequestContext,
  ): Promise<Result<AdminNavigationItemRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_site_ui");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const id = input.id ?? generateUuidV7(now.getTime());
    const saved = await this.deps.repo.upsertNavigationItem({
      id,
      href: input.href.trim(),
      labelPt: input.labelPt.trim(),
      labelIt: input.labelIt.trim(),
      position: input.position,
      isVisible: input.isVisible,
      showInHeader: input.showInHeader,
      showInFooter: input.showInFooter,
      now,
    });
    await this.logAudit(
      auth.data,
      input.id ? "NAVIGATION_ITEM_UPDATED" : "NAVIGATION_ITEM_CREATED",
      "navigation_item",
      saved.id,
      {
        showInHeader: saved.showInHeader,
        showInFooter: saved.showInFooter,
        href: saved.href,
        position: saved.position,
        isVisible: saved.isVisible,
      },
      reqCtx,
    );
    return ok(saved);
  }

  /**
   * Exclui um item de menu (remoção física; o menu público deixa de exibi-lo na hora) e
   * registra auditoria `NAVIGATION_ITEM_DELETED`.
   *
   * @param actor Ator autenticado; exige `content:manage_site_ui` (ADMIN com 2FA).
   * @param itemId Id do item (UUID); inválido ou inexistente → 404 `NOT_FOUND`.
   * @param reqCtx Contexto da requisição para auditoria (IP hash).
   * @returns `ok(undefined)` quando o item foi removido.
   * @throws Nunca lança — erros retornam `err`.
   * @example
   * const res = await adminService.deleteNavigationItem(admin2fa, itemId, ctx);
   */
  async deleteNavigationItem(
    actor: AuthenticatedActor | null,
    itemId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_site_ui");
    if (!auth.ok) return auth;
    if (!isValidUuid(itemId)) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    const deleted = await this.deps.repo.deleteNavigationItem(itemId);
    if (!deleted) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(auth.data, "NAVIGATION_ITEM_DELETED", "navigation_item", itemId, {}, reqCtx);
    return ok(undefined);
  }

  // ==========================================================================
  // Aparência configurável (tema + marca — ADR-0011 §4, item 4 do PO)
  // ==========================================================================

  /**
   * Carrega o tema configurável para o Estúdio (`/admin/aparencia`), sempre completo:
   * lê `site_settings` key `ui_theme` e mescla/valida sobre `DEFAULT_UI_THEME`.
   *
   * @param actor Ator autenticado; exige `content:manage_site_ui` (ADMIN com 2FA).
   * @returns Tema válido (`UiThemeConfig`) com hex em minúsculas.
   * @throws Nunca lança — erros de RBAC/2FA retornam `err` (`FORBIDDEN`/`TWO_FACTOR_REQUIRED`).
   * @example
   * const res = await adminService.getUiThemeSettings(admin2fa);
   * if (res.ok) res.data.public.light.brandPrimary; // "#8e3524"
   */
  async getUiThemeSettings(
    actor: AuthenticatedActor | null,
  ): Promise<Result<UiThemeConfig, AppError>> {
    const auth = assertPermission(actor, "content:manage_site_ui");
    if (!auth.ok) return auth;
    return ok(parseStoredUiTheme(await this.deps.repo.getUiThemeValue()));
  }

  /**
   * Valida e grava o tema configurável: recusa com `422 VALIDATION_ERROR` listando os
   * pares de contraste AA violados (`details.violations`) e com `400` assets de marca
   * inexistentes/excluídos/fora de PNG·WEBP·SVG/acima de 1 MB. Grava `ui_theme` e audita
   * `UI_THEME_UPDATED` (metadata segura, sem o tema inteiro).
   *
   * @param actor Ator autenticado; exige `content:manage_site_ui` (ADMIN com 2FA).
   * @param input Tema completo já validado por `uiThemeSchema`.
   * @param reqCtx Contexto da requisição para auditoria (IP hash).
   * @returns O tema normalizado (hex minúsculo, alts com trim) que foi persistido.
   * @throws Nunca lança — RBAC, contraste e assets retornam `err` explícito.
   * @example
   * const res = await adminService.saveUiThemeSettings(admin2fa, { ...DEFAULT_UI_THEME }, ctx);
   * if (!res.ok) res.error.details?.violations; // [{ theme: "light", pair: "primary×canvas", ratio: 1.1, min: 4.5 }]
   */
  async saveUiThemeSettings(
    actor: AuthenticatedActor | null,
    input: UiThemeConfig,
    reqCtx?: RequestContext,
  ): Promise<Result<UiThemeConfig, AppError>> {
    const auth = assertPermission(actor, "content:manage_site_ui");
    if (!auth.ok) return auth;

    const violations = findContrastViolations(input);
    if (violations.length > 0) {
      return err(
        createAppError("VALIDATION_ERROR", 422, "adminStudio.appearance.errors.contrast", {
          violations,
        }),
      );
    }

    const brandError = await this.validateBrandAssets(input.brand);
    if (brandError) return err(brandError);

    const theme: UiThemeConfig = {
      ...input,
      brand: {
        ...input.brand,
        logoAltPt: input.brand.logoAltPt.trim(),
        logoAltIt: input.brand.logoAltIt.trim(),
      },
    };
    await this.deps.repo.saveUiThemeValue(theme, auth.data.user.id, this.deps.clock.now());
    await this.logAudit(
      auth.data,
      "UI_THEME_UPDATED",
      "site_settings",
      null,
      {
        fonts: theme.fonts,
        hasLogoLight: theme.brand.logoLightAssetId !== null,
        hasLogoDark: theme.brand.logoDarkAssetId !== null,
        hasFavicon: theme.brand.faviconAssetId !== null,
      },
      reqCtx,
    );
    return ok(theme);
  }

  /**
   * Confere as referências de marca do tema: cada assetId precisa existir, não estar
   * excluído, ser PNG/WEBP/SVG e ter até 1 MB (regra do PO para logo/favicon).
   *
   * @param brand Campo `brand` do tema.
   * @returns `AppError` (400 `VALIDATION_ERROR`) na primeira divergência ou `null` se tudo ok.
   * @throws Propaga erro de banco do repositório.
   * @example
   * await adminService.saveUiThemeSettings(admin2fa, { ...theme, brand: { ...theme.brand, faviconAssetId: uuid } });
   */
  private async validateBrandAssets(brand: UiThemeConfig["brand"]): Promise<AppError | null> {
    const assetIds = [
      ...new Set(
        [brand.logoLightAssetId, brand.logoDarkAssetId, brand.faviconAssetId].filter(
          (id): id is string => id !== null,
        ),
      ),
    ];
    for (const assetId of assetIds) {
      const asset = await this.deps.repo.findMediaAssetById(assetId);
      if (!asset || asset.deletedAt !== null) {
        return createAppError(
          "VALIDATION_ERROR",
          400,
          "adminStudio.appearance.errors.assetNotFound",
        );
      }
      if (!BRAND_ASSET_MIME_TYPES.has(asset.mimeType)) {
        return createAppError(
          "VALIDATION_ERROR",
          400,
          "adminStudio.appearance.errors.assetUnsupported",
        );
      }
      if (asset.fileSizeBytes > BRAND_ASSET_MAX_BYTES) {
        return createAppError(
          "VALIDATION_ERROR",
          400,
          "adminStudio.appearance.errors.assetTooLarge",
        );
      }
    }
    return null;
  }

  // ==========================================================================
  // Área Gratuita
  // ==========================================================================

  async listFreeResources(
    actor: AuthenticatedActor | null,
    includeDeleted = false,
  ): Promise<Result<readonly AdminFreeResourceRecord[], AppError>> {
    const auth = assertPermission(actor, "content:manage_free_area");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listFreeResources(includeDeleted));
  }

  async upsertFreeResource(
    actor: AuthenticatedActor | null,
    input: UpsertFreeResourceInput,
    reqCtx?: RequestContext,
  ): Promise<Result<AdminFreeResourceRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_free_area");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const id = input.id ?? generateUuidV7(now.getTime());
    const saved = await this.deps.repo.upsertFreeResource({
      id,
      discipline: input.discipline,
      levelLabel: input.levelLabel,
      resourceType: input.resourceType,
      accessGate: input.accessGate,
      status: input.status,
      coverImagePath: input.coverImagePath || null,
      videoProvider: input.videoProvider ?? null,
      videoExternalId: input.videoExternalId || null,
      durationLabel: input.durationLabel || null,
      r2ObjectKey: null,
      downloadFileName: null,
      pt: input.pt,
      it: input.it,
      now,
    });
    if (!saved.ok) return saved;

    await this.logAudit(
      auth.data,
      input.id ? "FREE_RESOURCE_UPDATED" : "FREE_RESOURCE_CREATED",
      "free_resource",
      saved.data.id,
      { accessGate: saved.data.accessGate, status: saved.data.status },
      reqCtx,
    );

    return saved;
  }

  async deleteFreeResource(
    actor: AuthenticatedActor | null,
    resourceId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_free_area");
    if (!auth.ok) return auth;
    const deleted = await this.deps.repo.deleteFreeResource(resourceId, this.deps.clock.now());
    if (!deleted) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(
      auth.data,
      "FREE_RESOURCE_DELETED",
      "free_resource",
      resourceId,
      {},
      reqCtx,
    );
    return ok(undefined);
  }

  async restoreFreeResource(
    actor: AuthenticatedActor | null,
    resourceId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_free_area");
    if (!auth.ok) return auth;
    const restored = await this.deps.repo.restoreFreeResource(resourceId, this.deps.clock.now());
    if (!restored) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(
      auth.data,
      "FREE_RESOURCE_RESTORED",
      "free_resource",
      resourceId,
      {},
      reqCtx,
    );
    return ok(undefined);
  }

  // ==========================================================================
  // Biblioteca de Mídia & Bancos Royalty-Free (ADR-0008)
  // ==========================================================================

  async listMediaAssets(
    actor: AuthenticatedActor | null,
    includeDeleted = false,
  ): Promise<Result<readonly MediaAssetRecord[], AppError>> {
    const auth = assertPermission(actor, "content:manage_media");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listMediaAssets(80, includeDeleted));
  }

  private async readMediaAssetBytes(
    asset: MediaAssetRecord,
  ): Promise<
    Result<{ readonly bytes: Uint8Array; readonly mimeType: string; readonly fileName: string }, AppError>
  > {
    const readRes = await this.deps.storage.readObjectBytes({
      objectKey: asset.r2ObjectKey,
      fallbackTitle: asset.altPt,
    });
    if (!readRes.ok) return readRes;

    return ok({
      bytes: readRes.data,
      mimeType: asset.mimeType,
      fileName: asset.fileName,
    });
  }

  /**
   * Lê os bytes de um asset para a mídia pública (`GET /api/media/[assetId]`).
   * Só entrega asset ativo (`deletedAt` nulo) E referenciado por conteúdo publicado
   * (capa/corpo de blog publicado, material de apoio publicado, capa de produto ou
   * mídia de questão ligada a avaliação publicada). Rascunhos e assets órfãos respondem 404.
   *
   * @param assetId UUID do asset.
   * @returns Bytes, MIME e nome do arquivo; `NOT_FOUND` para asset inexistente, soft-deleted ou sem referência publicada.
   * @throws Nada — falha de storage é propagada como `AppError`.
   * @example
   * const res = await adminService.getPublicMediaAssetBytes(assetId);
   */
  async getPublicMediaAssetBytes(
    assetId: string,
  ): Promise<
    Result<{ readonly bytes: Uint8Array; readonly mimeType: string; readonly fileName: string }, AppError>
  > {
    if (!isValidUuid(assetId)) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    const asset = await this.deps.repo.findMediaAssetById(assetId);
    if (!asset || asset.deletedAt !== null) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    const referenced = await this.deps.repo.isMediaAssetReferencedByPublishedContent(assetId);
    if (!referenced) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    return this.readMediaAssetBytes(asset);
  }

  /**
   * Lê os bytes de um asset para gestores de mídia autenticados (`content:manage_media`),
   * preservando o preview do Estúdio Administrativo para assets ainda não publicados.
   * Assets soft-deleted continuam respondendo 404 para todos.
   *
   * @param actor Ator autenticado (precisa de `content:manage_media`).
   * @param assetId UUID do asset.
   * @returns Bytes, MIME e nome do arquivo; `401`/`403`/`TWO_FACTOR_REQUIRED` sem permissão e `404` se inexistente ou soft-deleted.
   * @throws Nada — falha de storage é propagada como `AppError`.
   * @example
   * const res = await adminService.getMediaAssetBytesForManager(actor, assetId);
   */
  async getMediaAssetBytesForManager(
    actor: AuthenticatedActor | null,
    assetId: string,
  ): Promise<
    Result<{ readonly bytes: Uint8Array; readonly mimeType: string; readonly fileName: string }, AppError>
  > {
    const auth = assertPermission(actor, "content:manage_media");
    if (!auth.ok) return auth;
    if (!isValidUuid(assetId)) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    const asset = await this.deps.repo.findMediaAssetById(assetId);
    if (!asset || asset.deletedAt !== null) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    return this.readMediaAssetBytes(asset);
  }

  async uploadMediaAsset(
    actor: AuthenticatedActor | null,
    input: {
      readonly bytes: Uint8Array;
      readonly altPt: string;
      readonly altIt?: string | null;
      readonly originalName?: string | null;
    },
    reqCtx?: RequestContext,
  ): Promise<Result<MediaAssetRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_media");
    if (!auth.ok) return auth;

    const format = validateMediaUploadBytes(input.bytes);
    if (!format.ok) return format;

    return this.storeProcessedMediaAsset({
      actor: auth.data,
      rawBytes: input.bytes,
      detectedKind: format.data.kind,
      rawMimeType: format.data.mimeType,
      rawExt: format.data.extension,
      sourceProvider: "UPLOAD",
      externalId: null,
      baseName: slugifyEditorialText(input.originalName || input.altPt) || "midia",
      altPt: input.altPt.trim(),
      altIt: input.altIt?.trim() || null,
      authorName: null,
      authorUrl: null,
      licenseLabel: "Acervo próprio Júlia Pontes",
      reqCtx,
    });
  }

  async listConfiguredStockProviders(
    actor: AuthenticatedActor | null,
  ): Promise<Result<readonly StockMediaProvider[], AppError>> {
    const auth = assertPermission(actor, "content:manage_media");
    if (!auth.ok) return auth;
    const { effectiveKeys } = await this.resolveStockMediaApiKeys();
    const providers = (["UNSPLASH", "PEXELS", "PIXABAY"] as const).filter((p) =>
      Boolean(effectiveKeys[p]),
    );
    return ok(providers);
  }

  async searchStockMedia(
    actor: AuthenticatedActor | null,
    query: StockMediaSearchQuery,
  ): Promise<Result<{ readonly items: readonly StockMediaSearchResult[]; readonly demoMode: boolean }, AppError>> {
    const auth = assertPermission(actor, "content:manage_media");
    if (!auth.ok) return auth;

    const { effectiveKeys } = await this.resolveStockMediaApiKeys();
    return this.deps.stockMedia.search({
      query: query.q,
      provider: query.provider,
      kind: query.kind,
      orientation: query.orientation,
      page: query.page,
      apiKeys: effectiveKeys,
    });
  }

  async importStockMedia(
    actor: AuthenticatedActor | null,
    input: ImportStockMediaInput,
    reqCtx?: RequestContext,
  ): Promise<Result<MediaAssetRecord, AppError>> {
    const auth = assertPermission(actor, "content:manage_media");
    if (!auth.ok) return auth;

    const { effectiveKeys } = await this.resolveStockMediaApiKeys();
    const downloaded = await this.deps.stockMedia.downloadVerifiedAsset({
      downloadUrl: input.downloadUrl,
      provider: input.provider,
      unsplashDownloadLocation: input.unsplashDownloadLocation,
      unsplashApiKey: effectiveKeys.UNSPLASH,
    });
    if (!downloaded.ok) return downloaded;

    const format = validateMediaUploadBytes(downloaded.data);
    if (!format.ok) return format;

    return this.storeProcessedMediaAsset({
      actor: auth.data,
      rawBytes: downloaded.data,
      detectedKind: format.data.kind,
      rawMimeType: format.data.mimeType,
      rawExt: format.data.extension,
      sourceProvider: input.provider,
      externalId: input.externalId,
      baseName: slugifyEditorialText(`${input.provider}-${input.externalId}`) || "stock",
      altPt: input.altPt.trim(),
      altIt: input.altIt?.trim() || null,
      authorName: input.authorName.trim(),
      authorUrl: input.authorUrl?.trim() || null,
      licenseLabel: input.licenseLabel.trim(),
      reqCtx,
    });
  }

  private async storeProcessedMediaAsset(input: {
    readonly actor: AuthenticatedActor;
    readonly rawBytes: Uint8Array;
    readonly detectedKind: "IMAGE" | "VIDEO_CLIP" | "AUDIO_CLIP";
    readonly rawMimeType: string;
    readonly rawExt: string;
    readonly sourceProvider: "UPLOAD" | StockMediaProvider;
    readonly externalId: string | null;
    readonly baseName: string;
    readonly altPt: string;
    readonly altIt: string | null;
    readonly authorName: string | null;
    readonly authorUrl: string | null;
    readonly licenseLabel: string | null;
    readonly reqCtx?: RequestContext;
  }): Promise<Result<MediaAssetRecord, AppError>> {
    const now = this.deps.clock.now();
    const assetId = generateUuidV7(now.getTime());

    let finalBytes = input.rawBytes;
    let finalMime = input.rawMimeType;
    let finalExt = input.rawExt;
    let width: number | null = null;
    let height: number | null = null;

    if (input.rawMimeType === "image/svg+xml") {
      // SVG é ativo: passa pelo sanitizador de allowlist antes de persistir (nunca pelo sharp,
      // que rasterizaria o vetor) — fora da allowlist reprova o upload inteiro.
      const sanitized = sanitizeSvg(new TextDecoder().decode(input.rawBytes));
      if (sanitized === null) {
        return err(createAppError("VALIDATION_ERROR", 400, "adminStudio.errors.invalidSvg"));
      }
      finalBytes = new TextEncoder().encode(sanitized);
      finalMime = "image/svg+xml";
      finalExt = "svg";
    } else if (input.detectedKind === "IMAGE") {
      const optimized = await this.deps.optimizer.optimizeToWebp({ bytes: input.rawBytes });
      if (!optimized.ok) return optimized;
      finalBytes = optimized.data.bytes;
      finalMime = optimized.data.mimeType;
      finalExt = optimized.data.extension;
      width = optimized.data.width;
      height = optimized.data.height;
    }

    const fileName = `${input.baseName}-${assetId.slice(-8)}.${finalExt}`;
    const folder =
      input.detectedKind === "AUDIO_CLIP"
        ? `media/audio/${now.getUTCFullYear()}`
        : `media/${now.getUTCFullYear()}`;
    const objectKey = `${folder}/${fileName}`;

    const putRes = await this.deps.storage.putObjectBytes({
      objectKey,
      bytes: finalBytes,
      contentType: finalMime,
    });
    if (!putRes.ok) return putRes;

    const record = await this.deps.repo.createMediaAsset({
      id: assetId,
      kind: input.detectedKind,
      sourceProvider: input.sourceProvider,
      externalId: input.externalId,
      r2ObjectKey: objectKey,
      fileName,
      mimeType: finalMime,
      fileSizeBytes: finalBytes.byteLength,
      width,
      height,
      altPt: input.altPt,
      altIt: input.altIt,
      authorName: input.authorName,
      authorUrl: input.authorUrl,
      licenseLabel: input.licenseLabel,
      uploadedByUserId: input.actor.user.id,
      now,
    });

    await this.logAudit(
      input.actor,
      input.sourceProvider === "UPLOAD" ? "MEDIA_ASSET_UPLOADED" : "MEDIA_ASSET_IMPORTED",
      "media_asset",
      record.id,
      {
        sourceProvider: record.sourceProvider,
        kind: record.kind,
        sizeBytes: record.fileSizeBytes,
      },
      input.reqCtx,
    );

    return ok(record);
  }

  async deleteMediaAsset(
    actor: AuthenticatedActor | null,
    assetId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_media");
    if (!auth.ok) return auth;

    // Soft delete preserva o objeto físico no R2 para restauração e integridade histórica (ADR-0010)
    const deleted = await this.deps.repo.deleteMediaAsset(assetId, this.deps.clock.now());
    if (!deleted) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }

    await this.logAudit(auth.data, "MEDIA_ASSET_DELETED", "media_asset", assetId, {}, reqCtx);
    return ok(undefined);
  }

  async restoreMediaAsset(
    actor: AuthenticatedActor | null,
    assetId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "content:manage_media");
    if (!auth.ok) return auth;

    const restored = await this.deps.repo.restoreMediaAsset(assetId);
    if (!restored) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }

    await this.logAudit(auth.data, "MEDIA_ASSET_RESTORED", "media_asset", assetId, {}, reqCtx);
    return ok(undefined);
  }

  async listMediaProviderStatuses(
    actor: AuthenticatedActor | null,
  ): Promise<Result<readonly MediaProviderKeyStatus[], AppError>> {
    const auth = assertPermission(actor, "integrations:manage_secrets");
    if (!auth.ok) return auth;
    const { statuses } = await this.resolveStockMediaApiKeys();
    return ok(statuses);
  }

  async upsertMediaProviderKey(
    actor: AuthenticatedActor | null,
    provider: StockMediaProvider,
    apiKey: string,
    reqCtx?: RequestContext,
  ): Promise<Result<readonly MediaProviderKeyStatus[], AppError>> {
    const auth = assertPermission(actor, "integrations:manage_secrets");
    if (!auth.ok) return auth;

    const clean = apiKey.trim();
    const encrypted = this.deps.cipher.encrypt(clean);
    await this.deps.repo.upsertMediaIntegrationSecret({
      provider,
      apiKeyEncrypted: encrypted,
      keyHint: maskApiKey(clean),
      adminUserId: auth.data.user.id,
      now: this.deps.clock.now(),
    });

    await this.logAudit(
      auth.data,
      "MEDIA_PROVIDER_KEY_SAVED",
      "integration_secret",
      provider,
      { provider, keyHint: maskApiKey(clean) },
      reqCtx,
    );

    const { statuses } = await this.resolveStockMediaApiKeys();
    return ok(statuses);
  }

  async deleteMediaProviderKey(
    actor: AuthenticatedActor | null,
    provider: StockMediaProvider,
    reqCtx?: RequestContext,
  ): Promise<Result<readonly MediaProviderKeyStatus[], AppError>> {
    const auth = assertPermission(actor, "integrations:manage_secrets");
    if (!auth.ok) return auth;

    await this.deps.repo.deleteMediaIntegrationSecret(provider);
    await this.logAudit(
      auth.data,
      "MEDIA_PROVIDER_KEY_REMOVED",
      "integration_secret",
      provider,
      { provider },
      reqCtx,
    );

    const { statuses } = await this.resolveStockMediaApiKeys();
    return ok(statuses);
  }

  // ==========================================================================
  // Cursos, Módulos, Aulas, Turmas (`ADMIN` + 2FA)
  // ==========================================================================

  async listProductsAndCourses(
    actor: AuthenticatedActor | null,
    includeDeleted = false,
  ): Promise<Result<readonly AdminProductCourseSummary[], AppError>> {
    const auth = assertPermission(actor, "lms:manage_courses");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listProductsAndCourses(includeDeleted));
  }

  /**
   * Entidades vendáveis disponíveis para o seletor do formulário de produtos
   * (`/admin/comercial/produtos`, Estúdio IA v2, M3 — `juliapontes#111`).
   *
   * @param actor Ator autenticado; exige `lms:manage_courses` (ADMIN + 2FA).
   * @returns Cursos, materiais de apoio e aulas (PT/IT) disponíveis para vínculo.
   * @throws Nunca lança — falhas de RBAC/2FA retornam `err`.
   * @example
   * const options = await adminService.listSellableOptions(admin2fa);
   */
  async listSellableOptions(
    actor: AuthenticatedActor | null,
  ): Promise<Result<AdminSellableOptions, AppError>> {
    const auth = assertPermission(actor, "lms:manage_courses");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listSellableOptions());
  }

  /**
   * Valida a casca comercial de um produto (M3): tipo pendente (`FORMATION`) falha fechado;
   * `LIVE_CLASS` (liberado na Fase 7 — `juliapontes#119`) e os demais tipos com entidade exigem
   * que a entidade exista e que nenhum outro produto ativo a encapsule
   * (`409 PRODUCT_ALREADY_EXISTS`).
   *
   * @param input Contrato de upsert já validado (inclui `sellableType`/`sellableId`).
   * @param productId Id do próprio produto (excluído da checagem de duplicidade).
   * @returns `ok(undefined)` quando não há violação.
   * @throws Nunca lança — retorna `err` com `422 VALIDATION_ERROR` ou `409 PRODUCT_ALREADY_EXISTS`.
   * @example
   * const res = await service["validateSellable"](input, productId);
   */
  private async validateSellable(
    input: UpsertProductInput,
    productId: string,
  ): Promise<Result<void, AppError>> {
    const type = input.sellableType ?? null;
    if (type === null) return ok(undefined);
    if (isPendingSellableType(type)) {
      return err(
        createAppError("VALIDATION_ERROR", 422, "adminStudio.errors.sellableTypeUnavailable"),
      );
    }
    if (isConfigOnlySellableType(type)) return ok(undefined);
    const targetId = input.sellableId ?? null;
    if (!targetId || !isValidUuid(targetId)) {
      return err(createAppError("VALIDATION_ERROR", 422, "adminStudio.errors.sellableNotFound"));
    }
    const exists = await this.deps.repo.sellableTargetExists(type, targetId);
    if (!exists) {
      return err(createAppError("VALIDATION_ERROR", 422, "adminStudio.errors.sellableNotFound"));
    }
    const owner = await this.deps.repo.findProductIdBySellable(type, targetId, productId);
    if (owner) {
      return err(
        createAppError("PRODUCT_ALREADY_EXISTS", 409, "adminStudio.errors.productAlreadyExists"),
      );
    }
    return ok(undefined);
  }

  async upsertProductAndCourse(
    actor: AuthenticatedActor | null,
    input: UpsertProductInput,
    reqCtx?: RequestContext,
  ): Promise<Result<string, AppError>> {
    const auth = assertPermission(actor, "lms:manage_courses");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const id = input.id ?? generateUuidV7(now.getTime());
    const normalizedLevels = normalizeCefrLevels(input.cefrLevels);
    const derivedLevel =
      normalizedLevels.length > 0 ? deriveLegacyLanguageLevel(normalizedLevels) : input.level;

    const sellableCheck = await this.validateSellable(input, id);
    if (!sellableCheck.ok) return sellableCheck;

    const saved = await this.deps.repo.upsertProductAndCourse({
      id,
      productType: input.productType,
      ...(input.sellableType !== undefined
        ? {
            sellableType: input.sellableType,
            sellableId: input.sellableType === null ? null : (input.sellableId ?? null),
          }
        : {}),
      discipline: input.discipline,
      level: derivedLevel,
      cefrLevels: normalizedLevels,
      commercialRuleId: input.commercialRuleId ?? null,
      priceCents: input.priceCents,
      billingInterval: input.billingInterval,
      maxInstallments: input.maxInstallments,
      creditsGranted: input.creditsGranted,
      includesAiTutor: input.includesAiTutor,
      status: input.status,
      coverImagePath: input.coverImagePath || null,
      slugPt: input.slugPt,
      titlePt: input.titlePt,
      subtitlePt: input.subtitlePt,
      slugIt: input.slugIt,
      titleIt: input.titleIt,
      subtitleIt: input.subtitleIt,
      workloadHours: input.workloadHours,
      certificateEnabled: input.certificateEnabled,
      // Taxonomia N-N do curso (fase 6b, `juliapontes#117`): chave ausente = não altera.
      ...(input.categoryIds !== undefined
        ? { categoryIds: [...new Set(input.categoryIds)] }
        : {}),
      ...(input.disciplineIds !== undefined
        ? { disciplineIds: [...new Set(input.disciplineIds)] }
        : {}),
      ...(input.tagIds !== undefined ? { tagIds: [...new Set(input.tagIds)] } : {}),
      now,
    });
    if (!saved.ok) return saved;

    await this.logAudit(
      auth.data,
      input.id ? "PRODUCT_UPDATED" : "PRODUCT_CREATED",
      "product",
      id,
      {
        productType: input.productType,
        sellableType: input.sellableType ?? null,
        sellableId: input.sellableId ?? null,
        priceCents: input.priceCents,
        status: input.status,
        commercialRuleId: input.commercialRuleId ?? null,
      },
      reqCtx,
    );

    return saved;
  }

  async updateProductStatus(
    actor: AuthenticatedActor | null,
    productId: string,
    status: ContentStatus,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "lms:manage_courses");
    if (!auth.ok) return auth;

    const updated = await this.deps.repo.updateProductStatus(
      productId,
      status,
      this.deps.clock.now(),
    );
    if (!updated) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }

    await this.logAudit(
      auth.data,
      "PRODUCT_STATUS_UPDATED",
      "product",
      productId,
      { status },
      reqCtx,
    );

    return ok(undefined);
  }

  async deleteProductAndCourse(
    actor: AuthenticatedActor | null,
    productId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "lms:manage_courses");
    if (!auth.ok) return auth;

    const deleted = await this.deps.repo.deleteProductAndCourse(productId, this.deps.clock.now());
    if (!deleted.ok) return deleted;
    if (!deleted.data) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }

    await this.logAudit(auth.data, "PRODUCT_DELETED", "product", productId, {}, reqCtx);
    return ok(undefined);
  }

  async restoreProductAndCourse(
    actor: AuthenticatedActor | null,
    productId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "lms:manage_courses");
    if (!auth.ok) return auth;

    const restored = await this.deps.repo.restoreProductAndCourse(productId, this.deps.clock.now());
    if (!restored) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }

    await this.logAudit(auth.data, "PRODUCT_RESTORED", "product", productId, {}, reqCtx);
    return ok(undefined);
  }

  async createModule(
    actor: AuthenticatedActor | null,
    courseId: string,
    input: CreateModuleInput,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "lms:manage_courses");
    if (!auth.ok) return auth;

    const id = generateUuidV7(this.deps.clock.now().getTime());
    const res = await this.deps.repo.createModule({
      id,
      courseId,
      titlePt: input.titlePt,
      titleIt: input.titleIt,
      position: input.position,
      now: this.deps.clock.now(),
    });
    if (!res.ok) return res;

    await this.logAudit(auth.data, "MODULE_CREATED", "module", id, { courseId }, reqCtx);
    return ok(undefined);
  }

  /**
   * Cria ou atualiza uma aula (biblioteca ou construtor do curso). Com `moduleId`, garante o
   * vínculo canônico em `module_items` (`item_type = 'LESSON'`); sem `moduleId`, a aula fica só
   * na biblioteca até ser anexada a um módulo (ADR-0013). Permissão `lms:manage_lessons`.
   *
   * @param actor Ator autenticado (ADMIN com 2FA ou EDITOR).
   * @param input Payload validado (`UpsertLessonInput` ou `UpsertLibraryLessonInput`).
   * @param reqCtx Contexto da requisição para o log de auditoria (IP mascarado etc.).
   * @returns `ok(id)` com o id da aula criada/atualizada, ou erro canônico (`403`, `404` módulo inexistente).
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * const res = await adminService.upsertLesson(actor, { ...dto, moduleId: null, position: 1 });
   */
  async upsertLesson(
    actor: AuthenticatedActor | null,
    input: UpsertLessonInput | (UpsertLibraryLessonInput & { moduleId?: null; position?: number }),
    reqCtx?: RequestContext,
  ): Promise<Result<string, AppError>> {
    const auth = assertPermission(actor, "lms:manage_lessons");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const id = input.id ?? generateUuidV7(now.getTime());
    const moduleId = input.moduleId ?? null;
    const res = await this.deps.repo.upsertLesson({
      id,
      moduleId,
      position: input.position ?? 1,
      videoProvider: input.videoProvider ?? null,
      videoExternalId: input.videoExternalId || null,
      durationSeconds: input.durationSeconds,
      isFreePreview: input.isFreePreview,
      titlePt: input.titlePt,
      titleIt: input.titleIt,
      summaryPt: input.summaryPt,
      summaryIt: input.summaryIt,
      contentNotesPt: input.contentNotesPt,
      contentNotesIt: input.contentNotesIt,
      indexInTutor: input.indexInTutor,
      categoryIds: input.categoryIds ?? [],
      tagIds: input.tagIds ?? [],
      disciplineIds: input.disciplineIds ?? [],
      now,
    });
    if (!res.ok) return res;

    await this.logAudit(
      auth.data,
      input.id ? "LESSON_UPDATED" : "LESSON_CREATED",
      "lesson",
      id,
      { moduleId, indexInTutor: input.indexInTutor },
      reqCtx,
    );
    return ok(id);
  }

  /**
   * Lista a biblioteca de aulas com busca por título/resumo (PT/IT), contagem de uso
   * (`module_items`) e cursos onde cada aula aparece. Permissão `lms:manage_lessons`.
   *
   * @param actor Ator autenticado (ADMIN com 2FA ou EDITOR).
   * @param query Busca `q` + paginação (`page`, `pageSize` 1..100).
   * @returns Página de `AdminLibraryLessonRecord`.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * const page = await adminService.listLibraryLessons(actor, { q: "vogais", page: 1, pageSize: 20 });
   */
  async listLibraryLessons(
    actor: AuthenticatedActor | null,
    query: AdminLibraryLessonsQuery = {},
  ): Promise<Result<AdminPagedResult<AdminLibraryLessonRecord>, AppError>> {
    const auth = assertPermission(actor, "lms:manage_lessons");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listLibraryLessons(query));
  }

  /**
   * Atualiza uma aula existente da biblioteca (PATCH `/api/admin/lessons/:lessonId`).
   * Não altera vínculos — anexar/desvincular usa `/api/admin/courses/[courseId]/items`.
   *
   * @param actor Ator autenticado (ADMIN com 2FA ou EDITOR).
   * @param lessonId Id da aula a atualizar.
   * @param input Conteúdo da aula (`upsertLibraryLessonContractSchema` sem `id`).
   * @param reqCtx Contexto da requisição para auditoria.
   * @returns `ok(id)` ou `404 NOT_FOUND` quando a aula não existe.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await adminService.updateLibraryLesson(actor, lessonId, dto, ctx);
   */
  async updateLibraryLesson(
    actor: AuthenticatedActor | null,
    lessonId: string,
    input: Omit<UpsertLibraryLessonInput, "id">,
    reqCtx?: RequestContext,
  ): Promise<Result<string, AppError>> {
    const auth = assertPermission(actor, "lms:manage_lessons");
    if (!auth.ok) return auth;
    if (!(await this.deps.repo.libraryLessonExists(lessonId))) {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.lessonNotFound"));
    }
    return this.upsertLesson(auth.data, { ...input, id: lessonId, moduleId: null }, reqCtx);
  }

  /**
   * Exclui uma aula da biblioteca. Bloqueia com `409 LESSON_IN_USE` quando há progresso de
   * aluno (`lesson_progress`): o caminho recomendado é desvincular dos módulos.
   *
   * @param actor Ator autenticado (ADMIN com 2FA ou EDITOR).
   * @param lessonId Id da aula a excluir.
   * @param reqCtx Contexto da requisição para auditoria.
   * @returns `ok(undefined)`, `404 NOT_FOUND` ou `409 LESSON_IN_USE`.
   * @throws Nunca lança — erros viram `Result`.
   * @example
   * await adminService.deleteLibraryLesson(actor, lessonId, ctx);
   */
  async deleteLibraryLesson(
    actor: AuthenticatedActor | null,
    lessonId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "lms:manage_lessons");
    if (!auth.ok) return auth;

    const outcome = await this.deps.repo.deleteLibraryLesson(lessonId);
    if (outcome === "NOT_FOUND") {
      return err(createAppError("NOT_FOUND", 404, "lms.errors.lessonNotFound"));
    }
    if (outcome === "IN_USE") {
      return err(createAppError("LESSON_IN_USE", 409, "adminStudio.lessons.errors.inUse"));
    }

    await this.logAudit(auth.data, "LESSON_DELETED", "lesson", lessonId, {}, reqCtx);
    return ok(undefined);
  }

  async upsertCohort(
    actor: AuthenticatedActor | null,
    input: UpsertCohortInput,
    reqCtx?: RequestContext,
  ): Promise<Result<AdminCohortSummary, AppError>> {
    const auth = assertPermission(actor, "lms:manage_courses");
    if (!auth.ok) return auth;

    const id = input.id ?? generateUuidV7(this.deps.clock.now().getTime());
    const res = await this.deps.repo.upsertCohort({
      id,
      productId: input.productId,
      name: input.name,
      maxSeats: input.maxSeats,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      meetingProvider: input.meetingProvider,
      meetingUrl: input.meetingUrl || null,
      scheduleDescriptionPt: input.scheduleDescriptionPt,
      scheduleDescriptionIt: input.scheduleDescriptionIt,
      now: this.deps.clock.now(),
    });
    if (!res.ok) return res;

    await this.logAudit(
      auth.data,
      input.id ? "COHORT_UPDATED" : "COHORT_CREATED",
      "cohort",
      id,
      { productId: input.productId, maxSeats: input.maxSeats },
      reqCtx,
    );
    return res;
  }

  // ==========================================================================
  // Fila de Correções (`ADMIN`) & Moderação de Comentários (`ADMIN`/`EDITOR`)
  // ==========================================================================

  async listSubmissionsQueue(
    actor: AuthenticatedActor | null,
    locale: SupportedLocale,
  ): Promise<Result<readonly AdminSubmissionQueueItem[], AppError>> {
    const auth = assertPermission(actor, "lms:grade_assignments");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listSubmissionsQueue(locale));
  }

  async listCommentsForModeration(
    actor: AuthenticatedActor | null,
    locale: SupportedLocale,
  ): Promise<Result<readonly AdminCommentModerationItem[], AppError>> {
    const auth = assertPermission(actor, "lms:moderate_comments");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listCommentsForModeration(locale));
  }

  async moderateComment(
    actor: AuthenticatedActor | null,
    commentId: string,
    input: ModerateCommentInput,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "lms:moderate_comments");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const res = await this.deps.repo.moderateComment({
      commentId,
      status: input.status,
      replyBody: input.replyBody,
      teacherUserId: auth.data.user.id,
      replyId: generateUuidV7(now.getTime()),
      now,
    });
    if (!res.ok) return res;

    await this.logAudit(
      auth.data,
      "COMMENT_MODERATED",
      "lesson_comment",
      commentId,
      { status: input.status, replied: Boolean(input.replyBody?.trim()) },
      reqCtx,
    );
    return ok(undefined);
  }

  // ==========================================================================
  // Comercial: Condições Comerciais, Campanhas, Cupons, Alunos, Pedidos e Mensagens (`ADMIN`)
  // ==========================================================================

  /**
   * Lista alunos paginados no servidor (busca por nome/e-mail em `ILIKE`).
   *
   * @param actor Ator autenticado; exige `billing:manage_finance_settings` (ADMIN com 2FA).
   * @param locale Locale dos títulos de produto dos entitlements.
   * @param query Busca textual + paginação.
   * @returns Página de alunos com `total`.
   * @throws Nunca lança — falhas de RBAC/2FA retornam `err`.
   * @example
   * const res = await adminService.listStudents(admin2fa, "pt", { search: "zuleica", page: 1, pageSize: 10 });
   * if (res.ok) logger.info("students.list", { total: res.data.total, first: res.data.items[0]?.email });
   */
  async listStudents(
    actor: AuthenticatedActor | null,
    locale: SupportedLocale,
    query: AdminStudentsQuery = {},
  ): Promise<Result<AdminPagedResult<AdminStudentRecord>, AppError>> {
    const auth = assertPermission(actor, "billing:manage_finance_settings");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listStudents(locale, query));
  }

  /**
   * Lista pedidos paginados no servidor (busca por aluno ou produto e filtro de status em SQL).
   *
   * @param actor Ator autenticado; exige `billing:manage_finance_settings` (ADMIN com 2FA).
   * @param query Busca textual, status (`OrderStatus`) e paginação.
   * @returns Página de pedidos com `total`.
   * @throws Nunca lança — falhas de RBAC/2FA retornam `err`.
   * @example
   * const res = await adminService.listOrders(admin2fa, { status: "PAID", search: "zuleica", page: 1, pageSize: 10 });
   * if (res.ok) logger.info("orders.list", { total: res.data.total });
   */
  async listOrders(
    actor: AuthenticatedActor | null,
    query: AdminOrdersQuery = {},
  ): Promise<Result<AdminPagedResult<AdminOrderSummary>, AppError>> {
    const auth = assertPermission(actor, "billing:manage_finance_settings");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listOrders(query));
  }

  /**
   * Lista mensagens de contato paginadas no servidor (busca em nome, e-mail, assunto e texto).
   *
   * @param actor Ator autenticado; exige `billing:manage_finance_settings` (ADMIN com 2FA).
   * @param query Busca textual + paginação.
   * @returns Página de mensagens com `total`.
   * @throws Nunca lança — falhas de RBAC/2FA retornam `err`.
   * @example
   * const res = await adminService.listContactMessages(admin2fa, { search: "antiga", page: 1, pageSize: 10 });
   * if (res.ok) logger.info("contact.list", { subject: res.data.items[0]?.subject });
   */
  async listContactMessages(
    actor: AuthenticatedActor | null,
    query: AdminContactMessagesQuery = {},
  ): Promise<Result<AdminPagedResult<AdminContactMessageRecord>, AppError>> {
    const auth = assertPermission(actor, "billing:manage_finance_settings");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listContactMessages(query));
  }

  /**
   * Conta as mensagens de contato não lidas (`read_at IS NULL`) para o chip numérico do menu
   * Mensagens na sidebar do Estúdio.
   *
   * @param actor Ator autenticado; exige `admin:access_studio` (ADMIN com 2FA ativa).
   * @returns `ok` com o total de mensagens não lidas; `err` em falha de RBAC/2FA.
   * @throws Nunca lança — falhas de RBAC/2FA retornam `err`.
   * @example
   * const res = await adminService.countUnreadContactMessages(admin2fa);
   * if (res.ok) logger.info("contact.unread", { count: res.data });
   */
  async countUnreadContactMessages(
    actor: AuthenticatedActor | null,
  ): Promise<Result<number, AppError>> {
    const auth = assertPermission(actor, "admin:access_studio");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.countUnreadContactMessages());
  }

  /**
   * Marca ou desmarca uma mensagem de contato como lida — a Fila de Atenção do Painel do Dia
   * conta apenas mensagens com `read_at IS NULL`.
   *
   * @param actor Ator autenticado; exige `billing:manage_finance_settings` (ADMIN com 2FA).
   * @param messageId Id da mensagem de contato.
   * @param read `true` marca como lida; `false` desmarca.
   * @param reqCtx Contexto da requisição (auditoria).
   * @returns `{ updated: true }` ou `404 NOT_FOUND` se a mensagem não existir.
   * @throws Nunca lança — falhas de RBAC/2FA retornam `err`.
   * @example
   * const res = await adminService.markContactMessageRead(admin2fa, msgId, true);
   * if (res.ok) logger.info("contact.read", { msgId });
   */
  async markContactMessageRead(
    actor: AuthenticatedActor | null,
    messageId: string,
    read: boolean,
    reqCtx?: RequestContext,
  ): Promise<Result<{ readonly updated: true }, AppError>> {
    const auth = assertPermission(actor, "billing:manage_finance_settings");
    if (!auth.ok) return auth;

    const updated = await this.deps.repo.markContactMessageRead(
      messageId,
      read,
      auth.data.user.id,
      this.deps.clock.now(),
    );
    if (!updated) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }

    await this.logAudit(
      auth.data,
      read ? "CONTACT_MESSAGE_READ" : "CONTACT_MESSAGE_UNREAD",
      "contact_message",
      messageId,
      { read },
      reqCtx,
    );
    return ok({ updated: true });
  }

  /**
   * Lista cupons (incluindo a lixeira quando `includeDeleted`).
   *
   * @param actor Ator autenticado; exige `billing:manage_finance_settings`.
   * @param includeDeleted Inclui cupons com `deleted_at`.
   * @returns Cupons ordenados pelo repositório.
   * @throws Nunca lança — falhas de RBAC/2FA retornam `err`.
   * @example
   * const res = await adminService.listCoupons(admin2fa, true);
   * if (res.ok) logger.info("coupons.list", { count: res.data.length });
   */
  async listCoupons(
    actor: AuthenticatedActor | null,
    includeDeleted = false,
  ): Promise<Result<readonly AdminCouponRecord[], AppError>> {
    const auth = assertPermission(actor, "billing:manage_finance_settings");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listCoupons(includeDeleted));
  }

  async getCommercialOverview(
    actor: AuthenticatedActor | null,
    locale: SupportedLocale,
    search?: string,
    includeDeleted = false,
    pagination: AdminPaginationQuery = {},
  ): Promise<
    Result<
      {
        readonly commercialRules: readonly AdminCommercialRuleRecord[];
        readonly offerCampaigns: readonly AdminOfferCampaignRecord[];
        readonly coupons: readonly AdminCouponRecord[];
        readonly students: AdminPagedResult<AdminStudentRecord>;
        readonly orders: AdminPagedResult<AdminOrderSummary>;
        readonly contacts: AdminPagedResult<AdminContactMessageRecord>;
        readonly products: readonly AdminProductCourseSummary[];
      },
      AppError
    >
  > {
    const auth = assertPermission(actor, "billing:manage_finance_settings");
    if (!auth.ok) return auth;

    const [commercialRules, offerCampaigns, coupons, students, orders, contacts, products] =
      await Promise.all([
        this.deps.repo.listCommercialRules(includeDeleted),
        this.deps.repo.listOfferCampaigns(includeDeleted),
        this.deps.repo.listCoupons(includeDeleted),
        this.deps.repo.listStudents(locale, { ...pagination, search }),
        this.deps.repo.listOrders(pagination),
        this.deps.repo.listContactMessages(pagination),
        this.deps.repo.listProductsAndCourses(false),
      ]);

    return ok(
      Object.freeze({
        commercialRules,
        offerCampaigns,
        coupons,
        students,
        orders,
        contacts,
        products,
      }),
    );
  }

  async listCommercialRules(
    actor: AuthenticatedActor | null,
    includeDeleted = false,
  ): Promise<Result<readonly AdminCommercialRuleRecord[], AppError>> {
    const auth = assertPermission(actor, "billing:manage_finance_settings");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listCommercialRules(includeDeleted));
  }

  /**
   * Cria ou atualiza uma condição comercial, impedindo que a condição padrão da escola seja
   * desmarcada (`isDefault: false`) ou desativada (`isActive: false`).
   *
   * A troca de padrão continua permitida: ao salvar outra regra com `isDefault: true`, o
   * repositório rebaixa a padrão anterior na mesma transação.
   *
   * @param actor - Ator autenticado; exige permissão `billing:manage_finance_settings`.
   * @param input - Payload validado pelo contrato `upsertCommercialRuleContractSchema`.
   * @param reqCtx - Contexto da requisição para o registro de auditoria (opcional).
   * @returns `ok` com a regra salva, ou `err` 409 `VALIDATION_ERROR` com
   *   `adminStudio.errors.cannotUnsetDefaultRule` quando tenta remover/desativar a padrão.
   * @example
   * const res = await adminService.upsertCommercialRule(actor, { ...input, isDefault: false });
   * if (!res.ok) logger.error("commercial_rules.upsert_failed", { messageKey: res.error.messageKey });
   */
  async upsertCommercialRule(
    actor: AuthenticatedActor | null,
    input: UpsertCommercialRuleInput,
    reqCtx?: RequestContext,
  ): Promise<Result<AdminCommercialRuleRecord, AppError>> {
    const auth = assertPermission(actor, "billing:manage_finance_settings");
    if (!auth.ok) return auth;

    if (input.id) {
      const existingRules = await this.deps.repo.listCommercialRules(false);
      const existing = existingRules.find((r) => r.id === input.id);
      if (existing?.isDefault && (!input.isDefault || !input.isActive)) {
        return err(
          createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.cannotUnsetDefaultRule"),
        );
      }
    }

    const now = this.deps.clock.now();
    const id = input.id ?? generateUuidV7(now.getTime());
    const saved = await this.deps.repo.upsertCommercialRule({
      id,
      name: input.name,
      description: input.description || null,
      acceptedPaymentMethods: input.acceptedPaymentMethods,
      maxInstallments: input.maxInstallments,
      minInstallmentCents: input.minInstallmentCents,
      pixDiscountPct: input.pixDiscountPct,
      isDefault: input.isDefault,
      isActive: input.isActive,
      now,
    });
    if (!saved.ok) return saved;

    await this.logAudit(
      auth.data,
      input.id ? "COMMERCIAL_RULE_UPDATED" : "COMMERCIAL_RULE_CREATED",
      "commercial_rule",
      saved.data.id,
      {
        name: saved.data.name,
        maxInstallments: saved.data.maxInstallments,
        pixDiscountPct: saved.data.pixDiscountPct,
        isDefault: saved.data.isDefault,
      },
      reqCtx,
    );
    return saved;
  }

  async deleteCommercialRule(
    actor: AuthenticatedActor | null,
    ruleId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "billing:manage_finance_settings");
    if (!auth.ok) return auth;

    const existingRules = await this.deps.repo.listCommercialRules(false);
    const target = existingRules.find((r) => r.id === ruleId);
    if (!target) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    if (target.isDefault) {
      return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.errors.cannotDeleteDefaultRule"));
    }

    const deleted = await this.deps.repo.deleteCommercialRule(ruleId, this.deps.clock.now());
    if (!deleted) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(auth.data, "COMMERCIAL_RULE_DELETED", "commercial_rule", ruleId, {}, reqCtx);
    return ok(undefined);
  }

  async restoreCommercialRule(
    actor: AuthenticatedActor | null,
    ruleId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "billing:manage_finance_settings");
    if (!auth.ok) return auth;
    const restored = await this.deps.repo.restoreCommercialRule(ruleId, this.deps.clock.now());
    if (!restored) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(auth.data, "COMMERCIAL_RULE_RESTORED", "commercial_rule", ruleId, {}, reqCtx);
    return ok(undefined);
  }

  async listOfferCampaigns(
    actor: AuthenticatedActor | null,
    includeDeleted = false,
  ): Promise<Result<readonly AdminOfferCampaignRecord[], AppError>> {
    const auth = assertPermission(actor, "billing:manage_coupons");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listOfferCampaigns(includeDeleted));
  }

  async upsertOfferCampaign(
    actor: AuthenticatedActor | null,
    input: UpsertOfferCampaignInput,
    reqCtx?: RequestContext,
  ): Promise<Result<AdminOfferCampaignRecord, AppError>> {
    const auth = assertPermission(actor, "billing:manage_coupons");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const id = input.id ?? generateUuidV7(now.getTime());
    const saved = await this.deps.repo.upsertOfferCampaign({
      id,
      name: input.name,
      badgePt: input.badgePt || null,
      badgeIt: input.badgeIt || null,
      discountType: input.discountType,
      discountValue: input.discountValue,
      overrideCommercialRuleId: input.overrideCommercialRuleId ?? null,
      applicableProductIds: input.applicableProductIds ?? null,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      isActive: input.isActive,
      now,
    });
    if (!saved.ok) return saved;

    await this.logAudit(
      auth.data,
      input.id ? "OFFER_CAMPAIGN_UPDATED" : "OFFER_CAMPAIGN_CREATED",
      "offer_campaign",
      saved.data.id,
      { name: saved.data.name, discountType: saved.data.discountType, discountValue: saved.data.discountValue },
      reqCtx,
    );
    return saved;
  }

  async toggleOfferCampaign(
    actor: AuthenticatedActor | null,
    campaignId: string,
    isActive: boolean,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "billing:manage_coupons");
    if (!auth.ok) return auth;
    const updated = await this.deps.repo.setOfferCampaignActive(
      campaignId,
      isActive,
      this.deps.clock.now(),
    );
    if (!updated) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(
      auth.data,
      "OFFER_CAMPAIGN_TOGGLED",
      "offer_campaign",
      campaignId,
      { isActive },
      reqCtx,
    );
    return ok(undefined);
  }

  async deleteOfferCampaign(
    actor: AuthenticatedActor | null,
    campaignId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "billing:manage_coupons");
    if (!auth.ok) return auth;
    const deleted = await this.deps.repo.deleteOfferCampaign(campaignId, this.deps.clock.now());
    if (!deleted) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(auth.data, "OFFER_CAMPAIGN_DELETED", "offer_campaign", campaignId, {}, reqCtx);
    return ok(undefined);
  }

  async restoreOfferCampaign(
    actor: AuthenticatedActor | null,
    campaignId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "billing:manage_coupons");
    if (!auth.ok) return auth;
    const restored = await this.deps.repo.restoreOfferCampaign(campaignId, this.deps.clock.now());
    if (!restored) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(auth.data, "OFFER_CAMPAIGN_RESTORED", "offer_campaign", campaignId, {}, reqCtx);
    return ok(undefined);
  }

  async createCoupon(
    actor: AuthenticatedActor | null,
    input: CreateCouponInput,
    reqCtx?: RequestContext,
  ): Promise<Result<AdminCouponRecord, AppError>> {
    const auth = assertPermission(actor, "billing:manage_coupons");
    if (!auth.ok) return auth;

    const res = await this.deps.repo.createCoupon({
      id: generateUuidV7(this.deps.clock.now().getTime()),
      code: input.code,
      discountType: input.discountType,
      discountValue: input.discountValue,
      maxUses: input.maxUses ?? null,
      validUntil: input.validUntil ? new Date(input.validUntil) : null,
      stackableWithCampaign: input.stackableWithCampaign ?? false,
      singleUsePerPerson: input.singleUsePerPerson ?? false,
      now: this.deps.clock.now(),
    });
    if (!res.ok) return res;

    await this.logAudit(
      auth.data,
      "COUPON_CREATED",
      "coupon",
      res.data.id,
      {
        code: res.data.code,
        discountType: res.data.discountType,
        stackableWithCampaign: res.data.stackableWithCampaign,
      },
      reqCtx,
    );
    return res;
  }

  async updateCoupon(
    actor: AuthenticatedActor | null,
    couponId: string,
    input: CreateCouponInput,
    reqCtx?: RequestContext,
  ): Promise<Result<AdminCouponRecord, AppError>> {
    const auth = assertPermission(actor, "billing:manage_coupons");
    if (!auth.ok) return auth;
    if (!this.deps.repo.updateCoupon) {
      return err(createAppError("INTERNAL_ERROR", 500, "errors.generic"));
    }

    const res = await this.deps.repo.updateCoupon({
      id: couponId,
      code: input.code,
      discountType: input.discountType,
      discountValue: input.discountValue,
      maxUses: input.maxUses ?? null,
      validUntil: input.validUntil ? new Date(input.validUntil) : null,
      stackableWithCampaign: input.stackableWithCampaign ?? false,
      singleUsePerPerson: input.singleUsePerPerson ?? false,
    });
    if (!res.ok) return res;

    await this.logAudit(
      auth.data,
      "COUPON_UPDATED",
      "coupon",
      res.data.id,
      {
        code: res.data.code,
        discountType: res.data.discountType,
        stackableWithCampaign: res.data.stackableWithCampaign,
      },
      reqCtx,
    );
    return res;
  }

  async deleteCoupon(
    actor: AuthenticatedActor | null,
    couponId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "billing:manage_coupons");
    if (!auth.ok) return auth;
    const deleted = await this.deps.repo.deleteCoupon(couponId, this.deps.clock.now());
    if (!deleted) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(auth.data, "COUPON_DELETED", "coupon", couponId, {}, reqCtx);
    return ok(undefined);
  }

  async restoreCoupon(
    actor: AuthenticatedActor | null,
    couponId: string,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "billing:manage_coupons");
    if (!auth.ok) return auth;
    const restored = await this.deps.repo.restoreCoupon(couponId, this.deps.clock.now());
    if (!restored) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }
    await this.logAudit(auth.data, "COUPON_RESTORED", "coupon", couponId, {}, reqCtx);
    return ok(undefined);
  }

  async toggleCoupon(
    actor: AuthenticatedActor | null,
    couponId: string,
    isActive: boolean,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "billing:manage_coupons");
    if (!auth.ok) return auth;

    const updated = await this.deps.repo.setCouponActive(couponId, isActive);
    if (!updated) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }

    await this.logAudit(auth.data, "COUPON_TOGGLED", "coupon", couponId, { isActive }, reqCtx);
    return ok(undefined);
  }

  async grantManualEnrollment(
    actor: AuthenticatedActor | null,
    input: ManualEnrollmentInput,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "billing:grant_manual_enrollment");
    if (!auth.ok) return auth;

    const entitlementId = generateUuidV7(this.deps.clock.now().getTime());
    const res = await this.deps.repo.grantManualEnrollment({
      id: entitlementId,
      userId: input.userId,
      productId: input.productId,
      cohortId: input.cohortId ?? null,
      grantCredits: input.grantCredits,
      adminUserId: auth.data.user.id,
      now: this.deps.clock.now(),
    });
    if (!res.ok) return res;

    await this.logAudit(
      auth.data,
      "MANUAL_ENROLLMENT_GRANTED",
      "entitlement",
      entitlementId,
      {
        targetUserId: input.userId,
        productId: input.productId,
        grantCredits: input.grantCredits,
      },
      reqCtx,
    );
    return ok(undefined);
  }

  async updateEntitlementStatus(
    actor: AuthenticatedActor | null,
    entitlementId: string,
    status: "ACTIVE" | "REVOKED",
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "billing:grant_manual_enrollment");
    if (!auth.ok) return auth;

    const okUpdate = await this.deps.repo.updateEntitlementStatus(entitlementId, status);
    if (!okUpdate) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }

    await this.logAudit(
      auth.data,
      "ENTITLEMENT_STATUS_UPDATED",
      "entitlement",
      entitlementId,
      { status },
      reqCtx,
    );
    return ok(undefined);
  }

  async updateUserRole(
    actor: AuthenticatedActor | null,
    targetUserId: string,
    role: UserRole,
    reqCtx?: RequestContext,
  ): Promise<Result<void, AppError>> {
    const auth = assertPermission(actor, "users:manage_roles_and_delete");
    if (!auth.ok) return auth;

    if (auth.data.user.id === targetUserId && role !== "ADMIN") {
      return err(createAppError("VALIDATION_ERROR", 400, "adminStudio.errors.cannotDemoteSelf"));
    }

    const updated = await this.deps.repo.updateUserRole(targetUserId, role);
    if (!updated) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.notFound"));
    }

    await this.logAudit(
      auth.data,
      "USER_ROLE_UPDATED",
      "user",
      targetUserId,
      { newRole: role },
      reqCtx,
    );
    return ok(undefined);
  }

  // ==========================================================================
  // Configurações do Site (`ADMIN` + 2FA)
  // ==========================================================================

  async getSiteSettings(
    actor: AuthenticatedActor | null,
  ): Promise<Result<AdminSiteSettingsView, AppError>> {
    const auth = assertPermission(actor, "settings:manage_site");
    if (!auth.ok) return auth;
    const settings = await this.deps.repo.getSiteSettings();
    return ok({
      ...settings,
      resendConfigured: this.deps.resendConfigured,
    });
  }

  async saveSiteSettings(
    actor: AuthenticatedActor | null,
    input: UpdateSiteSettingsInput,
    reqCtx?: RequestContext,
  ): Promise<Result<AdminSiteSettingsView, AppError>> {
    const auth = assertPermission(actor, "settings:manage_site");
    if (!auth.ok) return auth;

    const cleanSettings = {
      whatsappEnabled: input.whatsappEnabled,
      whatsappNumber: input.whatsappNumber?.trim() || null,
      whatsappMessagePt: input.whatsappMessagePt,
      whatsappMessageIt: input.whatsappMessageIt,
      contactEmail: input.contactEmail,
    };

    await this.deps.repo.saveSiteSettings(
      cleanSettings,
      auth.data.user.id,
      this.deps.clock.now(),
    );

    await this.logAudit(
      auth.data,
      "SITE_SETTINGS_UPDATED",
      "site_settings",
      "public_site_settings",
      { whatsappEnabled: cleanSettings.whatsappEnabled },
      reqCtx,
    );

    return ok({
      ...cleanSettings,
      resendConfigured: this.deps.resendConfigured,
    });
  }

  /**
   * Carrega o setting "Gerais" (prazo de correção em dias após a submissão) a partir de
   * `site_settings` key `general`, caindo no default de 7 dias quando ausente ou inválido.
   *
   * @param actor Ator autenticado; exige `settings:manage_site` (ADMIN com 2FA).
   * @returns Configurações gerais válidas (`{ correctionDeadlineDays }`).
   * @throws Nunca lança — RBAC/2FA retornam `err`.
   * @example
   * const res = await adminService.getGeneralSettings(admin2fa);
   * if (res.ok) res.data.correctionDeadlineDays; // 7 (default) ou override persistido
   */
  async getGeneralSettings(
    actor: AuthenticatedActor | null,
  ): Promise<Result<GeneralSettings, AppError>> {
    const auth = assertPermission(actor, "settings:manage_site");
    if (!auth.ok) return auth;
    return ok(parseStoredGeneralSettings(await this.deps.repo.getGeneralSettingsValue()));
  }

  /**
   * Valida e grava o setting "Gerais" em `site_settings` key `general`, auditando
   * `GENERAL_SETTINGS_UPDATED` com `resource: "site_settings"` e metadata segura.
   *
   * @param actor Ator autenticado; exige `settings:manage_site` (ADMIN com 2FA).
   * @param input Prazo de correção em dias já validado por `generalSettingsContractSchema`.
   * @param reqCtx Contexto da requisição para auditoria (IP hash).
   * @returns O setting persistido.
   * @throws Nunca lança — RBAC/2FA retornam `err`.
   * @example
   * const res = await adminService.updateGeneralSettings(admin2fa, { correctionDeadlineDays: 21 }, ctx);
   * if (res.ok) res.data.correctionDeadlineDays; // 21
   */
  async updateGeneralSettings(
    actor: AuthenticatedActor | null,
    input: GeneralSettings,
    reqCtx?: RequestContext,
  ): Promise<Result<GeneralSettings, AppError>> {
    const auth = assertPermission(actor, "settings:manage_site");
    if (!auth.ok) return auth;

    const settings: GeneralSettings = { correctionDeadlineDays: input.correctionDeadlineDays };
    await this.deps.repo.saveGeneralSettingsValue(
      settings,
      auth.data.user.id,
      this.deps.clock.now(),
    );
    await this.logAudit(
      auth.data,
      "GENERAL_SETTINGS_UPDATED",
      "site_settings",
      GENERAL_SETTINGS_KEY,
      { correctionDeadlineDays: settings.correctionDeadlineDays },
      reqCtx,
    );
    return ok(settings);
  }

  /** Item 5 do PO — usuários internos do Estúdio (ADMIN/EDITOR). */

  /**
   * Lista usuários internos do Estúdio (ADMIN/EDITOR), com busca e paginação no servidor.
   *
   * @param actor Ator autenticado; exige `users:manage_team` (ADMIN com 2FA).
   * @param query Busca textual (`search`) e paginação (`page`, `pageSize`).
   * @returns Página de usuários internos com `total`.
   * @throws Nunca lança — falhas de RBAC/2FA retornam `err`.
   * @example
   * const res = await adminService.listAdminUsers(admin2fa, { search: "julia", page: 1, pageSize: 20 });
   */
  async listAdminUsers(
    actor: AuthenticatedActor | null,
    query: AdminTeamQuery = {},
  ): Promise<Result<AdminPagedResult<AdminTeamMemberRecord>, AppError>> {
    const auth = assertPermission(actor, "users:manage_team");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listAdminUsers(query));
  }

  /**
   * Convida um usuário interno (ADMIN ou EDITOR): cria a conta sem senha, gera token de
   * redefinição (24h) e envia o e-mail de convite (quando o provedor está configurado).
   *
   * @param actor Ator autenticado; exige `users:manage_team` (ADMIN com 2FA).
   * @param input Nome, e-mail, papel (`ADMIN`/`EDITOR`) e idioma preferido.
   * @param ctx Contexto da requisição para auditoria (IP hash).
   * @returns Registro do usuário criado.
   * @throws Nunca lança — e-mail duplicado retorna `err` 409 `VALIDATION_ERROR`.
   * @example
   * const res = await adminService.createAdminUser(admin2fa, { name: "Ana", email: "ana@x.com", role: "EDITOR", locale: "pt" }, ctx);
   */
  async createAdminUser(
    actor: AuthenticatedActor | null,
    input: CreateAdminUserDto,
    ctx: RequestContext,
  ): Promise<Result<AdminTeamMemberRecord, AppError>> {
    const auth = assertPermission(actor, "users:manage_team");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const email = input.email.trim().toLowerCase();
    const existing = await this.deps.repo.findUserIdByEmail(email);
    if (existing) {
      return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.team.errors.emailTaken"));
    }

    const created = await this.deps.repo.insertAdminUser({
      id: generateUuidV7(now.getTime()),
      name: input.name.trim(),
      email,
      role: input.role,
      preferredLocale: input.locale,
      now,
    });

    await this.sendInviteWithPasswordReset({
      userId: created.id,
      name: created.name,
      email,
      locale: input.locale,
      now,
    });

    await this.logAudit(
      auth.data,
      "ADMIN_USER_INVITED",
      "user",
      created.id,
      { role: created.role },
      ctx,
    );
    return ok(created);
  }

  /**
   * Cria token de redefinição (24h) e envia o e-mail de convite para o usuário definir a senha.
   * Helper compartilhado entre convite de usuário interno (item 5) e criação manual de cliente (item 6).
   *
   * @param input Usuário recém-criado (id, nome, e-mail) + locale do convite + instante atual.
   * @throws Propaga falha do provedor de e-mail (o chamador decide o tratamento).
   * @example
   * await this.sendInviteWithPasswordReset({ userId, name: "Maria", email: "m@x.test", locale: "pt", now });
   */
  private async sendInviteWithPasswordReset(input: {
    readonly userId: string;
    readonly name: string;
    readonly email: string;
    readonly locale: SupportedLocale;
    readonly now: Date;
  }): Promise<void> {
    const rawToken = this.deps.cipher.generateOpaqueToken(32);
    await this.deps.repo.createPasswordResetToken({
      id: generateUuidV7(input.now.getTime()),
      userId: input.userId,
      tokenHash: this.deps.cipher.sha256Hex(rawToken),
      expiresAt: new Date(input.now.getTime() + 24 * 60 * 60 * 1000),
      now: input.now,
    });

    if (this.deps.emailProvider && this.deps.appUrl) {
      const resetUrl = `${this.deps.appUrl.replace(/\/+$/u, "")}/${input.locale}/redefinir-senha?token=${encodeURIComponent(rawToken)}`;
      await this.deps.emailProvider.sendPasswordResetEmail({
        toEmail: input.email,
        recipientName: input.name,
        resetUrl,
        locale: input.locale,
      });
    }
  }

  /**
   * Atualiza nome/papel e desativa ou reativa um usuário interno.
   * Regras: não desativa a si mesmo; nunca remove o último ADMIN ativo; desativar revoga sessões.
   *
   * @param actor Ator autenticado; exige `users:manage_team` (ADMIN com 2FA).
   * @param userId Id do usuário interno.
   * @param input Campos opcionais (`name`, `role`, `disabled`).
   * @param ctx Contexto da requisição para auditoria (IP hash).
   * @returns Registro atualizado.
   * @throws Nunca lança — 404 `NOT_FOUND`, 422 `cannotDisableSelf`, 409 `lastAdmin`.
   * @example
   * await adminService.updateAdminUser(admin2fa, userId, { disabled: true }, ctx);
   */
  async updateAdminUser(
    actor: AuthenticatedActor | null,
    userId: string,
    input: UpdateAdminUserDto,
    ctx: RequestContext,
  ): Promise<Result<AdminTeamMemberRecord, AppError>> {
    const auth = assertPermission(actor, "users:manage_team");
    if (!auth.ok) return auth;

    const target = await this.deps.repo.findAdminUserById(userId);
    if (!target) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.team.errors.notFound"));
    }
    if (input.disabled === true && userId === auth.data.user.id) {
      return err(
        createAppError("VALIDATION_ERROR", 422, "adminStudio.team.errors.cannotDisableSelf"),
      );
    }
    const losesAdmin =
      target.role === "ADMIN" &&
      ((input.role !== undefined && input.role !== "ADMIN") || input.disabled === true);
    if (losesAdmin) {
      const activeAdmins = await this.deps.repo.countActiveAdmins();
      if (activeAdmins <= 1) {
        return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.team.errors.lastAdmin"));
      }
    }

    const now = this.deps.clock.now();
    const updated = await this.deps.repo.updateAdminUser({
      id: userId,
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.role !== undefined ? { role: input.role } : {}),
      ...(input.disabled !== undefined ? { disabledAt: input.disabled ? now : null } : {}),
      now,
    });
    if (!updated) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.team.errors.notFound"));
    }
    if (input.disabled === true) {
      await this.deps.repo.revokeAllSessionsForUser(userId, now);
    }

    await this.logAudit(
      auth.data,
      "ADMIN_USER_UPDATED",
      "user",
      userId,
      {
        role: updated.role,
        disabled: updated.disabledAt !== null,
        ...(input.name !== undefined ? { nameChanged: true } : {}),
      },
      ctx,
    );
    return ok(updated);
  }

  /** Item 11 do PO — relatórios comerciais e assinaturas recorrentes (ADR-0015). */

  /**
   * Lista assinaturas recorrentes paginadas no servidor (T11.2): busca por nome/e-mail do
   * assinante ou título PT/IT do produto, filtro por status e ordenação `created_at DESC`.
   *
   * @param actor Ator autenticado; exige `reports:view_commercial` (ADMIN com 2FA).
   * @param query Busca (`search`), filtro (`status`) e paginação (`page`, `pageSize`).
   * @returns Página de assinaturas com dados do assinante, produto e plano.
   * @throws Nunca lança — falhas de RBAC/2FA retornam `err`.
   * @example
   * const res = await adminService.listSubscriptions(admin2fa, { status: "ACTIVE", search: "maria", page: 1, pageSize: 20 });
   */
  async listSubscriptions(
    actor: AuthenticatedActor | null,
    query: AdminSubscriptionsQuery = {},
  ): Promise<Result<AdminPagedResult<AdminSubscriptionRecord>, AppError>> {
    const auth = assertPermission(actor, "reports:view_commercial");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listSubscriptions(query));
  }

  /** Item 6 do PO — menu Clientes (alunos e gratuitos, `/admin/clientes`). */

  /**
   * Lista clientes (usuários `STUDENT` não anonimizados) com busca e filtro no servidor.
   * `type = STUDENT` lista quem tem ao menos um entitlement ativo; `FREE`, quem não tem.
   *
   * @param actor Ator autenticado; exige `clients:manage` (ADMIN com 2FA).
   * @param query Busca textual (`search`), filtro (`type`) e paginação (`page`, `pageSize`).
   * @returns Página de clientes com `kind` derivado e `total`.
   * @throws Nunca lança — falhas de RBAC/2FA retornam `err`.
   * @example
   * const res = await adminService.listClients(admin2fa, { type: "FREE", search: "maria", page: 1, pageSize: 20 });
   */
  async listClients(
    actor: AuthenticatedActor | null,
    query: AdminClientsQuery = {},
  ): Promise<Result<AdminPagedResult<AdminClientRecord>, AppError>> {
    const auth = assertPermission(actor, "clients:manage");
    if (!auth.ok) return auth;
    return ok(await this.deps.repo.listClients(query));
  }

  /**
   * Detalhe do cliente com entitlements (produto/turma/origem/status) e pedidos resumidos.
   *
   * @param actor Ator autenticado; exige `clients:manage` (ADMIN com 2FA).
   * @param userId Id do cliente (UUID).
   * @param locale Locale dos títulos de produto retornados.
   * @returns Detalhe do cliente.
   * @throws Nunca lança — id inválido/inexistente retorna `err` 404 `adminStudio.clients.errors.notFound`.
   * @example
   * const res = await adminService.getClientDetail(admin2fa, userId, "pt");
   */
  async getClientDetail(
    actor: AuthenticatedActor | null,
    userId: string,
    locale: SupportedLocale,
  ): Promise<Result<AdminClientDetailRecord, AppError>> {
    const auth = assertPermission(actor, "clients:manage");
    if (!auth.ok) return auth;
    if (!isValidUuid(userId)) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.clients.errors.notFound"));
    }
    const detail = await this.deps.repo.getClientDetail(userId, locale);
    if (!detail) {
      return err(createAppError("NOT_FOUND", 404, "adminStudio.clients.errors.notFound"));
    }
    return ok(detail);
  }

  /**
   * Cria um cliente manualmente (role `STUDENT`, sem senha): CPF obrigatório e cifrado em
   * `users.cpf_cnpj_encrypted`, convite por e-mail (token de redefinição de 24h).
   *
   * @param actor Ator autenticado; exige `clients:manage` (ADMIN com 2FA).
   * @param input Nome, e-mail, CPF, telefone opcional e locale do convite.
   * @param ctx Contexto da requisição para auditoria (IP hash).
   * @returns Registro do cliente criado (`kind = FREE`).
   * @throws Nunca lança — CPF inválido → 400 `auth.errors.cpfInvalid`; e-mail em uso → 409.
   * @example
   * await adminService.createClient(admin2fa, { name: "Maria", email: "maria@x.test", cpf: "529.982.247-25", locale: "pt" }, ctx);
   */
  async createClient(
    actor: AuthenticatedActor | null,
    input: CreateClientInput,
    ctx: RequestContext,
  ): Promise<Result<AdminClientRecord, AppError>> {
    const auth = assertPermission(actor, "clients:manage");
    if (!auth.ok) return auth;

    const cleanCpf = stripDocumentDigits(input.cpf);
    if (!isValidCpfOrCnpj(cleanCpf)) {
      return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.cpfInvalid"));
    }

    const now = this.deps.clock.now();
    const email = input.email.trim().toLowerCase();
    const existing = await this.deps.repo.findUserIdByEmail(email);
    if (existing) {
      return err(createAppError("VALIDATION_ERROR", 409, "adminStudio.clients.errors.emailTaken"));
    }

    const created = await this.deps.repo.insertClient({
      id: generateUuidV7(now.getTime()),
      name: input.name.trim(),
      email,
      phone: input.phone?.trim() || null,
      cpfCnpjEncrypted: this.deps.cipher.encrypt(cleanCpf),
      preferredLocale: input.locale,
      now,
    });

    await this.sendInviteWithPasswordReset({
      userId: created.id,
      name: created.name,
      email,
      locale: input.locale,
      now,
    });

    await this.logAudit(
      auth.data,
      "CLIENT_CREATED",
      "user",
      created.id,
      { locale: input.locale },
      ctx,
    );
    return ok(created);
  }
}
