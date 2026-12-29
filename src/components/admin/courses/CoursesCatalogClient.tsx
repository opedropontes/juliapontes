"use client";

import { CourseBuilderPanel } from "@/components/admin/CourseBuilderPanel";
import { CoursesCatalogPanel } from "./CoursesCatalogPanel";
import type {
  AdminCommercialRuleRecord,
  AdminProductCourseSummary,
} from "@/domain/admin/types";
import type { AssessmentRecord } from "@/domain/assessments/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { SupportMaterialRecord, TaxonomySnapshot } from "@/domain/taxonomy/types";
import { useState } from "react";

export interface CoursesCatalogClientProps {
  readonly locale: SupportedLocale;
  readonly initialProducts: readonly AdminProductCourseSummary[];
  readonly initialCommercialRules: readonly AdminCommercialRuleRecord[];
  readonly initialTaxonomy: TaxonomySnapshot;
  readonly initialMaterials: readonly SupportMaterialRecord[];
  readonly initialAssessments: readonly AssessmentRecord[];
}

/**
 * Cliente de `/admin/ensino/cursos`: mantém o catálogo de produtos/cursos e alterna entre
 * a listagem (`CoursesCatalogPanel`) e o construtor de currículo (`CourseBuilderPanel`).
 *
 * @param props Catálogo, regras comerciais, taxonomia, materiais e avaliações pré-carregados.
 * @returns Painel de catálogo ou o construtor quando há um curso em gestão.
 * @throws Nunca lança — erros de API viram toasts nos painéis filhos.
 * @example
 * <CoursesCatalogClient locale="pt" initialProducts={p} initialCommercialRules={r}
 *   initialTaxonomy={tax} initialMaterials={m} initialAssessments={a} />
 */
export function CoursesCatalogClient({
  locale,
  initialProducts,
  initialCommercialRules,
  initialTaxonomy,
  initialMaterials,
  initialAssessments,
}: CoursesCatalogClientProps) {
  const [products, setProducts] = useState<readonly AdminProductCourseSummary[]>(initialProducts);
  const [showTrashCourses, setShowTrashCourses] = useState(false);
  const [taxonomy, setTaxonomy] = useState<TaxonomySnapshot>(initialTaxonomy);
  const [managingProductId, setManagingProductId] = useState<string | null>(null);

  async function refreshCoursesList(includeDeleted = showTrashCourses) {
    const url = includeDeleted ? "/api/admin/courses?includeDeleted=1" : "/api/admin/courses";
    const listRes = await fetch(url, { cache: "no-store" });
    if (listRes.ok) {
      const listData = (await listRes.json()) as {
        readonly products?: readonly AdminProductCourseSummary[];
      };
      setProducts(listData.products ?? []);
    }
  }

  const activeBuilderProduct = managingProductId
    ? (products.find((p) => p.id === managingProductId && Boolean(p.courseId)) ?? null)
    : null;

  if (activeBuilderProduct) {
    return (
      <CourseBuilderPanel
        product={activeBuilderProduct}
        taxonomy={taxonomy}
        assessments={initialAssessments}
        materials={initialMaterials}
        onTaxonomyChange={setTaxonomy}
        onRefreshCourses={refreshCoursesList}
        onClose={() => setManagingProductId(null)}
      />
    );
  }

  return (
    <CoursesCatalogPanel
      locale={locale}
      products={products}
      setProducts={setProducts}
      showTrashCourses={showTrashCourses}
      setShowTrashCourses={setShowTrashCourses}
      refreshCoursesList={refreshCoursesList}
      initialCommercialRules={initialCommercialRules}
      managingProductId={managingProductId}
      setManagingProductId={setManagingProductId}
    />
  );
}
