"use client";

import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import {
  AdminActionButton,
  AdminSearchableEntityPicker,
  adminApiFetch,
  useAdminApi,
  useAdminToast,
  type AdminPickerItem,
} from "@/components/admin/ui";
import type { SupportedLocale } from "@/domain/identity/types";
import type {
  PrerequisiteRecord,
  TeachingEntityType,
} from "@/domain/teaching/types";
import { taxonomyLabel } from "@/components/admin/taxonomy-multi-helpers";
import {
  PREREQUISITE_ENTITY_TYPES,
  buildAddPrerequisitePayload,
  buildPrerequisiteIndex,
  extractPrerequisiteCandidates,
  filterPrerequisiteCandidates,
  prerequisiteCatalogUrl,
  prerequisiteDisplayTitle,
  prerequisiteKey,
  type PrerequisiteCandidate,
} from "./prerequisites-helpers";

/** Props do bloco de Pré-requisitos dos formulários de Ensino (Estúdio IA v2, Fase 6b — `juliapontes#117`). */
export interface PrerequisitesEditorProps {
  /** Tipo da entidade-alvo do formulário (`LESSON`, `SUPPORT_MATERIAL`, `ASSESSMENT`, `QUESTION`…). */
  readonly entityType: TeachingEntityType;
  /** Id da entidade-alvo; `null` em item novo (o bloco orienta salvar antes). */
  readonly entityId: string | null;
  /** Idioma da interface (`pt` | `it`) para os títulos do catálogo. */
  readonly locale: SupportedLocale;
  /** Pré-requisitos já configurados (pré-carga/testes) — quando presente, não busca a lista no mount. */
  readonly initialPrerequisites?: readonly PrerequisiteRecord[];
  /** Catálogo de candidatos pré-carregado (testes) — quando presente, não busca os endpoints no mount. */
  readonly initialCandidates?: readonly PrerequisiteCandidate[];
  /** Desabilita as ações enquanto o formulário salva. */
  readonly disabled?: boolean;
}

/**
 * Carrega o catálogo de entidades de todos os tipos (7 endpoints admin em paralelo) e converte
 * cada resposta em candidatos a pré-requisito; tipos com falha são ignorados sem derrubar o bloco.
 *
 * @returns Lista combinada de candidatos de todos os tipos disponíveis.
 * @throws Nunca lança — falhas de rede/HTTP viram lista vazia para o tipo afetado.
 * @example
 * const catalog = await loadPrerequisiteCatalog();
 */
async function loadPrerequisiteCatalog(): Promise<readonly PrerequisiteCandidate[]> {
  const perType = await Promise.all(
    PREREQUISITE_ENTITY_TYPES.map(async (type) => {
      const res = await adminApiFetch(prerequisiteCatalogUrl(type));
      return res.ok && res.data ? extractPrerequisiteCandidates(type, res.data) : [];
    }),
  );
  return perType.flat();
}

/**
 * Bloco "Pré-requisitos" dos formulários de Ensino (`/admin/ensino/{aulas,materiais,listas,quizzes,perguntas}`):
 * lista os pré-requisitos já configurados (título, selo de bloqueio/informativo e remoção via
 * `DELETE /api/admin/prerequisites/[id]`) e permite adicionar outro com busca por tipo de entidade,
 * filtro por texto e checkbox "bloquear acesso" (`POST /api/admin/prerequisites`,
 * `PrerequisitesService` da Fase 6a). Erros do servidor (ciclo, duplicidade, auto-referência)
 * aparecem no toast traduzindo a `messageKey` devolvida.
 *
 * @param props Entidade-alvo (`entityType`, `entityId`), locale e opcionais de pré-carga/disabled.
 * @returns `fieldset` com a lista configurada, o checkbox de bloqueio e o seletor com busca.
 * @throws Nunca lança — falhas de API viram avisos toasts/estado `unavailable`/`loadError`.
 * @example
 * <PrerequisitesEditor entityType="LESSON" entityId={lesson?.id ?? null} locale="pt" disabled={saving} />
 */
