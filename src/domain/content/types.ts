import type { SupportedLocale } from "@/domain/identity/types";

export type ContentDiscipline = "ITALIAN" | "PORTUGUESE" | "CULTURE";
export type ContentStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type FreeResourceType =
  | "VIDEO_LESSON"
  | "PDF_GUIDE"
  | "AUDIO"
  | "EXERCISE_SHEET"
  | "EXTERNAL_LINK";
export type AccessGate = "PUBLIC" | "FREE_ACCOUNT";
export type VideoProvider = "YOUTUBE" | "BUNNY_STREAM" | "CLOUDFLARE_STREAM";

/**
 * Blocos estruturados seguros de conteúdo editorial (validados por Zod — nunca HTML cru).
 */
export type EditorialBlock =
  | {
      readonly type: "paragraph";
      readonly text: string;
      readonly marginalNote?: {
        readonly label: string;
        readonly text: string;
      };
    }
  | {
      readonly type: "heading";
      readonly level: 2 | 3;
      readonly text: string;
    }
  | {
      readonly type: "quote";
      readonly text: string;
      readonly attribution?: string;
    }
  | {
      readonly type: "callout";
      readonly tone: "grammar" | "culture";
      readonly title: string;
      readonly text: string;
    }
  | {
      readonly type: "comparisonTable";
      readonly caption: string;
      readonly leftHeader: string;
      readonly rightHeader: string;
      readonly rows: readonly {
        readonly left: string;
        readonly right: string;
        readonly note?: string;
      }[];
    }
  | {
      readonly type: "media";
      readonly assetId?: string;
      readonly src: string;
      readonly kind: "IMAGE" | "VIDEO_CLIP";
      readonly alt: string;
      readonly caption?: string;
      readonly credit?: string;
    };

export interface BlogPostTranslationRecord {
  readonly locale: SupportedLocale;
  readonly slug: string;
  readonly title: string;
  readonly excerpt: string;
  readonly content: readonly EditorialBlock[];
  readonly seoTitle: string | null;
  readonly seoDescription: string | null;
}

export interface BlogPostSummary {
  readonly id: string;
  readonly discipline: ContentDiscipline;
  readonly coverImagePath: string | null;
  readonly readingMinutes: number;
  readonly publishedAt: Date | null;
  readonly slug: string;
  readonly title: string;
  readonly excerpt: string;
  readonly resolvedLocale: SupportedLocale;
  readonly isFallback: boolean;
}

export interface BlogPostDetail extends BlogPostSummary {
  readonly content: readonly EditorialBlock[];
  readonly richContent?: Readonly<Record<string, unknown>> | null;
  readonly seoTitle: string | null;
  readonly seoDescription: string | null;
  readonly alternateSlugs: Readonly<Partial<Record<SupportedLocale, string>>>;
}

export interface FreeResourceItem {
  readonly id: string;
  readonly discipline: ContentDiscipline;
  readonly levelLabel: string;
  readonly resourceType: FreeResourceType;
  readonly accessGate: AccessGate;
  readonly coverImagePath: string | null;
  readonly videoProvider: VideoProvider | null;
  readonly videoExternalId: string | null;
  readonly durationLabel: string | null;
  readonly hasDownloadableFile: boolean;
  readonly downloadFileName: string | null;
  readonly downloadCount: number;
  readonly publishedAt: Date | null;
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly resolvedLocale: SupportedLocale;
  readonly isFallback: boolean;
}

export interface PublicSiteSettings {
  readonly whatsappEnabled: boolean;
  readonly whatsappNumber: string | null;
  readonly whatsappMessagePt: string;
  readonly whatsappMessageIt: string;
  readonly contactEmail: string;
}

/**
 * Página institucional publicada (ADR-0011 — item 2 do PO) resolvida para um idioma
 * (com fallback automático de tradução) e pronta para render no site público.
 */
export interface InstitutionalPageView {
  readonly slug: string;
  readonly status: ContentStatus;
  readonly title: string;
  readonly summary: string;
  readonly richContent: Readonly<Record<string, unknown>> | null;
  readonly seoTitle: string | null;
  readonly seoDescription: string | null;
  readonly updatedAt: Date;
}

export interface SitemapPostEntry {
  readonly postId: string;
  readonly updatedAt: Date;
  readonly slugsByLocale: Readonly<Partial<Record<SupportedLocale, string>>>;
}

/**
 * Link já resolvido para renderização no cabeçalho/rodapé: itens do banco trazem o
 * rótulo no locale pedido; o fallback padrão traz a chave `nav.*` para `getTranslations`.
 */
export type PublicNavigationLink =
  | { readonly source: "db"; readonly id: string; readonly href: string; readonly label: string }
  | { readonly source: "default"; readonly href: string; readonly labelKey: string };

export interface PublicNavigation {
  readonly header: readonly PublicNavigationLink[];
  readonly footer: readonly PublicNavigationLink[];
}

/**
 * Linha de `navigation_items` com o rótulo já resolvido no locale e as flags de exibição
 * (`showInHeader`/`showInFooter`, substituem `area` — Fase F, #126).
 */
export interface StoredNavigationRow {
  readonly id: string;
  readonly href: string;
  readonly label: string;
  readonly showInHeader: boolean;
  readonly showInFooter: boolean;
  readonly isVisible: boolean;
  readonly position: number;
}

// Tema configurável (`/admin/aparencia` — ADR-0011 §4): tipos inferidos do contrato Zod
// em `theme-schema.ts` (mesmo schema usado pelo default, pelo parser do banco e pela API).
export type {
  UiAdminPalette,
  UiFontFamily,
  UiPalette,
  UiThemeBrand,
  UiThemeConfig,
  UiThemeFonts,
  UiThemePaletteName,
} from "./theme-schema";
