import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { selectTranslationWithFallback } from "@/domain/content/locale-fallback";
import type { AccessGate, FreeResourceType, VideoProvider } from "@/domain/content/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { CefrLevel } from "@/domain/taxonomy/types";
import { getDb } from "@/infrastructure/db/client";
import {
  assessments,
  blogPosts,
  blogPostTranslations,
  disciplines,
  freeResources,
  freeResourceTranslations,
  products,
  productTranslations,
  supportMaterials,
  supportMaterialTranslations,
} from "@/infrastructure/db/schema";

export type FreeCatalogKind = "ALL" | "MATERIAL" | "ARTICLE" | "COURSE" | "EXERCISE";

export interface UnifiedFreeAreaItem {
  readonly id: string;
  readonly kind: Exclude<FreeCatalogKind, "ALL">;
  readonly resourceType?: FreeResourceType;
  readonly disciplineId: string | null;
  readonly disciplineLabel: string;
  readonly cefrLevel: CefrLevel | null;
  readonly levelLabel: string;
  readonly accessGate: AccessGate;
  readonly title: string;
  readonly summary: string;
  readonly coverImagePath: string | null;
  readonly href: string;
  readonly downloadUrl?: string;
  readonly externalUrl?: string | null;
  readonly mediaAssetId?: string | null;
  readonly videoExternalId?: string | null;
  readonly videoProvider?: VideoProvider | null;
  readonly durationLabel?: string | null;
}

export interface UnifiedFreeAreaResult {
  readonly items: readonly UnifiedFreeAreaItem[];
  readonly disciplines: readonly { readonly id: string; readonly name: string }[];
}

/**
 * Agregador automático da Área Gratuita (`/gratis`):
 * Reúne tudo que estiver publicado e marcado com `is_free_area = true`
 * (Materiais de Apoio, Artigos do Blog, Cursos/Produtos e Listas/Quizzes),
 * evitando qualquer cadastro manual duplicado.
 */
