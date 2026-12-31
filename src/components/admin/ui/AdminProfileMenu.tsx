"use client";

import { User } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { useTranslateKey } from "@/i18n/translate-key";
import { AdminLogoutButton } from "./AdminLogoutButton";
import { adminApiErrorKey, adminApiFetch } from "./admin-api";
import { useAdminToast } from "./AdminToast";
import { SideDrawer } from "./SideDrawer";

/** Perfil de contato do ator exibido/editável no drawer do Estúdio. */
export interface AdminProfileValues {
  readonly name: string;
  readonly contactEmail: string | null;
  readonly phone: string | null;
}

export interface AdminProfileMenuProps {
  /** Iniciais exibidas no monograma do gatilho. */
  readonly initials: string;
  /** Nome exibido no gatilho (rótulo do ator). */
  readonly name: string;
  /** E-mail de login (somente leitura no drawer); `null` quando ausente. */
  readonly email: string | null;
  /** Valores iniciais do formulário de perfil de contato. */
  readonly profile: AdminProfileValues;
  /** Papel do ator (ex.: "Admin") exibido como chip no gatilho. */
  readonly roleBadge?: string;
}

/**
 * Menu de perfil do Estúdio Administrativo: botão com iniciais + nome abre um `SideDrawer`
 * com o formulário de contato (`name`, `contactEmail`, `phone`) que salva via
 * `PATCH /api/account/profile`, dá toast de sucesso e chama `router.refresh()`;
 * o botão "Sair" reusa o `AdminLogoutButton` (`POST /api/auth/logout`).
 *
 * @param props Iniciais, nome, e-mail de login, perfil inicial e papel do ator.
 * @returns Gatilho de perfil + drawer lateral com o formulário e o logout.
 * @throws Nunca lança — falhas da API viram mensagem inline (`role="alert"`) e toast de erro.
 * @example
 * <AdminProfileMenu initials="JA" name="Júlia" email="julia@exemplo.com"
 *   profile={{ name: "Júlia", contactEmail: null, phone: null }} roleBadge="Admin" />
 */
export function AdminProfileMenu({
  initials,
  name,
  email,
  profile,
  roleBadge,
}: AdminProfileMenuProps) {
  const t = useTranslations("adminStudio");
  const translateKey = useTranslateKey();
  const router = useRouter();
  const { pushToast } = useAdminToast();
  const formId = useId();
  const nameId = useId();
  const contactEmailId = useId();
  const phoneId = useId();

  const [open, setOpen] = useState(false);
  const [formName, setFormName] = useState(profile.name);
  const [contactEmail, setContactEmail] = useState(profile.contactEmail ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [saving, setSaving] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  function openDrawer() {
    setFormName(profile.name);
    setContactEmail(profile.contactEmail ?? "");
    setPhone(profile.phone ?? "");
    setErrorKey(null);
    setOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setErrorKey(null);
    const trimmedContactEmail = contactEmail.trim();
    const trimmedPhone = phone.trim();
    const result = await adminApiFetch<{
      readonly name: string;
      readonly contactEmail: string | null;
      readonly phone: string | null;
    }>("/api/account/profile", {
      method: "PATCH",
      body: {
        name: formName.trim(),
        contactEmail: trimmedContactEmail === "" ? null : trimmedContactEmail,
        phone: trimmedPhone === "" ? null : trimmedPhone,
      },
    });
    setSaving(false);
    if (!result.ok) {
      setErrorKey(adminApiErrorKey(result));
      pushToast({ tone: "error", title: t("profile.saveError") });
      return;
    }
    if (result.data) {
      setFormName(result.data.name);
      setContactEmail(result.data.contactEmail ?? "");
      setPhone(result.data.phone ?? "");
    }
    setOpen(false);
    pushToast({ tone: "success", title: t("profile.saved") });
    router.refresh();
  }

  const errorDetail =
    errorKey !== null && errorKey !== "errors.generic" ? translateKey(errorKey) : null;

  return (
    <>
      <button
        type="button"
        onClick={openDrawer}
        aria-haspopup="dialog"
        title={t("profile.title")}
        className="flex min-h-control-lg w-full cursor-pointer items-center gap-2 rounded-control bg-[var(--admin-surface-muted)] px-3 py-2 text-left text-meta transition-colors hover:bg-[var(--admin-border)]/40"
      >
        <span
          aria-hidden="true"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-pill bg-[var(--admin-accent)] text-meta font-semibold text-[var(--admin-on-accent)]"
        >
          {initials}
        </span>
        <span className="min-w-0 flex-1 truncate font-medium text-[var(--admin-text)]">
          {name}
        </span>
        {roleBadge ? (
          <span className="shrink-0 rounded-pill bg-[var(--admin-accent-soft)] px-2 py-0.5 text-meta font-semibold text-[var(--admin-accent)]">
            {roleBadge}
          </span>
        ) : null}
      </button>

      <SideDrawer
        open={open}
        onClose={() => setOpen(false)}
        title={t("profile.title")}
        subtitle={email ?? undefined}
        icon={<User className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
        closeLabel={t("profile.close")}
        footer={
          <>
            <AdminLogoutButton
              label={t("shell.logout")}
              className="mr-auto inline-flex min-h-control-md cursor-pointer items-center justify-center gap-1.5 rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-3 text-meta font-medium text-[var(--admin-text)] transition-colors hover:bg-[var(--admin-surface-muted)] disabled:opacity-60"
            />
            <button
              type="submit"
              form={formId}
              disabled={saving}
              className="inline-flex min-h-control-md cursor-pointer items-center justify-center rounded-control bg-[var(--admin-accent)] px-4 text-meta font-semibold text-[var(--admin-on-accent)] transition-colors hover:bg-[var(--admin-accent-hover)] disabled:opacity-60"
            >
              {saving ? t("profile.saving") : t("profile.save")}
            </button>
          </>
        }
      >
        <form
          id={formId}
          noValidate
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1">
            <label htmlFor={nameId} className="text-meta font-medium text-[var(--admin-text)]">
              {t("profile.name")}
            </label>
            <input
              id={nameId}
              name="name"
              type="text"
              autoComplete="name"
              required
              minLength={2}
              maxLength={120}
              value={formName}
              onChange={(event) => setFormName(event.target.value)}
              className="jp-input"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor={contactEmailId}
              className="text-meta font-medium text-[var(--admin-text)]"
            >
              {t("profile.contactEmail")}
            </label>
            <input
              id={contactEmailId}
              name="contactEmail"
              type="email"
              inputMode="email"
              autoComplete="email"
              maxLength={180}
              value={contactEmail}
              onChange={(event) => setContactEmail(event.target.value)}
              className="jp-input"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={phoneId} className="text-meta font-medium text-[var(--admin-text)]">
              {t("profile.phone")}
            </label>
            <input
              id={phoneId}
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={20}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              className="jp-input"
            />
          </div>

          {errorKey ? (
            <p role="alert" className="text-meta text-[var(--admin-alert)]">
              {t("profile.saveError")}
              {errorDetail ? ` ${errorDetail}` : null}
            </p>
          ) : null}
        </form>
      </SideDrawer>
    </>
  );
}
