"use client";

import { AdminActionButton } from "@/components/admin/ui";
import { useTranslateKey } from "@/i18n/translate-key";
import { RotateCcw, Save } from "lucide-react";
import { useTranslations } from "next-intl";
import type { AppearanceThemeTabId } from "./appearance-tabs";
import { AppearanceBrandPanel } from "./AppearanceBrandPanel";
import { AppearanceFontPanel } from "./AppearanceFontPanel";
import { AppearancePalettePanel } from "./AppearancePalettePanel";
import { AppearancePreview } from "./AppearancePreview";
import { contrastPairKey } from "./types";
import type { AppearanceThemeDraft } from "./useAppearanceThemeDraft";

export interface AdminAppearanceClientProps {
  /** Rascunho do tema compartilhado entre as abas de tema (preservado ao trocar de aba). */
  readonly draft: AppearanceThemeDraft;
  /** Aba do tema exibida: `preview` | `cores` | `fontes` | `marca`. */
  readonly section: AppearanceThemeTabId;
}

/**
 * Painel do tema na Aparência em abas (`/admin/site/aparencia?tab=`, Fase F — #126): renderiza
 * a seção ativa (Pré-visualização, Cores, Fontes ou Marca) a partir do rascunho compartilhado,
 * mostra o contraste ao vivo e as violações AA devolvidas pelo servidor (`details.violations`),
 * e oferece "Salvar aparência" (`PUT /api/admin/theme`) + "Restaurar padrões" (volta ao
 * `DEFAULT_UI_THEME`; aplicar exige salvar).
 *
 * @param props Rascunho do tema (`useAppearanceThemeDraft`) e seção a exibir.
 * @returns Seção do tema + alerta de violações + ações de salvar/restaurar.
 * @throws Nunca lança — falhas de API viram toasts e lista de violações no rascunho.
 * @example
 * <AdminAppearanceClient draft={draft} section="cores" />
 */
export function AdminAppearanceClient({ draft, section }: AdminAppearanceClientProps) {
  const t = useTranslations("adminStudio.appearance");
  const translateKey = useTranslateKey();
  const { theme, activePalette, formVersion, saving, violations } = draft;

  return (
    <div className="flex flex-col gap-5">
      {section === "preview" ? <AppearancePreview theme={theme} /> : null}

      {section === "cores" ? (
        <AppearancePalettePanel
          key={`appearance-palette-${formVersion}`}
          theme={theme}
          active={activePalette}
          onActiveChange={draft.setActivePalette}
          onChangeTheme={draft.changeTheme}
        />
      ) : null}

      {section === "fontes" ? (
        <AppearanceFontPanel
          fonts={theme.fonts}
          onChange={(fonts) => draft.changeTheme((prev) => ({ ...prev, fonts }))}
        />
      ) : null}

      {section === "marca" ? (
        <AppearanceBrandPanel
          brand={theme.brand}
          onChange={(brand) => draft.changeTheme((prev) => ({ ...prev, brand }))}
        />
      ) : null}

      {violations.length > 0 ? (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-card border border-[var(--admin-alert)] bg-[var(--admin-alert-soft)] p-4"
        >
          <h2 className="text-body font-semibold text-[var(--admin-alert)]">
            {t("violationsTitle")}
          </h2>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-meta text-[var(--admin-text)]">
            {violations.map((violation) => (
              <li key={`${violation.theme}-${violation.pair}`}>
                {translateKey(`adminStudio.appearance.themeNames.${violation.theme}`)} ·{" "}
                {translateKey(`adminStudio.appearance.pairs.${contrastPairKey(violation.pair)}`)} —{" "}
                {t("contrastRatioLabel", {
                  ratio: violation.ratio.toFixed(2),
                  min: violation.min.toFixed(1),
                })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2.5">
        <AdminActionButton
          icon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
          label={saving ? t("savingCta") : t("saveCta")}
          tooltip={t("saveCta")}
          variant="primary"
          disabled={saving}
          onClick={() => {
            void draft.save();
          }}
        />
        <AdminActionButton
          icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          label={t("restoreDefaultsCta")}
          tooltip={t("restoreDefaultsHint")}
          variant="outline"
          disabled={saving}
          onClick={draft.restoreDefaults}
        />
        <p className="text-meta text-[var(--admin-text-muted)]">{t("restoreDefaultsHint")}</p>
      </div>
    </div>
  );
}