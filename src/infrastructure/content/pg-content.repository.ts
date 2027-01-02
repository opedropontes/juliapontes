import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { selectTranslationWithFallback } from "@/domain/content/locale-fallback";
import { parseStoredUiTheme, UI_THEME_SETTING_KEY } from "@/domain/content/theme";
import type {
  BlogPostDetail,
  BlogPostSummary,
  ContentDiscipline,
  EditorialBlock,
  FreeResourceItem,
  FreeResourceType,
  InstitutionalPageView,
  PublicSiteSettings,
  SitemapPostEntry,
  StoredNavigationRow,
  UiThemeConfig,
} from "@/domain/content/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type {
  ContentRepositoryPort,
  StoredFreeResourceDownload,
} from "@/domain/ports/content.ports";
import { getDb } from "@/infrastructure/db/client";
import { freeAreaActiveSql } from "@/infrastructure/db/free-area-filter";
import {
  blogPosts,
  blogPostTranslations,
  consentRecords,
  contactMessages,
  freeResources,
  freeResourceTranslations,
  institutionalPages,
  institutionalPageTranslations,
  navigationItems,
  siteSettings,
  supportMaterials,
  supportMaterialTranslations,
} from "@/infrastructure/db/schema";

const DEFAULT_SETTINGS: PublicSiteSettings = Object.freeze({
  whatsappEnabled: true,
  whatsappNumber: "5511999990000",
  whatsappMessagePt: "Olá, professora Júlia! Gostaria de saber mais sobre as aulas de Italiano e Português.",
  whatsappMessageIt: "Ciao professoressa Júlia! Vorrei informazioni sui corsi di Italiano e Portoghese.",
  contactEmail: "contato@juliapontes.com.br",
});

function parseBlocks(raw: readonly Record<string, unknown>[]): readonly EditorialBlock[] {
  return raw as unknown as readonly EditorialBlock[];
}

/**
 * Adaptador Drizzle/PostgreSQL da porta `ContentRepositoryPort`.
 */
export class PgContentRepository implements ContentRepositoryPort {
  constructor(private readonly databaseUrl: string) {}

  private db() {
    return getDb(this.databaseUrl).db;
  }

  async listPublishedBlogPosts(input: {
    readonly locale: SupportedLocale;
    readonly discipline?: ContentDiscipline;
    readonly limit?: number;
  }): Promise<readonly BlogPostSummary[]> {
    const whereClause = input.discipline
      ? and(
          eq(blogPosts.status, "PUBLISHED"),
          isNull(blogPosts.deletedAt),
          eq(blogPosts.discipline, input.discipline),
        )
      : and(eq(blogPosts.status, "PUBLISHED"), isNull(blogPosts.deletedAt));

    const posts = await this.db()
      .select()
      .from(blogPosts)
      .where(whereClause)
      .orderBy(desc(blogPosts.publishedAt), desc(blogPosts.createdAt))
      .limit(input.limit ?? 30);

    if (posts.length === 0) {
      return [];
    }

    const postIds = posts.map((p) => p.id);
    const translations = await this.db()
      .select()
      .from(blogPostTranslations)
      .where(inArray(blogPostTranslations.postId, postIds));

    const byPostId = new Map<string, (typeof translations)[number][]>();
    for (const tr of translations) {
      const list = byPostId.get(tr.postId) ?? [];
      list.push(tr);
      byPostId.set(tr.postId, list);
    }

    const summaries: BlogPostSummary[] = [];
    for (const post of posts) {
      const selected = selectTranslationWithFallback(byPostId.get(post.id) ?? [], input.locale);
      if (!selected) continue;
      summaries.push(
        Object.freeze({
          id: post.id,
          discipline: post.discipline,
          coverImagePath: post.coverImagePath,
          readingMinutes: post.readingMinutes,
          publishedAt: post.publishedAt,
          slug: selected.translation.slug,
          title: selected.translation.title,
          excerpt: selected.translation.excerpt,
          resolvedLocale: selected.resolvedLocale,
          isFallback: selected.isFallback,
        }),
      );
    }

    return Object.freeze(summaries);
  }

