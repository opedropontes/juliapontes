# Handoff — Fase 04: Site Público, Blog Bilíngue PT/IT, Área Gratuita, SEO e Consent Manager ANPD/Garante

- **Data:** 2026-12-26
- **Issue Relacionada:** [#5 — [Fase 4] Site Público Institucional, Blog Bilíngue PT/IT, SEO e Área Gratuita](https://github.com/opedropontes/juliapontes/issues/5)
- **Status:** Concluída e aprovada (commit na `main` e Issue `#5` fechada)

---

## 1. O que foi feito (Entregas e Validações)

1. **Esquema PostgreSQL, Migração e Seed Idempotente (`drizzle/0002_content_module.sql`):**
   - Enums `content_discipline`, `content_status`, `free_resource_type`, `access_gate` e `video_provider`;
   - Tabelas `blog_posts`, `blog_post_translations`, `free_resources`, `free_resource_translations`, `site_settings` e `contact_messages`;
   - Script `npm run db:seed` (`src/infrastructure/db/seed-content.ts`) populando de forma idempotente 3 artigos editoriais (2 bilíngues PT/IT com notas marginais + tabelas comparativas e 1 artigo exclusivo em PT para demonstrar o fallback automático em `/it`), 3 recursos na Área Gratuita (vídeo YouTube `PUBLIC`, guia PDF `PUBLIC` e caderno de exercícios `FREE_ACCOUNT`) e `site_settings` iniciais (WhatsApp configurável).
2. **Domínio Puro, Portas e Adaptadores (`src/domain/content/` & `src/infrastructure/`):**
   - `locale-fallback.ts`: seleção de tradução com fallback transparente preservando idioma original e slugs alternativos (`ADR-0006`);
   - `consent.ts`: política de consentimento de cookies ANPD/Garante (`jp_consent`, versão `2026-01`, retenção de 6 meses / 180 dias, todos os opcionais desativados por padrão);
   - `YouTubeVideoAdapter` (`ADR-0003` / `DT-01`): validação estrita de ID de 11 caracteres e embed exclusivamente em `youtube-nocookie.com`;
   - `CloudflareR2StorageAdapter`: URLs assinadas AWS SigV4 nativas com `node:crypto` (zero SDK pesado) e PDF demonstrativo válido `%PDF-1.4` em ambiente local sem credenciais R2;
   - `PgContentRepository`: consultas Drizzle para blog, área gratuita, configurações, contato e trilha append-only `consent_records`.
3. **Consent Manager ANPD/Garante & YouTube Click-to-Load (`src/components/privacy/` & `src/components/editorial/`):**
   - `CookieConsentProvider`: bloqueio prévio de qualquer cookie/mídia opcional antes do aceite, 1ª camada com simetria visual estrita (**Aceitar todos · Recusar não essenciais · Gerenciar preferências**), 2ª camada em `<dialog>` nativo acessível (**Modern Web Guidance**, com `overscroll-behavior: contain` sem travar `html`/`body`), revogação em 1 clique no rodapé (`CookiePreferencesTrigger`) e registro auditável em `POST /api/privacy/consent`;
   - `VideoPlayerFrame`: fachada `16:9` Click-to-Load com fotografia local (`public/images/editorial/`), zero conexões externas ao YouTube/Google antes do aceite ou clique explícito.
4. **Site Público Editorial Bilíngue, Blog, Área Gratuita, Contato & SEO (`src/app/[locale]/`):**
   - Fotografia editorial autoral (`julia-portrait.jpg`, `florence-blog.jpg`, `study-corner.jpg`) servida via `next/image` com `priority` + `fetchPriority="high"` no retrato LCP da Home;
   - Páginas `/pt` e `/it`: **Home** (abertura assimétrica, faixa USP/Circolo, índice editorial dos 5 formatos, destaque Área Gratuita e Blog + JSON-LD `Person`), **Sobre** (`/sobre` — linha do tempo completa USP 2007–2020 e Circolo Italiano), **Blog** (`/blog` + `/blog/[slug]` com `ReadingComfortBar` [`Claro`/`Sépia`/`Escuro`, `A-`/`A`/`A+`, Modo Foco `F`], notas marginais na coluna direita, tabelas comparativas PT/IT, aviso automático de fallback e JSON-LD `Article`), **Área Gratuita** (`/gratis` com filtros, `VideoPlayerFrame` Click-to-Load e download `PUBLIC` vs `FREE_ACCOUNT`), **Contato** (`/contato` com Turnstile, rate limit e WhatsApp configurável), **Páginas Legais** (`/privacidade`, `/cookies` com tabela completa + botão de preferências, `/termos`) e **SEO** (`src/app/sitemap.ts` multilíngue com `hreflang` + `src/app/robots.ts`).
5. **Pirâmide Completa de Testes (4 Camadas Verdes):**
   - **Unitários + Contrato (`npm run test`):** 10 arquivos / **35 testes passando** (incl. fallback bilíngue, TTL 6 meses de consentimento, validação estrita de ID YouTube, `access_gate`, rate limit de contato, contratos Zod `.strict()`, paridade PT/IT e bloqueio de jargões técnicos na UI);
   - **Integração Real PostgreSQL (`npm run test:integration`):** 3 arquivos / **4 testes passando** (seed + blog fallback PT→IT + download PDF `PUBLIC` vs bloqueio `401` em `FREE_ACCOUNT` + gravação real em `contact_messages` e `consent_records`);
   - **E2E + Zero-Tracker + `axe-core` (`npm run test:e2e`):** 5/5 testes passando, incluindo interceptação de rede e cookies comprovando **0 cookies não essenciais e 0 requisições a YouTube/rastreadores antes do aceite e após recusa**, abertura de `<dialog>` pelo rodapé, montagem do `youtube-nocookie.com` apenas após clique, fallback do Blog, download PDF, formulário de contato, `/sitemap.xml` e WCAG AA com 0 violações críticas/sérias.

---

## 2. O que deu errado e como foi corrigido

1. **React 19 `react-hooks/set-state-in-effect` em `ReadingComfortBar` e `CookieConsentProvider`:** substituído `useEffect` com `setState` síncrono por `useSyncExternalStore` (padrão oficial React 19 sem renders em cascata nem mismatch de hidratação).
2. **Dupla codificação URL do cookie `jp_consent` em `POST /api/privacy/consent`:** detectada imediatamente pelo teste E2E (`%7B%22...` duplamente encodado ao passar `serializeConsentCookie` para `response.cookies.set`, que já codifica RFC 6265 automaticamente). Corrigido passando `JSON.stringify(result.data)` diretamente para `response.cookies.set`.
3. **Contraste do botão `"Permitir vídeos sempre"` sobre capa escura e capas clicáveis no `/blog`:** em Tailwind v4, `text-[var(--color-primary)]` da variante `outline` do `Button` sobrescrevia `text-[#FCFBF7]` em `VideoPlayerFrame`. Adicionada variante dedicada `overlay` em `Button.tsx` (contraste AAA sobre fotografia nos 3 temas) e as imagens de capa em `/blog` foram envolvidas com `<Link>` para o artigo correspondente.

---

## 3. Lições Aprendidas e Pontos de Atenção para a Fase 5 (`#6` — Catálogo Unificado, Checkout Asaas SAQ-A e Entitlements)

1. **Reutilizar `SiteHeader` / `SiteFooter` e os primitivos de `src/components/ui/`** nas novas páginas `/cursos` (catálogo unificado dos 5 formatos) e `/checkout`, adicionando link direto de **Cursos & Materiais** na navegação do `SiteHeader` quando o catálogo entrar no ar.
2. **Nenhuma dívida técnica nova aberta:** `DT-01` (YouTube → Bunny/Cloudflare Stream) e `DT-02` (Asaas BRL → Stripe EUR/USD) revisadas em `docs/planning/dividas-tecnicas.md` e permanecem `aberta`.
3. **Atenção crítica na Fase 5:** manter **SAQ-A estrito** (zero PAN/CVV no servidor), lock transacional `SELECT ... FOR UPDATE` para vagas de `cohorts`, validação `crypto.timingSafeEqual` no header `asaas-access-token` e tabela `payment_webhook_events` com constraint única para idempotência absoluta.

---

## 4. Como verificar

Pré-requisitos: `docker compose up -d`, `npm run db:migrate` e `npm run db:seed` para os itens 3–5 (ver [`README.md`](../../README.md#como-rodar-localmente)).

1. **Domínio, contratos e consentimento:** `npx vitest run tests/unit/content.test.ts tests/contract/content-contracts.test.ts tests/contract/i18n-parity.test.ts` → 3 arquivos / 9 testes verdes (fallback PT→IT, cookie de consentimento de 6 meses, `youtube-nocookie.com`, `access_gate` e rate limit do contato).
2. **Migração `0002`:** `grep -c 'CREATE TABLE' drizzle/0002_content_module.sql` → `6` tabelas (`blog_posts`, `blog_post_translations`, `free_resources`, `free_resource_translations`, `site_settings`, `contact_messages`).
3. **Integração PostgreSQL real:** `DATABASE_URL=$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-) npm run test:integration -- tests/integration/content.integration.test.ts` → 1 teste verde (blog bilíngue com fallback, `access_gate`, contato e consentimento).
4. **E2E + privacidade:** `npm run test:e2e -- tests/e2e/content-and-privacy.spec.ts` → 2 cenários verdes (0 cookies não essenciais e 0 requisições ao YouTube/rastreadores antes do aceite e após recusa; Blog com fallback, download público/bloqueado, Contato e Sitemap; `axe-core` sem violações críticas/sérias).
5. **Páginas e sitemap:** com `npm run dev`, abrir `/pt` e `/it` (Home, `/sobre`, `/blog`, `/blog/[slug]`, `/gratis`, `/contato`, `/privacidade`, `/cookies`, `/termos`) e `curl -s http://localhost:3000/sitemap.xml` → URLs nos dois idiomas com `hreflang`.

---

## 5. Pendências e Dívidas Técnicas

Revisão de 2026-12-27 ([`dividas-tecnicas.md`](../planning/dividas-tecnicas.md)):

- `DT-01` e `DT-02`: `aberta`, sem gatilho atingido; nenhuma dívida nova aberta na Fase 4.
- **Pendências:** nenhuma aberta nesta fase.
- **Próxima fase:** Fase 5 (`#6` — Catálogo Unificado, Checkout Asaas SAQ-A e Entitlements).
