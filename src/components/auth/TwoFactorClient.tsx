"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { Link, useRouter } from "@/i18n/navigation";

export interface TwoFactorClientProps {
  readonly isAdmin: boolean;
  readonly twoFactorEnabled: boolean;
  readonly twoFactorVerified: boolean;
  readonly nextDestination: "admin" | "conta";
}

interface SetupPayload {
  readonly qrSvg: string;
  readonly manualKey: string;
  readonly backupCodes: readonly string[];
}

export function TwoFactorClient({
  isAdmin,
  twoFactorEnabled,
  twoFactorVerified,
  nextDestination,
}: TwoFactorClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const [setupData, setSetupData] = useState<SetupPayload | null>(null);
  const [loadingSetup, setLoadingSetup] = useState(false);
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifiedDone, setVerifiedDone] = useState(twoFactorVerified);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const translateKey = (key: string): string => {
    try {
      return t(key as never);
    } catch {
      return t("errors.generic");
    }
  };

  async function handleStartSetup() {
    setLoadingSetup(true);
    setErrorKey(null);
    try {
      const res = await fetch("/api/auth/2fa/setup", { method: "POST" });
      const data = (await res.json()) as SetupPayload & {
        readonly error?: { readonly messageKey?: string };
      };
      if (!res.ok) {
        setErrorKey(data.error?.messageKey ?? "errors.generic");
        return;
      }
      setSetupData({
        qrSvg: data.qrSvg,
        manualKey: data.manualKey,
        backupCodes: data.backupCodes,
      });
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setLoadingSetup(false);
    }
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setVerifying(true);
    setErrorKey(null);
    try {
      const res = await fetch("/api/auth/2fa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json()) as {
        readonly error?: { readonly messageKey?: string };
      };
      if (!res.ok) {
        setErrorKey(data.error?.messageKey ?? "auth.errors.invalidTwoFactorCode");
        return;
      }
      setVerifiedDone(true);
      router.push(nextDestination === "admin" ? "/admin" : "/conta");
      router.refresh();
    } catch {
      setErrorKey("errors.generic");
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {isAdmin && !verifiedDone ? (
        <EditorialCallout tone="warning">{t("auth.twoFactor.adminNotice")}</EditorialCallout>
      ) : null}

      {errorKey ? (
        <EditorialCallout tone="danger" role="alert">
          {translateKey(errorKey)}
        </EditorialCallout>
      ) : null}

      {verifiedDone ? (
        <div className="flex flex-col gap-4">
          <EditorialCallout tone="success" role="status">
            {t("auth.twoFactor.verifiedSuccess")}
          </EditorialCallout>
          <div className="flex flex-wrap gap-3">
            {isAdmin ? (
              <Link
                href="/admin"
                className="rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-onbrand)]"
              >
                {t("auth.twoFactor.goToAdmin")}
              </Link>
            ) : null}
            <Link
              href="/conta"
              className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-2.5 text-sm font-medium text-[var(--color-primary)]"
            >
              {t("auth.twoFactor.goToAccount")}
            </Link>
          </div>
        </div>
      ) : null}

      {!twoFactorEnabled && !setupData && !verifiedDone ? (
        <Button
          type="button"
          variant="secondary"
          size="lg"
          loading={loadingSetup}
          loadingText={t("auth.twoFactor.settingUp")}
          onClick={() => void handleStartSetup()}
          className="w-full"
        >
          {t("auth.twoFactor.setupCta")}
        </Button>
      ) : null}

      {setupData ? (
        <div className="flex flex-col gap-5 border-b border-[var(--color-hairline)] pb-6">
          <div>
            <h2 className="text-sm font-semibold text-[var(--color-primary)]">
              {t("auth.twoFactor.scanTitle")}
            </h2>
            <p className="mt-1 text-xs leading-5 text-[var(--color-secondary)]">
              {t("auth.twoFactor.scanBody")}
            </p>
            <div className="mt-4 flex flex-col items-center gap-3 rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(setupData.qrSvg)}`}
                alt={t("auth.twoFactor.scanTitle")}
                width={220}
                height={220}
                className="h-[220px] w-[220px] rounded-[var(--radius-sm)]"
              />
              <p className="text-xs text-[var(--color-secondary)]">
                {t("auth.twoFactor.manualKeyLabel")}:{" "}
                <code className="rounded bg-[var(--color-subtle)] px-2 py-0.5 font-mono text-xs text-[var(--color-primary)]">
                  {setupData.manualKey}
                </code>
              </p>
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-[var(--color-primary)]">
              {t("auth.twoFactor.backupCodesTitle")}
            </h2>
            <p className="mt-1 text-xs leading-5 text-[var(--color-secondary)]">
              {t("auth.twoFactor.backupCodesBody")}
            </p>
            <ul className="mt-3 grid grid-cols-2 gap-2 rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-3 font-mono text-xs text-[var(--color-primary)]">
              {setupData.backupCodes.map((backup) => (
                <li key={backup} className="text-center tracking-wider">
                  {backup}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      {(twoFactorEnabled || setupData) && !verifiedDone ? (
        <form onSubmit={(e) => void handleVerify(e)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="two-factor-code" className="text-sm font-medium text-[var(--color-primary)]">
              {t("auth.twoFactor.codeLabel")}
            </label>
            <span id="two-factor-hint" className="text-xs text-[var(--color-secondary)]">
              {t("auth.twoFactor.codeHint")}
            </span>
            <input
              id="two-factor-code"
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              spellCheck={false}
              enterKeyHint="done"
              required
              aria-describedby="two-factor-hint"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="jp-input tracking-widest"
            />
          </div>

          <Button
            type="submit"
            size="lg"
            loading={verifying}
            loadingText={t("auth.twoFactor.verifying")}
            className="w-full"
          >
            {t("auth.twoFactor.verifySubmit")}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