  async findPublishedBlogPostBySlug(
    slug: string,
    requestedLocale: SupportedLocale,
  ): Promise<BlogPostDetail | null> {
    const matched = await this.db()
      .select({
        post: blogPosts,
        translation: blogPostTranslations,
      })
      .from(blogPostTranslations)
      .innerJoin(blogPosts, eq(blogPostTranslations.postId, blogPosts.id))
      .where(
        and(
          eq(blogPostTranslations.slug, slug),
          eq(blogPosts.status, "PUBLISHED"),
          isNull(blogPosts.deletedAt),
        ),
      )
      .limit(2);

    const firstMatch =
      matched.find((row) => row.translation.locale === requestedLocale) ?? matched[0];
    if (!firstMatch) {
      return null;
    }

    const allTranslations = await this.db()
      .select()
      .from(blogPostTranslations)
      .where(eq(blogPostTranslations.postId, firstMatch.post.id));

    const selected = selectTranslationWithFallback(allTranslations, requestedLocale);
    if (!selected) {
      return null;
    }

    const alternateSlugs: Partial<Record<SupportedLocale, string>> = {};
    for (const tr of allTranslations) {
      alternateSlugs[tr.locale] = tr.slug;
    }

    return Object.freeze({
      id: firstMatch.post.id,
      discipline: firstMatch.post.discipline,
      coverImagePath: firstMatch.post.coverImagePath,
      readingMinutes: firstMatch.post.readingMinutes,
      publishedAt: firstMatch.post.publishedAt,
      slug: selected.translation.slug,
      title: selected.translation.title,
      excerpt: selected.translation.excerpt,
      content: parseBlocks(selected.translation.contentJson),
      richContent: selected.translation.richContentJson ?? null,
      seoTitle: selected.translation.seoTitle,
      seoDescription: selected.translation.seoDescription,
      resolvedLocale: selected.resolvedLocale,
      isFallback: selected.isFallback,
      alternateSlugs: Object.freeze(alternateSlugs),
    });
  }

  async listPublishedBlogSitemapEntries(): Promise<readonly SitemapPostEntry[]> {
    const rows = await this.db()
      .select({
        postId: blogPosts.id,
        updatedAt: blogPosts.updatedAt,
        locale: blogPostTranslations.locale,
        slug: blogPostTranslations.slug,
      })
      .from(blogPosts)
      .innerJoin(blogPostTranslations, eq(blogPostTranslations.postId, blogPosts.id))
      .where(and(eq(blogPosts.status, "PUBLISHED"), isNull(blogPosts.deletedAt)));

    const grouped = new Map<
      string,
      { updatedAt: Date; slugsByLocale: Partial<Record<SupportedLocale, string>> }
    >();

    for (const row of rows) {
      const entry = grouped.get(row.postId) ?? { updatedAt: row.updatedAt, slugsByLocale: {} };
      entry.slugsByLocale[row.locale] = row.slug;
      grouped.set(row.postId, entry);
    }

    return Object.freeze(
      [...grouped.entries()].map(([postId, value]) =>
        Object.freeze({
          postId,
          updatedAt: value.updatedAt,
          slugsByLocale: Object.freeze(value.slugsByLocale),
        }),
      ),
    );
  }

  async getPublishedInstitutionalPage(
    locale: SupportedLocale,
    slug: string,
  ): Promise<InstitutionalPageView | null> {
    const rows = await this.db()
      .select({ page: institutionalPages, translation: institutionalPageTranslations })
      .from(institutionalPages)
      .innerJoin(
        institutionalPageTranslations,
        eq(institutionalPageTranslations.pageId, institutionalPages.id),
      )
      .where(
        and(
          eq(institutionalPages.slug, slug),
          eq(institutionalPages.status, "PUBLISHED"),
          isNull(institutionalPages.deletedAt),
        ),
      );

    const first = rows[0];
    if (!first) {
      return null;
    }

    const selected = selectTranslationWithFallback(
      rows.map((row) => row.translation),
      locale,
    );
    if (!selected) {
      return null;
    }

    return Object.freeze({
      slug: first.page.slug,
      status: first.page.status,
      title: selected.translation.title,
      summary: selected.translation.summary,
      richContent: selected.translation.richContentJson ?? null,
      seoTitle: selected.translation.seoTitle,
      seoDescription: selected.translation.seoDescription,
      updatedAt: first.page.updatedAt,
    });
  }

  async listPublishedInstitutionalPageSlugs(): Promise<readonly string[]> {
    const rows = await this.db()
      .select({ slug: institutionalPages.slug })
      .from(institutionalPages)
      .where(
        and(eq(institutionalPages.status, "PUBLISHED"), isNull(institutionalPages.deletedAt)),
      )
      .orderBy(institutionalPages.slug);

    return Object.freeze(rows.map((row) => row.slug));
  }

