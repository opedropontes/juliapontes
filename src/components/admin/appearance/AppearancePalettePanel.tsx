"use client";

import { SegmentedControl } from "@/components/admin/ui";
import type { UiThemeConfig } from "@/domain/content/types";
import { evaluateContrast } from "@/domain/design/theme-contrast";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  contrastPairKey,
  isHexColor,
  paletteColor,
  paletteTokenKeys,
  setPaletteColor,
  type AppearancePaletteKey,
} from "./types";

interface ColorFieldProps {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (hex: string) => void;
}

/**
 * Campo de cor com seletor nativo (`input type=color`) + texto hexadecimal `#RRGGBB`.
 * O texto aceita digitação parcial; só propaga ao tema quando forma um hex válido (e
 * restaura o valor atual no blur se continuar inválido).
 */
function ColorField({ id, label, value, onChange }: ColorFieldProps) {
  const t = useTranslations("adminStudio.appearance");
  const [text, setText] = useState(value);
  const valid = isHexColor(text);
  const normalized = valid ? text.trim().toLowerCase() : value;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-meta font-medium text-[var(--admin-text-muted)]">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={normalized}
          aria-label={t("colorInputAria", { label })}
          onChange={(event) => {
            const next = event.target.value.toLowerCase();
            setText(next);
            onChange(next);
          }}
          className="h-10 w-12 cursor-pointer rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] p-1"
        />
        <input
          id={id}
          type="text"
          value={text}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={!valid}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            if (isHexColor(next)) onChange(next.trim().toLowerCase());
          }}
          onBlur={() => {
            if (isHexColor(text)) setText(text.trim().toLowerCase());
            else setText(value);
          }}
          className="jp-input w-28 font-mono"
        />
      </div>
    </div>
  );
}

export interface AppearancePalettePanelProps {
  readonly theme: UiThemeConfig;
  readonly active: AppearancePaletteKey;
  readonly onActiveChange: (next: AppearancePaletteKey) => void;
  readonly onChangeTheme: (next: UiThemeConfig) => void;
}

/**
 * Painel de cores do `/admin/aparencia`: alterna entre as paletas Claro/Sépia/Escuro/Admin
 * (`SegmentedControl` acessível), edita cada token via seletor + hex e mostra ao vivo o
 * contraste de cada par obrigatório (✔ aprovado / ✘ reprovado) com o ratio calculado.
 *
 * @param props Tema em edição, paleta ativa e callbacks de mudança.
 * @returns Seção "Cores" com os campos e a lista de contraste.
 * @throws Nunca lança — os handlers apenas propagam o novo tema.
 * @example
 * <AppearancePalettePanel theme={theme} active="light" onActiveChange={setActive} onChangeTheme={setTheme} />
 */
export function AppearancePalettePanel({
  theme,
  active,
  onActiveChange,
  onChangeTheme,
}: AppearancePalettePanelProps) {
  const t = useTranslations("adminStudio.appearance");
  const paletteOptions = [
    { value: "light" as const, label: t("tabLight") },
    { value: "sepia" as const, label: t("tabSepia") },
    { value: "dark" as const, label: t("tabDark") },
    { value: "admin" as const, label: t("tabAdmin") },
  ];
  const tokens = paletteTokenKeys(active);
  const contrastStatuses = evaluateContrast(theme).filter((status) => status.theme === active);

  return (
    <section
      aria-labelledby="appearance-palette-title"
      className="flex flex-col gap-4 rounded-card border border-[var(--admin-border)] bg-[var(--admin-surface)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="appearance-palette-title" className="font-serif text-reading text-[var(--admin-text)]">
          {t("paletteTitle")}
        </h2>
        <SegmentedControl
          label={t("paletteTabsLabel")}
          options={paletteOptions}
          value={active}
          onChange={onActiveChange}
        />
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {tokens.map((token) => {
          const label = t(`tokens.${token}`);
          return (
            <li key={token}>
              <ColorField
                id={`appearance-${active}-${token}`}
                label={label}
                value={paletteColor(theme, active, token)}
                onChange={(hex) => onChangeTheme(setPaletteColor(theme, active, token, hex))}
              />
            </li>
          );
        })}
      </ul>

      <div className="flex flex-col gap-2">
        <h3 className="text-body font-semibold text-[var(--admin-text)]">{t("contrastTitle")}</h3>
        <p className="text-meta text-[var(--admin-text-muted)]">{t("contrastHint")}</p>
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {contrastStatuses.map((status) => (
            <li
              key={status.pair}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-meta"
            >
              <span className="text-[var(--admin-text)]">
                {t(`pairs.${contrastPairKey(status.pair)}`)}
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  className={
                    status.pass
                      ? "font-semibold text-[var(--admin-positive)]"
                      : "font-semibold text-[var(--admin-alert)]"
                  }
                >
                  {status.pass ? t("contrastPass") : t("contrastFail")}
                </span>
                <span className="tabular-nums text-[var(--admin-text-muted)]">
                  {t("contrastRatioLabel", {
                    ratio: status.ratio.toFixed(2),
                    min: status.min.toFixed(1),
                  })}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
