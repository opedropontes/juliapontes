import type {
  BlogPostDetail,
  BlogPostSummary,
  ContentDiscipline,
  FreeResourceItem,
  FreeResourceType,
  InstitutionalPageView,
  PublicSiteSettings,
  SitemapPostEntry,
  StoredNavigationRow,
  UiThemeConfig,
  VideoProvider,
} from "@/domain/content/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { AppError, Result } from "@/domain/shared/result";

export interface StoredFreeResourceDownload {
  readonly id: string;
  readonly accessGate: "PUBLIC" | "FREE_ACCOUNT";
  readonly r2ObjectKey: string | null;
  readonly downloadFileName: string;
  readonly title: string;
}

export interface ContentRepositoryPort {
  listPublishedBlogPosts(input: {
    readonly locale: SupportedLocale;
    readonly discipline?: ContentDiscipline;
    readonly limit?: number;
  }): Promise<readonly BlogPostSummary[]>;

  findPublishedBlogPostBySlug(
    slug: string,
    requestedLocale: SupportedLocale,
  ): Promise<BlogPostDetail | null>;

  listPublishedBlogSitemapEntries(): Promise<readonly SitemapPostEntry[]>;

  /**
   * Busca uma página institucional `PUBLISHED` e não excluída pelo slug único, aplicando
   * fallback de tradução para o locale pedido.
   */
  getPublishedInstitutionalPage(
    locale: SupportedLocale,
    slug: string,
  ): Promise<InstitutionalPageView | null>;

  /** Lista os slugs das páginas institucionais publicadas e não excluídas (sitemap). */
  listPublishedInstitutionalPageSlugs(): Promise<readonly string[]>;

  listPublishedFreeResources(input: {
    readonly locale: SupportedLocale;
    readonly discipline?: ContentDiscipline;
    readonly resourceType?: FreeResourceType;
  }): Promise<readonly FreeResourceItem[]>;

  findFreeResourceForDownload(
    resourceId: string,
    locale: SupportedLocale,
  ): Promise<StoredFreeResourceDownload | null>;

  incrementFreeResourceDownloadCount(resourceId: string): Promise<void>;

  getPublicSiteSettings(): Promise<PublicSiteSettings>;

  /**
   * Tema configurável do site/admin (`site_settings` key `ui_theme` — ADR-0011 §4); sem
   * linha (ou JSON inválido) devolve `DEFAULT_UI_THEME`.
   */
  getUiTheme(): Promise<UiThemeConfig>;

  /**
   * Itens visíveis dos menus do site público (`navigation_items`), com rótulo no locale
   * pedido e ordenados por `position`; lista vazia → componente usa o fallback padrão.
   */
  listVisibleNavigationItems(locale: SupportedLocale): Promise<readonly StoredNavigationRow[]>;

  saveContactMessage(input: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
    readonly locale: SupportedLocale;
    readonly subject: string;
    readonly message: string;
    readonly ipHash: string;
  }): Promise<void>;

  appendConsentRecord(input: {
    readonly id: string;
    readonly userId: string | null;
    readonly consentTokenHash: string | null;
    readonly policyVersion: string;
    readonly locale: SupportedLocale;
    readonly externalMediaAccepted: boolean;
    readonly analyticsAccepted: boolean;
    readonly marketingAccepted: boolean;
  }): Promise<void>;
}

/**
 * Porta hexagonal para provedores de vídeo (YouTube inicial / `DT-01` → Bunny/Cloudflare Stream).
 */
export interface VideoProviderPort {
  buildPrivacyEmbedUrl(
    provider: VideoProvider,
    externalId: string,
  ): Result<string, AppError>;
}

export type StorageDownloadResolution =
  | { readonly kind: "signed_url"; readonly url: string }
  | {
      readonly kind: "buffer";
      readonly bytes: Buffer;
      readonly contentType: string;
      readonly fileName: string;
    };

/**
 * Porta hexagonal para armazenamento de objetos privados (Cloudflare R2 / S3-compatível).
 */
export interface ObjectStoragePort {
  resolveFileDownload(input: {
    readonly objectKey: string;
    readonly fileName: string;
    readonly fallbackTitle: string;
    readonly expiresInSeconds?: number;
  }): Promise<Result<StorageDownloadResolution, AppError>>;

  readObjectBytes(input: {
    readonly objectKey: string;
    readonly fallbackTitle: string;
  }): Promise<Result<Uint8Array, AppError>>;

  putObjectBytes(input: {
    readonly objectKey: string;
    readonly bytes: Uint8Array;
    readonly contentType: string;
  }): Promise<Result<void, AppError>>;
}
