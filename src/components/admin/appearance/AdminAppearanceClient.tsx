"use client";

import { AdminActionButton, useAdminToast } from "@/components/admin/ui";
import type { UiThemeConfig } from "@/domain/content/types";
import { findContrastViolations, type ContrastViolation } from "@/domain/design/theme-contrast";
import { useTranslateKey } from "@/i18n/translate-key";
import { RotateCcw, Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { AppearanceBrandPanel } from "./AppearanceBrandPanel";
import { AppearanceFontPanel } from "./AppearanceFontPanel";
import { AppearancePalettePanel } from "./AppearancePalettePanel";
import { AppearancePreview } from "./AppearancePreview";
import { contrastPairKey, type AppearancePaletteKey } from "./types";

export interface AdminAppearanceClientProps {
  /** Tema salvo no banco (ou `DEFAULT_UI_THEME`). */
  readonly initialTheme: UiThemeConfig;
  /** Tema padrão (espelho de `tokens.css`) para o botão "Restaurar padrões". */
  readonly defaultTheme: UiThemeConfig;
}

/**
 * Orquestrador de `/admin/aparencia` (item 4 do PO — ADR-0011 §4): mantém o rascunho do
 * tema (paletas site/admin, fontes, marca), mostra o contraste ao vivo, salva via
 * `PUT /api/admin/theme` e lista as violações AA devolvidas pelo servidor (`details.violations`).
 * "Restaurar padrões" devolve o `DEFAULT_UI_THEME` ao formulário (aplicar exige salvar).
 *
 * @param props Tema inicial do servidor e tema padrão.
 * @returns Pré-visualização + painéis de cores/fontes/marca + ações de salvar/restaurar.
 * @throws Nunca lança — falhas de API viram toasts e lista de violações.
 * @example
 * <AdminAppearanceClient initialTheme={theme} defaultTheme={DEFAULT_UI_THEME} />
 */
export function AdminAppearanceClient({
  initialTheme,
  defaultTheme,
}: AdminAppearanceClientProps) {
  const t = useTranslations("adminStudio.appearance");
  const tErr = useTranslations("adminStudio.appearance.errors");
  const translateKey = useTranslateKey();
  const { pushToast } = useAdminToast();

  const [theme, setTheme] = useState<UiThemeConfig>(initialTheme);
  const [activePalette, setActivePalette] = useState<AppearancePaletteKey>("light");
  const [formVersion, setFormVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [serverViolations, setServerViolations] = useState<readonly ContrastViolation[]>([]);

  const liveViolations = useMemo(() => findContrastViolations(theme), [theme]);
  const violations = serverViolations.length > 0 ? serverViolations : liveViolations;

  function resetForm(nextTheme: UiThemeConfig) {
    setTheme(nextTheme);
    setFormVersion((prev) => prev + 1);
  }

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/theme", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(theme),
      });
      const data = (await res.json().catch(() => ({}))) as {
        readonly theme?: UiThemeConfig;
        readonly error?: {
          readonly messageKey?: string;
          readonly details?: { readonly violations?: readonly ContrastViolation[] };
        };
      };
      if (!res.ok || !data.theme) {
        const returned = data.error?.details?.violations;
        setServerViolations(Array.isArray(returned) ? returned : []);
        pushToast({
          tone: "error",
          title: translateKey(data.error?.messageKey ?? "adminStudio.appearance.errors.saveFailed"),
        });
        return;
      }
      setServerViolations([]);
      resetForm(data.theme);
      pushToast({ tone: "success", title: t("savedSuccess") });
    } catch {
      pushToast({ tone: "error", title: tErr("saveFailed") });
    } finally {
      setSaving(false);
    }
  }

  function handleRestoreDefaults() {
    setServerViolations([]);
    resetForm(defaultTheme);
    pushToast({ tone: "info", title: t("restoredDefaultsToast") });
  }

  return (
    <div className="flex flex-col gap-5">
      <AppearancePreview theme={theme} />

      <AppearancePalettePanel
        key={`appearance-palette-${formVersion}`}
        theme={theme}
        active={activePalette}
        onActiveChange={setActivePalette}
        onChangeTheme={(next) => {
          setServerViolations([]);
          setTheme(next);
        }}
      />

      <AppearanceFontPanel
        fonts={theme.fonts}
        onChange={(fonts) => {
          setServerViolations([]);
          setTheme((prev) => ({ ...prev, fonts }));
        }}
      />

      <AppearanceBrandPanel
        brand={theme.brand}
        onChange={(brand) => {
          setServerViolations([]);
          setTheme((prev) => ({ ...prev, brand }));
        }}
      />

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
            void handleSave();
          }}
        />
        <AdminActionButton
          icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          label={t("restoreDefaultsCta")}
          tooltip={t("restoreDefaultsHint")}
          variant="outline"
          disabled={saving}
          onClick={handleRestoreDefaults}
        />
        <p className="text-meta text-[var(--admin-text-muted)]">{t("restoreDefaultsHint")}</p>
      </div>
    </div>
  );
}
