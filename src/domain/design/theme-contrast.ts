import type {
  UiAdminPalette,
  UiPalette,
  UiThemeConfig,
  UiThemePaletteName,
} from "@/domain/content/types";
import { contrastRatio } from "./color";

/** Mínimo WCAG AA para texto normal (contraste ≥ 4.5:1). */
export const MIN_TEXT_CONTRAST = 4.5;
/** Mínimo WCAG AA para elementos não textuais/UI (contraste ≥ 3:1). */
export const MIN_UI_CONTRAST = 3;

/** Par de contraste obrigatório dentro de uma paleta. */
export interface ContrastPair<TPalette> {
  readonly foreground: keyof TPalette;
  readonly background: keyof TPalette;
  readonly min: number;
}

const SITE_TEXT_PAIRS: readonly ContrastPair<UiPalette>[] = [
  { foreground: "primary", background: "canvas", min: MIN_TEXT_CONTRAST },
  { foreground: "primary", background: "surface", min: MIN_TEXT_CONTRAST },
  { foreground: "secondary", background: "canvas", min: MIN_TEXT_CONTRAST },
  { foreground: "secondary", background: "surface", min: MIN_TEXT_CONTRAST },
  // Texto de botão sobre o brand (normal e hover) e brand como texto/ícone sobre superfícies.
  { foreground: "onbrand", background: "brandPrimary", min: MIN_TEXT_CONTRAST },
  { foreground: "onbrand", background: "brandPrimaryHover", min: MIN_TEXT_CONTRAST },
  { foreground: "brandPrimary", background: "canvas", min: MIN_TEXT_CONTRAST },
  { foreground: "brandPrimary", background: "surface", min: MIN_TEXT_CONTRAST },
  { foreground: "brandSecondary", background: "surface", min: MIN_TEXT_CONTRAST },
  { foreground: "brandAccent", background: "surface", min: MIN_TEXT_CONTRAST },
];

const SITE_UI_PAIRS: readonly ContrastPair<UiPalette>[] = [
  { foreground: "brandPrimary", background: "subtle", min: MIN_UI_CONTRAST },
];

const ADMIN_PAIRS: readonly ContrastPair<UiAdminPalette>[] = [
  { foreground: "text", background: "bg", min: MIN_TEXT_CONTRAST },
  { foreground: "text", background: "surface", min: MIN_TEXT_CONTRAST },
  { foreground: "textMuted", background: "bg", min: MIN_TEXT_CONTRAST },
  { foreground: "textMuted", background: "surface", min: MIN_TEXT_CONTRAST },
  { foreground: "onAccent", background: "accent", min: MIN_TEXT_CONTRAST },
  { foreground: "onAccent", background: "accentHover", min: MIN_TEXT_CONTRAST },
  { foreground: "accent", background: "bg", min: MIN_TEXT_CONTRAST },
  { foreground: "accent", background: "surface", min: MIN_TEXT_CONTRAST },
  { foreground: "accent", background: "surfaceMuted", min: MIN_TEXT_CONTRAST },
  // Limite de componente (WCAG 2.2 SC 1.4.11): borda interativa ≥3:1 sobre superfície e fundo.
  { foreground: "borderStrong", background: "surface", min: MIN_UI_CONTRAST },
  { foreground: "borderStrong", background: "bg", min: MIN_UI_CONTRAST },
];

/** Status de contraste de um par (exibido no `/admin/aparencia` e base da validação). */
export interface ContrastPairStatus {
  /** Paleta avaliada (`light` | `sepia` | `dark` | `admin`). */
  readonly theme: UiThemePaletteName;
  /** Par no formato `frente×fundo` (ex.: `primary×canvas`, `text×bg`). */
  readonly pair: string;
  /** Razão de contraste calculada (2 casas decimais). */
  readonly ratio: number;
  /** Mínimo exigido para o par (4.5 texto / 3 UI). */
  readonly min: number;
  /** `true` quando `ratio >= min` (WCAG AA cumprido). */
  readonly pass: boolean;
}

/** Violação de contraste AA devolvida pela validação do tema. */
export interface ContrastViolation {
  readonly theme: UiThemePaletteName;
  readonly pair: string;
  readonly ratio: number;
  readonly min: number;
}

function checkPalette<TPalette extends Record<string, string>>(
  theme: UiThemePaletteName,
  palette: TPalette,
  pairs: readonly ContrastPair<TPalette>[],
): ContrastPairStatus[] {
  const statuses: ContrastPairStatus[] = [];
  for (const pair of pairs) {
    const foreground = palette[pair.foreground];
    const background = palette[pair.background];
    if (foreground === undefined || background === undefined) continue;
    const ratio = Math.round((contrastRatio(foreground, background) ?? 1) * 100) / 100;
    statuses.push({
      theme,
      pair: `${String(pair.foreground)}×${String(pair.background)}`,
      ratio,
      min: pair.min,
      pass: ratio >= pair.min,
    });
  }
  return statuses;
}

/**
 * Avalia **todos** os pares de contraste do tema (10 de texto + 1 de UI em cada tema
 * público e 9 de texto + 2 de UI no admin) com `ratio`/`min`/`pass` — alimenta os badges ✔/✘ do
 * `/admin/aparencia` e a checagem de contraste calculada no cliente.
 *
 * @param theme Tema completo (`uiThemeSchema`).
 * @returns Lista de status na ordem: light, sepia, dark (site) e admin.
 * @throws Nunca lança.
 * @example
 * evaluateContrast(DEFAULT_UI_THEME).every((s) => s.pass); // true
 */
export function evaluateContrast(theme: UiThemeConfig): readonly ContrastPairStatus[] {
  const sitePairs = [...SITE_TEXT_PAIRS, ...SITE_UI_PAIRS];
  return [
    ...checkPalette("light", theme.public.light, sitePairs),
    ...checkPalette("sepia", theme.public.sepia, sitePairs),
    ...checkPalette("dark", theme.public.dark, sitePairs),
    ...checkPalette("admin", theme.admin, ADMIN_PAIRS),
  ];
}

/**
 * Lista todas as violações de contraste WCAG AA do tema (`pass === false` em
 * `evaluateContrast`). Lista vazia = tema aprovado para salvar.
 *
 * @param theme Tema completo (`uiThemeSchema`).
 * @returns Violações com `{ theme, pair, ratio, min }`; vazio quando tudo passa.
 * @throws Nunca lança.
 * @example
 * const violations = findContrastViolations({ ...DEFAULT_UI_THEME, admin: { ...DEFAULT_UI_THEME.admin, text: "#CCCCCC" } });
 * violations.map((v) => v.pair); // ["text×bg", "text×surface"]
 */
export function findContrastViolations(theme: UiThemeConfig): readonly ContrastViolation[] {
  return evaluateContrast(theme)
    .filter((status) => !status.pass)
    .map(({ theme: paletteTheme, pair, ratio, min }) => ({
      theme: paletteTheme,
      pair,
      ratio,
      min,
    }));
}
