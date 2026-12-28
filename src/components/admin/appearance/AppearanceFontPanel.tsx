"use client";

import type { UiFontFamily, UiThemeFonts } from "@/domain/content/types";
import { useTranslations } from "next-intl";
import { FONT_OPTIONS } from "./types";

export interface AppearanceFontPanelProps {
  readonly fonts: UiThemeFonts;
  readonly onChange: (next: UiThemeFonts) => void;
}

/**
 * Painel "Fontes" do `/admin/aparencia`: dois selects (títulos → `--font-serif`, textos e
 * botões → `--font-sans`) com as famílias carregadas por `next/font` (Source Serif 4 e IBM
 * Plex Sans) e a opção "Fonte do sistema".
 *
 * @param props Fontes atuais e callback de mudança.
 * @returns Seção com os dois selects rotulados.
 * @throws Nunca lança.
 * @example
 * <AppearanceFontPanel fonts={theme.fonts} onChange={(fonts) => setTheme({ ...theme, fonts })} />
 */
function fontOptionLabel(
  t: ReturnType<typeof useTranslations<"adminStudio.appearance">>,
  family: UiFontFamily,
): string {
  if (family === "source-serif-4") return t("fontOptionSourceSerif");
  if (family === "ibm-plex-sans") return t("fontOptionIbmPlex");
  return t("fontOptionSystem");
}

export function AppearanceFontPanel({ fonts, onChange }: AppearanceFontPanelProps) {
  const t = useTranslations("adminStudio.appearance");

  const options: ReadonlyArray<{ readonly value: UiFontFamily; readonly label: string }> =
    FONT_OPTIONS.map((value) => ({ value, label: fontOptionLabel(t, value) }));

  return (
    <section
      aria-labelledby="appearance-fonts-title"
      className="flex flex-col gap-3 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4"
    >
      <h2 id="appearance-fonts-title" className="font-serif text-reading text-[var(--admin-text)]">
        {t("fontsTitle")}
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="appearance-font-serif"
            className="text-meta font-medium text-[var(--admin-text-muted)]"
          >
            {t("fontSerifLabel")}
          </label>
          <select
            id="appearance-font-serif"
            value={fonts.serif}
            onChange={(event) => onChange({ ...fonts, serif: event.target.value as UiFontFamily })}
            className="jp-input text-meta"
          >
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="appearance-font-sans"
            className="text-meta font-medium text-[var(--admin-text-muted)]"
          >
            {t("fontSansLabel")}
          </label>
          <select
            id="appearance-font-sans"
            value={fonts.sans}
            onChange={(event) => onChange({ ...fonts, sans: event.target.value as UiFontFamily })}
            className="jp-input text-meta"
          >
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </section>
  );
}
