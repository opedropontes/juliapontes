// Spec: docs/specs/0011-ux-13-banner-cookies-admin.md
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createConsentDecision } from "@/domain/content/consent";
import {
  isAdminStudioPath,
  shouldRenderCookieBanner,
} from "@/components/privacy/cookie-banner-visibility";

/**
 * Guarda do banner de consentimento no Estúdio Administrativo (issue #150 · auditoria UX v3,
 * §3 UX-13): `/admin/**` é ferramenta interna com apenas cookies essenciais — o banner
 * (`complementary` "Aviso de privacidade…") não é renderizado no Estúdio, enquanto site público
 * e Área do Aluno mantêm o comportamento ANPD/GDPR (banner + reserva `--jp-cookie-banner-h`).
 */

const ROOT = resolve(import.meta.dirname, "../..");
const PROVIDER = readFileSync(
  join(ROOT, "src/components/privacy/CookieConsentProvider.tsx"),
  "utf8",
);
const DESIGN_SYSTEM = readFileSync(join(ROOT, "docs/design/design-system.md"), "utf8");
const E2E_STUDIO = readFileSync(join(ROOT, "tests/e2e/admin-studio.spec.ts"), "utf8");
const E2E_AUDIT = readFileSync(join(ROOT, "tests/e2e/admin-uiux-screens.spec.ts"), "utf8");

/** Instante de referência fixo dos testes (evita flutuação por relógio). */
const NOW = new Date("2026-12-30T12:00:00.000Z");

/** Decisão válida (aceita tudo) tomada em 01/12/2026 — dentro dos 180 dias em `NOW`. */
const ACCEPTED_RECENT = createConsentDecision(
  { externalMedia: true, analytics: true, marketing: true },
  new Date("2026-12-01T00:00:00.000Z"),
);

/** Decisão tomada em 01/01/2026 — expirada (> 180 dias) em `NOW`. */
const ACCEPTED_OLD = createConsentDecision(
  { externalMedia: true, analytics: true, marketing: true },
  new Date("2026-01-01T00:00:00.000Z"),
);

