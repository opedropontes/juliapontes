# Júlia Pontes — Plataforma Profissional, Blog Bilíngue & EAD

Website profissional, blog editorial bilíngue (**Português/Italiano**), área gratuita de materiais/aulas e plataforma própria de ensino à distância (**EAD**), checkout integrado (**Asaas**), agendamento de aulas particulares 1-a-1 (**Google Calendar + Zoom/Meet**), **Tutor de Idiomas com IA (RAG)** e painel administrativo completo para a professora **Júlia Pontes** (Bacharelado, Licenciatura e Mestrado em Letras — Português/Italiano pela USP; docente no Circolo Italiano San Paolo).

## Visão Rápida da Stack & Infraestrutura

- **Aplicação:** Next.js (estável LTS, App Router / Server Components) + TypeScript + Tailwind CSS + `next-intl` (`PT-BR` / `IT`)
- **Arquitetura:** Monólito Modular com Arquitetura Hexagonal pragmática (*Ports & Adapters*), validação Schema-First (**Zod**) e erros explícitos (*Result pattern*)
- **Banco de Dados & Vetorização:** PostgreSQL LTS + extensão `pgvector` + Drizzle ORM
- **Pagamentos:** Asaas (`BRL` — Pix, Cartão parcelado, Boleto e Assinatura recorrente, escopo SAQ-A)
- **IA (Tutor RAG):** Google Gemini API + `pgvector` (ancorado estritamente na base didática da Júlia)
- **Videoconferência & Agenda:** Google Calendar + Zoom e Google Meet
- **E-mail Transacional:** Resend (fila assíncrona com retentativa)
- **Hospedagem & Dia 2:** Oracle Cloud Always Free (4 vCPUs Ampere ARM64, 24 GB RAM, 200 GB HD) gerenciada via **Coolify**, com **Cloudflare** (DNS, CDN, WAF, Tunnel, Turnstile, R2 para arquivos privados e backups criptografados off-site), **UptimeRobot** (monitoramento externo) e **OpenTelemetry + Grafana/Loki/Prometheus**.

## Como rodar localmente

### Pré-requisitos

- **Node.js ≥ 24.7** (LTS 24 — `engines.node` em `package.json`)
- **npm** (instalação determinística via `npm ci` + `package-lock.json`)
- **Docker** com o plugin **Compose** (PostgreSQL 16 + `pgvector`)

### Subir o ambiente

```bash
cp .env.example .env.local   # configuração local (ignorada pelo Git)
npm ci                       # dependências determinísticas do package-lock.json
docker compose up -d         # PostgreSQL 16 + pgvector em 127.0.0.1:5432
npm run db:migrate           # aplica as migrações Drizzle (drizzle/)
npm run db:seed              # dados iniciais idempotentes
npm run dev                  # http://localhost:3000/pt
```

- `cp .env.example .env.local` — `next dev` (loader do Next.js) e `npm run worker`, `npm run db:migrate`, `npm run db:seed` e `scripts/serve-standalone.mjs` (via `process.loadEnvFile`) carregam `.env.local` e `.env`, sem sobrescrever variáveis já definidas no shell. O `docker compose` lê `.env`; como os `POSTGRES_*` do `.env.example` são iguais aos defaults do `docker-compose.yml`, o compose sobe sem criar `.env`. Para sobrescrever `POSTGRES_*` no compose, grave-os em `.env`.
- `docker compose up -d` — sobe `pgvector/pgvector:0.8.0-pg16` em `127.0.0.1:5432` com volume `pgdata`, healthcheck `pg_isready` e as extensões `vector` e `btree_gist` criadas por `docker/postgres/init.sql` na inicialização do volume. Status em `docker compose ps`.
- `npm run db:migrate` — `drizzle-kit migrate` aplica as migrações de `drizzle/` (lê `DATABASE_URL` de `.env.local`/`.env`).
- `npm run db:seed` — popula blog, área gratuita, catálogo, cursos EAD, base do Tutor IA e agenda 1-a-1 de forma idempotente.
- `npm run dev` — `next dev --turbopack`; rotas bilíngues em `/pt` (padrão) e `/it` (`localePrefix: "always"`). Healthcheck: `GET /api/health`. Métricas Prometheus: `GET /api/metrics` (Bearer `METRICS_TOKEN`) e, no worker, `GET http://127.0.0.1:9464/metrics` (`WORKER_METRICS_PORT`).
- `npm run worker` — worker de background (outbox, indexação RAG, reconciliação e retenção LGPD); rode em outro terminal.

