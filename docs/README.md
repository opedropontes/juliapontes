# Documentação Viva — Plataforma Júlia Pontes

Este é o índice central da documentação do projeto **Júlia Pontes** (Tier 3 — Blueprint de Engenharia em 6 Pilares + Controles de Dia 2). Toda decisão arquitetural, alteração de contrato, fluxo crítico ou dívida técnica deve ser atualizada aqui **no mesmo PR/commit** da mudança.

## Estrutura de Pastas

| Pasta | Finalidade | Documentos Ativos |
| :--- | :--- | :--- |
| [`adr/`](./adr/) | Architecture Decision Records (contexto, decisão, alternativas e impactos) | [0001 — Stack e Monólito Hexagonal](./adr/0001-stack-monolito-modular-hexagonal.md) · [0002 — Pagamentos Asaas (SAQ-A)](./adr/0002-pagamentos-asaas-saq-a.md) · [0003 — Vídeos YouTube → Stream](./adr/0003-hospedagem-videos-youtube-para-stream.md) · [0004 — Tutor IA RAG (Gemini + pgvector)](./adr/0004-tutor-ia-rag-gemini-pgvector.md) · [0005 — Agenda 1-a-1 (Calendar + Zoom/Meet)](./adr/0005-agenda-1a1-google-calendar-zoom-meet.md) · [0006 — Bilíngue PT-BR / IT](./adr/0006-i18n-bilingue-pt-it.md) · [0007 — Infra OCI ARM64 + Coolify + Cloudflare + UptimeRobot](./adr/0007-infraestrutura-oci-arm64-coolify-cloudflare-uptimerobot.md) · [0008 — Banco de Mídia Royalty-Free & Ingestão R2](./adr/0008-banco-midia-royalty-free-e-ingestao-r2.md) · [0009 — Cofre de Integrações via UI](./adr/0009-cofre-integracoes-gerenciaveis-ui.md) |
| [`architecture/`](./architecture/) | Visão sistêmica, portas hexagonais, DER, contratos Zod e diagramas Mermaid | [Visão Geral e Hexagonal](./architecture/visao-geral.md) · [Modelo de Dados (DER)](./architecture/modelo-dados-der.md) · [Contratos Schema-First & Erros](./architecture/contratos-schema-first.md) · [Fluxos Críticos (Mermaid)](./architecture/fluxos-criticos.md) |
| [`security/`](./security/) | Modelagem de ameaças, controles LGPD e requisitos verificáveis | [Threat Model STRIDE & LGPD](./security/threat-model-stride.md) |
| [`design/`](./design/) | Design System editorial, tokens, a11y e arquivo FigCraft | [Especificação do Design System](./design/design-system.md) · [Tokens CSS/Tailwind (`tokens.css`)](./design/tokens.css) · [FigCraft (`juliapontes.figcraft`)](./design/juliapontes.figcraft) |
| [`planning/`](./planning/) | Roadmap incremental interno e registro vivo de dívidas técnicas | [Roadmap de Fases](./planning/roadmap-fases.md) · [Dívidas Técnicas](./planning/dividas-tecnicas.md) |
| [`operations/`](./operations/) | Operação Dia 2, Coolify, backups R2, rollback, alertas e hardening | [Runbook de Operação Dia 2](./operations/dia-2-runbook.md) |
| [`handoffs/`](./handoffs/) | Passagem formal de bastão obrigatória ao fim de cada fase | [Fase 00 — Desenho e Arquitetura](./handoffs/fase-00-desenho-arquitetura.md) · [Fase 01 — Design System & FigCraft](./handoffs/fase-01-design-system-figcraft.md) · [Fase 02 — Scaffold Técnico](./handoffs/fase-02-scaffold-tecnico.md) · [Fase 03 — Identidade, Auth, 2FA e LGPD](./handoffs/fase-03-identidade-auth-2fa-lgpd.md) · [Fase 04 — Site Público, Blog, Área Gratuita e Cookies](./handoffs/fase-04-site-publico-blog-gratis-cookies.md) · [Fase 05 — Catálogo, Checkout SAQ-A, Webhooks e Entitlements](./handoffs/fase-05-catalogo-checkout-asaas-entitlements.md) · [Fase 06 — Módulo LMS, PDF Marca d'Água e Certificados](./handoffs/fase-06-modulo-lms-ead-certificados.md) · [Fase 07 — Tutor IA RAG Multi-Provedor & Integrações](./handoffs/fase-07-tutor-ia-rag-multi-provedor-integracoes.md) · [Fase 08 — Agenda 1-a-1 & Notificações](./handoffs/fase-08-agenda-1a1-booking-notifications.md) |

## Regras de Manutenção Documental

1. **Nunca misture documentos soltos na raiz de `docs/`** — apenas este `README.md` atua como índice.
2. **Docs-in-Same-Diff:** qualquer mudança de schema, endpoint, porta hexagonal ou fluxo crítico exige atualização sincronizada nos arquivos acima.
3. **Leitura obrigatória entre fases:** ao iniciar uma nova fase do [Roadmap](./planning/roadmap-fases.md), leia sempre os documentos da fase e o último arquivo em [`handoffs/`](./handoffs/).
4. **Docs gerados automaticamente** (ex.: TypeDoc / OpenAPI) devem ficar isolados em `docs/api-generated/` (ignorado no Git ou gerado em CI).