describe("banner de cookies suprimido no Estúdio (UX-13)", () => {
  // FR-002
  it("trata /admin e /admin/… como Estúdio e não confunde caminhos vizinhos", () => {
    for (const path of [
      "/admin",
      "/admin/",
      "/admin/site/artigos",
      "/admin/configuracoes/taxonomia",
      "/admin/comercial/leads",
    ]) {
      expect(isAdminStudioPath(path), `${path} é Estúdio`).toBe(true);
    }

    for (const path of [
      "/",
      "/cursos",
      "/gratis",
      "/administracao",
      "/admin-x",
      "/aluno/admin",
      "/pt/admin",
      "",
    ]) {
      expect(isAdminStudioPath(path), `${path} não é Estúdio`).toBe(false);
    }
    expect(isAdminStudioPath(null), "pathname nulo é público").toBe(false);
    expect(isAdminStudioPath(undefined), "pathname ausente é público").toBe(false);
  });

  // FR-001 / FR-002
  it("sem decisão, mostra o banner no site público e não renderiza em /admin/**", () => {
    for (const path of ["/", "/gratis", "/newsletter", "/cookies", "/aluno"]) {
      expect(
        shouldRenderCookieBanner({ hydrated: true, decision: null, pathname: path, now: NOW }),
        `${path} mantém o banner`,
      ).toBe(true);
    }
    for (const path of ["/admin", "/admin/site/artigos", "/admin/comercial/leads"]) {
      expect(
        shouldRenderCookieBanner({ hydrated: true, decision: null, pathname: path, now: NOW }),
        `${path} suprime o banner`,
      ).toBe(false);
    }
  });

  // FR-001 / FR-002
  it("com decisão válida o banner some em qualquer rota e SSR (não hidratado) nunca renderiza", () => {
    expect(
      shouldRenderCookieBanner({
        hydrated: true,
        decision: ACCEPTED_RECENT,
        pathname: "/",
        now: NOW,
      }),
    ).toBe(false);
    expect(
      shouldRenderCookieBanner({
        hydrated: true,
        decision: ACCEPTED_RECENT,
        pathname: "/admin",
        now: NOW,
      }),
    ).toBe(false);
    expect(
      shouldRenderCookieBanner({ hydrated: false, decision: null, pathname: "/", now: NOW }),
      "SSR não renderiza o banner no site público",
    ).toBe(false);
    expect(
      shouldRenderCookieBanner({ hydrated: false, decision: null, pathname: "/admin", now: NOW }),
      "SSR não renderiza o banner no Estúdio",
    ).toBe(false);
    expect(
      shouldRenderCookieBanner({ hydrated: true, decision: null, pathname: null, now: NOW }),
      "pathname ausente cai na regra pública, sem crash",
    ).toBe(true);
  });

  // FR-002
  it("decisão expirada (> 180 dias) reexibe o banner no site público, mas nunca no Estúdio", () => {
    expect(
      shouldRenderCookieBanner({
        hydrated: true,
        decision: ACCEPTED_OLD,
        pathname: "/",
        now: NOW,
      }),
      "site público pede nova confirmação após 180 dias",
    ).toBe(true);
    expect(
      shouldRenderCookieBanner({
        hydrated: true,
        decision: ACCEPTED_OLD,
        pathname: "/admin/gerais",
        now: NOW,
      }),
      "Estúdio continua sem banner mesmo com decisão expirada",
    ).toBe(false);
  });

  // FR-001 / FR-004
  it("CookieConsentProvider consulta o caminho sem locale e delega a visibilidade à função pura", () => {
    expect(
      PROVIDER,
      "usePathname do next-intl (caminho sem prefixo de idioma)",
    ).toMatch(/import\s*\{[^}]*\busePathname\b[^}]*\}\s*from\s*"@\/i18n\/navigation"/u);
    expect(PROVIDER, "hook chamado no componente").toMatch(/\busePathname\(\)/u);
    expect(
      PROVIDER,
      "showBanner delegado à função pura com pathname",
    ).toMatch(/\bshowBanner\s*=\s*shouldRenderCookieBanner\(\s*\{/u);
    expect(PROVIDER, "banner continua gateado por showBanner").toMatch(/\{showBanner\s*\?\s*\(/u);
    expect(
      PROVIDER,
      "o banner segue com o aria-label de cookies (complementary)",
    ).toMatch(/aria-label=\{t\("bannerAriaLabel"\)\}/u);
  });

  // FR-003
  it("e2e admin-studio afirma 0 complementary de cookies no Estúdio e banner visível no site público", () => {
    expect(E2E_STUDIO).toContain("docs/specs/0011-ux-13-banner-cookies-admin.md");
    expect(
      E2E_STUDIO,
      "assertiva de ausência do complementary no Estúdio",
    ).toMatch(
      /getByRole\("complementary",\s*\{\s*name:\s*\/Aviso de privacidade\/\s*\}\s*,?\s*\)[\s\S]{0,140}?\.toHaveCount\(0\)/u,
    );
    expect(
      E2E_STUDIO,
      "assertiva de presença do banner no site público",
    ).toMatch(
      /getByRole\("complementary",\s*\{\s*name:\s*\/Aviso de privacidade\/\s*\}\s*,?\s*\)[\s\S]{0,140}?\.toBeVisible\(\)/u,
    );
    expect(
      E2E_STUDIO,
      "a reserva --jp-cookie-banner-h fica ausente no Estúdio",
    ).toContain("--jp-cookie-banner-h");
  });

  // FR-003
  it("auditoria UIUX mede cookieBannerLandmarks por rota no metrics.json", () => {
    expect(E2E_AUDIT).toContain("cookieBannerLandmarks");
    expect(
      E2E_AUDIT,
      "métrica conta apenas landmark de cookies (aside com aria-label de cookie)",
    ).toMatch(/\bcookieBannerLandmarks\b[\s\S]{0,260}\/cookie\/i\.test/u);
  });

  // FR-004
  it("DS §6 registra que o banner de consentimento não é renderizado em /admin/**", () => {
    expect(DESIGN_SYSTEM).toMatch(
      /CookieConsentBanner[^\n]*não é renderizado em `\/admin\/\*\*`/u,
    );
    expect(DESIGN_SYSTEM).toContain("tests/unit/cookie-banner-admin-guard.test.ts");
  });
});