export async function listUnifiedFreeAreaItems(
  databaseUrl: string,
  locale: SupportedLocale,
  filters: {
    readonly kind?: FreeCatalogKind;
    readonly disciplineId?: string;
    readonly cefrLevel?: CefrLevel;
  } = {},
): Promise<UnifiedFreeAreaResult> {
  const db = getDb(databaseUrl).db;

  const [discRows, matRows, legacyRows, postRows, prodRows, assRows] = await Promise.all([
    db.select().from(disciplines).where(and(eq(disciplines.isActive, true), isNull(disciplines.deletedAt))),
    db
      .select()
      .from(supportMaterials)
      .where(
        and(
          eq(supportMaterials.status, "PUBLISHED"),
          eq(supportMaterials.isFreeArea, true),
          isNull(supportMaterials.deletedAt),
        ),
      )
      .orderBy(desc(supportMaterials.publishedAt)),
    db
      .select()
      .from(freeResources)
      .where(and(eq(freeResources.status, "PUBLISHED"), isNull(freeResources.deletedAt)))
      .orderBy(desc(freeResources.publishedAt)),
    db
      .select()
      .from(blogPosts)
      .where(
        and(
          eq(blogPosts.status, "PUBLISHED"),
          eq(blogPosts.isFreeArea, true),
          isNull(blogPosts.deletedAt),
        ),
      )
      .orderBy(desc(blogPosts.publishedAt)),
    db
      .select()
      .from(products)
      .where(
        and(
          eq(products.status, "PUBLISHED"),
          eq(products.isFreeArea, true),
          isNull(products.deletedAt),
        ),
      ),
    db
      .select()
      .from(assessments)
      .where(
        and(
          eq(assessments.status, "PUBLISHED"),
          eq(assessments.isFreeArea, true),
          isNull(assessments.deletedAt),
        ),
      )
      .orderBy(desc(assessments.updatedAt)),
  ]);

  const discMap = new Map(
    discRows.map((d) => [d.id, locale === "it" ? d.nameIt : d.namePt]),
  );
  const discLabel = (id: string | null, fallback = "Italiano") =>
    (id ? discMap.get(id) : undefined) ?? fallback;

  const items: UnifiedFreeAreaItem[] = [];
  const seenMaterialIds = new Set<string>();

  // 1. Materiais de Apoio gratuitos
  if (matRows.length > 0) {
    const trs = await db
      .select()
      .from(supportMaterialTranslations)
      .where(inArray(supportMaterialTranslations.materialId, matRows.map((m) => m.id)));
    const byMat = new Map<string, (typeof trs)[number][]>();
    for (const tr of trs) {
      const list = byMat.get(tr.materialId) ?? [];
      list.push(tr);
      byMat.set(tr.materialId, list);
    }

    for (const m of matRows) {
      seenMaterialIds.add(m.id);
      const picked = selectTranslationWithFallback(byMat.get(m.id) ?? [], locale);
      if (!picked) continue;
      items.push({
        id: m.id,
        kind: "MATERIAL",
        resourceType: m.resourceType,
        disciplineId: m.disciplineId,
        disciplineLabel: discLabel(m.disciplineId, m.legacyDiscipline === "PORTUGUESE" ? "Português" : "Italiano"),
        cefrLevel: m.cefrLevel,
        levelLabel: m.levelLabel,
        accessGate: m.freeAccessGate,
        title: picked.translation.title,
        summary: picked.translation.summary,
        coverImagePath: m.coverImagePath,
        href: m.r2ObjectKey
          ? `/api/free-resources/${m.id}/download?locale=${locale}`
          : m.mediaAssetId
            ? `/api/media/${m.mediaAssetId}`
            : m.externalUrl ?? "/gratis",
        downloadUrl: m.r2ObjectKey
          ? `/api/free-resources/${m.id}/download?locale=${locale}`
          : m.mediaAssetId && m.resourceType !== "AUDIO"
            ? `/api/media/${m.mediaAssetId}`
            : undefined,
        externalUrl: m.externalUrl,
        mediaAssetId: m.mediaAssetId,
        videoExternalId: m.videoExternalId,
        videoProvider: m.videoProvider,
        durationLabel: m.durationLabel,
      });
    }
  }

  // Fallback para free_resources legados ainda não presentes em support_materials
  const unmigratedLegacy = legacyRows.filter((l) => !seenMaterialIds.has(l.id));
  if (unmigratedLegacy.length > 0) {
    const trs = await db
      .select()
      .from(freeResourceTranslations)
      .where(inArray(freeResourceTranslations.resourceId, unmigratedLegacy.map((l) => l.id)));
    const byRes = new Map<string, (typeof trs)[number][]>();
    for (const tr of trs) {
      const list = byRes.get(tr.resourceId) ?? [];
      list.push(tr);
      byRes.set(tr.resourceId, list);
    }
    for (const r of unmigratedLegacy) {
      const picked = selectTranslationWithFallback(byRes.get(r.id) ?? [], locale);
      if (!picked) continue;
      items.push({
        id: r.id,
        kind: "MATERIAL",
        resourceType: r.resourceType,
        disciplineId: null,
        disciplineLabel: r.discipline === "PORTUGUESE" ? "Português" : "Italiano",
        cefrLevel: null,
        levelLabel: r.levelLabel,
        accessGate: r.accessGate,
        title: picked.translation.title,
        summary: picked.translation.summary,
        coverImagePath: r.coverImagePath,
        href: `/api/free-resources/${r.id}/download?locale=${locale}`,
        downloadUrl: r.r2ObjectKey ? `/api/free-resources/${r.id}/download?locale=${locale}` : undefined,
        videoExternalId: r.videoExternalId,
        videoProvider: r.videoProvider,
        durationLabel: r.durationLabel,
      });
    }
  }

  // 2. Artigos marcados como gratuitos
  if (postRows.length > 0) {
    const trs = await db
      .select()
      .from(blogPostTranslations)
      .where(inArray(blogPostTranslations.postId, postRows.map((p) => p.id)));
    const byPost = new Map<string, (typeof trs)[number][]>();
    for (const tr of trs) {
      const list = byPost.get(tr.postId) ?? [];
      list.push(tr);
      byPost.set(tr.postId, list);
    }
    for (const p of postRows) {
      const picked = selectTranslationWithFallback(byPost.get(p.id) ?? [], locale);
      if (!picked) continue;
      items.push({
        id: p.id,
        kind: "ARTICLE",
        disciplineId: p.disciplineId,
        disciplineLabel: discLabel(p.disciplineId, p.discipline === "PORTUGUESE" ? "Português" : "Italiano"),
        cefrLevel: null,
        levelLabel: `${p.readingMinutes} min`,
        accessGate: p.freeAccessGate,
        title: picked.translation.title,
        summary: picked.translation.excerpt,
        coverImagePath: p.coverImagePath,
        href: `/blog/${picked.translation.slug}`,
      });
    }
  }

  // 3. Cursos marcados como gratuitos
  if (prodRows.length > 0) {
    const trs = await db
      .select()
      .from(productTranslations)
      .where(inArray(productTranslations.productId, prodRows.map((p) => p.id)));
    const byProd = new Map<string, (typeof trs)[number][]>();
    for (const tr of trs) {
      const list = byProd.get(tr.productId) ?? [];
      list.push(tr);
      byProd.set(tr.productId, list);
    }
    for (const p of prodRows) {
      const picked = selectTranslationWithFallback(byProd.get(p.id) ?? [], locale);
      if (!picked) continue;
      items.push({
        id: p.id,
        kind: "COURSE",
        disciplineId: p.disciplineId,
        disciplineLabel: discLabel(p.disciplineId, p.discipline === "PORTUGUESE" ? "Português" : "Italiano"),
        cefrLevel: p.level === "ALL" ? null : (p.level as CefrLevel),
        levelLabel: p.level,
        accessGate: p.freeAccessGate,
        title: picked.translation.title,
        summary: picked.translation.subtitle,
        coverImagePath: p.coverImagePath,
        href: `/cursos/${picked.translation.slug}`,
      });
    }
  }

  // 4. Listas de Exercícios & Quizzes gratuitos
  for (const a of assRows) {
    const title = locale === "it" ? (a.titleIt ?? a.titlePt ?? "") : (a.titlePt ?? a.titleIt ?? "");
    const summary =
      locale === "it"
        ? (a.descriptionIt ?? a.descriptionPt ?? "Esercizio interattivo gratuito.")
        : (a.descriptionPt ?? a.descriptionIt ?? "Lista interativa gratuita para praticar agora.");
    items.push({
      id: a.id,
      kind: "EXERCISE",
      disciplineId: a.disciplineId,
      disciplineLabel: discLabel(a.disciplineId),
      cefrLevel: a.cefrLevel,
      levelLabel: a.cefrLevel ?? "A1–C2",
      accessGate: a.freeAccessGate,
      title,
      summary,
      coverImagePath: null,
      href: `/gratis/exercicios/${a.slug}`,
    });
  }

  const filtered = items.filter((item) => {
    if (filters.kind && filters.kind !== "ALL" && item.kind !== filters.kind) return false;
    if (filters.disciplineId && item.disciplineId !== filters.disciplineId) return false;
    if (filters.cefrLevel && item.cefrLevel !== filters.cefrLevel) return false;
    return true;
  });

  return {
    items: filtered,
    disciplines: discRows.map((d) => ({
      id: d.id,
      name: locale === "it" ? d.nameIt : d.namePt,
    })),
  };
}
