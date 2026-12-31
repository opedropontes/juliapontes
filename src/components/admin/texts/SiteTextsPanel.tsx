"use client";

import {
  AdminActionButton,
  AdminListToolbar,
  AdminLoadingStatus,
  EmptyStateCard,
} from "@/components/admin/ui";
import type { AdminSiteTextItem, AdminSiteTextsView } from "@/domain/admin/types";
import { Save, SearchX } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import type { SiteTextLocale, SiteTextUpdatePayload } from "./types";

export interface SiteTextsPanelProps {
  readonly data: AdminSiteTextsView;
  readonly namespace: string;
  readonly search: string;
  readonly loading: boolean;
  readonly saving: boolean;
  readonly onNamespaceChange: (next: string) => void;
  readonly onSearchChange: (next: string) => void;
  readonly onSave: (updates: readonly SiteTextUpdatePayload[]) => Promise<boolean>;
  readonly onRestore: (key: string, locale: SiteTextLocale) => Promise<void>;
}

function draftKey(locale: SiteTextLocale, key: string): string {
  return `${locale}:${key}`;
}

function initialDrafts(items: readonly AdminSiteTextItem[]): Record<string, string> {
  const drafts: Record<string, string> = {};
  for (const item of items) {
    drafts[draftKey("pt", item.key)] = item.overridePt ?? "";
    drafts[draftKey("it", item.key)] = item.overrideIt ?? "";
  }
  return drafts;
}

/**
 * Painel "Textos da UI" de `/admin/textos`: filtro por namespace + busca no servidor,
 * tabela chave × PT × IT (padrão + override) e salvamento em lote (`PUT /api/admin/site-texts`).
 * Restaurar o padrão envia `value: null` e remove o override daquela célula.
 *
 * @param props Dados da página, filtros atuais e handlers de persistência.
 * @returns Toolbar de filtros + tabela de textos ou estado vazio.
 * @throws Nunca lança — erros de API são tratados pelo orquestrador (`TextsStudioClient`).
 * @example
 * <SiteTextsPanel data={texts} namespace="nav" search="" loading={false} saving={false} … />
 */
export function SiteTextsPanel({
  data,
  namespace,
  search,
  loading,
  saving,
  onNamespaceChange,
  onSearchChange,
  onSave,
  onRestore,
}: SiteTextsPanelProps) {
  const t = useTranslations("adminStudio.texts");
  // Os rascunhos nascem do conjunto de itens recebido; o orquestrador remonta o painel
  // (`key` por versão dos dados) sempre que o servidor devolve um novo conjunto.
  const [drafts, setDrafts] = useState<Record<string, string>>(() => initialDrafts(data.items));

  const changes = useMemo<readonly SiteTextUpdatePayload[]>(() => {
    const out: SiteTextUpdatePayload[] = [];
    for (const item of data.items) {
      for (const locale of ["pt", "it"] as const) {
        const baseline = (locale === "pt" ? item.overridePt : item.overrideIt) ?? "";
        const current = drafts[draftKey(locale, item.key)] ?? "";
        if (current === baseline) continue;
        const trimmed = current.trim();
        if (trimmed === baseline.trim()) continue;
        out.push({ key: item.key, locale, value: trimmed.length > 0 ? trimmed : null });
      }
    }
    return out;
  }, [data.items, drafts]);

  async function handleSave() {
    await onSave(changes);
  }

  function updateDraft(locale: SiteTextLocale, key: string, value: string) {
    setDrafts((prev) => ({ ...prev, [draftKey(locale, key)]: value }));
  }

  function renderLocaleCell(item: AdminSiteTextItem, locale: SiteTextLocale) {
    const defaultValue = locale === "pt" ? item.defaultPt : item.defaultIt;
    const overrideValue = locale === "pt" ? item.overridePt : item.overrideIt;
    const localeLabel = locale === "pt" ? t("localePt") : t("localeIt");
    const inputId = `site-text-${locale}-${item.key}`;
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-meta text-[var(--color-secondary)]">
          <span className="visually-hidden">{t("defaultLabel")}: </span>
          {defaultValue}
        </p>
        <label htmlFor={inputId} className="visually-hidden">
          {t("overrideInputAria", { key: item.key, locale: localeLabel })}
        </label>
        <input
          id={inputId}
          type="text"
          maxLength={4000}
          value={drafts[draftKey(locale, item.key)] ?? ""}
          placeholder={t("overridePlaceholder")}
          aria-label={t("overrideInputAria", { key: item.key, locale: localeLabel })}
          onChange={(event) => updateDraft(locale, item.key, event.target.value)}
          className="jp-input"
        />
        {overrideValue !== null ? (
          <button
            type="button"
            onClick={() => void onRestore(item.key, locale)}
            disabled={saving}
            aria-label={t("restoreAria", { key: item.key, locale: localeLabel })}
            title={t("restoreAria", { key: item.key, locale: localeLabel })}
            className="self-start text-meta font-medium text-[var(--admin-accent)] underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {t("restoreCta")}
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <section className="flex flex-col gap-4">
      <AdminListToolbar
        searchValue={search}
        onSearchChange={onSearchChange}
        searchPlaceholder={t("searchPlaceholder")}
        searchAriaLabel={t("searchPlaceholder")}
        totalCount={data.items.length}
        filters={
          <div className="flex items-center gap-2">
            <label htmlFor="site-texts-namespace" className="text-meta font-medium text-[var(--admin-text-muted)]">
              {t("namespaceLabel")}
            </label>
            <select
              id="site-texts-namespace"
              value={namespace}
              onChange={(event) => onNamespaceChange(event.target.value)}
              className="jp-input h-[38px] py-0 text-meta"
            >
              {data.namespaces.map((ns) => (
                <option key={ns} value={ns}>
                  {ns}
                </option>
              ))}
            </select>
          </div>
        }
        actions={
          <AdminActionButton
            icon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
            label={saving ? t("savingCta") : t("saveCta")}
            tooltip={t("saveCta")}
            variant="primary"
            disabled={saving || changes.length === 0}
            onClick={() => void handleSave()}
          />
        }
      />

      {data.items.length === 0 && !loading ? (
        <EmptyStateCard
          icon={<SearchX className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
          title={t("emptyTitle")}
          description={t("emptyDescription")}
        />
      ) : (
        <>
          <AdminLoadingStatus loading={loading} />
          <div
            tabIndex={0}
            role="region"
            aria-label={t("title")}
            aria-busy={loading}
            className="jp-table-wrap rounded-none border-0"
          >
            <table className="text-left text-meta">
              <caption className="visually-hidden">{t("tableCaption")}</caption>
              <thead className="text-[var(--color-secondary)]">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    {t("columns.key")}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    {t("columns.pt")}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    {t("columns.it")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-hairline)]">
                {data.items.map((item) => (
                  <tr key={item.key}>
                    <td className="px-4 py-3 align-top">
                      <code className="break-all font-mono text-meta text-[var(--color-primary)]">
                        {item.key}
                      </code>
                    </td>
                    <td className="px-4 py-3 align-top">{renderLocaleCell(item, "pt")}</td>
                    <td className="px-4 py-3 align-top">{renderLocaleCell(item, "it")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
