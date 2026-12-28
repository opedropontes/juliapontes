import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

/**
 * Guarda da estratégia de formato de imagem do `next/image` (follow-up do gate
 * Lighthouse, juliapontes#76).
 *
 * O AVIF on-demand do otimizador custa ~1,1 s de CPU por imagem no sharp do build
 * standalone (1 thread) e ~4,5 s de latência na 1ª requisição com cache frio — medido
 * em `/pt` (`julia-portrait.jpg` w=750). No runner do CI (2 vCPUs) esse encode roda
 * junto com o carregamento/hidratação do Chrome e satura a máquina: o trace de `/pt`
 * fechou com TBT 850 ms (Perf 80 < 0,85), enquanto `/pt/cursos`, `/pt/blog` e
 * `/pt/entrar` — que não disparam encode (imagens `lazy` fora do trace) — ficaram em
 * 30–40 ms. WebP no mesmo sharp: ~0,09 s de encode (~0,3 s de latência a frio) e
 * ~42 KB vs ~28 KB no w=750 do hero.
 */
describe("next.config.ts — formatos de imagem do otimizador", () => {
  it("serve somente WebP (sem AVIF on-demand) para não saturar a CPU no carregamento", () => {
    const formats = nextConfig.images?.formats ?? [];
    expect(formats).toEqual(["image/webp"]);
    expect(formats).not.toContain("image/avif");
  });
});
