import type {
  AccessGate,
  ContentDiscipline,
  ContentStatus,
  FreeResourceType,
  VideoProvider,
} from "@/domain/content/types";
import type { RichTextDoc } from "@/domain/content/rich-doc";

export type CefrLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";
export type QuestionDifficulty = "EASY" | "MEDIUM" | "HARD";
export type TaxonomyEntityType =
  | "BLOG_POST"
  | "SUPPORT_MATERIAL"
  | "PRODUCT"
  | "QUESTION"
  | "ASSESSMENT"
  | "LESSON"
  | "MODULE"
  | "COURSE"
  | "FORMATION";

export interface DisciplineRecord {
  readonly id: string;
  readonly slug: string;
  readonly legacyCode: string | null;
  readonly namePt: string;
  readonly nameIt: string;
  readonly descriptionPt: string | null;
  readonly descriptionIt: string | null;
  readonly position: number;
  readonly isActive: boolean;
  readonly deletedAt?: string | null;
}

export interface CategoryRecord {
  readonly id: string;
  /** Categoria mãe na árvore (`null` = raiz). */
  readonly parentId: string | null;
  readonly disciplineId: string | null;
  readonly slug: string;
  readonly namePt: string;
  readonly nameIt: string;
  readonly descriptionPt: string | null;
  readonly descriptionIt: string | null;
  readonly position: number;
  readonly deletedAt?: string | null;
}

export interface TagRecord {
  readonly id: string;
  readonly slug: string;
  readonly namePt: string;
  readonly nameIt: string;
  readonly deletedAt?: string | null;
}

export interface TaxonomySnapshot {
  readonly disciplines: readonly DisciplineRecord[];
  readonly categories: readonly CategoryRecord[];
  readonly tags: readonly TagRecord[];
}

export interface EntityTaxonomyLinks {
  readonly categoryIds: readonly string[];
  readonly tagIds: readonly string[];
}

export interface SupportMaterialTranslationRecord {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly richContent: RichTextDoc | null;
}

export interface SupportMaterialReference {
  readonly id: string;
  readonly kind: "COURSE";
  readonly title: string;
  readonly moduleTitle?: string | null;
}

export interface SupportMaterialRecord {
  readonly id: string;
  readonly disciplineId: string | null;
  readonly legacyDiscipline: ContentDiscipline;
  readonly cefrLevel: CefrLevel | null;
  readonly levelLabel: string;
  readonly resourceType: FreeResourceType;
  readonly isFreeArea: boolean;
  /** Validade civil `YYYY-MM-DD` (inclusiva) da Área Gratuita; `null` = sem prazo (Fase G, `#127`). */
  readonly freeAreaUntil: string | null;
  readonly freeAccessGate: AccessGate;
  readonly status: ContentStatus;
  readonly coverImagePath: string | null;
  readonly mediaAssetId: string | null;
  readonly videoProvider: VideoProvider | null;
  readonly videoExternalId: string | null;
  readonly externalUrl: string | null;
  readonly durationLabel: string | null;
  readonly r2ObjectKey: string | null;
  readonly downloadFileName: string | null;
  readonly downloadCount: number;
  readonly publishedAt: string | null;
  readonly updatedAt: string;
  readonly deletedAt?: string | null;
  readonly categoryIds: readonly string[];
  readonly tagIds: readonly string[];
  /** Disciplinas N-N (`entity_disciplines` — Estúdio IA v2, M2, `juliapontes#115`). */
  readonly disciplineIds: readonly string[];
  readonly linkedReferences?: readonly SupportMaterialReference[];
  readonly translations: {
    readonly pt?: SupportMaterialTranslationRecord;
    readonly it?: SupportMaterialTranslationRecord;
  };
}
