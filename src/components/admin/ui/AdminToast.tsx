"use client";

import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type AdminToastTone = "success" | "error" | "info";

export interface AdminToastItem {
  readonly id: string;
  readonly tone: AdminToastTone;
  readonly title: string;
  readonly description?: string;
}

export interface AdminToastContextValue {
  readonly toasts: readonly AdminToastItem[];
  readonly pushToast: (toast: Omit<AdminToastItem, "id">) => string;
  readonly dismissToast: (id: string) => void;
  readonly clearToasts: () => void;
}

const AdminToastContext = createContext<AdminToastContextValue | null>(null);

type DocumentWithAriaNotify = Document & {
  ariaNotify?: (message: string, options?: { priority?: "normal" | "high" }) => void;
};

function supportsNativePopover(): boolean {
  return (
    typeof HTMLElement !== "undefined" &&
    Object.prototype.hasOwnProperty.call(HTMLElement.prototype, "popover")
  );
}

function AdminToastCard({
  toast,
  toneLabel,
  closeLabel,
  onDismiss,
}: {
  readonly toast: AdminToastItem;
  readonly toneLabel: string;
  readonly closeLabel: string;
  readonly onDismiss: (id: string, wasFocused: boolean) => void;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);

  const handleClose = () => {
    const focusedInside = Boolean(cardRef.current?.contains(document.activeElement));
    onDismiss(toast.id, focusedInside);
  };

  const ToneIcon =
    toast.tone === "success"
      ? CheckCircle2
      : toast.tone === "error"
        ? AlertCircle
        : Info;

  const iconColor =
    toast.tone === "success"
      ? "text-[var(--admin-positive)]"
      : toast.tone === "error"
        ? "text-[var(--admin-alert)]"
        : "text-[var(--admin-accent)]";

  return (
    <div
      ref={cardRef}
      id={`jp-admin-toast-${toast.id}`}
      data-tone={toast.tone}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          handleClose();
        }
      }}
      className="jp-admin-toast-item"
    >
      <ToneIcon className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor}`} strokeWidth={1.75} aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--admin-text-muted)]">
          {toneLabel}
        </p>
        <p className="text-sm font-medium text-[var(--admin-text)] [overflow-wrap:anywhere]">
          {toast.title}
        </p>
        {toast.description ? (
          <p className="text-xs leading-relaxed text-[var(--admin-text-muted)] [overflow-wrap:anywhere]">
            {toast.description}
          </p>
        ) : null}
      </div>

      <button
        type="button"
        aria-label={`${closeLabel}: ${toast.title}`}
        onClick={handleClose}
        className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)] hover:text-[var(--admin-text)]"
      >
        <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * Provedor de notificações persistentes do Estúdio Administrativo.
 * Usa `popover="manual"` fixo no SSR e cliente (zero hydration mismatch).
 */
export function AdminToastProvider({ children }: { readonly children: ReactNode }) {
  const t = useTranslations("adminStudio");
  const [toasts, setToasts] = useState<readonly AdminToastItem[]>([]);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const regionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const checkModal = () => {
      setModalOpen(Boolean(document.querySelector("dialog[open]")));
    };
    checkModal();

    const observer = new MutationObserver(checkModal);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const region = regionRef.current;
    if (!region || !supportsNativePopover()) return;
    if (toasts.length > 0 && !modalOpen) {
      try {
        if (!region.matches(":popover-open")) {
          region.showPopover();
        }
      } catch {
        // Ignorar se já estiver aberto
      }
      return;
    }

    try {
      if (region.matches(":popover-open")) {
        region.hidePopover();
      }
    } catch {
      // Ignorar se já estiver fechado
    }
  }, [toasts.length, modalOpen]);

  const announce = useCallback((message: string, priority: "normal" | "high") => {
    const doc = document as DocumentWithAriaNotify;
    if (typeof doc.ariaNotify === "function") {
      doc.ariaNotify(message, { priority });
      return;
    }
    setLiveAnnouncement("");
    window.requestAnimationFrame(() => {
      setLiveAnnouncement(message);
    });
  }, []);

  const pushToast = useCallback(
    (toast: Omit<AdminToastItem, "id">): string => {
      if (document.activeElement instanceof HTMLElement) {
        previousFocusRef.current = document.activeElement;
      }
      const id =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

      setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
      const spoken = toast.description
        ? `${toast.title}. ${toast.description}`
        : toast.title;
      announce(spoken, toast.tone === "error" ? "high" : "normal");
      if (toast.tone !== "error") {
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((item) => item.id !== id));
        }, 5000);
      }
      return id;
    },
    [announce],
  );

  const dismissToast = useCallback((id: string, wasFocused = false) => {
    setToasts((prev) => {
      const remaining = prev.filter((item) => item.id !== id);
      if (wasFocused) {
        window.requestAnimationFrame(() => {
          const nextClose = regionRef.current?.querySelector<HTMLButtonElement>("button");
          if (nextClose) {
            nextClose.focus();
          } else {
            previousFocusRef.current?.focus();
          }
        });
      }
      return remaining;
    });
  }, []);

  const clearToasts = useCallback(() => {
    setToasts([]);
  }, []);

  const value = useMemo<AdminToastContextValue>(
    () => ({
      toasts,
      pushToast,
      dismissToast: (id) => dismissToast(id, false),
      clearToasts,
    }),
    [toasts, pushToast, dismissToast, clearToasts],
  );

  const toneLabels: Readonly<Record<AdminToastTone, string>> = {
    success: t("toastToneSuccess"),
    error: t("toastToneError"),
    info: t("toastToneInfo"),
  };

  return (
    <AdminToastContext.Provider value={value}>
      {children}

      <p className="visually-hidden">{t("toastRegionLabel")}</p>
      <div aria-live="polite" aria-atomic="true" className="visually-hidden">
        {liveAnnouncement}
      </div>

      <div
        ref={regionRef}
        role="region"
        aria-label={t("toastRegionLabel")}
        popover="manual"
        hidden={modalOpen || toasts.length === 0}
        className="jp-admin-toast-region"
      >
        {!modalOpen
          ? toasts.map((toast) => (
              <AdminToastCard
                key={toast.id}
                toast={toast}
                toneLabel={toneLabels[toast.tone]}
                closeLabel={t("toastCloseLabel")}
                onDismiss={dismissToast}
              />
            ))
          : null}
      </div>
    </AdminToastContext.Provider>
  );
}

/**
 * Hook para exibir notificações persistentes no canto superior direito do Estúdio.
 */
export function useAdminToast(): AdminToastContextValue {
  const ctx = useContext(AdminToastContext);
  if (!ctx) {
    throw new Error("useAdminToast deve ser utilizado dentro de <AdminToastProvider>.");
  }
  return ctx;
}
