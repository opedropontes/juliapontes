"use client";

import { Plus, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import {
  AdminActionButton,
  AdminInlineFormPanel,
  AdminListToolbar,
  AdminPagination,
  ConfirmInlineAction,
  EmptyStateCard,
  buildPagedListUrl,
  handleIntegerKeyDown,
  sanitizeIntegerInput,
  useAdminToast,
  useDebouncedValue,
} from "@/components/admin/ui";
import type {
  AdminPagedResult,
  AdminProductCourseSummary,
  AdminStudentRecord,
} from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { AdminPagedListHook } from "@/components/admin/ui";
import { useTranslateKey } from "@/i18n/translate-key";

export interface CommercialStudentsPanelProps {
  readonly locale: SupportedLocale;
  readonly studentsList: AdminPagedListHook<AdminStudentRecord>;
  readonly products: readonly AdminProductCourseSummary[];
  /** Recarrega cupons + lista de alunos (chamado após matrícula/revogação). */
  readonly refreshCommercial: (includeDeletedCoupons?: boolean) => Promise<void>;
  readonly searchStudents: string;
  readonly setSearchStudents: (value: string) => void;
  readonly studentPage: number;
  readonly setStudentPage: (page: number) => void;
  readonly studentPageSize: number;
  readonly setStudentPageSize: (pageSize: number) => void;
}

/**
 * Aba "Alunos e Matrículas" de `/admin/comercial`: listagem paginada no servidor
 * (busca/paginação controladas pelo orquestrador via `useAdminPagedList`) e formulário de
 * matrícula manual / revogação de entitlement.
 *
 * @param props Lista paginada + controles, produtos, locale e `refreshCommercial`.
 * @returns Seção com toolbar, formulário de matrícula manual e lista de alunos.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <CommercialStudentsPanel locale={locale} studentsList={studentsList} products={products}
 *   refreshCommercial={refreshCommercial} searchStudents={searchStudents} setSearchStudents={setSearchStudents}
 *   studentPage={studentPage} setStudentPage={setStudentPage} studentPageSize={studentPageSize}
 *   setStudentPageSize={setStudentPageSize} />
 */
export function CommercialStudentsPanel({
  locale,
  studentsList,
  products,
  refreshCommercial,
  searchStudents,
  setSearchStudents,
  studentPage,
  setStudentPage,
  studentPageSize,
  setStudentPageSize,
}: CommercialStudentsPanelProps) {
  const t = useTranslations();
  const { pushToast } = useAdminToast();
  const translateKey = useTranslateKey();

  const [showEnrollForm, setShowEnrollForm] = useState(false);
  const [enrollUserId, setEnrollUserId] = useState(studentsList.data.items[0]?.id ?? "");
  const [enrollProductId, setEnrollProductId] = useState(products[0]?.id ?? "");
  const [enrollCredits, setEnrollCredits] = useState("0");
  const [enrollStudentSearch, setEnrollStudentSearch] = useState("");
  const enrollStudentQuery = useDebouncedValue(enrollStudentSearch.trim(), 250);
  const [enrollStudentOptions, setEnrollStudentOptions] = useState<readonly AdminStudentRecord[]>(
    studentsList.data.items,
  );
  const [enrollStudentsFetchedQuery, setEnrollStudentsFetchedQuery] = useState<string | null>(null);
  const enrollStudentsLoading =
    showEnrollForm && enrollStudentsFetchedQuery !== enrollStudentQuery;

  useEffect(() => {
    if (!showEnrollForm) return;
    const controller = new AbortController();
    fetch(
      buildPagedListUrl("/api/admin/students", {
        locale,
        q: enrollStudentQuery,
        page: 1,
        pageSize: 20,
      }),
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = (await res.json()) as AdminPagedResult<AdminStudentRecord>;
        if (!Array.isArray(payload.items)) throw new Error("Contrato de paginação inválido");
        setEnrollStudentOptions(payload.items);
        setEnrollUserId((current) =>
          payload.items.some((s) => s.id === current) ? current : (payload.items[0]?.id ?? ""),
        );
        setEnrollStudentsFetchedQuery(enrollStudentQuery);
      })
      .catch((cause: unknown) => {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setEnrollStudentOptions([]);
        setEnrollStudentsFetchedQuery(enrollStudentQuery);
      });
    return () => controller.abort();
  }, [showEnrollForm, enrollStudentQuery, locale]);

  async function handleManualEnroll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enrollUserId || !enrollProductId) return;
    const res = await fetch("/api/admin/enrollments/manual", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: enrollUserId,
        productId: enrollProductId,
        grantCredits: Number(enrollCredits) || 0,
      }),
    });
    const data = (await res.json()) as { readonly error?: { readonly messageKey?: string } };
    if (!res.ok) {
      pushToast({
        tone: "error",
        title: translateKey(data.error?.messageKey ?? "errors.generic"),
      });
      return;
    }
    await refreshCommercial();
    setEnrollCredits("0");
    setShowEnrollForm(false);
    pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
  }

  async function handleRevokeEntitlement(entitlementId: string) {
    const res = await fetch(`/api/admin/enrollments/${entitlementId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "REVOKED" }),
    });
    if (res.ok) {
      await refreshCommercial();
      pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
    } else {
      pushToast({ tone: "error", title: t("errors.generic") });
    }
  }

  const visibleStudents = studentsList.data.items;

  function roleLabel(role: string): string {
    switch (role) {
      case "ADMIN":
        return t("adminStudio.enums.userRole.ADMIN");
      case "SUPPORT_EDITOR":
        return t("adminStudio.enums.userRole.SUPPORT_EDITOR");
      case "STUDENT":
        return t("adminStudio.enums.userRole.STUDENT");
      default:
        return role;
    }
  }

  function entitlementStatusLabel(status: string): string {
    switch (status) {
      case "ACTIVE":
        return t("adminStudio.enums.entitlementStatus.ACTIVE");
      case "REVOKED":
        return t("adminStudio.enums.entitlementStatus.REVOKED");
      case "EXPIRED":
        return t("adminStudio.enums.entitlementStatus.EXPIRED");
      default:
        return status;
    }
  }

  return (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={searchStudents}
            onSearchChange={(val) => {
              setSearchStudents(val);
              setStudentPage(1);
            }}
            searchPlaceholder={t("adminStudio.searchStudentsPlaceholder")}
            totalCount={studentsList.data.total}
            actions={
              !showEnrollForm ? (
                <AdminActionButton
                  icon={<Plus className="h-3.5 w-3.5" />}
                  label={t("adminStudio.toggleManualEnrollCta")}
                  tooltip={t("adminStudio.toggleManualEnrollCta")}
                  variant="primary"
                  onClick={() => setShowEnrollForm(true)}
                />
              ) : null
            }
          />

          {studentsList.error ? (
            <p
              role="alert"
              className="border-b border-[var(--admin-border)] px-4 py-2 text-meta text-[var(--admin-alert)]"
            >
              {t("errors.generic")}
            </p>
          ) : null}

          {showEnrollForm ? (
            <AdminInlineFormPanel
              title={t("adminStudio.manualEnrollTitle")}
              onSubmit={(e) => void handleManualEnroll(e)}
              onCancel={() => setShowEnrollForm(false)}
              cancelLabel={t("adminStudio.cancelCta")}
              submitLabel={t("adminStudio.grantAccessCta")}
            >
              <div className="grid grid-cols-1 gap-4 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4 md:grid-cols-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="enroll-student-search" className="text-meta font-medium">
                    {t("adminStudio.searchStudentsPlaceholder")}
                  </label>
                  <input
                    id="enroll-student-search"
                    type="search"
                    value={enrollStudentSearch}
                    onChange={(e) => setEnrollStudentSearch(e.target.value)}
                    placeholder={t("adminStudio.searchStudentsPlaceholder")}
                    className="jp-input"
                  />
                  <label htmlFor="enroll-student" className="mt-1 text-meta font-medium">
                    {t("adminStudio.studentSelectLabel")}
                  </label>
                  <select
                    id="enroll-student"
                    value={enrollUserId}
                    onChange={(e) => setEnrollUserId(e.target.value)}
                    aria-busy={enrollStudentsLoading}
                    disabled={enrollStudentsLoading || enrollStudentOptions.length === 0}
                    className="jp-input"
                  >
                    {enrollStudentOptions.length === 0 ? (
                      <option value="">{t("adminStudio.emptyStudents")}</option>
                    ) : (
                      enrollStudentOptions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.email})
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="enroll-product" className="text-meta font-medium">
                    {t("adminStudio.productSelectLabel")}
                  </label>
                  <select
                    id="enroll-product"
                    value={enrollProductId}
                    onChange={(e) => setEnrollProductId(e.target.value)}
                    className="jp-input"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.titlePt}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="enroll-credits" className="text-meta font-medium">
                    {t("adminStudio.extraCreditsLabel")}
                  </label>
                  <input
                    id="enroll-credits"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={enrollCredits}
                    onKeyDown={handleIntegerKeyDown}
                    onChange={(e) => setEnrollCredits(sanitizeIntegerInput(e.target.value))}
                    className="jp-input tabular-nums"
                  />
                </div>
              </div>
            </AdminInlineFormPanel>
          ) : null}

          {visibleStudents.length === 0 ? (
            <EmptyStateCard
              icon={<Users className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("adminStudio.emptyStudents")}
              description={t("adminStudio.searchStudentsPlaceholder")}
            />
          ) : (
            <>
              <div
                tabIndex={0}
                role="region"
                aria-label={t("adminStudio.tabStudents")}
                aria-busy={studentsList.loading}
                className="jp-table-wrap rounded-none border-0"
              >
                <table className="text-left text-meta">
                  <caption className="visually-hidden">{t("adminStudio.tabStudents")}</caption>
                  <thead className="text-[var(--color-secondary)]">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.nameEmail")}</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.profile")}</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.credits")}</th>
                      <th scope="col" className="px-4 py-2.5 font-semibold">{t("adminStudio.table.activeAccesses")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-hairline)]">
                    {visibleStudents.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-[var(--color-primary)]">{s.name}</p>
                          <p className="text-[var(--color-secondary)]">{s.email}</p>
                        </td>
                        <td className="px-4 py-3 text-[var(--admin-text-muted)]">
                          {roleLabel(s.role)}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-[var(--color-primary)]">
                          {s.creditBalance}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-2">
                            {s.activeEntitlements.length === 0 ? (
                              <span className="text-[var(--color-secondary)]">—</span>
                            ) : (
                              s.activeEntitlements.map((e) => (
                                <div key={e.id} className="flex flex-wrap items-center gap-2">
                                  <span>
                                    {e.productTitle} ({entitlementStatusLabel(e.status)})
                                  </span>
                                  {e.status === "ACTIVE" ? (
                                    <ConfirmInlineAction
                                      triggerLabel={t("adminStudio.revokeAccessCta")}
                                      triggerSrSuffix={`${s.name} — ${e.productTitle}`}
                                      confirmMessage={t("adminStudio.confirmRevokeMessage")}
                                      confirmLabel={t("adminStudio.confirmDeleteCta")}
                                      cancelLabel={t("adminStudio.cancelCta")}
                                      onConfirm={() => handleRevokeEntitlement(e.id)}
                                      className="min-h-[36px] px-2.5 text-meta"
                                    />
                                  ) : null}
                                </div>
                              ))
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <AdminPagination
                totalItems={studentsList.data.total}
                page={studentPage}
                pageSize={studentPageSize}
                onPageChange={setStudentPage}
                onPageSizeChange={setStudentPageSize}
              />
            </>
          )}
        </section>
  );
}