export function PrerequisitesEditor({
  entityType,
  entityId,
  locale,
  initialPrerequisites,
  initialCandidates,
  disabled = false,
}: PrerequisitesEditorProps) {
  const t = useTranslations("adminStudio.prerequisites");
  const api = useAdminApi();
  const { pushToast } = useAdminToast();
  const hasInitial = initialPrerequisites !== undefined && initialCandidates !== undefined;

  const [prerequisites, setPrerequisites] = useState<readonly PrerequisiteRecord[]>(
    initialPrerequisites ?? [],
  );
  const [candidates, setCandidates] = useState<readonly PrerequisiteCandidate[]>(
    initialCandidates ?? [],
  );
  const [loading, setLoading] = useState(Boolean(entityId) && !hasInitial);
  const [unavailable, setUnavailable] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [selectedType, setSelectedType] = useState<TeachingEntityType>("LESSON");
  const [query, setQuery] = useState("");
  const [blocksAccess, setBlocksAccess] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  useEffect(() => {
    if (!entityId || hasInitial) return;
    let cancelled = false;

    void (async () => {
      const [listRes, catalog] = await Promise.all([
        adminApiFetch<{ readonly prerequisites?: readonly PrerequisiteRecord[] }>(
          `/api/admin/prerequisites?entityType=${entityType}&entityId=${entityId}`,
        ),
        loadPrerequisiteCatalog(),
      ]);
      if (cancelled) return;
      if (!listRes.ok) {
        if (listRes.status === 403) setUnavailable(true);
        else setLoadError(true);
      } else {
        setPrerequisites(listRes.data?.prerequisites ?? []);
      }
      setCandidates(catalog);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [entityType, entityId, hasInitial]);

  const catalogIndex = useMemo(() => buildPrerequisiteIndex(candidates), [candidates]);
  const existingKeys = useMemo(
    () => new Set(prerequisites.map((p) => prerequisiteKey(p.prerequisiteType, p.prerequisiteId))),
    [prerequisites],
  );
  const filtered = useMemo(
    () =>
      filterPrerequisiteCandidates(candidates, {
        type: selectedType,
        query,
        self: entityId ? { type: entityType, id: entityId } : null,
        existingKeys,
      }),
    [candidates, selectedType, query, entityId, entityType, existingKeys],
  );
  const pickerItems = useMemo<readonly AdminPickerItem[]>(
    () =>
      filtered.map((candidate) => ({
        id: candidate.id,
        title: taxonomyLabel(candidate.titlePt, candidate.titleIt, locale).trim() || candidate.id.slice(0, 8),
        alreadyLinked: candidate.alreadyLinked,
      })),
    [filtered, locale],
  );

  async function handleAdd(prerequisiteId: string): Promise<void> {
    if (!entityId) return;
    const built = buildAddPrerequisitePayload({
      entityType,
      entityId,
      prerequisiteType: selectedType,
      prerequisiteId,
      blocksAccess,
    });
    if (!built.ok) return;
    setAddingId(prerequisiteId);
    try {
      const res = await api.request<{ readonly prerequisite?: PrerequisiteRecord }>(
        "/api/admin/prerequisites",
        { method: "POST", body: built.payload },
      );
      const created = res.data?.prerequisite;
      if (!res.ok || !created) {
        api.errorToast(res);
        return;
      }
      setPrerequisites((prev) => [...prev, created]);
      pushToast({ tone: "success", title: t("addedToast") });
    } finally {
      setAddingId(null);
    }
  }

  async function handleRemove(prerequisiteId: string): Promise<void> {
    setRemovingId(prerequisiteId);
    try {
      const res = await api.request(`/api/admin/prerequisites/${prerequisiteId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        api.errorToast(res);
        return;
      }
      setPrerequisites((prev) => prev.filter((p) => p.id !== prerequisiteId));
      pushToast({ tone: "success", title: t("removedToast") });
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <fieldset className="space-y-3 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4">
      <legend className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
        {t("legend")}
      </legend>

      {entityId === null ? (
        <p className="text-meta text-[var(--admin-text-muted)]">{t("saveFirstHint")}</p>
      ) : unavailable ? (
        <p role="status" className="text-meta text-[var(--admin-text-muted)]">
          {t("unavailable")}
        </p>
      ) : loading && !hasInitial ? (
        <p role="status" className="text-meta text-[var(--admin-text-muted)]">
          {t("loading")}
        </p>
      ) : (
        <>
          {loadError ? (
            <p role="alert" className="text-meta text-[var(--admin-alert)]">
              {t("loadError")}
            </p>
          ) : null}

          <div className="space-y-2">
            <p className="text-meta font-medium text-[var(--admin-text)]">{t("configuredLabel")}</p>
            {prerequisites.length === 0 ? (
              <p className="text-meta text-[var(--admin-text-muted)]">{t("emptyConfigured")}</p>
            ) : (
              <ul aria-label={t("configuredLabel")} className="space-y-2">
                {prerequisites.map((record) => {
                  const title = prerequisiteDisplayTitle(record, catalogIndex, locale);
                  return (
                    <li
                      key={record.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/50 px-3 py-2"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="rounded-pill bg-[var(--admin-accent-soft)] px-2 py-0.5 text-meta font-semibold text-[var(--admin-accent)]">
                          {t(`types.${record.prerequisiteType}`)}
                        </span>
                        <span className="truncate text-meta font-medium text-[var(--admin-text)]">
                          {title}
                        </span>
                        <span
                          className={`rounded-pill px-2 py-0.5 text-meta font-semibold ${
                            record.blocksAccess
                              ? "bg-[var(--admin-alert-soft)] text-[var(--admin-alert)]"
                              : "border border-[var(--admin-border)] bg-[var(--admin-surface)] text-[var(--admin-text-muted)]"
                          }`}
                        >
                          {record.blocksAccess ? t("blockingBadge") : t("advisoryBadge")}
                        </span>
                      </div>
                      <AdminActionButton
                        icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        label={t("removeCta")}
                        tooltip={`${t("removeLabel")}: ${title}`}
                        variant="outline"
                        disabled={disabled || removingId === record.id}
                        onClick={() => void handleRemove(record.id)}
                        className="min-h-control-sm px-2.5 text-meta"
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-meta font-medium text-[var(--admin-text)]">{t("addTitle")}</p>
            <label
              htmlFor="prereq-blocks-access"
              className="inline-flex cursor-pointer items-center gap-2 text-meta text-[var(--admin-text)]"
            >
              <input
                id="prereq-blocks-access"
                type="checkbox"
                checked={blocksAccess}
                disabled={disabled}
                onChange={(event) => setBlocksAccess(event.target.checked)}
                className="h-4 w-4 accent-[var(--admin-accent)]"
              />
              <span>{t("blocksAccessLabel")}</span>
            </label>
            <AdminSearchableEntityPicker
              searchValue={query}
              onSearchChange={setQuery}
              searchPlaceholder={t("searchPlaceholder")}
              clearSearchLabel={t("clearSearchLabel")}
              filters={
                <select
                  id="prereq-type"
                  aria-label={t("typeLabel")}
                  title={t("typeLabel")}
                  value={selectedType}
                  disabled={disabled}
                  onChange={(event) => setSelectedType(event.target.value as TeachingEntityType)}
                  className="jp-input jp-toolbar-select"
                >
                  {PREREQUISITE_ENTITY_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(`types.${type}`)}
                    </option>
                  ))}
                </select>
              }
              items={pickerItems}
              selectLabel={t("addLabel")}
              alreadyLinkedLabel={t("alreadyLinkedLabel")}
              emptyLabel={t("emptyLabel")}
              resultsCountLabel={t("resultsCount", { count: filtered.length })}
              loadMoreLabel={t("loadMoreLabel")}
              busyId={addingId}
              onSelect={(id) => void handleAdd(id)}
            />
          </div>
        </>
      )}
    </fieldset>
  );
}
