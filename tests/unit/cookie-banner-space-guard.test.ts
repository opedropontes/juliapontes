import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guarda do espaço reservado para o banner de consentimento (PR #62 — E2E em viewport curto):
 * o banner é `position: fixed` no rodapé (`CookieConsentProvider`), então a altura
 * real dele é publicada em `--jp-cookie-banner-h` e `globals.css` reserva esse
 * espaço em `body { padding-bottom }`. Sem a reserva, o banner cobre conteúdo e
 * ações de forma permanente em viewports curtos — foi o que quebrou o E2E
 * (link "Criar conta gratuita" em /pt/entrar a 1280×720, 30s de timeout no click).
 * `html { scroll-padding-bottom }` estende a reserva ao scroll provocado por âncora
 * e por foco de teclado (o elemento focado pararia atrás do banner).
 */

const ROOT = resolve(import.meta.dirname, "../..");
const GLOBALS_CSS = readFileSync(join(ROOT, "src/app/globals.css"), "utf8");
const PROVIDER = readFileSync(
  join(ROOT, "src/components/privacy/CookieConsentProvider.tsx"),
  "utf8",
);

describe("banner de consentimento reserva espaço no documento", () => {
  it("globals.css aplica body { padding-bottom: var(--jp-cookie-banner-h, 0px) }", () => {
    expect(GLOBALS_CSS).toMatch(
      /body\s*\{[^}]*padding-bottom:\s*var\(--jp-cookie-banner-h,\s*0px\)/u,
    );
  });

  it("globals.css aplica html { scroll-padding-bottom } para âncora/foco não pararem sob o banner", () => {
    expect(GLOBALS_CSS).toMatch(
      /^html\s*\{[^}]*scroll-padding-bottom:\s*var\(--jp-cookie-banner-h,\s*0px\)/mu,
    );
  });

  it("CookieConsentProvider publica a altura real do banner e limpa a reserva ao decidir", () => {
    expect(PROVIDER, "banner precisa do ref para ser medido").toMatch(/ref=\{bannerRef\}/u);
    expect(PROVIDER, "altura publicada em --jp-cookie-banner-h").toMatch(
      /setProperty\(\s*"--jp-cookie-banner-h"/u,
    );
    expect(PROVIDER, "remede quando o banner quebra linha (border-box)").toMatch(
      /ResizeObserver[\s\S]*box:\s*"border-box"/u,
    );
    expect(PROVIDER, "remove a reserva quando o banner some").toMatch(
      /removeProperty\(\s*"--jp-cookie-banner-h"\s*\)/u,
    );
  });
});
