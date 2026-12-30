# Documentação Viva — Plataforma Júlia Pontes

Este é o índice central da documentação do projeto **Júlia Pontes** (Tier 3 — Blueprint de Engenharia em 6 Pilares + Controles de Dia 2). Toda decisão arquitetural, alteração de contrato, fluxo crítico ou dívida técnica deve ser atualizada aqui **no mesmo PR/commit** da mudança.

## Estrutura de Pastas

| Pasta | Finalidade | Documentos Ativos |
| :--- | :--- | :--- |
| [`adr/`](./adr/) | Architecture Decision Records (contexto, decisão, alternativas e impactos) | [0001 — Stack e Monólito Hexagonal](./adr/0001-stack-monolito-modular-hexagonal.md) · [0002 — Pagamentos Asaas (SAQ-A)](./adr/0002-pagamentos-asaas-saq-a.md) · [0003 — Vídeos YouTube → Stream](./adr/0003-hospedagem-videos-youtube-para-stream.md) · [0004 — Tutor IA RAG (Gemini + pgvector)](./adr/0004-tutor-ia-rag-gemini-pgvector.md) · [0005 — Agenda 1-a-1 (Calendar + Zoom/Meet)](./adr/0005-agenda-1a1-google-calendar-zoom-meet.md) · [0006 — Bilíngue PT-BR / IT](./adr/0006-i18n-bilingue-pt-it.md) · [0007 — Infra OCI ARM64 + Coolify + Cloudflare + UptimeRobot](./adr/0007-infraestrutura-oci-arm64-coolify-cloudflare-uptimerobot.md) · [0008 — Banco de Mídia Royalty-Free & Ingestão R2](./adr/0008-banco-midia-royalty-free-e-ingestao-r2.md) · [0009 — Cofre de Integrações via UI](./adr/0009-cofre-integracoes-gerenciaveis-ui.md) · [0010 — Condições Comerciais Reutilizáveis, Campanhas, CEFR Multiselect e Soft Delete Global](./adr/0010-condicoes-comerciais-campanhas-niveis-e-soft-delete.md) |
| [`architecture/`](./architecture/) | Visão sistêmica, portas hexagonais, DER, contratos Zod e diagramas Mermaid | [Visão Geral e Hexagonal](./architecture/visao-geral.md) · [Modelo de Dados (DER)](./architecture/modelo-dados-der.md) · [Contratos Schema-First & Erros](./architecture/contratos-schema-first.md) · [Fluxos Críticos (Mermaid)](./architecture/fluxos-criticos.md) |
| [`processo/`](./processo/) | Constituição de engenharia (SDD + TDD) e normas de processo | [Constituição](./processo/constitution.md) |
| [`specs/`](./specs/) | Especificações SDD versionadas (cenários, FR-###, plano de testes) | [Template](./specs/_TEMPLATE.md) |
| [`design/`](./design/) | Design System editorial, tokens, a11y e arquivo FigCraft | [Especificação do Design System](./design/design-system.md) · [Tokens CSS/Tailwind (`tokens.css`)](./design/tokens.css) · [FigCraft (`juliapontes.figcraft`)](./design/juliapontes.figcraft) |
| [`security/`](./security/) | Triagem de achados de runtime (DAST/OWASP ZAP) e riscos aceitos | [Triagem do OWASP ZAP Baseline — achados MÉDIO/BAIXO (#75)](./security/dast-zap-triagem.md) |
| [`operations/`](./operations/) | Checklists operacionais públicos-seguros (lançamento / go-live) | [Checklist de Go-Live — Lançamento Público](./operations/go-live.md) |
| [`planning/`](./planning/) | Roadmap incremental interno e registro vivo de dívidas técnicas | [Roadmap de Fases](./planning/roadmap-fases.md) · [Dívidas Técnicas](./planning/dividas-tecnicas.md) |
| [`handoffs/`](./handoffs/) | Passagem formal de bastão obrigatória ao fim de cada fase | [Fase 00 — Desenho e Arquitetura](./handoffs/fase-00-desenho-arquitetura.md) · [Fase 01 — Design System & FigCraft](./handoffs/fase-01-design-system-figcraft.md) · [Fase 02 — Scaffold Técnico](./handoffs/fase-02-scaffold-tecnico.md) · [Fase 03 — Identidade, Auth, 2FA e LGPD](./handoffs/fase-03-identidade-auth-2fa-lgpd.md) · [Fase 04 — Site Público, Blog, Área Gratuita e Cookies](./handoffs/fase-04-site-publico-blog-gratis-cookies.md) · [Fase 05 — Catálogo, Checkout SAQ-A, Webhooks e Entitlements](./handoffs/fase-05-catalogo-checkout-asaas-entitlements.md) · [Fase 06 — Módulo LMS, PDF Marca d'Água e Certificados](./handoffs/fase-06-modulo-lms-ead-certificados.md) · [Fase 07 — Tutor IA RAG Multi-Provedor & Integrações](./handoffs/fase-07-tutor-ia-rag-multi-provedor-integracoes.md) · [Fase 08 — Agenda 1-a-1 & Notificações](./handoffs/fase-08-agenda-1a1-booking-notifications.md) · [Fase 09 — Estúdio Administrativo & Moderação](./handoffs/fase-09-estudio-administrativo-e-moderacao.md) |

> **Documentos internos:** o threat model STRIDE/LGPD e o runbook de operação Dia 2 existem apenas no acervo interno (fora deste repositório público). O checklist de lançamento público-seguro derivado deles está em [`operations/go-live.md`](./operations/go-live.md).

## Regras de Manutenção Documental

1. **Nunca misture documentos soltos na raiz de `docs/`** — apenas este `README.md` atua como índice.
2. **Docs-in-Same-Diff:** qualquer mudança de schema, endpoint, porta hexagonal ou fluxo crítico exige atualização sincronizada nos arquivos acima.
3. **Leitura obrigatória entre fases:** ao iniciar uma nova fase do [Roadmap](./planning/roadmap-fases.md), leia sempre os documentos da fase e o último arquivo em [`handoffs/`](./handoffs/).
4. **Docs gerados automaticamente** (ex.: TypeDoc / OpenAPI) ficam isolados em `docs/api-generated/` (ignorado no Git). O CI (`.github/workflows/ci.yml`) **não** roda `docs:api` nem publica artifact de API: a referência TypeDoc é gerada localmente por `npm run docs:api` — ver [Referência de API (TypeDoc)](#referência-de-api-typedoc).
5. **Handoff de fase:** todo arquivo de [`handoffs/`](./handoffs/) segue `fase-NN-<slug>.md` com as seções `1. O que foi feito`, `2. O que deu errado e como foi corrigido`, `3. Lições Aprendidas e Pontos de Atenção`, `4. Como verificar` (comandos e resultado esperado) e `5. Pendências e Dívidas Técnicas`. Quando a fase tem spec, o handoff ganha a linha **Spec:** no cabeçalho e a tabela **Matriz FR → teste** em `Como verificar`.

## Referência de API (TypeDoc)

`docs/api-generated/` é a saída HTML do TypeDoc `0.28.20` gerada por `npm run docs:api` (`typedoc`). A pasta é ignorada pelo Git (`.gitignore`), pelo ESLint (`eslint.config.mjs` → `docs/api-generated/**`) e pelo `tsconfig.json`; o CI não gera nem publica o HTML, então a referência só existe onde o comando é executado.

Entrypoints em `typedoc.json` — **7 arquivos, 28 exports** (eram 4 arquivos / 17 exports):

| Entrypoint | Exports | Conteúdo |
| :--- | :---: | :--- |
| `src/domain/shared/result.ts` | 6 | `ErrorCode`, `AppError`, `Result`, `ok`, `err`, `createAppError` |
| `src/domain/shared/json-ld.ts` | 1 | `serializeJsonLd` |
| `src/domain/shared/uuid.ts` | 2 | `generateUuidV7`, `isValidUuid` |
| `src/domain/ports/health-check.port.ts` | 4 | `DependencyStatus`, `HealthReport`, `HealthCheckPort`, `ClockPort` |
| `src/domain/media/media-embed.ts` | 8 | validadores/formatadores de YouTube, áudio incorporado e link externo |
| `src/application/env.ts` | 5 | `envSchema`, `AppEnv`, `parseEnv`, `resolveEffectiveAppUrl`, `resolveCryptoSecrets` |
| `src/application/health/check-health.ts` | 2 | `CheckHealthInput`, `CheckHealthUseCase` |

**Meta de cobertura:** 100% dos exports dos entrypoints documentados — `typedoc.json` liga `validation.notDocumented` com `treatWarningsAsErrors`, então `npm run docs:api` sai com código diferente de `0` se qualquer reflection de entrypoint ficar sem TSDoc (ou se uma referência de tipo não estiver entre os entrypoints). Exceção única: os 9 membros de enum gerados por `z.enum` dentro de `envSchema` (`NODE_ENV`, `LOG_LEVEL`, `BOOKING_DEFAULT_MEETING_PROVIDER`) não têm símbolo próprio para receber TSDoc e estão listados em `intentionallyNotDocumented`; a lista também é validada (entrada obsoleta gera warning e quebra o build).

Adicionar um módulo como entrypoint exige documentar 100% do que ele expõe e das referências de tipo que arrasta (o `notExported` também derruba o build). A cobertura ainda fora da referência está registrada em [`DT-05`](./planning/dividas-tecnicas.md).
