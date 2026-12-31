"use client";

import { Plus, UserCheck, UserX } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import {
  AdminActionButton,
  AdminInlineFormPanel,
  AdminListToolbar,
  AdminLoadingStatus,
  AdminPagination,
  buildPagedListUrl,
  ConfirmInlineAction,
  EmptyStateCard,
  useAdminPagedList,
  useAdminToast,
  useDebouncedValue,
} from "@/components/admin/ui";
import type { AdminPagedResult, AdminTeamMemberRecord } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { useTranslateKey } from "@/i18n/translate-key";

export interface AdminTeamClientProps {
  readonly initialData: AdminPagedResult<AdminTeamMemberRecord>;
  readonly actorUserId: string;
  readonly locale: SupportedLocale;
}

/**
 * Gestão de usuários internos do Estúdio (`/admin/usuarios`): busca paginada, convite
 * por e-mail (nome/e-mail/papel/idioma), troca de papel e desativar/reativar.
 * Nunca permite desativar a si mesmo; o servidor bloqueia remover o último ADMIN ativo.
 */
export function AdminTeamClient({ initialData, actorUserId, locale }: AdminTeamClientProps) {
  const t = useTranslations("adminStudio.team");
  const tStudio = useTranslations("adminStudio");
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const [page, setPage] = useState(initialData.page);
  const [pageSize, setPageSize] = useState(initialData.pageSize);
  const url = buildPagedListUrl("/api/admin/admin-users", {
    q: debouncedSearch,
    page,
    pageSize,
  });
  const list = useAdminPagedList<AdminTeamMemberRecord>(initialData, url);

  const [showInvite, setShowInvite] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"ADMIN" | "EDITOR">("EDITOR");
  const [inviteLocale, setInviteLocale] = useState<SupportedLocale>(locale);
  const [saving, setSaving] = useState(false);

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/admin-users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), role, locale: inviteLocale }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        readonly error?: { readonly messageKey?: string };
      };
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "adminStudio.team.errors.inviteFailed"),
        });
        return;
      }
      setShowInvite(false);
      setName("");
      setEmail("");
      setRole("EDITOR");
      list.reload();
      pushToast({ tone: "success", title: t("inviteSuccess") });
    } finally {
      setSaving(false);
    }
  }

  async function patchMember(userId: string, body: Record<string, unknown>) {
    const res = await fetch(`/api/admin/admin-users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as {
      readonly error?: { readonly messageKey?: string };
    };
    if (!res.ok) {
      pushToast({ tone: "error", title: translateKey(data.error?.messageKey ?? "errors.generic") });
      return;
    }
    list.reload();
    pushToast({ tone: "success", title: t("savedSuccess") });
  }

  const members = list.data.items;

  return (
    <section className="flex flex-col gap-4">
      <AdminListToolbar
        searchValue={search}
        onSearchChange={(next) => {
          setSearch(next);
          setPage(1);
        }}
        searchPlaceholder={t("searchPlaceholder")}
        searchAriaLabel={t("searchPlaceholder")}
        totalCount={list.data.total}
        actions={
          <AdminActionButton
            icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            label={t("inviteCta")}
            tooltip={t("inviteTitle")}
            variant="primary"
            onClick={() => setShowInvite(true)}
          />
        }
      />

      {showInvite ? (
        <AdminInlineFormPanel
          title={t("inviteTitle")}
          subtitle={t("inviteSubtitle")}
          onSubmit={(e) => {
            void handleInvite(e);
          }}
          onCancel={() => setShowInvite(false)}
          cancelLabel={tStudio("cancelCta")}
          submitLabel={t("inviteSubmit")}
          saving={saving}
          savingLabel={tStudio("savingCta")}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="team-invite-name" className="text-meta font-medium">
                {t("nameLabel")}
              </label>
              <input
                id="team-invite-name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="jp-input"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="team-invite-email" className="text-meta font-medium">
                {t("emailLabel")}
              </label>
              <input
                id="team-invite-email"
                type="email"
                required
                maxLength={180}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="jp-input"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="team-invite-role" className="text-meta font-medium">
                {t("roleLabel")}
              </label>
              <select
                id="team-invite-role"
                value={role}
                onChange={(e) => setRole(e.target.value === "ADMIN" ? "ADMIN" : "EDITOR")}
                className="jp-input"
              >
                <option value="EDITOR">{t("roleEditor")}</option>
                <option value="ADMIN">{t("roleAdmin")}</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="team-invite-locale" className="text-meta font-medium">
                {t("localeLabel")}
              </label>
              <select
                id="team-invite-locale"
                value={inviteLocale}
                onChange={(e) => setInviteLocale(e.target.value === "it" ? "it" : "pt")}
                className="jp-input"
              >
                <option value="pt">{t("localePt")}</option>
                <option value="it">{t("localeIt")}</option>
              </select>
            </div>
          </div>
        </AdminInlineFormPanel>
      ) : null}

      {members.length === 0 ? (
        <EmptyStateCard
          icon={<UserCheck className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
          title={t("emptyTitle")}
          description={t("emptyDescription")}
        />
      ) : (
        <>
          <AdminLoadingStatus loading={list.loading} />
          <div
            tabIndex={0}
            role="region"
            aria-label={t("title")}
            aria-busy={list.loading}
            className="jp-table-wrap rounded-none border-0"
          >
            <table className="text-left text-meta">
              <caption className="visually-hidden">{t("title")}</caption>
              <thead className="text-[var(--color-secondary)]">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">{t("columns.name")}</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">{t("columns.email")}</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">{t("columns.role")}</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">{t("columns.status")}</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">{t("columns.actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-hairline)]">
                {members.map((member) => {
                  const isSelf = member.id === actorUserId;
                  const disabled = member.disabledAt !== null;
                  return (
                    <tr key={member.id}>
                      <td className="px-4 py-3 font-medium text-[var(--color-primary)]">{member.name}</td>
                      <td className="px-4 py-3 text-[var(--color-secondary)]">{member.email}</td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`${t("roleChangeLabel")}: ${member.name}`}
                          value={member.role}
                          onChange={(e) => {
                            void patchMember(member.id, { role: e.target.value });
                          }}
                          className="jp-input max-w-[170px]"
                        >
                          <option value="EDITOR">{t("roleEditor")}</option>
                          <option value="ADMIN">{t("roleAdmin")}</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-[var(--color-secondary)]">
                        {disabled ? t("statusDisabled") : t("statusActive")}
                      </td>
                      <td className="px-4 py-3">
                        {disabled ? (
                          <AdminActionButton
                            icon={<UserCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                            label={t("enableCta")}
                            tooltip={t("enableCta")}
                            onClick={() => {
                              void patchMember(member.id, { disabled: false });
                            }}
                          />
                        ) : (
                          <ConfirmInlineAction
                            triggerLabel={t("disableCta")}
                            triggerIcon={<UserX className="h-3.5 w-3.5" aria-hidden="true" />}
                            triggerTooltip={isSelf ? t("disablingSelfHint") : t("disableCta")}
                            confirmMessage={t("confirmDisable")}
                            confirmLabel={t("confirmDisableLabel")}
                            cancelLabel={tStudio("cancelCta")}
                            onConfirm={async () => {
                              await patchMember(member.id, { disabled: true });
                            }}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <AdminPagination
            totalItems={list.data.total}
            page={list.data.page}
            pageSize={list.data.pageSize}
            onPageChange={setPage}
            onPageSizeChange={(next) => {
              setPageSize(next);
              setPage(1);
            }}
          />
        </>
      )}
    </section>
  );
}
