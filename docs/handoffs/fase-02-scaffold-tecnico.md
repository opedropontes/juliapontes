# Handoff — Fase 02: Scaffold Técnico, Docker ARM64, PostgreSQL+`pgvector`, i18n e CI/CD

- **Data:** 2026-12-26
- **Issue Relacionada:** [#3 — [Fase 2] Scaffold Técnico, Docker ARM64, PostgreSQL+pgvector, i18n PT/IT e CI/CD](https://github.com/opedropontes/juliapontes/issues/3)
- **Status:** Concluída e aprovada (commit na `main` e Issue `#3` fechada)

---

## 1. O que foi feito (Entregas e Validações)

1. **Stack Estável / LTS Sem Conflitos de `peerDependencies`:**
   - **Next.js `16.5.3`** (App Router, `output: "standalone"`, `poweredByHeader: false`, cabeçalhos HTTP de segurança em `next.config.ts`) + **React `19.3.1`** + **TypeScript `5.9.3`** (`strict`, `noUncheckedIndexedAccess`) + **Tailwind CSS `4.3.5`**;
   - **Drizzle ORM `0.45.4`** + **`pg` `8.23.1`** + **Zod `4.6.7`** + **`next-intl` `4.17.5`**;
   - **Testes & Docs:** **Vitest `4.1.12`**, **Playwright `1.66.1`** + **`@axe-core/playwright` `4.14.1`**, **ESLint `9.39.5`** (`eslint-config-next/core-web-vitals` + `typescript`) e **TypeDoc `0.28.20`** (gerando em `docs/api-generated/`, isolado do repositório via `.gitignore`).
2. **Arquitetura Hexagonal Pragmática & Contratos (`src/`):**
   - `src/domain/shared/result.ts`: `Result<T, AppError>`, `ok()`, `err()`, `createAppError()` e catálogo canônico `ErrorCode` com TSDoc completo;
   - `src/domain/ports/health-check.port.ts`: interfaces `HealthCheckPort` e `ClockPort`;
   - `src/application/env.ts`: validação Schema-First (Zod) de variáveis de ambiente;
   - `src/application/health/check-health.ts`: `CheckHealthUseCase` puro, 100% testado unitariamente sem rede/banco;
   - `src/infrastructure/db/`: cliente singleton PostgreSQL/Drizzle (`client.ts`), tabela `system_heartbeats` (`schema.ts`), migração inicial (`drizzle/0000_init_extensions_and_heartbeats.sql` habilitando `vector` e `btree_gist`) e `PgHealthCheckAdapter`;
   - `src/worker/index.ts`: processo worker dedicado com shutdown gracioso (`SIGINT`/`SIGTERM`) gravando heartbeat periódico;
   - `src/app/api/health/route.ts`: endpoint público `GET /api/health` (`200`/`503`, `Cache-Control: no-store`, zero vazamento de erro interno) pronto para **Coolify** e **UptimeRobot**.
3. **Bilíngue (`PT-BR` / `IT`) + Design System Real (Temas `Claro`, `Sépia`, `Escuro`):**
   - `src/i18n/` (`routing.ts`, `navigation.ts`, `request.ts`) + `src/proxy.ts` (`next-intl` em `/pt` e `/it`);
   - `messages/pt.json` e `messages/it.json` com paridade 100% garantida por teste de contrato e bloqueio automático contra jargões técnicos na UI;
   - `src/app/globals.css` alinhado a `docs/design/tokens.css` (Modern Web Guidance: `<meta name="color-scheme" content="light dark">`, `prefers-color-scheme`, `@media (prefers-reduced-motion: no-preference)` para skeleton shimmer, sem hack global `0.01ms`);
   - `src/app/[locale]/layout.tsx` e `page.tsx` carregando apenas **`Source Serif 4`** e **`IBM Plex Sans`** via `next/font/google` + `ReadingThemeControl` (`Claro | Sépia | Escuro | Sistema`).
4. **Infraestrutura OCI ARM64 + Coolify & CI/CD DevSecOps:**
   - `Dockerfile` multi-stage pinado em **`node:24.14.0-bookworm-slim`** (compatível `linux/arm64`), execução **non-root** (`USER nextjs` / `USER worker`), targets `runner` e `worker`, e `HEALTHCHECK` nativo em `/api/health`;
   - `docker-compose.yml` + `docker/postgres/init.sql` (`pgvector/pgvector:0.8.0-pg16`, limites `mem_limit: 2g` / `cpus: 1.5`, rotação de logs `max-size: 10m` / `max-file: 3`, porta `5432` restrita a `127.0.0.1`);
   - `.github/workflows/ci.yml`: pipeline bloqueante com `lint`, `typecheck`, `test`, `npm audit --audit-level=high`, `build`, **Gitleaks**, **Semgrep (SAST)**, **Trivy (SCA/Misconfig)** e build Docker **`linux/arm64`** via Buildx/QEMU;
   - `.github/dependabot.yml` para atualizações semanais de segurança.
5. **Pirâmide de Testes Base (`tests/`):**
   - Unitários (`result.test.ts`, `env.test.ts`, `check-health.test.ts`), Contrato (`i18n-parity.test.ts` — paridade PT/IT + bloqueio de jargões técnicos), Integração (`health-db.integration.test.ts` verificando extensões `vector` e `btree_gist` no PostgreSQL real) e Smoke E2E + `axe` (`smoke.spec.ts`).

---

## 2. O que deu errado e como foi corrigido

1. **Incompatibilidade de versões major recentes (`typescript@7` / `@types/react-dom@19.3.1`):** a verificação prévia de `peerDependencies` evitou instalar `typescript@7` (que conflitaria com `eslint-config-next@16.5.3` e `typedoc@0.28.20`) e ajustou `@types/react-dom` para `19.3.0` + `@types/pg` para `8.23.1`, zerando conflitos de `peerDependencies`.
2. **Configuração Flat do ESLint no Next.js 16:** `eslint-config-next@16.5.3` exporta nativamente módulos flat (`eslint-config-next/core-web-vitals` e `eslint-config-next/typescript`), eliminando a dependência antiga `@eslint/eslintrc`.
3. **Alertas transitivos de `npm audit` em devDependencies:** `npm audit --omit=dev` confirmou **0 vulnerabilidades em produção**. Há 6 alertas moderados exclusivamente em ferramentas de desenvolvimento (`esbuild` transitivo em `drizzle-kit` e `minimatch` transitivo em `typedoc`), que não entram na imagem de produção (`runner`) — registrados para acompanhamento no Dependabot.
4. **CSP e `<script>` inline no React 19 / Next.js 16 dev (`eval()` bloqueado e aviso de `<script>` no cliente):**
   - `next.config.ts` passou a incluir `'unsafe-eval'` em `script-src` e `ws: wss:` em `connect-src` **exclusivamente em `NODE_ENV === "development"`** (produção permanece 100% sem `'unsafe-eval'`, conforme guia oficial de CSP do Next.js 16);
   - Extraído `src/components/ui/ThemeInitScript.tsx` no padrão oficial do Next.js 16 (`type="text/javascript"` no SSR e `type="text/plain"` no cliente + `suppressHydrationWarning`), preservando zero FOUC com zero erros no console.
5. **Colisão de porta `3000` no Playwright (`EADDRINUSE`), `.env.example` desalinhado e WCAG 2.5.3 (`label-content-name-mismatch`):**
   - `playwright.config.ts` migrado para porta dedicada `3100` (`E2E_PORT`/`E2E_BASE_URL`) com readiness em `/pt`;
   - `.env.example` alinhado à senha `juliapontes_dev_only` do `docker-compose.yml` e sem `NODE_ENV` fixo;
   - Link de idioma em `src/app/[locale]/page.tsx` ajustado para incluir o texto visível no `aria-label` (WCAG 2.1 SC 2.5.3) e `<nav>` localizada; `tests/e2e/smoke.spec.ts` passou a exigir `0 console.error`, `0 pageerror` e `axe` limpo em `/pt` e `/it` — validado tanto em build de produção quanto em `next dev --turbopack`, além de `npm run test:integration` passando contra PostgreSQL 16 real.
6. **Env local no `npm run worker`, migração Drizzle com `_journal.json`, `404 /favicon.ico` e fontes variáveis:**
   - `src/worker/index.ts` e `drizzle.config.ts` passaram a carregar `.env.local` / `.env` via API nativa `process.loadEnvFile` do Node 22+ (zero dependência extra, preservando variáveis do Coolify/Docker/shell);
   - Migração `drizzle/0000_init_extensions_and_heartbeats.sql` regenerada via `drizzle-kit generate` com `drizzle/meta/_journal.json` e `0000_snapshot.json`, aplicando `vector`, `btree_gist` e `system_heartbeats` com `npm run db:migrate` e validada em `tests/integration/health-db.integration.test.ts`;
   - Adicionado `src/app/icon.svg` (monograma editorial `JP` nas cores da marca) eliminando `404 /favicon.ico`;
   - Removido o array redundante `weight` das fontes variáveis `Source_Serif_4` e `IBM_Plex_Sans` em `src/app/[locale]/layout.tsx`, reduzindo em 3x as declarações `@font-face` no CSS gerado.

---

## 3. Lições Aprendidas e Pontos de Atenção para a Fase 3 (`#4` — Identidade, Auth, 2FA e LGPD)

1. **Manter `middleware`/`proxy` restrito a idioma:** na Fase 3, toda validação de sessão (`HttpOnly`), RBAC (`ADMIN`/`EDITOR`/`STUDENT`) e exigência de 2FA (TOTP) para `ADMIN` deve viver dentro de `src/application/identity/` (nunca depender apenas de `src/proxy.ts`).
2. **Testar integração contra o container PostgreSQL local:** rodar `docker compose up -d` e `DATABASE_URL=... npm run test:integration` sempre que novas migrações Drizzle forem criadas na Fase 3.
3. **Dependência nativa `argon2` em `linux/arm64`:** ao adicionar hash de senha **Argon2id** na Fase 3, validar o build da imagem Docker `linux/arm64` para garantir pré-builds/compilação limpa do módulo nativo no Debian Bookworm slim.
4. **Dívidas Técnicas revisadas:** `DT-01` e `DT-02` permanecem `aberta`, sem novas dívidas abertas na Fase 2.

---

## 4. Como verificar

Pré-requisitos: `docker compose up -d` e `npm run db:migrate` para os itens 2 e 3; `npm run db:seed` e `npm run build` para o item 4 (ver [`README.md`](../../README.md#como-rodar-localmente)).

1. **Núcleo e contratos:** `npx vitest run tests/unit/result.test.ts tests/unit/env.test.ts tests/unit/check-health.test.ts tests/contract/i18n-parity.test.ts` → 4 arquivos / 12 testes verdes.
2. **Banco, extensões e heartbeat:** `DATABASE_URL=$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-) npm run test:integration -- tests/integration/health-db.integration.test.ts` → 2 testes verdes (extensões `vector` e `btree_gist`; gravação/leitura em `system_heartbeats`).
3. **Endpoint de saúde:** `npm run build && node scripts/serve-standalone.mjs`; em outro terminal, `curl -i http://127.0.0.1:3000/api/health` → `200`, `Cache-Control: no-store` e corpo `{"status":"ok","checks":{"database":"up","workerHeartbeat":"up"|"degraded"},"timestamp":"..."}`; sem banco → `503` com `status: "degraded"`.
4. **E2E base:** `npm run test:e2e -- tests/e2e/smoke.spec.ts` → 3 cenários verdes (`/pt` → `/it` com `axe-core`, CSP com nonce único e `GET /api/health` com `no-store`).
5. **CI:** `.github/workflows/ci.yml` define os jobs `quality-and-tests`, `integration-tests`, `e2e-tests`, `secrets-gitleaks`, `sast-semgrep`, `sca-and-docker-arm64` (build `linux/arm64` via Buildx/QEMU) e `gate` (agregador).

---

## 5. Pendências e Dívidas Técnicas

Revisão de 2026-12-27 ([`dividas-tecnicas.md`](../planning/dividas-tecnicas.md)):

- `DT-01` e `DT-02`: `aberta`, sem gatilho atingido; nenhuma dívida nova aberta na Fase 2.
- **Pendência registrada na fase (§2.3):** 6 alertas moderados de `npm audit` exclusivamente em devDependencies (`esbuild` transitivo do `drizzle-kit`; `minimatch` transitivo do `typedoc`), fora da imagem de produção (`npm audit --omit=dev` = 0), acompanhados pelo Dependabot (`.github/dependabot.yml`).
- **Infraestrutura:** required checks e deploy ficam para a Fase 10 (`#11`); o repositório é privado no plano Free e não tem branch protection (`DT-04`, `aberta`, registrada na Etapa 1).
- **Próxima fase:** Fase 3 (`#4` — Identidade, Auth, 2FA e LGPD).
