"use client";

import { useEffect, useState } from "react";

type ThemeOption = "claro" | "sepia" | "escuro" | "system";

const STORAGE_KEY = "jp-theme";

interface ReadingThemeControlProps {
  readonly label: string;
  readonly lightLabel: string;
  readonly sepiaLabel: string;
  readonly darkLabel: string;
  readonly systemLabel: string;
  readonly variant?: "editorial" | "studio";
}

function applyTheme(next: ThemeOption): void {
  const root = document.documentElement;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');

  if (next === "system") {
    root.removeAttribute("data-theme");
    if (meta) meta.content = "light dark";
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignora bloqueio de armazenamento local em modo restrito do navegador
    }
    return;
  }

  root.setAttribute("data-theme", next);
  if (meta) {
    meta.content = next === "escuro" ? "dark" : "light";
  }
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Tema segue aplicado em memória mesmo sem persistência
  }
}

/**
 * Controle de conforto visual de leitura (`Claro | Sépia | Escuro | Sistema`).
 * Mantém `<meta name="color-scheme">` e `data-theme` sincronizados entre abas.
 */
export function ReadingThemeControl({
  label,
  lightLabel,
  sepiaLabel,
  darkLabel,
  systemLabel,
  variant = "editorial",
}: ReadingThemeControlProps) {
  const [selected, setSelected] = useState<ThemeOption>("system");

  useEffect(() => {
    const syncFromStorage = () => {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored === "claro" || stored === "sepia" || stored === "escuro") {
          setSelected(stored);
          applyTheme(stored);
          return;
        }
      } catch {
        // Segue preferência do sistema
      }
      setSelected("system");
      applyTheme("system");
    };

    syncFromStorage();
    window.addEventListener("storage", syncFromStorage);
    return () => window.removeEventListener("storage", syncFromStorage);
  }, []);

  const options: ReadonlyArray<{ readonly value: ThemeOption; readonly text: string }> = [
    { value: "claro", text: lightLabel },
    { value: "sepia", text: sepiaLabel },
    { value: "escuro", text: darkLabel },
    { value: "system", text: systemLabel },
  ];

  const isStudio = variant === "studio";

  return (
    <div
      role="group"
      aria-label={label}
      className={
        isStudio
          ? "inline-flex min-h-[40px] items-center gap-0.5 rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] p-1 text-meta shadow-[var(--admin-shadow)]"
          : "inline-flex items-center gap-1 rounded-md border border-[var(--color-hairline)] bg-[var(--color-subtle)] p-1 text-meta"
      }
    >
      <span
        className={
          isStudio
            ? "px-2 font-medium text-[var(--admin-text-muted)]"
            : "px-2 font-semibold text-[var(--color-secondary)]"
        }
      >
        {label}:
      </span>
      {options.map((opt) => {
        const active = selected === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => {
              setSelected(opt.value);
              applyTheme(opt.value);
            }}
            className={
              isStudio
                ? active
                  ? "inline-flex min-h-[30px] cursor-pointer items-center rounded-md bg-[var(--admin-accent-soft)] px-2.5 py-1 font-semibold text-[var(--admin-accent)] transition-colors"
                  : "inline-flex min-h-[30px] cursor-pointer items-center rounded-md px-2.5 py-1 font-medium text-[var(--admin-text-muted)] transition-colors hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
                : active
                  ? "inline-flex min-h-6 items-center rounded-sm border border-[var(--color-hairline)] bg-[var(--color-surface)] px-2.5 py-1 font-semibold text-[var(--color-primary)]"
                  : "inline-flex min-h-6 items-center rounded-sm px-2.5 py-1 font-medium text-[var(--color-secondary)] hover:text-[var(--color-primary)]"
            }
          >
            {opt.text}
          </button>
        );
      })}
    </div>
  );
}
