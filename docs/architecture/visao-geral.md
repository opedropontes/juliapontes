# Visão Geral da Arquitetura — Plataforma Júlia Pontes

## 1. Estilo Arquitetural

A plataforma adota um **Monólito Modular com Arquitetura Hexagonal Pragmática (*Ports & Adapters*)**, rodando em **Next.js LTS (App Router / Server Components) + TypeScript** sobre **PostgreSQL LTS (`pgvector`)** na VPS **OCI Always Free (Ampere ARM64, 4 vCPUs, 24 GB RAM, 200 GB HD)** gerenciada via **Coolify**.

### Princípios Invioláveis
1. **Regra de Dependência:** `src/domain` não importa nada de Next.js, Drizzle, HTTP ou SDKs externos. `src/application` depende apenas de `src/domain` e de interfaces (*Ports*). `src/infrastructure` implementa essas portas (*Adapters*).
2. **Defesa em Profundidade (AuthN/AuthZ na Aplicação):** o middleware do Next.js faz apenas roteamento de idioma (`next-intl`), cabeçalhos básicos e redirecionamento UX — **toda verificação real de sessão, RBAC e `Entitlement` ocorre obrigatoriamente dentro dos casos de uso em `src/application`**.
3. **Contratos Schema-First & Erros Explícitos:** toda entrada externa (HTTP, Server Action, webhook Asaas, upload, variável de ambiente) é validada com **Zod** antes de tocar o domínio; falhas de negócio retornam `Result<T, AppError>` tipado (zero `try/catch` silencioso).
4. **Imutabilidade & Tipagem Forte:** tipos `readonly`, uniões discriminadas (nunca misturar `""`, `null` e `undefined`) e zero `any` implícito.

---

## 2. Diagrama de Fronteiras de Rede e Confiança

```mermaid
flowchart TB
    subgraph Internet["Zona Pública (Não Confiável)"]
        Visitor["Visitante / Aluno / Júlia (Browser)"]
        Uptime["UptimeRobot (Monitor Externo)"]
        AsaasExt["Asaas API & Webhooks"]
        GoogleExt["Google OAuth / Calendar / Meet / Gemini"]
        ZoomExt["Zoom API (Server-to-Server)"]
        ResendExt["Resend API (E-mail)"]
        YouTubeExt["YouTube (Embed nocookie)"]
    end

    subgraph Edge["Borda Cloudflare"]
        WAF["Cloudflare DNS / CDN / WAF / Turnstile"]
        Access["Cloudflare Access (Zero Trust Admin/Ops)"]
        R2Assets["Cloudflare R2 (Assets & PDFs Privados)"]
        R2Backups["Cloudflare R2 (Backups Criptografados)"]
    end

    subgraph OCI["VPS OCI Always Free (ARM64 - 4 vCPU / 24GB RAM / Coolify)"]
        Tunnel["cloudflared (Cloudflare Tunnel)"]
        Traefik["Traefik Reverse Proxy (Coolify)"]
        App["Next.js LTS App (non-root ARM64)"]
        Worker["Background Worker (Fila, RAG, PDF, Reconciliação)"]
        PG["PostgreSQL LTS + pgvector (Rede Interna Privada)"]
        Obs["Observabilidade (OTel / Prometheus / Loki / Grafana)"]
    end

    Visitor -->|"HTTPS + Turnstile"| WAF
    Uptime -->|"HTTPS /pt e /api/health"| WAF
    AsaasExt -->|"HTTPS Webhook Assinado"| WAF
    WAF --> Tunnel
    Tunnel --> Traefik
    Traefik --> App

    Access -->|"Zero Trust SSH / Grafana"| Obs

    App --> PG
    Worker --> PG
    App -->|"URLs Assinadas / Streaming"| R2Assets
    Worker -->|"Upload / Leitura"| R2Assets
    Worker -->|"pg_dump + age/GPG diário"| R2Backups

    App --> AsaasExt
    Worker --> AsaasExt
    App --> GoogleExt
    Worker --> GoogleExt
    Worker --> ZoomExt
    Worker --> ResendExt
    Visitor -.->|"Player Embed"| YouTubeExt

    App -.->|"Traces/Logs/Métricas"| Obs
    Worker -.->|"Traces/Logs/Métricas"| Obs
```

