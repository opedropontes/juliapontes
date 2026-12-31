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
import { taxonomyLabel } from "@/components/admin/taxonomy-multi-helpers";
import type { SupportedLocale } from "@/domain/identity/types";
import type { ContentLinkParentType, ContentLinkRecord } from "@/domain/teaching/types";
import {
  buildAddContentLinkPayload,
  contentLinkCatalogUrl,
  contentLinkDisplayTitle,
  contentLinkQueryUrl,
  extractContentLinkCandidates,
  filterContentLinkCandidates,
  visibleContentLinks,
  type ContentLinkCandidate,
  type ContentLinkKind,
} from "./content-links-helpers";

export type { ContentLinkKind } from "./content-links-helpers";

/** Props do editor genérico de vínculos de conteúdo (Estúdio IA v3, Fase E — `juliapontes#125`). */
export interface ContentLinksEditorProps {
  /** Tipo da entidade-pai (`LESSON`, `MODULE`, `COURSE` ou `FORMATION`). */
  readonly parentType: ContentLinkParentType;
  /** Id da entidade-pai. */
  readonly parentId: string;
  /** Conteúdo gerenciado: `MATERIAL` (Material de Apoio), `EXERCISE_LIST` ou `QUIZ`. */
  readonly kind: ContentLinkKind;
  /** Idioma da interface (`pt` | `it`) para os títulos do catálogo. */
  readonly locale: SupportedLocale;
  /** Vínculos pré-carregados (testes) — quando presente com `initialCandidates`, não busca a API no mount. */
  readonly initialLinks?: readonly ContentLinkRecord[];
  /** Catálogo pré-carregado do kind (testes) — quando presente com `initialLinks`, não busca a API no mount. */
  readonly initialCandidates?: readonly ContentLinkCandidate[];
  /** Desabilita as ações enquanto o formulário dono salva. */
  readonly disabled?: boolean;
}

/**
 * Editor genérico de vínculos de conteúdo dos formulários de Ensino: lista os vínculos do kind
 * selecionado (`GET /api/admin/content-links?parentType=…&parentId=…`), permite remover cada
 * vínculo (`DELETE /api/admin/content-links?id=…`) e adicionar outro pelo
 * `AdminSearchableEntityPicker`, que busca Materiais (`/api/admin/materials`) ou Avaliações
 * (`/api/admin/assessments`, filtradas por `kind`) e envia `POST /api/admin/content-links`
 * (`childType` `SUPPORT_MATERIAL` ou `ASSESSMENT`). Erros do servidor aparecem em toast
 * traduzindo a `messageKey`; a lista mostra estados de carregamento, permissão, erro e vazio.
 *
 * @param props Entidade-pai, kind, locale e opcionais de pré-carga/disabled.
 * @returns `fieldset` com a lista de vínculos e o seletor de candidatos com busca.
 * @throws Nunca lança — falhas de API viram toasts/estado `unavailable`/`loadError`.
 * @example
 * <ContentLinksEditor parentType="FORMATION" parentId={formation.id} kind="QUIZ" locale="pt" />
 */
