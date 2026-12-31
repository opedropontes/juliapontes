// Spec: docs/specs/0001-estudio-v3-fase-f-aparencia-menu.md (FR-004/FR-005 — abas da Aparência)
import { describe, expect, it } from "vitest";
import {
  APPEARANCE_TAB_IDS,
  APPEARANCE_THEME_TAB_IDS,
  DEFAULT_APPEARANCE_TAB,
  appearanceTabHref,
  isAppearanceTabId,
  isAppearanceThemeTab,
  resolveAppearanceTab,
} from "@/components/admin/appearance/appearance-tabs";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";

describe("Abas da Aparência — helpers de ?tab= (Fase F, FR-004/FR-005)", () => {
  it("aceita exatamente preview|cores|fontes|marca|menu|textos e cai em preview para ausente/inválido/repetido", () => {
    expect(APPEARANCE_TAB_IDS).toEqual(["preview", "cores", "fontes", "marca", "menu", "textos"]);
    expect(DEFAULT_APPEARANCE_TAB).toBe("preview");

    for (const tab of APPEARANCE_TAB_IDS) {
      expect(isAppearanceTabId(tab), tab).toBe(true);
      expect(resolveAppearanceTab(tab)).toBe(tab);
    }
    expect(isAppearanceTabId("invalido")).toBe(false);
    expect(isAppearanceTabId("")).toBe(false);
    expect(resolveAppearanceTab(undefined)).toBe("preview");
    expect(resolveAppearanceTab(null)).toBe("preview");
    expect(resolveAppearanceTab("invalido")).toBe("preview");
    expect(resolveAppearanceTab(["cores", "fontes"])).toBe("preview");
  });

  it("classifica as abas de tema (preview/cores/fontes/marca) e separa menu/textos", () => {
    expect(APPEARANCE_THEME_TAB_IDS).toEqual(["preview", "cores", "fontes", "marca"]);
    for (const tab of APPEARANCE_THEME_TAB_IDS) {
      expect(isAppearanceThemeTab(tab), tab).toBe(true);
    }
    expect(isAppearanceThemeTab("menu")).toBe(false);
    expect(isAppearanceThemeTab("textos")).toBe(false);
  });

  it("monta o href canônico de cada aba com ?tab=<slug>", () => {
    expect(appearanceTabHref("preview")).toBe("/admin/site/aparencia?tab=preview");
    expect(appearanceTabHref("cores")).toBe("/admin/site/aparencia?tab=cores");
    expect(appearanceTabHref("fontes")).toBe("/admin/site/aparencia?tab=fontes");
    expect(appearanceTabHref("marca")).toBe("/admin/site/aparencia?tab=marca");
    expect(appearanceTabHref("menu")).toBe("/admin/site/aparencia?tab=menu");
    expect(appearanceTabHref("textos")).toBe("/admin/site/aparencia?tab=textos");
  });

  it("as keys i18n das abas e do menu único existem em pt e it (paridade)", () => {
    for (const messages of [ptMessages, itMessages]) {
      const appearance = messages.adminStudio.appearance as Record<string, unknown>;
      const tabs = appearance["tabs"] as Record<string, string>;
      expect(typeof appearance["tabsAriaLabel"]).toBe("string");
      for (const tab of APPEARANCE_TAB_IDS) {
        expect(typeof tabs[tab], tab).toBe("string");
      }
      const menu = messages.adminStudio.texts.menu as Record<string, unknown>;
      expect(typeof menu["title"]).toBe("string");
      expect(typeof menu["subtitle"]).toBe("string");
      expect(typeof menu["showInHeader"]).toBe("string");
      expect(typeof menu["showInFooter"]).toBe("string");
    }
    expect(
      (ptMessages.adminStudio.appearance as { readonly tabs: Record<string, string> }).tabs[
        "preview"
      ],
    ).toBe("Pré-visualização");
    expect(
      (itMessages.adminStudio.appearance as { readonly tabs: Record<string, string> }).tabs[
        "preview"
      ],
    ).toBe("Anteprima");
  });
});