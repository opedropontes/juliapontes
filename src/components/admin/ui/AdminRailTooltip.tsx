"use client";

import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

/** Âncora do link do rail em coordenadas da viewport (px). */
export interface AdminRailTooltipAnchor {
  readonly right: number;
  readonly top: number;
  readonly height: number;
}

export interface AdminRailTooltipProps {
  readonly id: string;
  readonly text: string;
  readonly anchor: AdminRailTooltipAnchor;
}

/** Distância horizontal entre o item e o balão (px). */
const RAIL_TOOLTIP_GAP = 8;
/** Margem mínima do balão em relação às bordas da viewport (px). */
const RAIL_TOOLTIP_MARGIN = 8;

/**
 * Tooltip do rail colapsado do Estúdio (spec 0017 · FR-007), no padrão visual do `HelpTooltip`:
 * portal para a raiz `.jp-admin-studio` (herda os tokens `--admin-*` do tema ativo e não é
 * recortado pelo contêiner de rolagem do rail), posicionado à direita do item e com clamp
 * vertical na viewport. O rail monta no máximo um `role="tooltip"` por vez.
 *
 * @param props `id` referenciado pelo `aria-describedby` do link, texto (rótulo + badge) e âncora.
 * @returns Portal com o balão `role="tooltip"` ou `null` quando fora do cliente.
 * @throws Nunca lança.
 * @example
 * <AdminRailTooltip id={tooltipId} text="Painel do Dia" anchor={{ right: 80, top: 96, height: 44 }} />
 */
export function AdminRailTooltip({ id, text, anchor }: AdminRailTooltipProps) {
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  // Centraliza no item e desloca para cima quando o balão estouraria a borda inferior.
  useLayoutEffect(() => {
    const el = tooltipRef.current;
    if (!el) return;
    const { height } = el.getBoundingClientRect();
    const centered = anchor.top + anchor.height / 2 - height / 2;
    const maxTop = Math.max(
      RAIL_TOOLTIP_MARGIN,
      window.innerHeight - height - RAIL_TOOLTIP_MARGIN,
    );
    el.style.top = `${Math.min(Math.max(RAIL_TOOLTIP_MARGIN, centered), maxTop)}px`;
  }, [anchor, text]);

  if (typeof document === "undefined") return null;
  const host = document.querySelector<HTMLElement>(".jp-admin-studio");
  if (!host) return null;

  return createPortal(
    <div
      ref={tooltipRef}
      id={id}
      role="tooltip"
      style={{ left: anchor.right + RAIL_TOOLTIP_GAP, top: anchor.top + anchor.height / 2 }}
      className="fixed z-50 max-w-[min(16rem,calc(100vw-2rem))] rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 py-1 text-meta font-medium text-[var(--admin-text)] shadow-[var(--admin-shadow-elevated)]"
    >
      {text}
    </div>,
    host,
  );
}
