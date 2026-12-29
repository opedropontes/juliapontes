import type {
  ContactFormDto,
  CookieConsentInputDto,
} from "@/application/contracts/content.contracts";
import type { RequestContext } from "@/application/identity/identity.service";
import { createConsentDecision, type CookieConsentDecision } from "@/domain/content/consent";
import { buildPublicNavigation } from "@/domain/content/navigation";
import type {
  BlogPostDetail,
  BlogPostSummary,
  ContentDiscipline,
  FreeResourceItem,
  FreeResourceType,
  InstitutionalPageView,
  PublicNavigation,
  PublicSiteSettings,
  SitemapPostEntry,
  UiThemeConfig,
} from "@/domain/content/types";
import { normalizeEmail } from "@/domain/identity/password-policy";
import type { AuthenticatedActor, SupportedLocale } from "@/domain/identity/types";
import type {
  ContentRepositoryPort,
  ObjectStoragePort,
  StorageDownloadResolution,
} from "@/domain/ports/content.ports";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type {
  BotProtectionPort,
  RateLimiterPort,
  SecretCipherPort,
} from "@/domain/ports/security.ports";
import type { PrerequisiteGatePort } from "@/domain/ports/teaching.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7, isValidUuid } from "@/domain/shared/uuid";

const CONTACT_WINDOW_MS = 15 * 60 * 1000;
const CONTACT_LOCKOUT_MS = 15 * 60 * 1000;
const CONTACT_MAX_ATTEMPTS = 5;

export interface ContentServiceDeps {
  readonly repo: ContentRepositoryPort;
  readonly storage: ObjectStoragePort;
  readonly botProtection: BotProtectionPort;
  readonly rateLimiter: RateLimiterPort;
  readonly cipher: SecretCipherPort;
  readonly clock: ClockPort;
  /**
   * Gate de pré-requisitos do Ensino (M2, `juliapontes#115`): quando presente, o ALUNO só
   * baixa um Material de Apoio após concluir pré-requisitos `blocks_access = true`.
   */
  readonly prerequisiteGate?: PrerequisiteGatePort;
}

/**
 * Casos de uso do módulo `content` (Blog bilíngue com fallback, Área Gratuita com `access_gate`,
 * Contato com Turnstile/rate limit, Configurações públicas e registro auditável de consentimento).
 */
export class ContentService {
  constructor(private readonly deps: ContentServiceDeps) {}

  async listBlogPosts(input: {
    readonly locale: SupportedLocale;
    readonly discipline?: ContentDiscipline;
    readonly limit?: number;
  }): Promise<readonly BlogPostSummary[]> {
    return this.deps.repo.listPublishedBlogPosts(input);
  }

  async getBlogPostBySlug(
    slug: string,
    locale: SupportedLocale,
  ): Promise<BlogPostDetail | null> {
    const clean = slug.trim();
    if (!clean || clean.length > 200) {
      return null;
    }
    return this.deps.repo.findPublishedBlogPostBySlug(clean, locale);
  }

  async listSitemapPosts(): Promise<readonly SitemapPostEntry[]> {
    return this.deps.repo.listPublishedBlogSitemapEntries();
  }

  /**
   * Carrega uma página institucional publicada pelo slug (404 quando ausente, rascunho,
   * arquivada ou excluída). Slug vazio ou acima de 100 caracteres nem consulta o banco.
   *
   * @param locale Idioma pedido (`pt`/`it`); tradução ausente cai no fallback automático.
   * @param slug Slug único da página (ex.: `imprensa`, `sobre`).
   * @returns A página resolvida ou `null` quando não existe página publicada com o slug.
   * @throws Propaga erro de infraestrutura do repositório (tratado pela rota como 500).
   * @example
   * const page = await contentService.getPublishedInstitutionalPage("pt", "imprensa");
   * if (!page) notFound();
   */
  async getPublishedInstitutionalPage(
    locale: SupportedLocale,
    slug: string,
  ): Promise<InstitutionalPageView | null> {
    const clean = slug.trim();
    if (!clean || clean.length > 100) {
      return null;
    }
    return this.deps.repo.getPublishedInstitutionalPage(locale, clean);
  }

  /**
   * Lista os slugs das páginas institucionais publicadas e não excluídas (entrada no sitemap).
   *
   * @returns Slugs em ordem alfabética.
   * @throws Propaga erro de infraestrutura do repositório.
   * @example
   * const slugs = await contentService.listPublishedInstitutionalPageSlugs(); // ["imprensa"]
   */
  async listPublishedInstitutionalPageSlugs(): Promise<readonly string[]> {
    return this.deps.repo.listPublishedInstitutionalPageSlugs();
  }

  async listFreeResources(input: {
    readonly locale: SupportedLocale;
    readonly discipline?: ContentDiscipline;
    readonly resourceType?: FreeResourceType;
  }): Promise<readonly FreeResourceItem[]> {
    return this.deps.repo.listPublishedFreeResources(input);
  }