  async listPublishedFreeResources(input: {
    readonly locale: SupportedLocale;
    readonly discipline?: ContentDiscipline;
    readonly resourceType?: FreeResourceType;
  }): Promise<readonly FreeResourceItem[]> {
    const conditions = [eq(freeResources.status, "PUBLISHED"), isNull(freeResources.deletedAt)];
    if (input.discipline) {
      conditions.push(eq(freeResources.discipline, input.discipline));
    }
    if (input.resourceType) {
      conditions.push(eq(freeResources.resourceType, input.resourceType));
    }

    const resources = await this.db()
      .select()
      .from(freeResources)
      .where(and(...conditions))
      .orderBy(desc(freeResources.publishedAt), desc(freeResources.createdAt));

    if (resources.length === 0) {
      return [];
    }

    const resourceIds = resources.map((r) => r.id);
    const translations = await this.db()
      .select()
      .from(freeResourceTranslations)
      .where(inArray(freeResourceTranslations.resourceId, resourceIds));

    const byResourceId = new Map<string, (typeof translations)[number][]>();
    for (const tr of translations) {
      const list = byResourceId.get(tr.resourceId) ?? [];
      list.push(tr);
      byResourceId.set(tr.resourceId, list);
    }

    const items: FreeResourceItem[] = [];
    for (const res of resources) {
      const selected = selectTranslationWithFallback(byResourceId.get(res.id) ?? [], input.locale);
      if (!selected) continue;
      items.push(
        Object.freeze({
          id: res.id,
          discipline: res.discipline,
          levelLabel: res.levelLabel,
          resourceType: res.resourceType,
          accessGate: res.accessGate,
          coverImagePath: res.coverImagePath,
          videoProvider: res.videoProvider,
          videoExternalId: res.videoExternalId,
          durationLabel: res.durationLabel,
          hasDownloadableFile: Boolean(res.r2ObjectKey),
          downloadFileName: res.downloadFileName,
          downloadCount: res.downloadCount,
          publishedAt: res.publishedAt,
          slug: selected.translation.slug,
          title: selected.translation.title,
          summary: selected.translation.summary,
          resolvedLocale: selected.resolvedLocale,
          isFallback: selected.isFallback,
        }),
      );
    }

    return Object.freeze(items);
  }

  async findFreeResourceForDownload(
    resourceId: string,
    locale: SupportedLocale,
  ): Promise<StoredFreeResourceDownload | null> {
    const rows = await this.db()
      .select()
      .from(freeResources)
      .where(
        and(
          eq(freeResources.id, resourceId),
          eq(freeResources.status, "PUBLISHED"),
          isNull(freeResources.deletedAt),
        ),
      )
      .limit(1);

    const resource = rows[0];
    if (!resource) {
      const matRows = await this.db()
        .select()
        .from(supportMaterials)
        .where(
          and(
            eq(supportMaterials.id, resourceId),
            eq(supportMaterials.status, "PUBLISHED"),
            // Área Gratuita vigente: flag ligada e `free_area_until` nula ou ≥ hoje (Fase G, #127).
            freeAreaActiveSql(supportMaterials),
            isNull(supportMaterials.deletedAt),
          ),
        )
        .limit(1);
      const mat = matRows[0];
      if (!mat) return null;

      const matTrs = await this.db()
        .select()
        .from(supportMaterialTranslations)
        .where(eq(supportMaterialTranslations.materialId, mat.id));
      const selectedMat = selectTranslationWithFallback(matTrs, locale);
      return Object.freeze({
        id: mat.id,
        accessGate: mat.freeAccessGate,
        r2ObjectKey: mat.r2ObjectKey,
        downloadFileName: mat.downloadFileName ?? "material-juliapontes.pdf",
        title: selectedMat?.translation.title ?? "Material de estudo",
      });
    }

    const translations = await this.db()
      .select()
      .from(freeResourceTranslations)
      .where(eq(freeResourceTranslations.resourceId, resource.id));

    const selected = selectTranslationWithFallback(translations, locale);
    return Object.freeze({
      id: resource.id,
      accessGate: resource.accessGate,
      r2ObjectKey: resource.r2ObjectKey,
      downloadFileName: resource.downloadFileName ?? "material-juliapontes.pdf",
      title: selected?.translation.title ?? "Material de estudo",
    });
  }

  async incrementFreeResourceDownloadCount(resourceId: string): Promise<void> {
    await Promise.all([
      this.db()
        .update(freeResources)
        .set({ downloadCount: sql`${freeResources.downloadCount} + 1` })
        .where(eq(freeResources.id, resourceId)),
      this.db()
        .update(supportMaterials)
        .set({ downloadCount: sql`${supportMaterials.downloadCount} + 1` })
        .where(eq(supportMaterials.id, resourceId)),
    ]);
  }

