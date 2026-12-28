import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/**
 * Cabeçalhos HTTP de segurança estáticos (threat model STRIDE — doc interno).
 * Reforçados em produção pela borda Cloudflare WAF.
 *
 * A `Content-Security-Policy` não vive aqui: é gerada por requisição (nonce +
 * `'strict-dynamic'`, com exceções de desenvolvimento) em `src/proxy.ts` via
 * `src/infrastructure/security/csp.ts`.
 */
const securityHeaders = [
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains; preload",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), geolocation=(), microphone=(self)",
  },
  {
    key: "Cross-Origin-Opener-Policy",
    value: "same-origin-allow-popups",
  },
  {
    key: "Cross-Origin-Resource-Policy",
    value: "same-origin",
  },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  // Teto global de buffer de corpo para requisições que passam pelo proxy (rotas de página).
  // As rotas de API aplicam o teto próprio com 413 em `src/infrastructure/http/body-limit.ts`.
  experimental: {
    proxyClientMaxBodySize: "1mb",
    // 404 global em PT-BR/IT para rotas inexistentes (raiz dinâmica `[locale]`, issue #42).
    globalNotFound: true,
  },
  images: {
    // Somente WebP (sem AVIF): o encode AVIF on-demand do otimizador custa ~1,1 s de CPU
    // por imagem no sharp do build standalone (1 thread) e ~4,5 s de latência na 1ª
    // requisição a frio (medido em `/pt` — `julia-portrait.jpg`, w=750). No runner do CI
    // (2 vCPUs) esse encode satura a máquina durante o carregamento/hidratação e inflou o
    // TBT de `/pt` para 850 ms (Perf 80 < 0,85). WebP no mesmo sharp: ~0,09 s de encode
    // (~0,3 s de latência a frio) e 42 KB vs 28 KB no w=750 do hero.
    formats: ["image/webp"],
    // Whitelist estrita dos CDNs de imagem realmente referenciados no código
    // (`ALLOWED_STOCK_MEDIA_HOSTS`, ADR-0008). O bucket R2 é privado e servido
    // same-origin por `/api/media/[assetId]`, então não precisa (e não deve) abrir
    // host remoto. APIs (`api.unsplash.com`, `pixabay.com`) e vídeos
    // (`videos.pexels.com`) ficam fora: não são fontes de imagem para `next/image`.
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com", port: "", pathname: "/**" },
      { protocol: "https", hostname: "plus.unsplash.com", port: "", pathname: "/**" },
      { protocol: "https", hostname: "images.pexels.com", port: "", pathname: "/**" },
      { protocol: "https", hostname: "cdn.pixabay.com", port: "", pathname: "/**" },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default withNextIntl(nextConfig);
