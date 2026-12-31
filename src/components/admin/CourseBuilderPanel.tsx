"use client";

import { SegmentedControl, useAdminStudioFocus } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { AdminProductCourseSummary } from "@/domain/admin/types";
import type { AssessmentRecord } from "@/domain/assessments/types";
import type { SupportMaterialRecord, TaxonomySnapshot } from "@/domain/taxonomy/types";
import { CourseBuilderCohortsTab } from "./builder/CourseBuilderCohortsTab";
import { CourseBuilderCurriculumTab } from "./builder/CourseBuilderCurriculumTab";
import { CourseBuilderSettingsTab } from "./builder/CourseBuilderSettingsTab";

export interface CourseBuilderPanelProps {
  readonly product: AdminProductCourseSummary;
  readonly taxonomy: TaxonomySnapshot;
  readonly assessments: readonly AssessmentRecord[];
  readonly materials: readonly SupportMaterialRecord[];
  readonly onTaxonomyChange: (next: TaxonomySnapshot) => void;
  readonly onRefreshCourses: () => Promise<void>;
  readonly onClose: () => void;
}

type BuilderTab = "curriculum" | "settings" | "cohorts";

/**
 * Construtor de Cursos em Modo Estúdio Expandido (`/admin/cursos` → currículo): orquestrador
 * das abas Currículo, Configurações & Gratuito e Turmas ao vivo (DT-07).
 *
 * Ativa o modo estúdio (`useAdminStudioFocus`) enquanto aberto e renderiza a topbar fixa com o
 * seletor de abas; cada aba é um componente em `src/components/admin/builder/`.
 *
 * @param props Produto em edição, taxonomia, avaliações/materiais disponíveis e callbacks.
 * @returns Card do construtor com topbar + painel da aba ativa.
 * @throws Nunca lança.
 * @example
 * <CourseBuilderPanel product={product} taxonomy={taxonomy} assessments={assessments}
 *   materials={materials} onTaxonomyChange={setTaxonomy} onRefreshCourses={refreshCoursesList} onClose={close} />
 */
export function CourseBuilderPanel({
  product,
  taxonomy,
  assessments,
  materials,
  onTaxonomyChange,
  onRefreshCourses,
  onClose,
}: CourseBuilderPanelProps) {
  const tCb = useTranslations("adminStudio.courseBuilder");
  const { setFocusMode } = useAdminStudioFocus();

  const [tab, setTab] = useState<BuilderTab>("curriculum");

  useEffect(() => {
    setFocusMode(true);
    return () => setFocusMode(false);
  }, [setFocusMode]);

  return (
    <div className="jp-bento-card flex min-h-[calc(100dvh-1.5rem)] flex-col overflow-hidden">
      {/* Topbar fixa do Construtor */}
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--admin-border)] bg-[var(--admin-surface)] px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={onClose} className="min-h-control-md">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{tCb("backToCourses")}</span>
          </Button>
          <div className="min-w-0">
            <h1 className="truncate text-block font-semibold text-[var(--admin-text)]">
              {product.titlePt}
            </h1>
            <p className="text-meta text-[var(--admin-text-muted)]">
              {product.modules.length} {tCb("modulesWord")} · {product.cohorts.length} {tCb("cohortsWord")}
            </p>
          </div>
        </div>

        <SegmentedControl<BuilderTab>
          label={tCb("builderNavLabel")}
          value={tab}
          onChange={setTab}
          options={[
            { value: "curriculum", label: tCb("tabCurriculum") },
            { value: "settings", label: tCb("tabSettings") },
            { value: "cohorts", label: tCb("tabCohorts"), badge: product.cohorts.length },
          ]}
        />
      </header>

      {/* ABA CURRÍCULO: Árvore colapsável à esquerda + Editor contextual à direita */}
      {tab === "curriculum" ? (
        <CourseBuilderCurriculumTab
          product={product}
          taxonomy={taxonomy}
          assessments={assessments}
          materials={materials}
          onRefreshCourses={onRefreshCourses}
        />
      ) : null}

      {/* ABA CONFIGURAÇÕES & GRATUITO */}
      {tab === "settings" ? (
        <CourseBuilderSettingsTab
          product={product}
          taxonomy={taxonomy}
          onTaxonomyChange={onTaxonomyChange}
        />
      ) : null}

      {/* ABA TURMAS AO VIVO */}
      {tab === "cohorts" ? (
        <CourseBuilderCohortsTab product={product} onRefreshCourses={onRefreshCourses} />
      ) : null}
    </div>
  );
}