  /**
   * Lista os itens visíveis de `navigation_items` com o rótulo resolvido no locale
   * pedido, ordenados por `position` (uma única query para cabeçalho + rodapé).
   */
  async listVisibleNavigationItems(locale: SupportedLocale): Promise<readonly StoredNavigationRow[]> {
    const rows = await this.db()
      .select({
        id: navigationItems.id,
        href: navigationItems.href,
        labelPt: navigationItems.labelPt,
        labelIt: navigationItems.labelIt,
        showInHeader: navigationItems.showInHeader,
        showInFooter: navigationItems.showInFooter,
        isVisible: navigationItems.isVisible,
        position: navigationItems.position,
      })
      .from(navigationItems)
      .where(eq(navigationItems.isVisible, true))
      .orderBy(asc(navigationItems.position), asc(navigationItems.createdAt));

    return Object.freeze(
      rows.map((row) =>
        Object.freeze({
          id: row.id,
          href: row.href,
          label: locale === "it" ? row.labelIt : row.labelPt,
          showInHeader: row.showInHeader,
          showInFooter: row.showInFooter,
          isVisible: row.isVisible,
          position: row.position,
        }),
      ),
    );
  }

  async getPublicSiteSettings(): Promise<PublicSiteSettings> {
    const rows = await this.db().select().from(siteSettings);
    const map = new Map<string, unknown>(rows.map((r) => [r.key, r.valueJson]));

    const whatsappEnabled =
      typeof map.get("whatsapp_enabled") === "boolean"
        ? (map.get("whatsapp_enabled") as boolean)
        : DEFAULT_SETTINGS.whatsappEnabled;
    const whatsappNumber =
      typeof map.get("whatsapp_number") === "string"
        ? (map.get("whatsapp_number") as string)
        : DEFAULT_SETTINGS.whatsappNumber;
    const whatsappMessagePt =
      typeof map.get("whatsapp_message_pt") === "string"
        ? (map.get("whatsapp_message_pt") as string)
        : DEFAULT_SETTINGS.whatsappMessagePt;
    const whatsappMessageIt =
      typeof map.get("whatsapp_message_it") === "string"
        ? (map.get("whatsapp_message_it") as string)
        : DEFAULT_SETTINGS.whatsappMessageIt;
    const contactEmail =
      typeof map.get("contact_email") === "string"
        ? (map.get("contact_email") as string)
        : DEFAULT_SETTINGS.contactEmail;

    return Object.freeze({
      whatsappEnabled,
      whatsappNumber,
      whatsappMessagePt,
      whatsappMessageIt,
      contactEmail,
    });
  }

  /**
   * Lê o tema configurável em `site_settings` (`key = 'ui_theme'`); ausência ou JSON
   * inválido cai em `DEFAULT_UI_THEME` (o CSS estático de `tokens.css` segue no HTML).
   */
  async getUiTheme(): Promise<UiThemeConfig> {
    const rows = await this.db()
      .select({ valueJson: siteSettings.valueJson })
      .from(siteSettings)
      .where(eq(siteSettings.key, UI_THEME_SETTING_KEY))
      .limit(1);
    return parseStoredUiTheme(rows[0]?.valueJson);
  }

  async saveContactMessage(input: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
    readonly locale: SupportedLocale;
    readonly subject: string;
    readonly message: string;
    readonly ipHash: string;
  }): Promise<void> {
    await this.db().insert(contactMessages).values({
      id: input.id,
      name: input.name,
      email: input.email,
      locale: input.locale,
      subject: input.subject,
      message: input.message,
      ipHash: input.ipHash,
    });
  }

  async appendConsentRecord(input: {
    readonly id: string;
    readonly userId: string | null;
    readonly consentTokenHash: string | null;
    readonly policyVersion: string;
    readonly locale: SupportedLocale;
    readonly externalMediaAccepted: boolean;
    readonly analyticsAccepted: boolean;
    readonly marketingAccepted: boolean;
  }): Promise<void> {
    await this.db().insert(consentRecords).values({
      id: input.id,
      userId: input.userId,
      consentTokenHash: input.consentTokenHash,
      policyVersion: input.policyVersion,
      locale: input.locale,
      externalMediaAccepted: input.externalMediaAccepted,
      analyticsAccepted: input.analyticsAccepted,
      marketingAccepted: input.marketingAccepted,
    });
  }
}
