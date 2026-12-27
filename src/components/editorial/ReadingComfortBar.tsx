"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ReadingThemeControl } from "@/components/ui/ReadingThemeControl";

type ReadingScale = "sm" | "md" | "lg";

const SCALE_STORAGE_KEY = "jp-reading-scale";
const SCALE_EVENT = "jp-reading-scale-change";

function subscribeScale(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(SCALE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(SCALE_EVENT, onChange);
  };
}

function getClientScaleSnapshot(): ReadingScale {
  try {
    const saved = localStorage.getItem(SCALE_STORAGE_KEY);
    if (saved === "sm" || saved === "md" || saved === "lg") {
      return saved;
    }
  } catch {
    // Segue padrão
  }
  return "md";
}

function getServerScaleSnapshot(): ReadingScale {
  return "md";
}

export interface ReadingComfortBarProps {
  readonly onFocusModeChange?: (focused: boolean) => void;
}

/**
 * Barra de conforto de leitura para artigos longos (Design System §2):
 * Tema (`Claro | Sépia | Escuro`), escala de texto (`A- | A | A+`) e Modo Foco (`F`).
 */
export function ReadingComfortBar({ onFocusModeChange }: ReadingComfortBarProps) {
  const tTheme = useTranslations("theme");
  const tComfort = useTranslations("readingComfort");
  const scale = useSyncExternalStore(
    subscribeScale,
    getClientScaleSnapshot,
    getServerScaleSnapshot,
  );
  const [focusMode, setFocusMode] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute("data-reading-scale", scale);
  }, [scale]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() === "f" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !(event.target instanceof HTMLInputElement) &&
        !(event.target instanceof HTMLTextAreaElement)
      ) {
        setFocusMode((prev) => {
          const next = !prev;
          onFocusModeChange?.(next);
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onFocusModeChange]);

  function applyScale(next: ReadingScale) {
    document.documentElement.setAttribute("data-reading-scale", next);
    try {
      localStorage.setItem(SCALE_STORAGE_KEY, next);
    } catch {
      // Ignora em modo restrito
    }
    window.dispatchEvent(new Event(SCALE_EVENT));
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--color-hairline)] bg-[var(--color-surface)] px-4 py-2.5">
      <ReadingThemeControl
        label={tTheme("label")}
        lightLabel={tTheme("light")}
        sepiaLabel={tTheme("sepia")}
        darkLabel={tTheme("dark")}
        systemLabel={tTheme("system")}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label={tComfort("textSizeLabel")}
          className="inline-flex items-center gap-1 rounded-sm border border-[var(--color-hairline)] bg-[var(--color-subtle)] p-0.5 text-meta"
        >
          {(
            [
              { value: "sm", label: tComfort("smaller") },
              { value: "md", label: tComfort("normal") },
              { value: "lg", label: tComfort("larger") },
            ] as const
          ).map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={scale === item.value}
              onClick={() => applyScale(item.value)}
              className={
                scale === item.value
                  ? "inline-flex min-h-6 items-center rounded-sm bg-[var(--color-surface)] px-2 py-1 font-semibold text-[var(--color-primary)]"
                  : "inline-flex min-h-6 items-center rounded-sm px-2 py-1 text-[var(--color-secondary)] hover:text-[var(--color-primary)]"
              }
            >
              {item.label}
            </button>
          ))}
        </div>

        {onFocusModeChange ? (
          <button
            type="button"
            aria-pressed={focusMode}
            onClick={() => {
              const next = !focusMode;
              setFocusMode(next);
              onFocusModeChange(next);
            }}
            className="inline-flex min-h-6 items-center rounded-sm border border-[var(--color-hairline)] bg-[var(--color-surface)] px-3 py-1.5 text-meta font-medium text-[var(--color-primary)] hover:bg-[var(--color-subtle)]"
          >
            {focusMode ? tComfort("exitFocusMode") : tComfort("focusMode")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