### Variáveis de ambiente

`.env.example` descreve as variáveis consumidas pelo código: as 44 chaves configuráveis de `envSchema` (`src/application/env.ts`) — a 45ª, `NODE_ENV`, é definida automaticamente pelo Next.js — e os `POSTGRES_*` usados pelo `docker-compose.yml`. Segredos (chaves de API, tokens e `SESSION_SECRET`/`ENCRYPTION_KEY`) ficam vazios e comentados, com a indicação de quando são exigidos. Sem `SESSION_SECRET`/`ENCRYPTION_KEY`, com `APP_URL` em loopback HTTP, o app usa os fallbacks internos de desenvolvimento; em produção HTTPS o boot falha fechado (`resolveCryptoSecrets`).

### Build de produção local (standalone)

```bash
npm run build
node scripts/serve-standalone.mjs
```

`next.config.ts` usa `output: "standalone"`: o build gera `.next/standalone/server.js`, o mesmo artefato do target `runner` do `Dockerfile`. `scripts/serve-standalone.mjs` copia `public/` e `.next/static/` para `.next/standalone/`, carrega `.env.local`/`.env` e inicia o servidor com `PORT`/`HOSTNAME` (defaults `3000`/`0.0.0.0`). Com esse modo, `npm run start` (`next start`) não é suportado — o Next 16.5 emite o aviso `"next start" does not work with "output: standalone" configuration`; use o script.

### Observabilidade (stack de Dia 2)

A stack de observabilidade roda como **perfil `observability`** de `docker-compose.prod.yml` (Prometheus, Loki, Grafana, OpenTelemetry Collector, cAdvisor, node-exporter — memória somando ~2 GB), acessível **apenas** pela rede interna do projeto: nenhuma porta é publicada, a entrada é exclusivamente via **Cloudflare Access (Zero Trust)** ou VPN/Tailscale.

```bash
# valida a topologia incluindo a stack de observabilidade
docker compose -f docker-compose.prod.yml --profile observability config -q

# o Prometheus lê o token de scrape deste arquivo (NUNCA versionado — ver
# docker/observability/secrets/README.md); deve ser o mesmo valor de METRICS_TOKEN
printf '%s' "$METRICS_TOKEN" > docker/observability/secrets/metrics_token

docker compose -f docker-compose.prod.yml --profile observability up -d
```

- **Prometheus** (`docker/observability/prometheus.yml`): scrape de `app:3000/api/metrics` e `worker:9464/metrics` (ambos com Bearer `METRICS_TOKEN`, via `secrets/metrics_token`), além de `node-exporter`, `cadvisor` e `otel-collector`. Retenção de 15 dias.
- **Regras de alerta** (`docker/observability/rules/alerts.yml`): provisionadas como código (runbook Dia 2 §2) — disco > 80%, RAM do host > 80% por 10 min, 5xx > 1% por 5 min, `outbox_jobs` em `DEAD_LETTER`, falha do webhook Asaas e worker sem heartbeat. Validadas com `promtool check config`.
- **Grafana** (`docker/observability/grafana/provisioning/`): datasources (Prometheus/Loki) e o dashboard **“Júlia Pontes — Visão Geral”** (JSON) provisionados como código. Senha de admin por `GRAFANA_ADMIN_PASSWORD`.
- **Loki** (`docker/observability/loki-config.yml`): retenção de **30 dias** (compactor com `retention_enabled: true`). Recebe logs/tráceas do OTel Collector.
- **OpenTelemetry Collector** (`docker/observability/otel-collector.yml`): recebe OTLP (gRPC 4317 / HTTP 4318) e exporta para o Loki.

