"use client";

import { uiFontStack } from "@/domain/content/theme";
import type { UiThemeConfig } from "@/domain/content/types";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";

export interface AppearancePreviewProps {
  readonly theme: UiThemeConfig;
}

/**
 * Pré-visualização local do `/admin/aparencia`: aplica a paleta clara e as fontes em edição
 * como variáveis CSS inline (mesmos nomes `--color-*`/`--font-*` do tema) num bloco de
 * exemplo, sem esperar o salvamento — o que você vê aqui é o que o site público recebe.
 *
 * @param props Tema em edição.
 * @returns Caixa de exemplo com título, texto, cartão e botão estilizados pelo rascunho.
 * @throws Nunca lança.
 * @example
 * <AppearancePreview theme={draftTheme} />
 */
export function AppearancePreview({ theme }: AppearancePreviewProps) {
  const t = useTranslations("adminStudio.appearance");
  const { light } = theme.public;
  const previewStyle = {
    "--color-canvas": light.canvas,
    "--color-surface": light.surface,
    "--color-subtle": light.subtle,
    "--color-hairline": light.hairline,
    "--color-primary": light.primary,
    "--color-secondary": light.secondary,
    "--color-brand-primary": light.brandPrimary,
    "--color-brand-primary-hover": light.brandPrimaryHover,
    "--color-onbrand": light.onbrand,
    "--font-serif": uiFontStack(theme.fonts.serif),
    "--font-sans": uiFontStack(theme.fonts.sans),
  } as CSSProperties;

  return (
    <section
      aria-labelledby="appearance-preview-title"
      className="flex flex-col gap-3 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4"
    >
      <div className="flex flex-col gap-1">
        <h2
          id="appearance-preview-title"
          className="font-serif text-reading text-[var(--admin-text)]"
        >
          {t("previewTitle")}
        </h2>
        <p className="text-meta text-[var(--admin-text-muted)]">{t("previewNote")}</p>
      </div>
      <div
        style={previewStyle}
        className="flex flex-col gap-3 rounded-card border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-4"
      >
        <p className="font-serif text-section text-[var(--color-primary)]">{t("previewHeading")}</p>
        <p className="font-sans text-body text-[var(--color-secondary)]">{t("previewBody")}</p>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center rounded-control bg-[var(--color-brand-primary)] px-3 py-1.5 font-sans text-meta font-medium text-[var(--color-onbrand)]">
            {t("previewButton")}
          </span>
          <span className="inline-flex items-center rounded-pill bg-[var(--color-subtle)] px-3 py-1.5 font-sans text-meta text-[var(--color-primary)]">
            {t("previewBody")}
          </span>
        </div>
      </div>
    </section>
  );
}
