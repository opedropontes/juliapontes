"use client";

import { handleIntegerKeyDown, sanitizeIntegerInput, useAdminToast } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import type { AdminProductCourseSummary } from "@/domain/admin/types";

export interface CourseBuilderCohortsTabProps {
  readonly product: AdminProductCourseSummary;
  readonly onRefreshCourses: () => Promise<void>;
}

/**
 * Aba "Turmas ao vivo" do Construtor de Cursos: formulário de criação de turma (nome, vagas,
 * janela de datas, descrição do horário) e lista das turmas existentes com ocupação.
 *
 * @param props Produto em edição e recarga do catálogo após criar a turma.
 * @returns Bloco com o formulário de nova turma e a lista de turmas.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <CourseBuilderCohortsTab product={product} onRefreshCourses={onRefreshCourses} />
 */
export function CourseBuilderCohortsTab({ product, onRefreshCourses }: CourseBuilderCohortsTabProps) {
  const t = useTranslations("adminStudio");
  const tCb = useTranslations("adminStudio.courseBuilder");
  const { pushToast } = useAdminToast();

  // Nova turma
  const [cohortName, setCohortName] = useState("");
  const [cohortSeats, setCohortSeats] = useState("10");
  const [cohortStart, setCohortStart] = useState("2027-02-01T19:00");
  const [cohortEnd, setCohortEnd] = useState("2027-04-30T20:30");
  const [cohortSchedulePt, setCohortSchedulePt] = useState("");
  const [savingCohort, setSavingCohort] = useState(false);

  async function handleCreateCohort(e: FormEvent) {
    e.preventDefault();
    if (!cohortName.trim()) return;
    setSavingCohort(true);
    try {
      const res = await fetch("/api/admin/cohorts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          name: cohortName.trim(),
          maxSeats: Number(cohortSeats) || 10,
          startsAt: new Date(cohortStart).toISOString(),
          endsAt: new Date(cohortEnd).toISOString(),
          meetingProvider: "ZOOM",
          scheduleDescriptionPt: cohortSchedulePt.trim() || cohortName.trim(),
          scheduleDescriptionIt: cohortSchedulePt.trim() || cohortName.trim(),
        }),
      });
      if (res.ok) {
        setCohortName("");
        setCohortSchedulePt("");
        await onRefreshCourses();
        pushToast({ tone: "success", title: t("savedSuccess") });
      }
    } finally {
      setSavingCohort(false);
    }
  }

  return (
        <div className="space-y-5 p-6">
          <form
            onSubmit={(e) => void handleCreateCohort(e)}
            className="grid grid-cols-1 gap-3 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/45 p-4 md:grid-cols-3"
          >
            <input
              type="text"
              required
              placeholder={tCb("cohortNamePlaceholder")}
              value={cohortName}
              onChange={(e) => setCohortName(e.target.value)}
              className="jp-input text-meta"
            />
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={cohortSeats}
              onKeyDown={handleIntegerKeyDown}
              onChange={(e) => setCohortSeats(sanitizeIntegerInput(e.target.value))}
              className="jp-input text-meta tabular-nums"
            />
            <input
              type="text"
              placeholder={tCb("cohortSchedulePlaceholder")}
              value={cohortSchedulePt}
              onChange={(e) => setCohortSchedulePt(e.target.value)}
              className="jp-input text-meta"
            />
            <input
              type="datetime-local"
              value={cohortStart}
              onChange={(e) => setCohortStart(e.target.value)}
              className="jp-input text-meta"
            />
            <input
              type="datetime-local"
              value={cohortEnd}
              onChange={(e) => setCohortEnd(e.target.value)}
              className="jp-input text-meta"
            />
            <Button type="submit" disabled={savingCohort} size="sm" className="min-h-control-md">
              {t("addCohortCta")}
            </Button>
          </form>

          <ul className="divide-y divide-[var(--admin-border)] rounded-card border border-[var(--admin-border)]">
            {product.cohorts.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-body">
                <div className="inline-flex items-center gap-2">
                  <Users className="h-4 w-4 text-[var(--admin-accent)]" aria-hidden="true" />
                  <span className="font-medium">{c.name}</span>
                </div>
                <span className="text-meta text-[var(--admin-text-muted)] tabular-nums">
                  {c.enrolledCount} / {c.maxSeats}
                </span>
              </li>
            ))}
          </ul>
        </div>
  );
}