### Scripts

| Script | Comando | Função |
| :--- | :--- | :--- |
| `npm run dev` | `next dev --turbopack` | Servidor de desenvolvimento em `http://localhost:3000` |
| `npm run build` | `next build` | Build de produção (`output: "standalone"`) |
| `npm run start` | `next start` | Subir o build; com `output: "standalone"`, usar `node scripts/serve-standalone.mjs` |
| `npm run worker` | `tsx src/worker/index.ts` | Worker de background (dev; recarrega TypeScript direto) |
| `npm run build:worker` | `esbuild src/worker/index.ts … --outfile=dist/worker.js` | Bundle minificado do worker em `dist/worker.js` (alvo `worker` do `Dockerfile`, sem devDependencies/tsx em runtime) |
| `npm run lint` | `eslint .` | Lint |
| `npm run typecheck` | `tsc --noEmit` | Checagem de tipos |
| `npm test` | `vitest run` | Unitários + contrato (`tests/unit`, `tests/contract`) |
| `npm run test:coverage` | `vitest run --coverage` | Unitários + contrato com cobertura em `coverage/` |
| `npm run test:watch` | `vitest` | Vitest em modo watch |
| `npm run test:integration` | `vitest run --config vitest.integration.config.mts` | Integração contra PostgreSQL real (`tests/integration`) |
| `npm run test:e2e` | `playwright test` | E2E Chromium (`tests/e2e`) |
| `npm run db:generate` | `drizzle-kit generate` | Gera migração a partir de `src/infrastructure/db/schema.ts` |
| `npm run db:migrate` | `drizzle-kit migrate` | Aplica as migrações de `drizzle/` |
| `npm run db:seed` | `tsx src/infrastructure/db/seed-content.ts` | Seed idempotente |
| `npm run db:studio` | `drizzle-kit studio` | Drizzle Studio |
| `npm run docs:api` | `typedoc` | Gera em `docs/api-generated/` (ignorado pelo Git) a referência TypeDoc dos 7 entrypoints de `typedoc.json`; sai com código ≠ 0 se houver warning (símbolo sem TSDoc ou tipo referenciado fora dos entrypoints) |

### Testes

- **Unitários e de contrato:** `npm test` — não exigem banco nem rede.
- **Integração:** `npm run test:integration` exige o PostgreSQL do compose migrado e `DATABASE_URL` exportado no shell (o Vitest não lê `.env.local`). Bash: ``DATABASE_URL=$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-) npm run test:integration``; PowerShell: `$env:DATABASE_URL = (Get-Content .env.local | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1).Split('=',2)[1]; npm run test:integration`. Sem `DATABASE_URL`, as suítes usam `describe.skipIf` e são puladas; com `CI` definido, o reporter estrito (`tests/integration/strict-skipped-reporter.mjs`) falha se algum teste for pulado.
- **E2E:** `npm run test:e2e` exige banco migrado e populado (`npm run db:migrate`, `npm run db:seed`), `npm run build` e `npx playwright install chromium` (no Linux, `--with-deps`). O Playwright inicia `node scripts/serve-standalone.mjs` em `127.0.0.1:3100` (`E2E_PORT`/`E2E_BASE_URL`).

## Documentação Viva

Toda a arquitetura, decisões técnicas (ADRs), DER, contratos, Design System, plano de fases, dívidas técnicas e handoffs residem em [`docs/`](./docs/README.md). Os documentos internos de segurança (threat model STRIDE/LGPD) e de operação (runbook Dia 2) são mantidos fora do repositório público.

- [Índice da Documentação (`docs/README.md`)](./docs/README.md)
- [Roadmap de Fases](./docs/planning/roadmap-fases.md)
- [Registro de Dívidas Técnicas](./docs/planning/dividas-tecnicas.md)
- [Design System (Especificação)](./docs/design/design-system.md)
