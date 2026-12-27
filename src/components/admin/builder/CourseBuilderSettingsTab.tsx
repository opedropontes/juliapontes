"use client";

import { ModuleSwitch, useAdminToast } from "@/components/admin/ui";
import { TaxonomyInlinePicker } from "@/components/admin/TaxonomyInlinePicker";
import { Button } from "@/components/ui/Button";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import type { AdminProductCourseSummary } from "@/domain/admin/types";
import type { AccessGate } from "@/domain/content/types";
import type { TaxonomySnapshot } from "@/domain/taxonomy/types";

export interface CourseBuilderSettingsTabProps {
  readonly product: AdminProductCourseSummary;
  readonly taxonomy: TaxonomySnapshot;
  /** Atualiza o snapshot de taxonomia compartilhado quando uma tag/categoria é criada inline. */
  readonly onTaxonomyChange: (next: TaxonomySnapshot) => void;
}

/**
 * Aba "Configurações & Gratuito" do Construtor de Cursos: flag de disponibilidade na área
 * gratuita (+ gate de acesso), disciplina/categorias/tags do curso (com criação inline) e salvar.
 *
 * @param props Produto, taxonomia atual e callback de alteração da taxonomia.
 * @returns Formulário de metadados do curso.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <CourseBuilderSettingsTab product={product} taxonomy={taxonomy} onTaxonomyChange={onTaxonomyChange} />
 */
export function CourseBuilderSettingsTab({ product, taxonomy, onTaxonomyChange }: CourseBuilderSettingsTabProps) {
  const t = useTranslations("adminStudio");
  const tCb = useTranslations("adminStudio.courseBuilder");
  const { pushToast } = useAdminToast();

  // Metadados do curso (Disciplina, Categorias, Tags, Gratuito)
  const [courseDiscId, setCourseDiscId] = useState<string | null>(
    taxonomy.disciplines[0]?.id ?? null,
  );
  const [courseCatIds, setCourseCatIds] = useState<readonly string[]>([]);
  const [courseTagIds, setCourseTagIds] = useState<readonly string[]>([]);
  const [courseIsFree, setCourseIsFree] = useState(false);
  const [courseFreeGate, setCourseFreeGate] = useState<AccessGate>("PUBLIC");
  const [savingMeta, setSavingMeta] = useState(false);

  const courseId = product.courseId;

  async function handleSaveCourseMeta(e: FormEvent) {
    e.preventDefault();
    if (!courseId) return;
    setSavingMeta(true);
    try {
      const res = await fetch(`/api/admin/courses/${courseId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_course_meta",
          productId: product.id,
          disciplineId: courseDiscId,
          isFreeArea: courseIsFree,
          freeAccessGate: courseFreeGate,
          categoryIds: courseCatIds,
          tagIds: courseTagIds,
        }),
      });
      if (res.ok) {
        pushToast({ tone: "success", title: t("savedSuccess") });
      } else {
        pushToast({ tone: "error", title: tCb("errorGeneric") });
      }
    } finally {
      setSavingMeta(false);
    }
  }

  return (
        <form onSubmit={(e) => void handleSaveCourseMeta(e)} className="max-w-[560px] space-y-5 p-6">
          <div className="space-y-2 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/50 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-body font-medium text-[var(--admin-text)]">
                {t("freeAreaToggleLabel")}
              </span>
              <ModuleSwitch
                checked={courseIsFree}
                label={t("freeAreaToggleLabel")}
                onChange={setCourseIsFree}
              />
            </div>
            <p className="text-meta text-[var(--admin-text-muted)]">{t("freeAreaToggleHint")}</p>
            {courseIsFree ? (
              <select
                aria-label={t("freeAreaToggleLabel")}
                value={courseFreeGate}
                onChange={(e) => setCourseFreeGate(e.target.value as AccessGate)}
                className="jp-input text-meta"
              >
                <option value="PUBLIC">{t("accessGatePublic")}</option>
                <option value="FREE_ACCOUNT">{t("accessGateAccount")}</option>
              </select>
            ) : null}
          </div>

          <TaxonomyInlinePicker
            disciplines={taxonomy.disciplines}
            categories={taxonomy.categories}
            tags={taxonomy.tags}
            selectedDisciplineId={courseDiscId}
            selectedCategoryIds={courseCatIds}
            selectedTagIds={courseTagIds}
            onDisciplineChange={setCourseDiscId}
            onCategoryIdsChange={setCourseCatIds}
            onTagIdsChange={setCourseTagIds}
            onTagCreated={(tag) =>
              onTaxonomyChange({
                ...taxonomy,
                tags: taxonomy.tags.some((tg) => tg.id === tag.id)
                  ? taxonomy.tags
                  : [...taxonomy.tags, tag],
              })
            }
            onCategoryCreated={(cat) =>
              onTaxonomyChange({ ...taxonomy, categories: [...taxonomy.categories, cat] })
            }
          />

          <Button type="submit" disabled={savingMeta}>
            {savingMeta ? t("savingCta") : t("saveCta")}
          </Button>
        </form>
  );
}
