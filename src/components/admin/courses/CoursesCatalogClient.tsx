"use client";

import { CoursesCatalogPanel } from "./CoursesCatalogPanel";
import type {
  AdminCommercialRuleRecord,
  AdminProductCourseSummary,
} from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";
import { useState } from "react";

export interface CoursesCatalogClientProps {
  readonly locale: SupportedLocale;
  readonly initialProducts: readonly AdminProductCourseSummary[];
  readonly initialCommercialRules: readonly AdminCommercialRuleRecord[];
  /** Snapshot de taxonomia usado pelos seletores N-N do formulário de curso. */
  readonly initialTaxonomy: TaxonomySnapshot;
}

/**
 * Cliente de `/admin/ensino/cursos`: mantém o catálogo de produtos/cursos (com recarga após
 * mutações) e entrega ao `CoursesCatalogPanel`. A gestão de módulos e vínculos N-N mora em
 * `/admin/ensino/modulos` (Estúdio IA v2, fase 6b — `juliapontes#117`); o construtor de currículo
 * embutido (`CourseBuilderPanel`) deixou de ser aberto a partir deste catálogo.
 *
 * @param props Catálogo de produtos, regras comerciais e taxonomia pré-carregados.
 * @returns Painel de catálogo de cursos.
 * @throws Nunca lança — erros de API viram toasts no painel.
 * @example
 * <CoursesCatalogClient locale="pt" initialProducts={p} initialCommercialRules={r} initialTaxonomy={tax} />
 */
export function CoursesCatalogClient({
  locale,
  initialProducts,
  initialCommercialRules,
  initialTaxonomy,
}: CoursesCatalogClientProps) {
  const [products, setProducts] = useState<readonly AdminProductCourseSummary[]>(initialProducts);
  const [showTrashCourses, setShowTrashCourses] = useState(false);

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

  return (
    <CoursesCatalogPanel
      locale={locale}
      products={products}
      setProducts={setProducts}
      showTrashCourses={showTrashCourses}
      setShowTrashCourses={setShowTrashCourses}
      refreshCoursesList={refreshCoursesList}
      initialCommercialRules={initialCommercialRules}
      taxonomy={initialTaxonomy}
    />
  );
}
