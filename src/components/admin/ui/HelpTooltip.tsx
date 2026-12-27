"use client";

import { HelpCircle } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

export interface HelpTooltipProps {
  readonly label: string;
  readonly content: string;
  readonly align?: "start" | "center" | "end";
}

/**
 * Tooltip / toggletip contextual acessível (hover, foco e toque/clique).
 * Separa `hovered` de `pinned` para que clicar após passar o mouse fixe o balão
 * em vez de fechá-lo acidentalmente. Cumpre WCAG 1.4.13.
 */
export function HelpTooltip({
  label,
  content,
  align = "end",
}: HelpTooltipProps) {
  const id = useId();
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hovered || pinned;
  const containerRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setHovered(false);
        setPinned(false);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setHovered(false);
        setPinned(false);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  const alignClass =
    align === "start"
      ? "left-0"
      : align === "center"
        ? "left-1/2 -translate-x-1/2"
        : "right-0";

  return (
    <span
      ref={containerRef}
      className="relative inline-flex shrink-0 items-center"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onFocus={() => setHovered(true)}
        onBlur={(event) => {
          if (!containerRef.current?.contains(event.relatedTarget as Node | null)) {
            setHovered(false);
            setPinned(false);
          }
        }}
        onClick={(event) => {
          event.stopPropagation();
          if (pinned) {
            setPinned(false);
            setHovered(false);
          } else {
            setPinned(true);
          }
        }}
        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[var(--admin-text-muted)] transition-colors hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-accent)]"
      >
        <HelpCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </button>

      {open ? (
        <span
          id={id}
          role="tooltip"
          className={`absolute top-full z-50 mt-2 w-64 max-w-[min(16rem,calc(100vw-2rem))] rounded-[12px] border border-[var(--admin-border)] bg-[var(--admin-surface)] p-3 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-[var(--admin-text)] shadow-[var(--admin-shadow-elevated)] ${alignClass}`}
        >
          {content}
        </span>
      ) : null}
    </span>
  );
}