export function ContentLinksEditor({
  parentType,
  parentId,
  kind,
  locale,
  initialLinks,
  initialCandidates,
  disabled = false,
}: ContentLinksEditorProps) {
  const t = useTranslations("adminStudio.contentLinks");
  const api = useAdminApi();
  const { pushToast } = useAdminToast();
  const hasInitial = initialLinks !== undefined && initialCandidates !== undefined;

  const [links, setLinks] = useState<readonly ContentLinkRecord[]>(initialLinks ?? []);
  const [candidates, setCandidates] = useState<readonly ContentLinkCandidate[]>(
    initialCandidates ?? [],
  );
  const [loading, setLoading] = useState(Boolean(parentId) && !hasInitial);
  const [unavailable, setUnavailable] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState("");
  const [addingId, setAddingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  useEffect(() => {
    if (!parentId || hasInitial) return;
    let cancelled = false;

    void (async () => {
      const [listRes, catalogRes] = await Promise.all([
        adminApiFetch<{ readonly links?: readonly ContentLinkRecord[] }>(
          contentLinkQueryUrl(parentType, parentId),
        ),
        adminApiFetch(contentLinkCatalogUrl(kind)),
      ]);
      if (cancelled) return;
      if (!listRes.ok) {
        if (listRes.status === 403) setUnavailable(true);
        else setLoadError(true);
      } else {
        setLinks(listRes.data?.links ?? []);
      }
      setCandidates(
        catalogRes.ok && catalogRes.data ? extractContentLinkCandidates(kind, catalogRes.data) : [],
      );
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [parentType, parentId, kind, hasInitial]);

  const visible = useMemo(() => visibleContentLinks(links, candidates, kind), [links, candidates, kind]);
  const existingChildIds = useMemo(
    () => new Set(visible.map((item) => item.childId)),
    [visible],
  );
  const filtered = useMemo(
    () => filterContentLinkCandidates(candidates, { query, existingChildIds }),
    [candidates, query, existingChildIds],
  );
  const pickerItems = useMemo<readonly AdminPickerItem[]>(
    () =>
      filtered.map((candidate) => ({
        id: candidate.id,
        title:
          taxonomyLabel(candidate.titlePt, candidate.titleIt, locale).trim() ||
          candidate.id.slice(0, 8),
        alreadyLinked: candidate.alreadyLinked,
      })),
    [filtered, locale],
  );

  async function handleAdd(childId: string): Promise<void> {
    const built = buildAddContentLinkPayload({ parentType, parentId, kind, childId });
    if (!built.ok) return;
    setAddingId(childId);
    try {
      const res = await api.request<{ readonly link?: ContentLinkRecord }>(
        "/api/admin/content-links",
        { method: "POST", body: built.payload },
      );
      const created = res.data?.link;
      if (!res.ok || !created) {
        api.errorToast(res);
        return;
      }
      setLinks((prev) => [...prev, created]);
      pushToast({ tone: "success", title: t("saved") });
    } finally {
      setAddingId(null);
    }
  }

  async function handleRemove(linkId: string): Promise<void> {
    setRemovingId(linkId);
    try {
      const res = await api.request(`/api/admin/content-links?id=${encodeURIComponent(linkId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        api.errorToast(res);
        return;
      }
      setLinks((prev) => prev.filter((link) => link.id !== linkId));
      pushToast({ tone: "success", title: t("removed") });
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <fieldset
      className="space-y-3 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4"
      aria-busy={loading}
    >
      <legend className="text-meta font-semibold uppercase tracking-[0.08em] text-[var(--admin-accent)]">
        {t(`kinds.${kind}`)}
      </legend>

      {unavailable ? (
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
              {t("error")}
            </p>
          ) : null}

          <div className="space-y-2">
            {visible.length === 0 ? (
              <p className="text-meta text-[var(--admin-text-muted)]">{t("empty")}</p>
            ) : (
              <ul aria-label={t(`kinds.${kind}`)} className="space-y-2">
                {visible.map((item) => {
                  const title = contentLinkDisplayTitle(item, locale);
                  return (
                    <li
                      key={item.linkId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/50 px-3 py-2"
                    >
                      <span className="min-w-0 flex-1 truncate text-meta font-medium text-[var(--admin-text)]">
                        {title}
                      </span>
                      <AdminActionButton
                        icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        label={t("remove")}
                        tooltip={`${t("remove")}: ${title}`}
                        variant="outline"
                        disabled={disabled || removingId === item.linkId}
                        onClick={() => void handleRemove(item.linkId)}
                        className="min-h-control-sm px-2.5 text-meta"
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-meta font-medium text-[var(--admin-text)]">{t("add")}</p>
            <AdminSearchableEntityPicker
              searchValue={query}
              onSearchChange={setQuery}
              searchPlaceholder={t("searchPlaceholder")}
              clearSearchLabel={t("clearSearchLabel")}
              items={pickerItems}
              selectLabel={t("pick")}
              alreadyLinkedLabel={t("alreadyLinked")}
              emptyLabel={t("noCandidates")}
              resultsCountLabel={t("resultsCount", { count: filtered.length })}
              loadMoreLabel={t("loadMore")}
              busyId={addingId}
              onSelect={(id) => void handleAdd(id)}
            />
          </div>
        </>
      )}
    </fieldset>
  );
}
