import { describe, expect, it } from "vitest";
import { DEFAULT_UI_THEME } from "@/domain/content/theme";
import type { UiThemeConfig } from "@/domain/content/types";
import { buildThemeCss } from "@/infrastructure/content/theme-css";

const custom: UiThemeConfig = {
  ...DEFAULT_UI_THEME,
  public: {
    ...DEFAULT_UI_THEME.public,
    light: { ...DEFAULT_UI_THEME.public.light, brandPrimary: "#0055aa", canvas: "#fffffe" },
  },
  admin: { ...DEFAULT_UI_THEME.admin, accent: "#334455" },
  fonts: { serif: "system", sans: "source-serif-4" },
};

/**
 * CSS dinâmico do tema (ADR-0011 §4): `:root:root` dobra a especificidade para vencer o
 * `@theme static`/`:root[data-theme=…]` de `tokens.css` sem `!important`, `.jp-admin-studio`
 * recebe só as vars `--admin-*`, e o bloco de fontes aponta para as variáveis do `next/font`.
 */
describe("infrastructure/content/theme-css — buildThemeCss", () => {
  it("gera os 3 temas públicos + fallback do sistema com o seletor :root:root de especificidade dobrada", () => {
    const css = buildThemeCss(custom);

    expect(css).toContain(`:root:root{--color-canvas:#fffffe;`);
    expect(css).toContain(`:root:root[data-theme="sepia"]{--color-canvas:${DEFAULT_UI_THEME.public.sepia.canvas};`);
    expect(css).toContain(`:root:root[data-theme="escuro"]{--color-canvas:${DEFAULT_UI_THEME.public.dark.canvas};`);
    expect(css).toContain(
      `@media (prefers-color-scheme: dark){:root:root:not([data-theme]){--color-canvas:${DEFAULT_UI_THEME.public.dark.canvas};`,
    );
    // Sem !important em nenhum lugar (o cascade é vencido por especificidade).
    expect(css).not.toContain("!important");
  });

  it("expõe todos os tokens --color-* da paleta clara e o brandPrimary customizado em minúsculas", () => {
    const css = buildThemeCss(custom);
    const lightBlock = css.slice(css.indexOf(":root:root{"), css.indexOf("}") + 1);

    for (const token of [
      "--color-canvas:",
      "--color-surface:",
      "--color-subtle:",
      "--color-hairline:",
      "--color-primary:",
      "--color-secondary:",
      "--color-onbrand:",
      "--color-brand-primary:",
      "--color-brand-primary-hover:",
      "--color-brand-secondary:",
      "--color-brand-accent:",
    ]) {
      expect(lightBlock, `${token} ausente no bloco claro`).toContain(token);
    }
    expect(lightBlock).toContain("--color-brand-primary:#0055aa;");
  });

  it("bloco do admin vence o bloco claro de tokens.css sem sobrepor os temas Sépia/Escuro e só contém vars --admin-*", () => {
    const css = buildThemeCss(custom);
    const adminBlock = /\.jp-admin-studio\.jp-admin-studio\{([^}]*)\}/u.exec(css);

    expect(adminBlock, "bloco .jp-admin-studio ausente").not.toBeNull();
    const body = adminBlock![1]!;
    expect(body).toContain("--admin-bg:#f1f0ec;");
    expect(body).toContain("--admin-accent:#334455;");
    expect(body).toContain("--admin-on-accent:#ffffff;");
    for (const entry of body.split(";").filter(Boolean)) {
      expect(entry.startsWith("--admin-"), `var fora do bloco admin: ${entry}`).toBe(true);
    }
    // Especificidade (0,2,0): vence `.jp-admin-studio` (0,1,0) de tokens.css e perde para
    // `:root[data-theme="escuro"] .jp-admin-studio` (0,3,0) — que continua no CSS estático.
    expect(css).not.toContain(':root[data-theme="escuro"] .jp-admin-studio');
    expect(css).not.toContain(":root:root:root .jp-admin-studio");
  });

  it("fontes: família do next/font vira var(--font-*) com fallback; system vira system-ui, sans-serif", () => {
    const css = buildThemeCss(custom);
    expect(css).toContain(
      ":root:root{--font-serif:system-ui, sans-serif;--font-sans:var(--font-source-serif-4), Georgia, serif}",
    );

    const defaults = buildThemeCss(DEFAULT_UI_THEME);
    expect(defaults).toContain(
      "--font-serif:var(--font-source-serif-4), Georgia, serif;--font-sans:var(--font-ibm-plex-sans), system-ui, -apple-system, sans-serif",
    );
  });
});
