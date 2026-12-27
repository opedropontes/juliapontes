# Contratos Schema-First (Zod) e Padronização de Erros

Todos os contratos de entrada e saída entre frontend, APIs HTTP, Server Actions, webhooks e workers são definidos como **esquemas Zod** em `src/application/contracts/` **antes** da implementação de cada módulo (Pilar 1 e Pilar 2).

---

## 1. Padrão `Result<T, AppError>` e Códigos de Erro Canônicos

Nenhuma falha de negócio ou validação é silenciada em `try/catch` vazio. Casos de uso retornam:

```ts
export type Result<T, E extends AppError = AppError> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: E };

export interface AppError {
  readonly code: ErrorCode;
  readonly httpStatus: number;
  readonly messageKey: string; // Chave i18n em messages/pt.json e messages/it.json
  readonly details?: Readonly<Record<string, unknown>>; // Nunca incluir stack trace ou PII
}
```

### Catálogo Canônico de `ErrorCode`

| `ErrorCode` | HTTP | Quando Usar |
| :--- | :---: | :--- |
| `VALIDATION_ERROR` | `400` | Falha na validação Zod na fronteira (inclui mapa de campos sanitizado). |
| `UNAUTHORIZED` | `401` | Sessão ausente, expirada ou revogada. |
| `TWO_FACTOR_REQUIRED` | `403` | Usuário `ADMIN` autenticado por senha/OAuth sem verificação TOTP ativa na sessão. |
| `FORBIDDEN` | `403` | Papel RBAC insuficiente ou ausência de `Entitlement` ativo para o recurso/curso. |
| `BOT_CHECK_FAILED` | `403` | Token Cloudflare Turnstile inválido ou expirado. |
| `NOT_FOUND` | `404` | Recurso inexistente (ou sem permissão de descoberta — evitar enumeração). |
| `CONFLICT_SLOT_UNAVAILABLE` | `409` | Horário 1-a-1 já reservado ou ocupado no Google Calendar. |
| `CONFLICT_COHORT_FULL` | `409` | Turma ao vivo atingiu `max_seats`. |
| `INSUFFICIENT_CREDITS` | `422` | Aluno sem saldo suficiente no `lesson_credit_ledger`. |
| `RESCHEDULE_WINDOW_CLOSED` | `422` | Tentativa de reagendar/cancelar abaixo do prazo mínimo configurado (ex.: < 24h). |
| `COUPON_INVALID` | `422` | Cupom expirado, esgotado ou não aplicável ao produto. |
| `AI_QUOTA_EXCEEDED` | `429` | Aluno atingiu a cota diária do Tutor IA ou teto global atingido. |
| `RATE_LIMITED` | `429` | Limite de requisições atingido no endpoint. |
| `PAYLOAD_TOO_LARGE` | `413` | Corpo da requisição acima do teto permitido (JSON 1 MB; uploads conforme o limite do domínio), recusado antes do parse. |
| `EXTERNAL_PROVIDER_ERROR` | `502` | Falha transitória em Asaas, Gemini, Google Calendar, Zoom ou Resend. |
| `INTERNAL_ERROR` | `500` | Erro inesperado (logado com `correlationId` estruturado; cliente recebe apenas código genérico). |

### Envelope de Erro nas Rotas (`withRouteHandler`) e `correlationId`

- Todo Route Handler em `src/app/api/**/route.ts` é exportado via `withRouteHandler` (`src/infrastructure/http/route-handler.ts`): exceções inesperadas (ex.: queda do banco, `throw` em container/serviço) são capturadas e viram `500 INTERNAL_ERROR` no envelope canônico `{ "error": { "code": "INTERNAL_ERROR", "messageKey": "errors.generic", "details": { "correlationId": "..." } } }`, com `Cache-Control: no-store` e header de resposta `x-correlation-id`.
- O log é estruturado em `console.error` (JSON com `event: "route_handler_unhandled_error"`, `correlationId`, `method`, `path` sem query string, `errorName`, `errorMessage` e `errorStack` limitado). O cliente nunca recebe mensagem/stack interno nem PII; a query string não é logada (pode carregar tokens). Um `x-correlation-id` recebido só é reaproveitado quando é token seguro (`[A-Za-z0-9._:-]{1,128}`); caso contrário, gera-se UUID v4.
- Filtros de query string são sempre validados por Zod na fronteira (`listQuestionsQuerySchema` para `GET /api/admin/questions`, `integrationHubQuerySchema` para `?modulo=` em `/admin/integracoes`, `adminPagedListQuerySchema`/`adminOrdersListQuerySchema` nas listagens paginadas) — nunca há cast de string de query para enum/union (`as CefrLevel` etc.); valor inválido responde `400 VALIDATION_ERROR`.
- ESLint é type-aware (`parserOptions.projectService` em `eslint.config.mjs`) com `@typescript-eslint/no-floating-promises` e `@typescript-eslint/no-misused-promises` como `error`.

