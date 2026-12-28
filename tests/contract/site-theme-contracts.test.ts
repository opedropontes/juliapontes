import { describe, expect, it } from "vitest";
import { DEFAULT_UI_THEME } from "@/domain/content/theme";
import { uiThemeSchema } from "@/application/contracts/site-theme.contracts";

/**
 * Contrato do tema configurável (`uiThemeSchema` — ADR-0011 §4): `.strict()` em todos os
 * níveis, hex `#RRGGBB` normalizado em minúsculas, UUIDs de asset (ou `null`) e famílias
 * de fonte restritas às duas carregadas por `next/font` + `system`.
 */
describe("Contrato do tema configurável — uiThemeSchema", () => {
  it("aceita o DEFAULT_UI_THEME e normaliza hex para minúsculas com trim nos textos alternativos", () => {
    const parsed = uiThemeSchema.parse({
      ...DEFAULT_UI_THEME,
      public: {
        ...DEFAULT_UI_THEME.public,
        light: { ...DEFAULT_UI_THEME.public.light, brandPrimary: "  #0055AA  " },
      },
      brand: { ...DEFAULT_UI_THEME.brand, logoAltPt: "  Logotipo Júlia  " },
    });

    expect(parsed.public.light.brandPrimary).toBe("#0055aa");
    expect(parsed.brand.logoAltPt).toBe("Logotipo Júlia");
  });

  it("aplica default \"\" nos textos alternativos ausentes e aceita assets UUID ou null", () => {
    const withoutAlt = {
      ...DEFAULT_UI_THEME,
      brand: {
        logoLightAssetId: "01950000-0000-7000-8000-000000000101",
        logoDarkAssetId: null,
        faviconAssetId: "01950000-0000-7000-8000-000000000102",
      },
    };
    const parsed = uiThemeSchema.parse(withoutAlt);
    expect(parsed.brand.logoAltPt).toBe("");
    expect(parsed.brand.logoAltIt).toBe("");
    expect(parsed.brand.logoLightAssetId).toBe("01950000-0000-7000-8000-000000000101");
  });

  it("rejeita hex inválido, chave desconhecida, família de fonte fora da lista e assetId não-UUID", () => {
    const cases: ReadonlyArray<readonly [string, unknown]> = [
      [
        "hex inválido",
        {
          ...DEFAULT_UI_THEME,
          public: { ...DEFAULT_UI_THEME.public, dark: { ...DEFAULT_UI_THEME.public.dark, canvas: "#12345" } },
        },
      ],
      [
        "chave desconhecida na paleta",
        { ...DEFAULT_UI_THEME, admin: { ...DEFAULT_UI_THEME.admin, extra: "#000000" } },
      ],
      [
        "chave desconhecida no topo",
        { ...DEFAULT_UI_THEME, spacing: "8px" },
      ],
      [
        "fonte fora da lista",
        { ...DEFAULT_UI_THEME, fonts: { serif: "times-new-roman", sans: "system" } },
      ],
      [
        "assetId não-UUID",
        { ...DEFAULT_UI_THEME, brand: { ...DEFAULT_UI_THEME.brand, faviconAssetId: "favicon.png" } },
      ],
      [
        "alt acima de 200 caracteres",
        { ...DEFAULT_UI_THEME, brand: { ...DEFAULT_UI_THEME.brand, logoAltIt: "x".repeat(201) } },
      ],
      [
        "paleta pública incompleta",
        { ...DEFAULT_UI_THEME, public: { light: DEFAULT_UI_THEME.public.light } },
      ],
    ];

    for (const [label, input] of cases) {
      const result = uiThemeSchema.safeParse(input);
      expect(result.success, `${label} deveria ser rejeitado`).toBe(false);
    }
  });

  it("exige as 3 paletas públicas (light/sepia/dark) e a paleta admin completa", () => {
    const missingDarkKey = {
      ...DEFAULT_UI_THEME,
      public: {
        ...DEFAULT_UI_THEME.public,
        dark: { ...DEFAULT_UI_THEME.public.dark, brandAccent: undefined },
      },
    };
    expect(uiThemeSchema.safeParse(missingDarkKey).success).toBe(false);
    const missingAdminKey = {
      ...DEFAULT_UI_THEME,
      admin: { ...DEFAULT_UI_THEME.admin, onAccent: undefined },
    };
    expect(uiThemeSchema.safeParse(missingAdminKey).success).toBe(false);
  });
});
