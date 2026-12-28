"use client";

import { Link2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { AdminInlineFormPanel, useAdminToast } from "@/components/admin/ui";
import type { AdminLibraryLessonRecord, AdminProductCourseSummary } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { useTranslateKey } from "@/i18n/translate-key";

export interface CoursesLessonAttachFormProps {
  readonly lesson: AdminLibraryLessonRecord;
  readonly products: readonly AdminProductCourseSummary[];
  readonly locale: SupportedLocale;
  readonly onCancel: () => void;
  readonly onAttached: () => void;
}

/**
 * Formulário inline "Anexar a módulo" da biblioteca de aulas: escolher curso → módulo e chamar
 * `POST /api/admin/courses/[courseId]/items` (`action: "attach"`, `itemType: "LESSON"`). A mesma
 * aula pode ser anexada a módulos de quantos cursos existirem; o unique parcial
 * `(module_id, lesson_id)` impede duplicar no mesmo módulo.
 *
 * @param props Aula a anexar, catálogo de cursos/módulos (`AdminProductCourseSummary[]`), locale e callbacks.
 * @returns Painel `AdminInlineFormPanel` com os selects de curso e módulo (ou aviso sem cursos).
 * @throws Nunca lança — falhas de API viram toast com a `messageKey` retornada.
 * @example
 * <CoursesLessonAttachForm lesson={lesson} products={products} locale="pt" onCancel={close} onAttached={reload} />
 */
export function CoursesLessonAttachForm({
  lesson,
  products,
  locale,
  onCancel,
  onAttached,
}: CoursesLessonAttachFormProps) {
  const t = useTranslations("adminStudio.lessons");
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const eligibleProducts = products.filter(
    (product): product is AdminProductCourseSummary & { readonly courseId: string } =>
      Boolean(product.courseId) && product.modules.length > 0,
  );
  const [courseId, setCourseId] = useState(eligibleProducts[0]?.courseId ?? "");
  const [moduleId, setModuleId] = useState(eligibleProducts[0]?.modules[0]?.id ?? "");
  const [attaching, setAttaching] = useState(false);

  const selectedProduct = eligibleProducts.find((product) => product.courseId === courseId) ?? null;
  const lessonTitle =
    locale === "it" ? lesson.titleIt || lesson.titlePt : lesson.titlePt || lesson.titleIt;

  function handleCourseChange(nextCourseId: string) {
    setCourseId(nextCourseId);
    const nextProduct = eligibleProducts.find((product) => product.courseId === nextCourseId);
    setModuleId(nextProduct?.modules[0]?.id ?? "");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!courseId || !moduleId) return;
    setAttaching(true);
    try {
      const res = await fetch(`/api/admin/courses/${courseId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "attach",
          moduleId,
          itemType: "LESSON",
          lessonId: lesson.id,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        readonly error?: { readonly messageKey?: string };
      };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title:
            data.error?.messageKey !== undefined
              ? translateKey(data.error.messageKey)
              : t("attachFailed"),
        });
        return;
      }
      pushToast({ tone: "success", title: t("attachedToast") });
      onAttached();
    } finally {
      setAttaching(false);
    }
  }

  return (
    <AdminInlineFormPanel
      title={t("attachTitle", { title: lessonTitle })}
      submitIcon={<Link2 className="h-3.5 w-3.5" aria-hidden="true" />}
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      onCancel={onCancel}
      cancelLabel={t("cancelCta")}
      submitLabel={t("attachSubmitCta")}
      saving={attaching}
      savingLabel={t("savingCta")}
    >
      {eligibleProducts.length === 0 ? (
        <p className="text-meta text-[var(--admin-text-muted)]">{t("attachNoCourses")}</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="lesson-attach-course" className="text-meta font-medium">
              {t("attachCourseLabel")}
            </label>
            <select
              id="lesson-attach-course"
              value={courseId}
              onChange={(e) => handleCourseChange(e.target.value)}
              className="jp-input"
            >
              <option value="">{t("attachCoursePlaceholder")}</option>
              {eligibleProducts.map((product) => (
                <option key={product.courseId} value={product.courseId}>
                  {locale === "it" ? product.titleIt || product.titlePt : product.titlePt || product.titleIt}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="lesson-attach-module" className="text-meta font-medium">
              {t("attachModuleLabel")}
            </label>
            <select
              id="lesson-attach-module"
              value={moduleId}
              onChange={(e) => setModuleId(e.target.value)}
              className="jp-input"
            >
              <option value="">{t("attachModulePlaceholder")}</option>
              {(selectedProduct?.modules ?? []).map((module) => (
                <option key={module.id} value={module.id}>
                  {locale === "it" ? module.titleIt || module.titlePt : module.titlePt || module.titleIt}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </AdminInlineFormPanel>
  );
}