### Rate Limit dos Endpoints Públicos (`src/application/security/public-rate-limits.ts`)

Todo endpoint público listado na issue #40 consome `RateLimiterPort` (tabela `auth_rate_limits`, chave HMAC-SHA256 `<namespace>:user:<id>` ou `<namespace>:ip:<ip>`) antes de executar o caso de uso; o bloqueio vira `429 RATE_LIMITED` com header `Retry-After` (a partir de `details.retryAfterSeconds`). Regras vigentes em `PUBLIC_RATE_LIMITS`:

| Endpoint | Chave | Limite |
| :--- | :--- | :--- |
| `POST /api/checkout/preview` | usuário autenticado → IP | 30 / 10 min (lockout 5 min) |
| `POST /api/assessments/[assessmentId]/start` | usuário → IP | 20 / dia (janela de 24h) |
| `POST /api/assessments/[assessmentId]/submit` | usuário → IP | 20 / dia (janela de 24h) |
| `GET /api/certificates/verify/[verificationCode]` | IP | 30 / min (lockout 5 min) |
| `GET /api/free-resources/[id]/download` | usuário → IP | 30 / 15 min |
| `GET /api/media/[assetId]` | IP | 240 / min (lockout 1 min) |
| `POST /api/privacy/consent` | usuário → IP | 20 / 15 min |

- **Mídia pública (`GET /api/media/[assetId]`):** só entrega asset ativo (`deleted_at IS NULL`) **e** referenciado por conteúdo publicado (capa/corpo de blog publicado, recurso gratuito/material de apoio publicado, capa de produto publicado ou mídia de questão de avaliação publicada — incluindo o pool de `RANDOM_PER_ATTEMPT`). Asset soft-deleted ou referenciado apenas por rascunho responde `404 NOT_FOUND`; a resposta usa `Cache-Control: private, max-age=300` (nunca `immutable`). Um gestor autenticado com `content:manage_media` (cookie de sessão) pode visualizar asset ativo ainda não publicado para o preview do Estúdio Administrativo — soft-deleted continua `404` para todos.

---

## 2. Contratos das Fronteiras Críticas

### 2.1 Healthcheck Profundo (Coolify & UptimeRobot)
- **Rota:** `GET /api/health`
- **Acesso:** Público, sem dados sensíveis, com cache desabilitado (`Cache-Control: no-store`).
- **Resposta `200 OK` (saudável) ou `503 Service Unavailable` (degradado):**
```json
{
  "status": "ok",
  "checks": {
    "database": "up",
    "workerHeartbeat": "up"
  },
  "timestamp": "2026-12-25T23:40:00.000Z"
}
```

