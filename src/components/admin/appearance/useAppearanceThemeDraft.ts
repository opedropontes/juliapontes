"use client";

import { useAdminToast } from "@/components/admin/ui";
import type { UiThemeConfig } from "@/domain/content/types";
import { findContrastViolations, type ContrastViolation } from "@/domain/design/theme-contrast";
import { useTranslateKey } from "@/i18n/translate-key";
import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import type { AppearancePaletteKey } from "./types";

/**
 * Rascunho editável do tema da Aparência (paletas, fontes e marca) compartilhado entre as
 * abas Preview/Cores/Fontes/Marca (`/admin/site/aparencia?tab=`, Fase F — #126).
 */
export interface AppearanceThemeDraft {
  readonly theme: UiThemeConfig;
  readonly activePalette: AppearancePaletteKey;
  /** Versão do formulário: muda a cada reset para remontar o painel de paletas. */
  readonly formVersion: number;
  readonly saving: boolean;
  /** Violações AA do servidor (se houver) ou calculadas ao vivo sobre o rascunho. */
  readonly violations: readonly ContrastViolation[];
  /** Aplica uma mudança do usuário ao rascunho (limpa violações do servidor). */
  readonly changeTheme: (next: SetStateAction<UiThemeConfig>) => void;
  readonly setActivePalette: Dispatch<SetStateAction<AppearancePaletteKey>>;
  /** Salva via `PUT /api/admin/theme`; falhas viram toast + violações do servidor. */
  readonly save: () => Promise<void>;
  /** Devolve `defaultTheme` ao formulário (aplicar exige salvar). */
  readonly restoreDefaults: () => void;
}

/**
 * Hook do rascunho do tema da Aparência: mantém `theme`, paleta ativa, contraste ao vivo,
 * salvamento (`PUT /api/admin/theme`) e restauração dos padrões. Vive acima da visão
 * remontada por `?tab=` para preservar edições não salvas ao alternar entre Cores/Fontes/Marca.
 *
 * @param initialTheme Tema salvo no banco (ou `DEFAULT_UI_THEME`).
 * @param defaultTheme Tema padrão (espelho de `tokens.css`) para "Restaurar padrões".
 * @returns Estado e ações consumidos pelo `AdminAppearanceClient`.
 * @throws Nunca lança — falhas de API viram toasts e lista de violações.
 * @example
 * const draft = useAppearanceThemeDraft(initialTheme, DEFAULT_UI_THEME);
 * await draft.save();
 */
export function useAppearanceThemeDraft(
  initialTheme: UiThemeConfig,
  defaultTheme: UiThemeConfig,
): AppearanceThemeDraft {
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

  const changeTheme = useCallback((next: SetStateAction<UiThemeConfig>) => {
    setServerViolations([]);
    setTheme(next);
  }, []);

  function resetForm(nextTheme: UiThemeConfig) {
    setTheme(nextTheme);
    setFormVersion((prev) => prev + 1);
  }

  async function save(): Promise<void> {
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

  function restoreDefaults() {
    setServerViolations([]);
    resetForm(defaultTheme);
    pushToast({ tone: "info", title: t("restoredDefaultsToast") });
  }

  return {
    theme,
    activePalette,
    formVersion,
    saving,
    violations,
    changeTheme,
    setActivePalette,
    save,
    restoreDefaults,
  };
}