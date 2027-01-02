"use client";

import { useTranslations } from "next-intl";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/Button";
import {
  COOKIE_CONSENT_NAME,
  createConsentDecision,
  parseConsentCookie,
  type CookieConsentDecision,
} from "@/domain/content/consent";
import type { SupportedLocale } from "@/domain/identity/types";
import { Link, usePathname } from "@/i18n/navigation";
import { shouldRenderCookieBanner } from "@/components/privacy/cookie-banner-visibility";

interface CookieConsentContextValue {
  readonly decision: CookieConsentDecision | null;
  readonly hasExternalMediaConsent: boolean;
  readonly openPreferencesModal: () => void;
  readonly acceptExternalMedia: () => Promise<void>;
}

const CookieConsentContext = createContext<CookieConsentContextValue | null>(null);
const CONSENT_CHANGE_EVENT = "jp-consent-change";
const SSR_SENTINEL = "__ssr__";

function subscribeConsent(onChange: () => void): () => void {
  window.addEventListener(CONSENT_CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CONSENT_CHANGE_EVENT, onChange);
}

function getClientConsentRawSnapshot(): string {
  const entry = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${COOKIE_CONSENT_NAME}=`));
  return entry ? entry.slice(COOKIE_CONSENT_NAME.length + 1) : "";
}

function getServerConsentRawSnapshot(): string {
  return SSR_SENTINEL;
}

export function useCookieConsent(): CookieConsentContextValue {
  const ctx = useContext(CookieConsentContext);
  if (!ctx) {
    return {
      decision: null,
      hasExternalMediaConsent: false,
      openPreferencesModal: () => {},
      acceptExternalMedia: async () => {},
    };
  }
  return ctx;
}

export interface CookieConsentProviderProps {
  readonly locale: SupportedLocale;
  readonly children: ReactNode;
}

/**
 * Gerenciador próprio de consentimento de cookies em conformidade com ANPD (LGPD)
 * e Garante italiano (GDPR):
 * - Bloqueio prévio total de mídia externa/rastreadores antes do aceite explícito;
 * - 1ª camada com simetria visual estrita (Aceitar todos · Recusar não essenciais · Gerenciar);
 * - 2ª camada em `<dialog>` nativo acessível (Modern Web Guidance) com toggles desmarcados;
 * - Retenção de 6 meses (180 dias) e revogação permanente no rodapé.
 */
export function CookieConsentProvider({ locale, children }: CookieConsentProviderProps) {
  const t = useTranslations("cookiesBanner");
  // Caminho sem prefixo de locale (`/pt/admin/...` → `/admin/...`) — o Estúdio (`/admin/**`) é
  // ferramenta interna com apenas cookies essenciais (UX-13): o banner não é renderizado lá.
  const pathname = usePathname();
  const rawSnapshot = useSyncExternalStore(
    subscribeConsent,
    getClientConsentRawSnapshot,
    getServerConsentRawSnapshot,
  );
  const [overrideDecision, setOverrideDecision] = useState<CookieConsentDecision | null>(null);
  const [saving, setSaving] = useState(false);

  const [externalMedia, setExternalMedia] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const bannerRef = useRef<HTMLElement | null>(null);

  const hydrated = rawSnapshot !== SSR_SENTINEL;
  const decision = useMemo(() => {
    if (overrideDecision) {
      return overrideDecision;
    }
    if (!hydrated || !rawSnapshot) {
      return null;
    }
    return parseConsentCookie(rawSnapshot);
  }, [hydrated, overrideDecision, rawSnapshot]);

  const persistChoice = useCallback(
    async (choices: {
      readonly externalMedia: boolean;
      readonly analytics: boolean;
      readonly marketing: boolean;
    }) => {
      setSaving(true);
      try {
        const res = await fetch("/api/privacy/consent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            locale,
            externalMedia: choices.externalMedia,
            analytics: choices.analytics,
            marketing: choices.marketing,
          }),
        });

        if (res.ok) {
          const payload = (await res.json()) as { readonly consent: CookieConsentDecision };
          setOverrideDecision(payload.consent);
          setExternalMedia(payload.consent.categories.externalMedia);
          setAnalytics(payload.consent.categories.analytics);
          setMarketing(payload.consent.categories.marketing);
        } else {
          setOverrideDecision(createConsentDecision(choices));
        }
      } catch {
        setOverrideDecision(createConsentDecision(choices));
      } finally {
        setSaving(false);
        window.dispatchEvent(new Event(CONSENT_CHANGE_EVENT));
        if (dialogRef.current?.open) {
          dialogRef.current.close();
        }
      }
    },
    [locale],
  );

  const openPreferencesModal = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    setExternalMedia(decision?.categories.externalMedia ?? false);
    setAnalytics(decision?.categories.analytics ?? false);
    setMarketing(decision?.categories.marketing ?? false);
    dialog.showModal();
  }, [decision]);

  const acceptExternalMedia = useCallback(async () => {
    await persistChoice({
      externalMedia: true,
      analytics: decision?.categories.analytics ?? false,
      marketing: decision?.categories.marketing ?? false,
    });
  }, [decision, persistChoice]);

  const showBanner = shouldRenderCookieBanner({ hydrated, decision, pathname });
  const hasExternalMediaConsent = Boolean(decision?.categories.externalMedia);

  // O banner é `position: fixed` no rodapé. Publicamos a altura real em
  // `--jp-cookie-banner-h` (globals.css aplica `body { padding-bottom }`) para o
  // documento reservar esse espaço — sem isso o banner cobre conteúdo e ações de
  // forma permanente em viewports curtos (ex.: link "Criar conta gratuita" a 1280×720).
  useEffect(() => {
    const root = document.documentElement;
    const banner = bannerRef.current;
    if (!showBanner || !banner) {
      root.style.removeProperty("--jp-cookie-banner-h");
      return undefined;
    }
    const publishHeight = (): void => {
      // `getBoundingClientRect` preserva frações; `Math.ceil` garante reserva ≥ altura
      // real (offsetHeight arredonda e poderia deixar uma fração de pixel coberta).
      const height = Math.ceil(banner.getBoundingClientRect().height);
      root.style.setProperty("--jp-cookie-banner-h", `${height}px`);
    };
    publishHeight();
    const release = (): void => {
      root.style.removeProperty("--jp-cookie-banner-h");
    };
    if (typeof ResizeObserver === "undefined") {
      return release;
    }
    const observer = new ResizeObserver(publishHeight);
    observer.observe(banner, { box: "border-box" });
    return () => {
      observer.disconnect();
      release();
    };
  }, [showBanner]);

  return (
    <CookieConsentContext.Provider
      value={{
        decision,
        hasExternalMediaConsent,
        openPreferencesModal,
        acceptExternalMedia,
      }}
    >
      {children}

      {showBanner ? (
        <aside
          ref={bannerRef}
          aria-label={t("bannerAriaLabel")}
          className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--color-hairline)] bg-[var(--color-surface)] shadow-[var(--shadow-banner)]"
        >
          <div className="mx-auto flex max-w-[1240px] flex-col gap-4 px-6 py-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-[66ch]">
              <p className="text-body font-semibold text-[var(--color-primary)]">{t("title")}</p>
              <p className="mt-1 text-meta leading-5 text-[var(--color-secondary)]">
                {t("description")}{" "}
                <Link
                  href="/cookies"
                  className="font-medium text-[var(--color-brand-accent)] underline underline-offset-4"
                >
                  {t("policyLink")}
                </Link>
                {" · "}
                <Link
                  href="/privacidade"
                  className="font-medium text-[var(--color-brand-accent)] underline underline-offset-4"
                >
                  {t("privacyLink")}
                </Link>
              </p>
            </div>

            {/* Simetria visual estrita na 1ª camada (ANPD / Garante — sem dark patterns) */}
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="md"
                disabled={saving}
                onClick={openPreferencesModal}
              >
                {t("manage")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="md"
                disabled={saving}
                onClick={() =>
                  void persistChoice({ externalMedia: false, analytics: false, marketing: false })
                }
              >
                {t("rejectAll")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="md"
                disabled={saving}
                onClick={() =>
                  void persistChoice({ externalMedia: true, analytics: true, marketing: true })
                }
                className="border-[var(--color-primary)] font-semibold"
              >
                {t("acceptAll")}
              </Button>
            </div>
          </div>
        </aside>
      ) : null}

      {/* 2ª camada: Modal nativo <dialog> (Modern Web Guidance — sem role="dialog" redundante) */}
      <dialog
        ref={dialogRef}
        aria-labelledby="cookie-preferences-title"
        className="jp-dialog"
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <div className="flex flex-col gap-5 p-6">
          <div className="flex items-start justify-between gap-4 border-b border-[var(--color-hairline)] pb-4">
            <div>
              <h2
                id="cookie-preferences-title"
                className="font-serif text-reading font-medium text-[var(--color-primary)]"
              >
                {t("modalTitle")}
              </h2>
              <p className="mt-1 text-meta leading-5 text-[var(--color-secondary)]">
                {t("modalSubtitle")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label={t("close")}
              className="rounded-sm px-2.5 py-1 text-meta font-medium text-[var(--color-secondary)] hover:bg-[var(--color-subtle)] hover:text-[var(--color-primary)]"
            >
              {t("close")}
            </button>
          </div>

          <div className="flex flex-col gap-4">
            <div className="flex items-start justify-between gap-4 rounded-sm border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-4">
              <div>
                <p className="text-body font-semibold text-[var(--color-primary)]">
                  {t("catNecessaryTitle")}
                </p>
                <p className="mt-1 text-meta leading-5 text-[var(--color-secondary)]">
                  {t("catNecessaryDesc")}
                </p>
              </div>
              <span className="shrink-0 rounded-pill bg-[var(--color-subtle)] px-2.5 py-1 text-meta font-semibold text-[var(--color-primary)]">
                {t("alwaysActive")}
              </span>
            </div>

            <label className="flex cursor-pointer items-start justify-between gap-4 rounded-sm border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
              <div>
                <span className="block text-body font-semibold text-[var(--color-primary)]">
                  {t("catExternalMediaTitle")}
                </span>
                <span className="mt-1 block text-meta leading-5 text-[var(--color-secondary)]">
                  {t("catExternalMediaDesc")}
                </span>
              </div>
              <input
                type="checkbox"
                checked={externalMedia}
                onChange={(e) => setExternalMedia(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-4 rounded-sm border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
              <div>
                <span className="block text-body font-semibold text-[var(--color-primary)]">
                  {t("catAnalyticsTitle")}
                </span>
                <span className="mt-1 block text-meta leading-5 text-[var(--color-secondary)]">
                  {t("catAnalyticsDesc")}
                </span>
              </div>
              <input
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-4 rounded-sm border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
              <div>
                <span className="block text-body font-semibold text-[var(--color-primary)]">
                  {t("catMarketingTitle")}
                </span>
                <span className="mt-1 block text-meta leading-5 text-[var(--color-secondary)]">
                  {t("catMarketingDesc")}
                </span>
              </div>
              <input
                type="checkbox"
                checked={marketing}
                onChange={(e) => setMarketing(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--color-hairline)] pt-4">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() =>
                void persistChoice({ externalMedia: false, analytics: false, marketing: false })
              }
            >
              {t("rejectAll")}
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={saving}
              loadingText={t("saving")}
              onClick={() => void persistChoice({ externalMedia, analytics, marketing })}
            >
              {t("savePreferences")}
            </Button>
          </div>
        </div>
      </dialog>
    </CookieConsentContext.Provider>
  );
}