### 2.2 Autenticação, Verificação e 2FA Admin (`identity`)
- `POST /api/auth/register`: `{ name, email, password (min 12 chars), preferredLocale: 'pt' | 'it', acceptedTerms: true, birthDate: 'YYYY-MM-DD', guardianConsent?: true, guardianName?: string, guardianEmail?: string, marketingOptIn: boolean, turnstileToken }`
  - **Gate de idade e consentimento de responsável (LGPD art. 14 / GDPR art. 8, juliapontes#41):** `birthDate` é obrigatória e validada como data de calendário real; `assessRegistrationAge` (`src/domain/identity/age-policy.ts`) é a autoridade no caso de uso (relógio injetado): **menos de 13 anos** → `400 VALIDATION_ERROR` `auth.errors.minimumAgeRequired` (cadastro bloqueado); **13–17 anos** → exige o bloco completo `guardianConsent: true` + `guardianName` + `guardianEmail`, senão `400 VALIDATION_ERROR` `auth.errors.guardianConsentRequired`; qualquer bloco de responsável parcial é rejeitado pelo Zod `.strict().superRefine`. O cadastro de menor persiste `users.birth_date`, `guardian_name`, `guardian_email` e `guardian_consent_at` (apagados na anonimização LGPD) e grava `audit_logs` `USER_REGISTERED` com `metadataSafe.minor/guardianConsent` (booleanos, sem PII). Contas OAuth não coletam data de nascimento (`birth_date` fica `null`).
- `POST /api/auth/login`: `{ email, password, turnstileToken }` → define cookie `HttpOnly; Secure; SameSite=Lax; Path=/`
- `POST /api/auth/2fa/verify`: `{ code: /^\d{6}$/ | backupCode }` → marca `two_factor_verified_at` na sessão atual
- `POST /api/account/lgpd/export`: gera JSON com dados pessoais do titular autenticado
- `POST /api/account/lgpd/delete`: exige reautenticação + executa anonimização PII preservando registros fiscais obrigatórios
- **Retenção e expurgo (`identity`, worker):** `RetentionService.purgeExpiredData()` roda no `src/worker/index.ts` (`runRetentionPurge`) no startup e a cada `WORKER_RETENTION_INTERVAL_MS` (default 1h), removendo sessões expiradas/revogadas, tokens descartáveis e `auth_rate_limits` após **30 dias** e `audit_logs` após **180 dias** (6 meses) — `RETENTION_POLICY` em `src/domain/identity/retention-policy.ts` e detalhamento no `docs/operations/dia-2-runbook.md` §7.
- **Gestão de Consentimento de Cookies (ANPD / GDPR):**
  - Cookie técnico `jp_consent` (`SameSite=Lax; Secure; Max-Age=15552000` — 180 dias / 6 meses) validado via Zod:
    `{ policyVersion: string, decidedAtUtc: ISO, categories: { necessary: true, externalMedia: boolean, analytics: boolean, marketing: boolean } }`
  - `POST /api/privacy/consent`: valida o schema acima, grava o cookie técnico e, quando houver sessão autenticada (ou consentimento registrado), persiste entrada imutável em `consent_records` para trilha de auditoria.

### 2.3 Checkout Seguro Asaas & Webhook Idempotente (`billing`)
- **`POST /api/checkout/session` (autenticado):**
  - Entrada: `{ productId: uuid, cohortId?: uuid, couponCode?: string, paymentMethod: 'PIX' | 'CREDIT_CARD' | 'BOLETO', installments?: number (1..12), billingCustomer: { cpfCnpj, postalCode?, phone }, idempotencyKey: uuid }`
  - Regra de segurança: **nenhum campo de número/CVV de cartão existe neste contrato**. O backend calcula o preço exclusivamente a partir do banco (nunca confia em preço vindo do cliente!), cria cobrança/assinatura no Asaas via `PaymentGatewayPort` e devolve `{ orderId, checkoutUrl | pixQrCodePayload, status }`.
- **`POST /api/webhooks/asaas` (público assinado):**
  - Header obrigatório: `asaas-access-token` validado em tempo constante (`crypto.timingSafeEqual`) contra `ASAAS_WEBHOOK_TOKEN`.
  - Validação estrita do payload Zod → inserção idempotente em `payment_webhook_events(provider, provider_event_id)` → transição atômica de `orders`/`subscriptions`/`entitlements` + enfileiramento de e-mail em `outbox_jobs`.

### 2.4 Downloads Protegidos & Marca d'Água (`lms` / `content`)
- **`GET /api/files/download/[attachmentId]`**:
  - Verifica se o item é recurso gratuito (`PUBLIC` → permite direto; `FREE_ACCOUNT` → exige sessão) ou anexo pago (exige `Entitlement` `ACTIVE` para o curso/material).
  - Se `apply_watermark === true` e `mime_type === 'application/pdf'` e `file_size_bytes <= 25 MB`: aplica rodapé com nome + e-mail + ID do download em memória controlada via `PdfProcessorPort` e transmite com `Content-Disposition: attachment; filename="..."` e `Cache-Control: private, no-store`.
  - Caso contrário: gera URL assinada de curta duração (60s) no Cloudflare R2.

### 2.5 Verificação Pública de Certificado (`lms`)
- **`GET /api/certificates/verify/[verificationCode]`** (e página `/[locale]/certificados/[code]`):
  - Retorna apenas dados públicos de autenticidade: `{ valid: true, studentName, courseTitle, workloadHours, issuedAt, issuer: "Júlia Pontes" }` (sem e-mail, sem CPF).

### 2.6 Agenda 1-a-1 & Notificações (`booking` / `notifications`)
- **`GET /api/booking/slots?from=ISO&to=ISO&timezone=IANA` (autenticado):** calcula grade semanal da Júlia menos bloqueios manuais, menos reservas `HOLD`/`CONFIRMED` (com buffer), menos eventos ocupados do Google Calendar FreeBusy, devolvendo horários em UTC + representação formatada no fuso solicitado (janela máxima de 31 dias).
- **`GET /api/booking/my-bookings` (autenticado):** retorna saldo de créditos (`lesson_credit_ledger`), reservas do aluno (anti-IDOR), política de reagendamento e disponibilidade de provedor.
- **`POST /api/booking/reserve` (autenticado com crédito disponível):**
  - Entrada (`.strict()`): `{ startAtUtc: ISO, durationMinutes: number (30..120), discipline: 'ITALIAN' | 'PORTUGUESE', studentTimezone: IANA, notes?: string (max 500), idempotencyKey: uuid, locale: 'pt' | 'it' }`
  - Revalida Google Calendar FreeBusy + `pg_advisory_xact_lock` no ledger + debita 1 crédito + insere `private_lesson_bookings` (protegido pela constraint física `EXCLUDE USING gist`, `23P01` → `409 CONFLICT_SLOT_UNAVAILABLE`) na mesma transação + enfileira `CREATE_MEETING_LINK`, `SEND_EMAIL` e lembretes `SEND_LESSON_REMINDER` (`-24h` e `-1h`) em `outbox_jobs`.
- **`POST /api/booking/[bookingId]/reschedule`** (`.strict()`: `{ newStartAtUtc: ISO, studentTimezone: IANA, locale }`): valida propriedade (anti-IDOR) + política `reschedule_min_hours` (padrão 24h → `422 RESCHEDULE_WINDOW_CLOSED`) + FreeBusy + troca atômica sem cobrar crédito extra.
- **`POST /api/booking/[bookingId]/cancel`** (`.strict()`: `{ reason?: string (max 300), locale }`): valida propriedade + janela `24h`, estorna `+1` crédito (`BOOKING_CANCEL_REFUND`), cancela lembretes pendentes e enfileira `CANCEL_MEETING_EVENT` + `SEND_EMAIL`.
- **Gestão Administrativa da Agenda (`ADMIN` + 2FA obrigatório via `booking:manage_schedule` + `audit_logs`):**
  - `GET /api/admin/booking/schedule`: regras semanais, bloqueios manuais, política, reservas recentes e resumo da fila `outbox_jobs`;
  - `POST /api/admin/booking/rules` e `DELETE /api/admin/booking/rules/[ruleId]`;
  - `POST /api/admin/booking/blocks` e `DELETE /api/admin/booking/blocks/[blockId]`;
  - `PUT /api/admin/booking/policy`: provedor padrão (`ZOOM` / `GOOGLE_MEET`), antecedência mínima, janela de reagendamento e link reserva opcional.

### 2.7 Tutor com IA RAG & Integrações Administrativas (`ai-tutor`)
- **`GET /api/ai-tutor/conversations` (autenticado):** retorna elegibilidade do aluno (`eligible`, cursos/produtos elegíveis com `includes_ai_tutor = true`, saldo restante da cota diária e conversas recentes do próprio usuário).
- **`GET /api/ai-tutor/conversations/[conversationId]` (autenticado, escopado por `user_id`):** retorna histórico completo da conversa com citações.
- **`POST /api/ai-tutor/chat` (autenticado + `Entitlement` com `includes_ai_tutor = true`):**
  - Entrada (`.strict()`): `{ conversationId?: uuid, productId?: uuid, message: string (1..1500 chars), locale: 'pt' | 'it' }`
  - Fluxo obrigatório: valida `Entitlement` → detecta e neutraliza *prompt injection* → reserva/incrementa cota diária individual + global atomicamente → gera embedding L2-normalizado (768d) → busca Top-K em `rag_chunks` filtrado no SQL por `entitlements` e `discipline` do usuário → chama `AiTutorPort` com system prompt estrito + citações obrigatórias → sanitiza saída → persiste resposta e fontes (`citations_json`) → retorna `{ conversationId, answer, grounded, citations: [{ documentId, documentTitle, sectionLabel, productId }], remainingQuotaToday, dailyLimit }`.
- **Menu Integrações Multi-Provedor (`ADMIN` + 2FA obrigatório + `audit_logs`, ADR-0009):**
  - `GET /api/admin/integrations/ai`: retorna configuração ativa do Tutor (`enabled`, `chatProvider`, `chatModel`, `embeddingProvider`, `embeddingModel`, cotas diárias) + status sanitizado de cada provedor (`GEMINI`, `OPENAI`, `OPENROUTER`, `ANTHROPIC`, `OPENAI_COMPATIBLE` — `configured`, `source`, `keyHint`, `baseUrl`, resultado do último teste; **nunca** a chave bruta);
  - `PUT /api/admin/integrations/ai/settings`: atualiza provedor/modelo ativo de chat, provedor/modelo de busca (marcando automaticamente documentos divergentes como `PENDING` se a `embedding_signature` mudar), flag `enabled` e cotas diárias;
  - `PUT /api/admin/integrations/ai/providers/[provider]`: cifra e salva a chave de API do provedor (AES-256-GCM) e `baseUrl` opcional (validada anti-SSRF para `OPENAI_COMPATIBLE`), gravando `audit_logs`;
  - `DELETE /api/admin/integrations/ai/providers/[provider]`: remove a chave armazenada no cofre do provedor;
  - `POST /api/admin/integrations/ai/providers/[provider]/test`: valida credenciais diretamente via header seguro (`x-goog-api-key` / `Authorization: Bearer` / `x-api-key`) e grava status sanitizado;
  - `GET /api/admin/ai-tutor/documents`, `POST /api/admin/ai-tutor/documents`, `POST /api/admin/ai-tutor/reindex`: gerenciamento e reindexação sob demanda da base de estudos do Tutor.

### 2.8 Painel Administrativo (`admin`)
- Todas as rotas `/api/admin/**` exigem:
  1. Sessão válida;
  2. `role IN ('ADMIN', 'EDITOR')` com matriz de permissão por recurso (ex.: `EDITOR` gerencia blog, área gratuita e revisão de comentários; **somente `ADMIN`** acessa configurações financeiras, cupons, matrículas manuais, exclusão de usuários, base RAG financeira e `site_settings`);
  3. Para `ADMIN`: **2FA verificado na sessão (`two_factor_verified_at IS NOT NULL`)**;
  4. Registro obrigatório em `audit_logs` para ações mutáveis críticas.
- **Biblioteca de Mídia & Bancos Royalty-Free (`ADMIN` e `EDITOR`):**
  - `GET /api/admin/media/stock/search?q=string&provider=all|unsplash|pexels|pixabay&kind=photo|video|illustration&orientation=landscape|portrait|all&page=1`: busca unificada server-side via `StockMediaProviderPort` (chaves de API nunca expostas no cliente), retornando previews, dimensões, autor e licença.
  - `POST /api/admin/media/stock/import`: `{ provider: 'UNSPLASH' | 'PEXELS' | 'PIXABAY', externalId: string, downloadUrl: url, kind: 'IMAGE' | 'VIDEO_CLIP', altPt: string, altIt?: string, authorName: string, authorUrl?: url, licenseLabel: string }` → valida whitelist de host oficial (anti-SSRF), baixa, valida magic bytes e teto (`<= 10 MB` imagem / `<= 20 MB` vídeo curto), otimiza imagens via `sharp` (`arm64`), grava no R2, dispara `download_location` no Unsplash quando aplicável e retorna o `media_asset` pronto para uso.
- **Endpoints Ativos do Estúdio Administrativo (Fase 9 — Issues `#10` e `#26`):**
  - Mídia pública same-origin: `GET /api/media/[assetId]` (`immutable`, `nosniff`, `CORP: same-origin`);
  - Dashboard & Auditoria: `GET /api/admin/dashboard`;
  - Conteúdo (`ADMIN` e `EDITOR`): `GET`/`POST /api/admin/blog`, `PUT`/`DELETE /api/admin/blog/[postId]` (com toggle `indexInTutor` → `rag_documents`), `GET`/`POST /api/admin/free-resources`, `PUT`/`DELETE /api/admin/free-resources/[resourceId]`, `GET /api/admin/media`, `POST /api/admin/media/upload`, `DELETE /api/admin/media/[assetId]`, `GET /api/admin/media/stock/search`, `GET /api/admin/media/stock/preview`, `POST /api/admin/media/stock/import`;
  - Cursos & Turmas (`ADMIN` + 2FA): `GET /api/admin/courses`, `POST`/`PUT /api/admin/products`, `POST /api/admin/courses/[courseId]/modules`, `POST`/`PUT /api/admin/courses/lessons` (toggle `indexInTutor`), `POST`/`PUT /api/admin/cohorts`, `GET /api/admin/submissions` (correção via `POST /api/lms/submissions/[submissionId]/grade`);
  - Moderação de Dúvidas (`ADMIN` e `EDITOR`): `GET /api/admin/comments`, `PATCH /api/admin/comments/[commentId]`;
  - Comercial, Configurações & Chaves de Mídia (`ADMIN` + 2FA): `GET`/`POST /api/admin/coupons` (o `GET` aceita `includeDeleted=1` para a Lixeira), `PATCH /api/admin/coupons/[couponId]`, `GET /api/admin/students`, `POST /api/admin/enrollments/manual`, `PATCH /api/admin/enrollments/[entitlementId]`, `PATCH /api/admin/users/[userId]/role`, `GET`/`PUT /api/admin/settings`, `PUT`/`DELETE /api/admin/integrations/media/[provider]`.
- **Listagens administrativas paginadas no servidor (`juliapontes#38`):**
  - `GET /api/admin/students`, `GET /api/admin/orders`, `GET /api/admin/contacts` e `GET /api/admin/audit-logs` aceitam `q` (busca `ILIKE` com curingas escapados, máx. 120 caracteres), `page` (≥ 1), `pageSize` (1..100, padrão 10) e, em pedidos, `status` (`PENDING|PAID|FAILED|REFUNDED|CHARGEBACK|CANCELED`). Query validada por `adminPagedListQuerySchema` / `adminOrdersListQuerySchema` (`.strict()`, erro `400 VALIDATION_ERROR`).
  - Contrato de resposta padrão com total: `{ items, total, page, pageSize }` (`AdminPagedResult<T>` em `src/domain/admin/types.ts`). Filtros (`WHERE`/`ILIKE`, incluindo `EXISTS` no título do produto em pedidos) e ordenação determinística (`created_at DESC, id DESC`) rodam no SQL antes de `LIMIT/OFFSET`, apoiados nos índices `users_created_at_idx`, `audit_logs_created_at_idx` e `orders_created_at_idx` (migração `0011`).
  - O Estúdio Administrativo (`AdminCommercialClient` nas abas Alunos/Pedidos/Mensagens e `AdminSettingsClient` na Auditoria) consome essas rotas via `useAdminPagedList`, com busca debounced, `total` da API no `AdminPagination` e seleção de aluno para matrícula manual também busca no servidor.
- **Banco de Questões (`juliapontes#39`):** `GET /api/admin/questions` valida a query com `listQuestionsQuerySchema`: `disciplineId` (UUID), `cefrLevel` (`A1..C2`), `difficulty` (`EASY|MEDIUM|HARD`), `questionType` (`MULTIPLE_CHOICE|TRUE_FALSE|ESSAY|FILL_BLANK`) e `includeDeleted` (`0|1`) — valor inválido → `400 VALIDATION_ERROR` sem consultar o serviço.