---

## 3. Módulos do Monólito Modular

| Módulo | Responsabilidade Principal | Entidades-Chave |
| :--- | :--- | :--- |
| **`identity`** | Cadastro, login e-mail/senha (Argon2id), OAuth Google, sessões em DB, 2FA (TOTP) obrigatório para Admin, RBAC (`ADMIN`, `EDITOR`, `STUDENT`), LGPD (exportação/anonimização). | `users`, `sessions`, `oauth_accounts`, `totp_credentials`, `audit_logs` |
| **`content`** | Páginas institucionais, blog editorial bilíngue (`PT`/`IT`), área gratuita com gate configurável (`public` vs `free_account`), biblioteca de mídia com busca royalty-free (Unsplash/Pexels/Pixabay → R2), SEO/sitemap. | `blog_posts`, `blog_post_translations`, `free_resources`, `free_resource_translations`, `media_assets`, `site_settings` |
| **`catalog`** | Catálogo unificado para os 5 formatos (curso gravado, material digital, turma ao vivo, assinatura/clube, pacote/aula 1-a-1), preços em BRL, cupons e ofertas. **Regra de negócio:** Ensino de **Italiano** e Ensino de **Português** são serviços independentes (cada produto/curso atende a uma disciplina própria, sem misturar os dois idiomas no mesmo curso). | `products`, `product_translations`, `coupons`, `cohorts` |
| **`billing`** | Pedidos, assinaturas recorrentes, checkout Asaas (SAQ-A), webhooks idempotentes, reconciliação diária e concessão/revogação de acessos (`Entitlement`). | `orders`, `subscriptions`, `entitlements`, `payment_webhook_events` |
| **`lms`** | Estrutura de cursos (módulos, aulas, anexos R2), progresso, certificados PDF verificáveis, dúvidas/comentários, marca d'água dinâmica em PDF, quizzes e fila de correção de tarefas/redações/áudios. | `courses`, `modules`, `lessons`, `lesson_progress`, `certificates`, `lesson_comments`, `quizzes`, `quiz_attempts`, `assignments`, `assignment_submissions` |
| **`ai-tutor`** | Ingestão e chunking de documentos marcados pela Júlia, busca vetorial `pgvector` com filtro ACL SQL, cotas diárias, grounding estrito e histórico de conversas por aluno. | `rag_documents`, `rag_chunks`, `ai_conversations`, `ai_messages`, `ai_usage_quotas` |
| **`booking`** | Grade semanal da Júlia, sincronização FreeBusy com Google Calendar, trava temporal atômica contra *double-booking*, ledger de créditos 1-a-1, salas Zoom/Meet e política de reagendamento. | `availability_rules`, `availability_blocks`, `lesson_credit_ledger`, `private_lesson_bookings` |
| **`notifications`** | Fila transacional (`outbox_jobs`) com retry exponencial e DLQ para e-mails (Resend), lembretes de aula 1-a-1 (24h/1h), criação assíncrona de links Zoom/Meet e avisos internos. | `outbox_jobs`, `email_logs` |

---

## 4. Catálogo de Portas Hexagonais (`src/domain/ports/`)

