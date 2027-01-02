"use client";

import { Download, ExternalLink, FilterX, Mail, UserMinus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatAdminShortDate } from "@/components/admin/commercial/format";
import {
  AdminActionButton,
  AdminActionLink,
  AdminListToolbar,
  AdminLoadingStatus,
  AdminPagination,
  BulkActionsBar,
  BulkCheckbox,
  ConfirmInlineAction,
  EmptyStateCard,
  adminApiFetch,
  buildPagedListUrl,
  useAdminApi,
  useAdminToast,
  useBulkSelection,
  useDebouncedValue,
} from "@/components/admin/ui";
import type { AdminBulkResult } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type {
  NewsletterAdminListResult,
  NewsletterStatus,
  NewsletterSubscriberRecord,
} from "@/domain/newsletter/types";

export interface NewsletterPanelProps {
  /** Primeira página (`page=1&pageSize=20`) e contadores carregados no Server Component. */
  readonly initialData: NewsletterAdminListResult;
  /** Locale da interface (formatação de datas). */
  readonly locale: SupportedLocale;
}

const API_PATH = "/api/admin/newsletter";
const EXPORT_PATH = "/api/admin/newsletter/export";
const DEFAULT_PAGE_SIZE = 20;

const EXPORT_LINK_CLASSES =
  "inline-flex min-h-control-md items-center justify-center gap-2 whitespace-nowrap rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 py-1.5 text-meta font-medium text-[var(--admin-text)] transition-colors hover:bg-[var(--admin-surface-muted)]";

/**
 * Chave i18n da mensagem de sucesso (com `{count}`) de cada ação do lote da Newsletter.
 *
 * @param action `unsubscribe` ou `delete`.
 * @returns Chave em `adminStudio.bulkActions`.
 * @throws Nunca lança.
 * @example
 * newsletterBulkSuccessKey("delete"); // => "adminStudio.bulkActions.deletedCount"
 */
function newsletterBulkSuccessKey(action: "unsubscribe" | "delete"): string {
  return action === "unsubscribe"
    ? "adminStudio.bulkActions.unsubscribedCount"
    : "adminStudio.bulkActions.deletedCount";
}

/**
 * Classes do badge de status conforme o estado da inscrição (cores tokenizadas do Estúdio).
 *
 * @param status Status da inscrição na newsletter.
 * @returns Classes utilitárias do badge.
 * @throws Nunca lança.
 * @example
 * statusBadgeClasses("CONFIRMED"); // => "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]"
 */
function statusBadgeClasses(status: NewsletterStatus): string {
  if (status === "CONFIRMED") return "bg-[var(--admin-positive-soft)] text-[var(--admin-positive)]";
  if (status === "PENDING") return "bg-[var(--admin-accent-soft)] text-[var(--admin-accent)]";
  return "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]";
}

/**
 * Painel real de `/admin/site/newsletter` (Estúdio IA v2, Fase 5 — `juliapontes#113`):
 * cards de contadores por status (`counts`), busca por e-mail (debounced), filtro de status,
 * tabela paginada (`AdminPagination`) e botão de export CSV com os filtros atuais. A
 * primeira página chega pré-carregada do Server Component; mudanças de busca/filtro/página
 * consultam `GET /api/admin/newsletter`.
 *
 * @param props Dados iniciais do servidor + locale.
 * @returns Seção com contadores, toolbar, tabela (com `<caption>` e `<th scope="col">`) e paginação.
 * @throws Nunca lança — falhas de API acendem o aviso de erro preservando os dados anteriores.
 * @example
 * <NewsletterPanel initialData={initial} locale="pt" />
 */
