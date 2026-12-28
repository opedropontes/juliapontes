"use client";

import { useTranslations } from "next-intl";
import { useTranslateKey } from "@/i18n/translate-key";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { formatBrlCents } from "@/domain/billing/pricing";
import type { OrderStatus, UserBillingSummary } from "@/domain/catalog/types";
import type { PublicUserProfile, SupportedLocale } from "@/domain/identity/types";
import type { UserContactProfile } from "@/domain/ports/identity-repository.port";
import { Link, useRouter } from "@/i18n/navigation";
import { ProfileForm } from "./ProfileForm";

export interface AccountPanelClientProps {
  readonly locale: SupportedLocale;
  readonly user: PublicUserProfile;
  readonly twoFactorVerified: boolean;
  readonly billingSummary: UserBillingSummary;
  readonly contactProfile?: UserContactProfile | null;
}

export function AccountPanelClient({
  locale,
  user,
  twoFactorVerified,
  billingSummary,
  contactProfile = null,
}: AccountPanelClientProps) {
  const t = useTranslations();
  const router = useRouter();

  const [signingOut, setSigningOut] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportDone, setExportDone] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmationPhrase, setConfirmationPhrase] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const translateKey = useTranslateKey();

  const roleLabel =
    user.role === "ADMIN"
      ? t("auth.account.roleAdmin")
      : user.role === "EDITOR"
        ? t("auth.account.roleEditor")
        : t("auth.account.roleStudent");

  async function handleSignOut() {
    setSigningOut(true);
    setErrorKey(null);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/entrar");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  async function handleExportData() {
    setExporting(true);
    setErrorKey(null);
    setExportDone(false);
    try {
      const response = await fetch("/api/account/lgpd/export", { method: "POST" });
      if (!response.ok) {
        const errData = (await response.json()) as {
          readonly error?: { readonly messageKey?: string };
        };
        setErrorKey(errData.error?.messageKey ?? "errors.generic");
        return;
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "meus-dados-juliapontes.json";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setExportDone(true);
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setExporting(false);
    }
  }

  async function handleDeleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeleting(true);
    setErrorKey(null);
    try {
      const response = await fetch("/api/account/lgpd/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmationPhrase,
          ...(user.hasPassword ? { currentPassword } : {}),
          ...(user.twoFactorEnabled ? { totpCode } : {}),
        }),
      });

      const data = (await response.json()) as {
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok) {
        setErrorKey(data.error?.messageKey ?? "errors.generic");
        return;
      }

      router.push("/entrar");
      router.refresh();
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setDeleting(false);
    }
  }

  const orderStatusLabel = (status: OrderStatus): string => {
    switch (status) {
      case "PAID":
        return t("billing.statusPaid");
      case "PENDING":
        return t("billing.statusPending");
      case "REFUNDED":
        return t("billing.statusRefunded");
      case "CHARGEBACK":
        return t("billing.statusChargeback");
      case "CANCELED":
        return t("billing.statusCanceled");
      case "FAILED":
        return t("billing.statusFailed");
    }
  };

  return (
    <div className="flex flex-col gap-8">
      {errorKey ? (
        <EditorialCallout tone="danger" role="alert">
          {translateKey(errorKey)}
        </EditorialCallout>
      ) : null}

      {/* Perfil de contato (nome, e-mail de contato e telefone) — alunos e usuários gratuitos */}
      <ProfileForm
        initial={{
          name: user.name,
          email: user.email,
          contactEmail: contactProfile?.contactEmail ?? null,
          phone: contactProfile?.phone ?? null,
          hasCpf: contactProfile?.hasCpf ?? false,
        }}
      />

      {/* Acessos, cursos adquiridos e créditos de aulas particulares */}
      <section className="flex flex-col gap-5 border-b border-[var(--color-hairline)] pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-block font-semibold text-[var(--color-primary)]">
            {t("billing.accountSectionTitle")}
          </h2>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="rounded-pill bg-[var(--color-subtle)] px-3 py-1 text-meta font-medium text-[var(--color-primary)] tabular-nums">
              {t("billing.creditsBalanceLabel")}:{" "}
              <strong className="text-[var(--color-brand-primary)]">
                {t("billing.creditsCount", { count: billingSummary.availableLessonCredits })}
              </strong>
            </div>
            <Link
              href="/aluno/agenda"
              className="rounded-sm border border-[var(--color-hairline)] bg-[var(--color-surface)] px-3.5 py-1.5 text-meta font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
            >
              {t("booking.openScheduleCta")} →
            </Link>
            <Link
              href="/aluno"
              className="rounded-sm bg-[var(--color-brand-primary)] px-3.5 py-1.5 text-meta font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
            >
              {t("lms.openWorkspaceCta")} →
            </Link>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="text-meta font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
            {t("billing.activeAccessesTitle")}
          </h3>
          {billingSummary.entitlements.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-4">
              <p className="text-body text-[var(--color-secondary)]">
                {t("billing.noAccessesYet")}
              </p>
              <Link
                href="/cursos"
                className="text-body font-medium text-[var(--color-brand-primary)] underline underline-offset-4"
              >
                {t("billing.exploreCatalogCta")} →
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--color-hairline)] rounded-sm border border-[var(--color-hairline)] bg-[var(--color-canvas)]">
              {billingSummary.entitlements.map((ent) => (
                <li
                  key={ent.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div>
                    <Link
                      href={`/cursos/${ent.productSlug}`}
                      className="text-body font-medium text-[var(--color-primary)] hover:text-[var(--color-brand-primary)]"
                    >
                      {ent.productTitle}
                    </Link>
                    {ent.cohortName ? (
                      <p className="text-meta text-[var(--color-secondary)]">{ent.cohortName}</p>
                    ) : null}
                  </div>
                  <span className="rounded-pill bg-[var(--color-success-bg)] px-2.5 py-0.5 text-meta font-semibold text-[var(--color-success-text)]">
                    {t("billing.statusPaid")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {billingSummary.recentOrders.length > 0 ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-meta font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
              {t("billing.recentOrdersTitle")}
            </h3>
            <ul className="divide-y divide-[var(--color-hairline)] rounded-sm border border-[var(--color-hairline)] bg-[var(--color-canvas)]">
              {billingSummary.recentOrders.map((ord) => (
                <li
                  key={ord.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-body"
                >
                  <div>
                    <p className="font-medium text-[var(--color-primary)]">{ord.productTitle}</p>
                    <p className="text-meta text-[var(--color-secondary)] tabular-nums">
                      {formatBrlCents(ord.totalCents, locale)} ·{" "}
                      {ord.paymentMethod === "PIX"
                        ? t("billing.methodPix")
                        : ord.paymentMethod === "CREDIT_CARD"
                          ? t("billing.methodCard")
                          : t("billing.methodBoleto")}
                    </p>
                  </div>
                  <span className="rounded-pill bg-[var(--color-subtle)] px-2.5 py-0.5 text-meta font-semibold text-[var(--color-primary)]">
                    {orderStatusLabel(ord.status)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-4 border-b border-[var(--color-hairline)] pb-6">
        <h2 className="text-block font-semibold text-[var(--color-primary)]">
          {t("auth.account.profileSection")}
        </h2>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-meta font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
              {t("auth.register.nameLabel")}
            </dt>
            <dd className="mt-1 text-body font-medium text-[var(--color-primary)]">{user.name}</dd>
          </div>
          <div>
            <dt className="text-meta font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
              {t("auth.login.emailLabel")}
            </dt>
            <dd className="mt-1 text-body font-medium text-[var(--color-primary)]">{user.email}</dd>
          </div>
          <div>
            <dt className="text-meta font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
              {t("auth.account.roleLabel")}
            </dt>
            <dd className="mt-1 text-body text-[var(--color-primary)]">{roleLabel}</dd>
          </div>
          <div>
            <dt className="text-meta font-semibold uppercase tracking-wide text-[var(--color-secondary)]">
              Status
            </dt>
            <dd className="mt-1">
              <span
                className={
                  user.emailVerified
                    ? "inline-flex rounded-pill bg-[var(--color-success-bg)] px-2.5 py-0.5 text-meta font-semibold text-[var(--color-success-text)]"
                    : "inline-flex rounded-pill bg-[var(--color-warning-bg)] px-2.5 py-0.5 text-meta font-semibold text-[var(--color-warning-text)]"
                }
              >
                {user.emailVerified
                  ? t("auth.account.emailStatusVerified")
                  : t("auth.account.emailStatusPending")}
              </span>
            </dd>
          </div>
        </dl>
      </section>

      <section className="flex flex-col gap-4 border-b border-[var(--color-hairline)] pb-6">
        <h2 className="text-block font-semibold text-[var(--color-primary)]">
          {t("auth.account.securitySection")}
        </h2>
        <p className="text-body text-[var(--color-secondary)]">
          {user.twoFactorEnabled
            ? t("auth.account.twoFactorActive")
            : t("auth.account.twoFactorInactive")}
          {user.twoFactorEnabled && twoFactorVerified ? " · ✓" : ""}
        </p>

        <div className="flex flex-wrap gap-3">
          <Link
            href="/2fa"
            className="rounded-sm border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-2 text-body font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
          >
            {t("auth.account.manageTwoFactor")}
          </Link>

          {user.role === "ADMIN" || user.role === "EDITOR" ? (
            <Link
              href="/admin"
              className="rounded-sm bg-[var(--color-brand-secondary)] px-4 py-2 text-body font-medium text-[var(--color-onbrand)]"
            >
              {t("auth.account.openAdminStudio")}
            </Link>
          ) : null}

          <Button
            type="button"
            variant="outline"
            loading={signingOut}
            loadingText={t("auth.account.signingOut")}
            onClick={() => void handleSignOut()}
          >
            {t("auth.account.signOut")}
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-block font-semibold text-[var(--color-primary)]">
          {t("auth.account.privacySection")}
        </h2>
        <p className="text-body leading-6 text-[var(--color-secondary)]">
          {t("auth.account.privacyBody")}
        </p>

        {exportDone ? (
          <EditorialCallout tone="success" role="status">
            {t("auth.account.exportSuccess")}
          </EditorialCallout>
        ) : null}

        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant="outline"
            loading={exporting}
            loadingText={t("auth.account.exporting")}
            onClick={() => void handleExportData()}
          >
            {t("auth.account.exportCta")}
          </Button>

          {!confirmOpen ? (
            <Button type="button" variant="danger" onClick={() => setConfirmOpen(true)}>
              {t("auth.account.deleteTitle")}
            </Button>
          ) : null}
        </div>

        {confirmOpen ? (
          <form
            onSubmit={(e) => void handleDeleteAccount(e)}
            className="mt-2 flex flex-col gap-4 rounded-sm border border-[var(--color-danger-text)] bg-[var(--color-danger-bg)] p-5"
          >
            <p className="text-body font-semibold text-[var(--color-danger-text)]">
              {t("auth.account.deleteTitle")}
            </p>
            <p className="text-meta leading-5 text-[var(--color-primary)]">
              {t("auth.account.deleteBody")}
            </p>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="delete-confirm-phrase"
                className="text-meta font-semibold text-[var(--color-primary)]"
              >
                {t("auth.account.deleteConfirmLabel")}
              </label>
              <input
                id="delete-confirm-phrase"
                name="confirmationPhrase"
                type="text"
                required
                value={confirmationPhrase}
                onChange={(e) => setConfirmationPhrase(e.target.value)}
                className="jp-input"
              />
            </div>

            {user.hasPassword ? (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="delete-current-password"
                  className="text-meta font-semibold text-[var(--color-primary)]"
                >
                  {t("auth.account.deletePasswordLabel")}
                </label>
                <PasswordInput
                  id="delete-current-password"
                  name="currentPassword"
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  showLabel={t("auth.common.showPassword")}
                  hideLabel={t("auth.common.hidePassword")}
                  showAriaLabel={t("auth.common.showPasswordAria")}
                  hideAriaLabel={t("auth.common.hidePasswordAria")}
                />
              </div>
            ) : null}

            {user.twoFactorEnabled ? (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="delete-totp-code"
                  className="text-meta font-semibold text-[var(--color-primary)]"
                >
                  {t("auth.account.deleteCodeLabel")}
                </label>
                <input
                  id="delete-totp-code"
                  name="totpCode"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  className="jp-input"
                />
              </div>
            ) : null}

            <div className="flex flex-wrap gap-3">
              <Button
                type="submit"
                variant="danger"
                loading={deleting}
                loadingText={t("auth.account.deleting")}
              >
                {t("auth.account.deleteCta")}
              </Button>
              <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
                {t("auth.common.cancel")}
              </Button>
            </div>
          </form>
        ) : null}
      </section>
    </div>
  );
}