| Porta | Adaptador v1 (`src/infrastructure/`) | Evolução Futura Plugável |
| :--- | :--- | :--- |
| `PaymentGatewayPort` | `AsaasPaymentAdapter` (BRL, Pix, Cartão, Boleto, Assinatura) | `StripePaymentAdapter` (EUR/USD) |
| `VideoProviderPort` | `YouTubeVideoAdapter` (público + não-listado, `DT-01`) | `BunnyStreamAdapter` / `CloudflareStreamAdapter` |
| `ObjectStoragePort` | `CloudflareR2StorageAdapter` (S3-compatível, URLs assinadas) | Qualquer storage S3-compatível |
| `AiTutorPort` | `GeminiAiTutorAdapter` (Gemini Flash + Embeddings) | `OpenAiTutorAdapter` |
| `CalendarSyncPort` | `GoogleCalendarAdapter` (FreeBusy + Eventos) | Outlook / CalDAV |
| `VideoMeetingPort` | `ZoomMeetingAdapter` + `GoogleMeetAdapter` (selecionável) | Jitsi / Teams |
| `EmailProviderPort` | `ResendEmailAdapter` (templates bilíngues PT/IT) | `AmazonSesAdapter` / `BrevoAdapter` |
| `PdfProcessorPort` | `PdfLibAdapter` (certificados verificáveis + marca d'água com limite de tamanho) | Worker dedicado |
| `BotProtectionPort` | `CloudflareTurnstileAdapter` | HCaptcha / Mock em testes |
| `StockMediaProviderPort` | `UnsplashAdapter` + `PexelsAdapter` + `PixabayAdapter` (busca unificada + ingestão para R2) | Wikimedia Commons / Europeana |
| `ClockPort` | `SystemClockAdapter` (relógio UTC do processo) | Relógio fixo em testes |
| `AssessmentsRepositoryPort` | `PgAssessmentsRepository` (Drizzle/PostgreSQL) | Outro storage relacional/NoSQL |
| `TaxonomyRepositoryPort` | `PgTaxonomyRepository` (Drizzle/PostgreSQL) | Outro storage relacional/NoSQL |
| `LoggerPort` | `JsonLogger` (JSON estruturado, 1 linha/evento, redação de segredos — `src/infrastructure/logging/logger.ts`) | Agregador externo (Loki/OTel) |

> **Composition root:** os containers (`create*Container`) vivem em `src/infrastructure/bootstrap/*.container.ts`; `src/application` só depende de portas (`src/domain/ports/`), nunca de adaptadores concretos de `src/infrastructure`.

---

## 5. Estrutura de Diretórios Planejada (Fase 2 em diante)

```text
src/
├── app/                         # Next.js App Router (entrega HTTP/UI)
│   ├── [locale]/                # Rotas bilíngues (/pt/... e /it/...)
│   │   ├── (public)/            # Home, Sobre, Blog, Área Gratuita, Catálogo, Aulas 1-a-1, Contato, Legal
│   │   ├── (auth)/              # Login, Cadastro, Verificação, Recuperação, 2FA Admin
│   │   ├── checkout/            # Fluxo de checkout seguro (Asaas SAQ-A)
│   │   ├── aluno/               # Área do Aluno (EAD, Turmas, Agenda 1-a-1, Tutor IA, Certificados)
│   │   └── admin/               # Painel Admin (Dashboard, Editorial Tiptap, Cursos, RAG, Correções, Finanças)
│   └── api/                     # Endpoints REST (health, webhooks/asaas, downloads assinados, OAuth, cron interno)
├── domain/                      # Núcleo puro (Zero deps de framework/DB)
│   ├── shared/                  # Result<T, AppError>, ErrorCodes, Clock, IDs
│   ├── identity/
│   ├── content/
│   ├── catalog/
│   ├── billing/
│   ├── lms/
│   ├── ai-tutor/
│   ├── booking/
│   └── ports/                   # Interfaces hexagonais
├── application/                 # Casos de uso + Políticas RBAC/Entitlement + Schemas Zod
├── infrastructure/              # Adaptadores (Drizzle/PG, Asaas, R2, Gemini, Calendar, Zoom, Resend, Argon2id) + bootstrap/ (composition root: *.container.ts)
├── components/                  # Design System reutilizável (mapeado ao FigCraft)
│   ├── ui/                      # Primitivos acessíveis (Button, Input, Dialog, Table, Tabs, Toast)
│   ├── editorial/               # Blocos públicos (Hero, CourseCard, BlogCard, LocaleSwitcher)
│   ├── lms/                     # Player, Quiz, AssignmentUploader, AiTutorDrawer
│   └── admin/                   # TiptapEditor, RagUploader, DataTable, GradingQueue
├── i18n/                        # Configuração next-intl + helpers de rota/hreflang
└── worker/                      # Processo worker (outbox_jobs, embeddings pgvector, reconciliação Asaas, lembretes)
messages/
├── pt.json                      # Mensagens de UI PT-BR
└── it.json                      # Mensagens de UI IT
```