  /**
   * Resolve download de recurso gratuito aplicando `access_gate` na camada de aplicação:
   * - `PUBLIC`: liberado sem login;
   * - `FREE_ACCOUNT`: exige sessão autenticada válida (`401 UNAUTHORIZED`).
   */
  async downloadFreeResource(
    resourceId: string,
    locale: SupportedLocale,
    actor: AuthenticatedActor | null,
  ): Promise<Result<StorageDownloadResolution, AppError>> {
    if (!isValidUuid(resourceId)) {
      return err(createAppError("NOT_FOUND", 404, "errors.generic"));
    }

    const resource = await this.deps.repo.findFreeResourceForDownload(resourceId, locale);
    if (!resource || !resource.r2ObjectKey) {
      return err(createAppError("NOT_FOUND", 404, "errors.generic"));
    }

    if (resource.accessGate === "FREE_ACCOUNT" && (!actor || actor.user.anonymizedAt !== null)) {
      return err(createAppError("UNAUTHORIZED", 401, "content.errors.freeAccountRequired"));
    }

    // Gate de pré-requisitos (M2, #115): aluno só baixa o material após concluir os
    // pré-requisitos obrigatórios configurados em `prerequisites` para o SUPPORT_MATERIAL.
    if (this.deps.prerequisiteGate && actor && actor.user.role === "STUDENT") {
      const unmet = await this.deps.prerequisiteGate.findUnmetBlockingPrerequisites({
        userId: actor.user.id,
        entityType: "SUPPORT_MATERIAL",
        entityId: resource.id,
      });
      if (unmet.length > 0) {
        return err(
          createAppError("PREREQUISITE_NOT_MET", 403, "teaching.errors.prerequisiteNotMet", {
            prerequisites: unmet.map((p) => ({
              type: p.prerequisiteType,
              id: p.prerequisiteId,
            })),
          }),
        );
      }
    }

    const resolved = await this.deps.storage.resolveFileDownload({
      objectKey: resource.r2ObjectKey,
      fileName: resource.downloadFileName,
      fallbackTitle: resource.title,
      expiresInSeconds: 60,
    });
    if (!resolved.ok) {
      return resolved;
    }

    await this.deps.repo.incrementFreeResourceDownloadCount(resource.id);
    return resolved;
  }

  async getPublicSettings(): Promise<PublicSiteSettings> {
    return this.deps.repo.getPublicSiteSettings();
  }

  /**
   * Tema configurável do site e do admin (`site_settings` key `ui_theme` — ADR-0011 §4):
   * o layout `[locale]` usa para injetar o CSS dinâmico e o `SiteHeader` para o logo.
   *
   * @returns Tema completo (sempre válido; sem linha no banco devolve `DEFAULT_UI_THEME`).
   * @throws Propaga erro de banco (o chamador de layout cai no tema padrão).
   * @example
   * const theme = await contentService.getUiTheme();
   * theme.brand.logoLightAssetId; // null | uuid
   */
  async getUiTheme(): Promise<UiThemeConfig> {
    return this.deps.repo.getUiTheme();
  }

  /**
   * Menus do cabeçalho e do rodapé público (ADR-0011 §3): lê os itens visíveis de
   * `navigation_items` em uma única query e cai no fallback padrão por área quando vazia.
   *
   * @param locale Locale para resolver `label_pt`/`label_it`.
   * @returns `{ header, footer }` com links do banco ou o fallback `nav.*`.
   * @throws Propaga erro de banco (o chamador decide o fallback de render).
   * @example
   * const { header } = await contentService.getPublicNavigation("pt");
   */
  async getPublicNavigation(locale: SupportedLocale): Promise<PublicNavigation> {
    const rows = await this.deps.repo.listVisibleNavigationItems(locale);
    return buildPublicNavigation(rows);
  }

  /**
   * Processa envio do formulário de contato com proteção anti-bot e rate limiting.
   */
  async submitContactMessage(
    input: ContactFormDto,
    ctx: RequestContext,
  ): Promise<Result<{ readonly received: true }, AppError>> {
    const now = this.deps.clock.now();

    const rate = await this.deps.rateLimiter.checkAndConsume({
      key: `contact:ip:${ctx.clientIp}`,
      maxAttempts: CONTACT_MAX_ATTEMPTS,
      windowMs: CONTACT_WINDOW_MS,
      lockoutMs: CONTACT_LOCKOUT_MS,
      now,
    });
    if (!rate.allowed) {
      return err(
        createAppError("RATE_LIMITED", 429, "auth.errors.rateLimited", {
          retryAfterSeconds: rate.retryAfterSeconds,
        }),
      );
    }

    const bot = await this.deps.botProtection.verifyToken({
      token: input.turnstileToken,
      remoteIp: ctx.clientIp,
    });
    if (!bot.ok) {
      return bot;
    }

    await this.deps.repo.saveContactMessage({
      id: generateUuidV7(now.getTime()),
      name: input.name.trim(),
      email: normalizeEmail(input.email),
      locale: input.locale,
      subject: input.subject.trim(),
      message: input.message.trim(),
      ipHash: this.deps.cipher.hmacHex(`ip:${ctx.clientIp || "unknown"}`),
    });

    return ok({ received: true });
  }

  /**
   * Grava decisão de consentimento de cookies (ANPD / Garante) em trilha append-only.
   */
  async recordCookieConsent(
    input: CookieConsentInputDto,
    actor: AuthenticatedActor | null,
    ctx: RequestContext,
  ): Promise<Result<CookieConsentDecision, AppError>> {
    const now = this.deps.clock.now();
    const decision = createConsentDecision(
      {
        externalMedia: input.externalMedia,
        analytics: input.analytics,
        marketing: input.marketing,
      },
      now,
    );

    const consentTokenHash = actor
      ? null
      : this.deps.cipher.hmacHex(`consent:${ctx.clientIp}:${now.toISOString()}`);

    await this.deps.repo.appendConsentRecord({
      id: generateUuidV7(now.getTime()),
      userId: actor ? actor.user.id : null,
      consentTokenHash,
      policyVersion: decision.policyVersion,
      locale: input.locale,
      externalMediaAccepted: decision.categories.externalMedia,
      analyticsAccepted: decision.categories.analytics,
      marketingAccepted: decision.categories.marketing,
    });

    return ok(decision);
  }
}