export function NewsletterPanel({ initialData, locale }: NewsletterPanelProps) {
  const t = useTranslations();
  const api = useAdminApi();
  const { pushToast } = useAdminToast();

  const [data, setData] = useState<NewsletterAdminListResult>(initialData);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | NewsletterStatus>("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const debouncedSearch = useDebouncedValue(search, 300);

  const visibleIds = useMemo(() => data.items.map((row) => row.id), [data.items]);
  const sel = useBulkSelection(visibleIds);

  const initialUrl = buildPagedListUrl(API_PATH, {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const initialUrlRef = useRef(initialUrl);
  const hasFetchedRef = useRef(false);

  useEffect(() => {
    const url = buildPagedListUrl(API_PATH, {
      search: debouncedSearch,
      status: statusFilter,
      page,
      pageSize,
    });
    if (!hasFetchedRef.current && url === initialUrlRef.current) {
      return;
    }
    hasFetchedRef.current = true;
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    void api
      .request<NewsletterAdminListResult>(url, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        if (!res.ok || res.data === null) {
          setError(true);
          return;
        }
        setData(res.data);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [api, debouncedSearch, statusFilter, page, pageSize, reloadKey]);

  const exportUrl = buildPagedListUrl(EXPORT_PATH, {
    search: debouncedSearch,
    status: statusFilter,
  });

  const statusLabel = (status: NewsletterStatus): string => {
    if (status === "CONFIRMED") return t("adminStudio.newsletter.statusConfirmed");
    if (status === "PENDING") return t("adminStudio.newsletter.statusPending");
    return t("adminStudio.newsletter.statusUnsubscribed");
  };

  const sourceLabel = (source: string | null): string => {
    if (source === "footer") return t("adminStudio.newsletter.sourceFooter");
    if (source === "page") return t("adminStudio.newsletter.sourcePage");
    return source ?? t("adminStudio.newsletter.sourceOther");
  };

  const formatDate = (iso: string | null): string =>
    iso === null ? t("adminStudio.newsletter.emptyValue") : formatAdminShortDate(iso, locale);

  const counters: ReadonlyArray<{ readonly key: string; readonly label: string; readonly value: number }> = [
    { key: "total", label: t("adminStudio.newsletter.countTotal"), value: data.counts.total },
    { key: "confirmed", label: t("adminStudio.newsletter.countConfirmed"), value: data.counts.confirmed },
    { key: "pending", label: t("adminStudio.newsletter.countPending"), value: data.counts.pending },
    { key: "unsubscribed", label: t("adminStudio.newsletter.countUnsubscribed"), value: data.counts.unsubscribed },
  ];

  const rows: readonly NewsletterSubscriberRecord[] = data.items;
  const hasFilters = debouncedSearch.trim().length > 0 || statusFilter !== "";

  function clearFilters(): void {
    setSearch("");
    setStatusFilter("");
    setPage(1);
  }

  /**
   * Executa a ação em lote nos inscritos selecionados (`POST /api/admin/newsletter/bulk`) e
   * recarrega a página atual para atualizar os contadores por status.
   *
   * @param action `unsubscribe` (UNSUBSCRIBED) ou `delete` (remoção definitiva).
   * @returns Promessa resolvida ao fim do request (sucesso ou erro já sinalizado por toast).
   * @throws Nunca lança — falhas de rede/HTTP viram toast de erro.
   * @example
   * await runBulkAction("unsubscribe"); // POST /api/admin/newsletter/bulk { ids: sel.selectedIds, action: "unsubscribe" }
   */
  async function runBulkAction(action: "unsubscribe" | "delete"): Promise<void> {
    if (sel.count === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      const res = await adminApiFetch<AdminBulkResult>("/api/admin/newsletter/bulk", {
        method: "POST",
        body: { ids: sel.selectedIds, action },
      });
      if (!res.ok || res.data === null) {
        pushToast({ tone: "error", title: t(res.messageKey ?? "errors.generic") });
        return;
      }
      const { updated, failed } = res.data;
      if (failed.length > 0) {
        pushToast({
          tone: updated === 0 ? "error" : "info",
          title: t("adminStudio.bulkActions.partial", { count: updated, failed: failed.length }),
        });
      } else {
        pushToast({
          tone: "success",
          title: t(newsletterBulkSuccessKey(action), { count: updated }),
        });
      }
      sel.clear();
      setReloadKey((key) => key + 1);
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {counters.map((card) => (
          <li
            key={card.key}
            className="rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] px-4 py-3"
          >
            <p className="text-meta text-[var(--admin-text-muted)]">{card.label}</p>
            <p className="mt-1 font-serif text-section tabular-nums text-[var(--admin-text)]">
              {card.value}
            </p>
          </li>
        ))}
      </ul>

      <section className="jp-bento-card overflow-hidden">
        <AdminListToolbar
          searchValue={search}
          onSearchChange={(next) => {
            setSearch(next);
            setPage(1);
          }}
          searchPlaceholder={t("adminStudio.newsletter.searchPlaceholder")}
          searchAriaLabel={t("adminStudio.newsletter.searchPlaceholder")}
          totalCount={data.total}
          filters={
            <>
              {data.items.length > 0 ? (
                <BulkCheckbox
                  checked={sel.allSelected}
                  indeterminate={sel.count > 0 && !sel.allSelected}
                  label={t("adminStudio.bulk.selectAll")}
                  onChange={sel.toggleAll}
                  disabled={bulkBusy}
                />
              ) : null}
              <label className="inline-flex items-center gap-2 text-meta text-[var(--admin-text-muted)]">
                <span className="visually-hidden">{t("adminStudio.newsletter.filterStatusLabel")}</span>
                <select
                  aria-label={t("adminStudio.newsletter.filterStatusLabel")}
                  title={t("adminStudio.newsletter.filterStatusLabel")}
                  value={statusFilter}
                  onChange={(event) => {
                    setStatusFilter(event.target.value as "" | NewsletterStatus);
                    setPage(1);
                  }}
                  className="rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2 py-1.5 text-meta text-[var(--admin-text)]"
                >
                  <option value="">{t("adminStudio.newsletter.filterAll")}</option>
                  <option value="PENDING">{t("adminStudio.newsletter.statusPending")}</option>
                  <option value="CONFIRMED">{t("adminStudio.newsletter.statusConfirmed")}</option>
                  <option value="UNSUBSCRIBED">{t("adminStudio.newsletter.statusUnsubscribed")}</option>
                </select>
              </label>
            </>
          }
          actions={
            <a href={exportUrl} download className={EXPORT_LINK_CLASSES} title={t("adminStudio.newsletter.exportTooltip")}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("adminStudio.newsletter.exportCta")}</span>
            </a>
          }
        />

        {error ? (
          <p
            role="alert"
            className="border-b border-[var(--admin-border)] px-4 py-2 text-meta text-[var(--admin-alert)]"
          >
            {t("errors.generic")}
          </p>
        ) : null}

        <BulkActionsBar count={sel.count} onClear={sel.clear}>
          <AdminActionButton
            icon={<UserMinus className="h-3.5 w-3.5" aria-hidden="true" />}
            label={t("adminStudio.bulkActions.unsubscribe")}
            tooltip={t("adminStudio.bulkActions.unsubscribe")}
            onClick={() => {
              void runBulkAction("unsubscribe");
            }}
            disabled={bulkBusy}
          />
          <ConfirmInlineAction
            triggerLabel={t("adminStudio.bulkActions.delete")}
            triggerTooltip={t("adminStudio.bulkActions.delete")}
            confirmMessage={t("adminStudio.bulkActions.confirmDelete")}
            confirmLabel={t("adminStudio.bulkActions.confirmLabel")}
            cancelLabel={t("adminStudio.cancelCta")}
            loading={bulkBusy}
            onConfirm={() => runBulkAction("delete")}
          />
        </BulkActionsBar>

        <AdminLoadingStatus
          loading={loading}
          label={t("adminStudio.newsletter.loadingLabel")}
        />

        {rows.length === 0 ? (
          <EmptyStateCard
            icon={<Mail className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
            title={
              hasFilters
                ? t("adminStudio.newsletter.emptyFilteredTitle")
                : t("adminStudio.newsletter.emptyTitle")
            }
            description={
              hasFilters
                ? t("adminStudio.newsletter.emptyFilteredDescription")
                : t("adminStudio.newsletter.emptyDescription")
            }
            action={
              hasFilters ? (
                <AdminActionButton
                  icon={<FilterX className="h-3.5 w-3.5" aria-hidden="true" />}
                  label={t("adminStudio.newsletter.clearFilters")}
                  tooltip={t("adminStudio.newsletter.clearFilters")}
                  variant="outline"
                  onClick={clearFilters}
                />
              ) : (
                <AdminActionLink
                  href="/newsletter"
                  icon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
                  label={t("adminStudio.newsletter.emptyCta")}
                  tooltip={t("adminStudio.newsletter.emptyCta")}
                  variant="primary"
                />
              )
            }
          />
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label={t("adminStudio.newsletter.tableCaption")}
            aria-busy={loading}
            className="jp-table-wrap rounded-none border-0"
          >
            <table className="text-left text-meta">
              <caption className="visually-hidden">
                {t("adminStudio.newsletter.tableCaption")}
              </caption>
              <thead className="text-[var(--color-secondary)]">
                <tr>
                  <th scope="col" className="px-4 font-semibold">
                    {t("adminStudio.bulkActions.selectColumn")}
                  </th>
                  <th scope="col" className="px-4 font-semibold">
                    {t("adminStudio.newsletter.columns.email")}
                  </th>
                  <th scope="col" className="px-4 font-semibold">
                    {t("adminStudio.newsletter.columns.status")}
                  </th>
                  <th scope="col" className="px-4 font-semibold">
                    {t("adminStudio.newsletter.columns.locale")}
                  </th>
                  <th scope="col" className="px-4 font-semibold">
                    {t("adminStudio.newsletter.columns.source")}
                  </th>
                  <th scope="col" className="px-4 font-semibold">
                    {t("adminStudio.newsletter.columns.consentAt")}
                  </th>
                  <th scope="col" className="px-4 font-semibold">
                    {t("adminStudio.newsletter.columns.confirmedAt")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-hairline)]">
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4">
                      <BulkCheckbox
                        checked={sel.isSelected(row.id)}
                        label={`${t("adminStudio.bulk.selectRow")}: ${row.email}`}
                        onChange={() => sel.toggle(row.id)}
                        disabled={bulkBusy}
                      />
                    </td>
                    <td className="px-4 font-medium text-[var(--admin-text)]">{row.email}</td>
                    <td className="px-4">
                      <span
                        className={`inline-flex items-center rounded-pill px-2 py-1 font-semibold ${statusBadgeClasses(row.status)}`}
                      >
                        {statusLabel(row.status)}
                      </span>
                    </td>
                    <td className="px-4 text-[var(--admin-text-muted)]">
                      {row.locale === "it"
                        ? t("adminStudio.newsletter.localeIt")
                        : t("adminStudio.newsletter.localePt")}
                    </td>
                    <td className="px-4 text-[var(--admin-text-muted)]">
                      {sourceLabel(row.source)}
                    </td>
                    <td className="px-4 tabular-nums text-[var(--admin-text-muted)]">
                      {formatDate(row.consentAt)}
                    </td>
                    <td className="px-4 tabular-nums text-[var(--admin-text-muted)]">
                      {formatDate(row.confirmedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <AdminPagination
          totalItems={data.total}
          page={data.page}
          pageSize={data.pageSize}
          onPageChange={setPage}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setPage(1);
          }}
        />
      </section>
    </div>
  );
}
