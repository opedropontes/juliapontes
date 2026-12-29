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
| `PRODUCT_ALREADY_EXISTS` | `409` | Já existe um produto ativo encapsulando a entidade vendável (`sellable_type` + `sellable_id`) — índice único parcial `products_sellable_unique_idx` (Estúdio IA v2, Fase 4, `juliapontes#111`). |
| `CONFLICT_SLOT_UNAVAILABLE` | `409` | Horário 1-a-1 já reservado ou ocupado no Google Calendar. |
| `CONFLICT_COHORT_FULL` | `409` | Turma ao vivo atingiu `max_seats`. |
| `LESSON_IN_USE` | `409` | Aula da biblioteca possui progresso de aluno (`lesson_progress`) e não pode ser excluída — desvincular dos módulos em vez de excluir (ADR-0013). |
| `PREREQUISITE_NOT_MET` | `403` | Aluno tenta acessar aula/avaliação/material com pré-requisito `blocks_access = true` ainda não concluído (`details.prerequisites` lista os pendentes) — Estúdio IA v2, M2, `juliapontes#115`. |
| `FORMATION_MIN_COURSES` | `422` | Publicar uma Formação (ou remover curso de uma Formação publicada) deixaria menos de 2 cursos — Estúdio IA v2, M2, `juliapontes#115`. |
| `PREREQUISITE_CYCLE` | `422` | Novo pré-requisito fecharia um ciclo no grafo de pré-requisitos (inclui auto-laço) — Estúdio IA v2, M2, `juliapontes#115`. |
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
| `POST /api/newsletter/subscribe` | IP | 10 / 15 min (lockout 15 min) |
| `GET /api/newsletter/confirm` | IP | 30 / min (lockout 5 min) |
| `POST /api/newsletter/unsubscribe` | IP | 20 / 15 min (lockout 15 min) |

- **Mídia pública (`GET /api/media/[assetId]`):** só entrega asset ativo (`deleted_at IS NULL`) **e** referenciado por conteúdo publicado (capa/corpo de blog publicado, recurso gratuito/material de apoio publicado, capa de produto publicado ou mídia de questão de avaliação publicada — incluindo o pool de `RANDOM_PER_ATTEMPT`). Asset soft-deleted ou referenciado apenas por rascunho responde `404 NOT_FOUND`; a resposta usa `Cache-Control: private, max-age=300` (nunca `immutable`). Um gestor autenticado com `content:manage_media` (cookie de sessão) pode visualizar asset ativo ainda não publicado para o preview do Estúdio Administrativo — soft-deleted continua `404` para todos.

---

## 2. Contratos das Fronteiras Críticas

### 2.1 Healthcheck Profundo (Coolify & UptimeRobot)
- **Rota:** `GET /api/health`
- **Acesso:** Público, sem dados sensíveis, com cache desabilitado (`Cache-Control: no-store`).
- **Critério de saudabilidade (`juliapontes#64`):** `status: "ok"` (HTTP `200`) **somente** quando `database === "up"` **e** `workerHeartbeat === "up"` (registro `background-worker` em `system_heartbeats` com idade ≤ `WORKER_HEARTBEAT_MAX_AGE_MS`, padrão 60 s). Qualquer outro estado — banco `down`/`degraded`, heartbeat ausente (`degraded`) ou expirado (`down`), ambiente inválido — responde `503` com `status: "degraded"` (worker morto ou nunca iniciado fica visível para Coolify e UptimeRobot).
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
- **Retenção e expurgo (`identity`, worker):** `RetentionService.purgeExpiredData()` roda no `src/worker/index.ts` (`runRetentionPurge`) no startup e a cada `WORKER_RETENTION_INTERVAL_MS` (default 1h), removendo sessões expiradas/revogadas, tokens descartáveis e `auth_rate_limits` após **30 dias** e `audit_logs` após **180 dias** (6 meses) — `RETENTION_POLICY` em `src/domain/identity/retention-policy.ts` e detalhamento no runbook de operação (doc interno) §7.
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
- **`GET /api/lms/attachments/[attachmentId]/download`** (anexo de aula):
  - Exige sessão (`student:access_workspace`) e `Entitlement` `ACTIVE` do produto do curso (ou `ADMIN` com 2FA verificado); sem matrícula → `403 FORBIDDEN` (`lms.errors.enrollmentRequired`); anexo inexistente → `404 NOT_FOUND`; `attachmentId` fora do formato UUID → `400 VALIDATION_ERROR`.
  - Query opcional `?locale=pt|it` (padrão: `preferredLocale` do usuário autenticado) escolhe o idioma do rodapé da marca d'água.
  - Se `apply_watermark === true` e `mime_type === 'application/pdf'` e `file_size_bytes <= 25 MB` (`MAX_WATERMARK_PDF_BYTES` em `src/domain/lms/file-validation.ts`): aplica rodapé com nome + e-mail + ID do download em memória controlada via `PdfProcessorPort` e transmite com `Content-Disposition: attachment; filename="..."`, `X-Content-Type-Options: nosniff` e `Cache-Control: private, no-store`.
  - Caso contrário: gera URL assinada de curta duração (60s) no Cloudflare R2 e responde `302` com `Cache-Control: private, no-store`.
- **`GET /api/free-resources/[id]/download`** (recurso gratuito ou material de apoio):
  - Rate limit `freeResourceDownload` (30 / 15 min, usuário → IP, §1) antes de executar o caso de uso.
  - `access_gate = 'PUBLIC'` → permite direto; `access_gate = 'FREE_ACCOUNT'` → exige sessão (sem ator → `401 UNAUTHORIZED` `content.errors.freeAccountRequired`); recurso inexistente ou sem arquivo → `404 NOT_FOUND`.
  - Query opcional `?locale=pt|it`; entrega os bytes (`200`, `Content-Disposition: attachment; filename="..."`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`) ou `302` para URL assinada (60s) no R2. Incrementa `download_count` do recurso gratuito ou do material de apoio correspondente (mesmo `id`).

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
  - Cursos & Turmas (`ADMIN` + 2FA): `GET /api/admin/courses`, `POST`/`PUT /api/admin/products`, `POST /api/admin/courses/[courseId]/modules`, `POST`/`PUT /api/admin/courses/lessons` (toggle `indexInTutor`; `moduleId` opcional desde o item 9 — quando presente garante o vínculo em `module_items`, §2.17), `POST`/`PUT /api/admin/cohorts`, `GET /api/admin/submissions` (correção via `POST /api/lms/submissions/[submissionId]/grade`);
  - Moderação de Dúvidas (`ADMIN` e `EDITOR`): `GET /api/admin/comments`, `PATCH /api/admin/comments/[commentId]`;
  - Comercial, Configurações & Chaves de Mídia (`ADMIN` + 2FA): `GET`/`POST /api/admin/coupons` (o `GET` aceita `includeDeleted=1` para a Lixeira), `PUT`/`PATCH`/`DELETE /api/admin/coupons/[couponId]` (`PUT` reusa `createCouponContractSchema`, `PATCH` envia `{ isActive }`, `DELETE` é soft delete), `GET /api/admin/students`, `POST /api/admin/enrollments/manual`, `PATCH /api/admin/enrollments/[entitlementId]`, `PATCH /api/admin/users/[userId]/role`, `GET`/`PUT /api/admin/settings`, `PUT`/`DELETE /api/admin/integrations/media/[provider]`.
  - Equipe interna e mensagens de contato (PR `#94` — itens 5 e 10 do PO): `GET /api/admin/admin-users` (`q`/`page`/`pageSize` → `AdminPagedResult<AdminTeamMemberRecord>`), `POST /api/admin/admin-users` (`createAdminUserContractSchema` → `201` com convite por e-mail), `PATCH /api/admin/admin-users/[userId]` (`updateAdminUserContractSchema` `{ name?, role?, disabled? }`; `409` último ADMIN ativo, `422` auto-desativação) — todos com `users:manage_team`; `PATCH /api/admin/contacts/[messageId]` (`markContactMessageReadContractSchema` `{ read: boolean }`, `billing:manage_finance_settings`) marca/desmarca a mensagem como lida.
- **Listagens administrativas paginadas no servidor (`juliapontes#38`):**
  - `GET /api/admin/students`, `GET /api/admin/orders`, `GET /api/admin/contacts` e `GET /api/admin/audit-logs` aceitam `q` (busca `ILIKE` com curingas escapados, máx. 120 caracteres), `page` (≥ 1), `pageSize` (1..100, padrão 10) e, em pedidos, `status` (`PENDING|PAID|FAILED|REFUNDED|CHARGEBACK|CANCELED`). Query validada por `adminPagedListQuerySchema` / `adminOrdersListQuerySchema` (`.strict()`, erro `400 VALIDATION_ERROR`).
  - Contrato de resposta padrão com total: `{ items, total, page, pageSize }` (`AdminPagedResult<T>` em `src/domain/admin/types.ts`). Filtros (`WHERE`/`ILIKE`, incluindo `EXISTS` no título do produto em pedidos) e ordenação determinística (`created_at DESC, id DESC`) rodam no SQL antes de `LIMIT/OFFSET`, apoiados nos índices `users_created_at_idx`, `audit_logs_created_at_idx` e `orders_created_at_idx` (migração `0011`).
  - O Estúdio Administrativo (`CommercialOrdersClient` em `/admin/comercial/pedidos`, `CommercialContactsClient` em `/admin/mensagens`, `ClientsStudioClient` em `/admin/comercial/clientes` e `AdminSettingsClient` na Auditoria) consome essas rotas via `useAdminPagedList`, com busca debounced, `total` da API no `AdminPagination` e seleção de aluno para matrícula manual também busca no servidor.
- **Banco de Questões (`juliapontes#39`):** `GET /api/admin/questions` valida a query com `listQuestionsQuerySchema`: `disciplineId` (UUID), `cefrLevel` (`A1..C2`), `difficulty` (`EASY|MEDIUM|HARD`), `questionType` (`MULTIPLE_CHOICE|TRUE_FALSE|ESSAY|FILL_BLANK`) e `includeDeleted` (`0|1`) — valor inválido → `400 VALIDATION_ERROR` sem consultar o serviço. `POST /api/admin/questions` cria (`201`) ou atualiza (`200` com `id`) a questão pelo `upsertQuestionSchema`; escrita, edição e exclusão do banco estão em §2.9.1.

---

### 2.9 Estúdio Administrativo — Fase 9 (`admin`, `assessments`, `taxonomy`, `lms`)
Rotas da Fase 9 que ainda não tinham contrato em §2. Todas passam por `assertPermission` no caso de uso (matriz de §2.8): sem sessão → `401 UNAUTHORIZED`; papel sem a permissão → `403 FORBIDDEN`; `ADMIN` sem 2FA verificado na sessão em ação administrativa → `403 TWO_FACTOR_REQUIRED`. Mutações exigem mesma origem (`enforceSameOriginMutation`), a query/body é validada por Zod `.strict()` (`400 VALIDATION_ERROR` em valor inválido) e a resposta sai com `Cache-Control: no-store`. `EDITOR` não precisa de 2FA; `ADMIN` sempre precisa.

#### 2.9.1 Banco de Questões e Avaliações (`assessments`; permissão `content:manage_blog` — `ADMIN` + 2FA e `EDITOR`)
- **`POST /api/admin/questions`** — cria (`201`) ou atualiza (`200` quando `id` vem no corpo); resposta `{ question }`. Payload `upsertQuestionSchema`:
  - `{ id?: uuid, disciplineId?: uuid | null, questionType: 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'ESSAY' | 'FILL_BLANK', cefrLevel?: 'A1'..'C2' (padrão 'A1'), difficulty?: 'EASY' | 'MEDIUM' | 'HARD' (padrão 'MEDIUM'), promptPt?: string (≤ 2000), promptIt?: string (≤ 2000), options?: [{ key: string (1..16), labelPt?: string (≤ 400), labelIt?: string (≤ 400) }] (máx. 26), correctAnswer?: string (≤ 400), explanationPt?: string (≤ 2000), explanationIt?: string (≤ 2000), isActive?: boolean (padrão true), media?: [{ mediaKind: 'AUDIO' | 'IMAGE' | 'VIDEO', mediaAssetId?: uuid | null, videoProvider?: 'YOUTUBE' | 'BUNNY_STREAM' | 'CLOUDFLARE_STREAM' | null, videoExternalId?: string (≤ 120), captionPt?: string (≤ 240), captionIt?: string (≤ 240), position?: 1..20 (padrão 1) }] (máx. 6), categoryIds?: uuid[] (máx. 20), tagIds?: uuid[] (máx. 30) }`.
  - Regras `superRefine`: exige `promptPt` ou `promptIt`; `MULTIPLE_CHOICE` exige ≥ 2 `options` e `correctAnswer` igual a uma `key`; `TRUE_FALSE` exige `correctAnswer` `'TRUE'` ou `'FALSE'`; `FILL_BLANK` exige `correctAnswer`; cada opção precisa de `labelPt` ou `labelIt`; cada mídia precisa de `mediaAssetId` ou de vídeo com `videoExternalId`.
- **`PUT /api/admin/questions/[questionId]`** — mesmo `upsertQuestionSchema` com `id` forçado pela URL → `{ question }`. **`DELETE /api/admin/questions/[questionId]`** — soft delete → `{ ok: true }` (`404 NOT_FOUND` se a questão não existe ou já está excluída).
- **`GET /api/admin/assessments`** (query opcional `includeDeleted=1`) → `{ assessments }`.
- **`POST /api/admin/assessments`** — cria (`201`) ou atualiza (`200` com `id`) a lista/quiz; resposta `{ assessment }`. Payload `upsertAssessmentSchema`:
  - `{ id?: uuid, kind: 'QUIZ' | 'EXERCISE_LIST', selectionMode?: 'MANUAL' | 'RANDOM_FIXED' | 'RANDOM_PER_ATTEMPT' (padrão 'MANUAL'), disciplineId?: uuid | null, cefrLevel?: 'A1'..'C2' | null, difficulty?: 'EASY' | 'MEDIUM' | 'HARD' | null, slug?: string (kebab-case 2..96), titlePt?: string (≤ 180), titleIt?: string (≤ 180), descriptionPt?: string (≤ 1000), descriptionIt?: string (≤ 1000), passingScorePct?: 0..100 (padrão 70), showModelAnswerImmediately?: boolean (padrão true), isFreeArea?: boolean (padrão false), freeAccessGate?: 'PUBLIC' | 'FREE_ACCOUNT' (padrão 'PUBLIC'), status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' (padrão 'PUBLISHED'), categoryIds?: uuid[] (máx. 20), tagIds?: uuid[] (máx. 30), items?: [{ questionId: uuid, position?: 1..200 (padrão 1), points?: 1..100 (padrão 1) }] (máx. 200), randomRules?: randomRuleSchema[] (máx. 12) }`.
  - `randomRuleSchema` = `{ disciplineId?: uuid | null, cefrLevels?: ('A1'..'C2')[] (máx. 6), difficulties?: ('EASY' | 'MEDIUM' | 'HARD')[] (máx. 3), questionTypes?: ('MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'ESSAY' | 'FILL_BLANK')[] (máx. 4), categoryIds?: uuid[] (máx. 20), tagIds?: uuid[] (máx. 30), questionCount?: 1..100 (padrão 5) }`. Exige `titlePt` ou `titleIt`.
- **`PUT /api/admin/assessments/[assessmentId]`** — mesmo schema com `id` da URL → `{ assessment }`. **`DELETE /api/admin/assessments/[assessmentId]`** — soft delete → `{ ok: true }` (`404 NOT_FOUND`).
- **`POST /api/admin/assessments/draw`** — pré-visualiza o sorteio aleatório; `drawQuestionsSchema` `{ rules: randomRuleSchema[] (1..12), excludeQuestionIds?: uuid[] (máx. 200) }` → `{ questions, warnings }`.
- **`GET /api/admin/essays`** (permissão `lms:grade_assignments` — somente `ADMIN` + 2FA) — fila de respostas dissertativas → `{ essays }`.
- **`POST /api/admin/essays/[answerId]/grade`** (mesma permissão) — `gradeEssayAnswerSchema` `{ grade?: string (≤ 40) | null, teacherFeedbackText: string (2..2000) }` → `{ ok: true }`.

#### 2.9.2 Taxonomia e Materiais de Apoio (`taxonomy`)
- **`GET /api/admin/taxonomy`** (permissão `admin:access_studio` — `ADMIN` + 2FA e `EDITOR`; query `includeDeleted=1`) → snapshot `{ disciplines, categories, tags }`.
- **Disciplinas** (`content:manage_taxonomy` — somente `ADMIN` + 2FA): `POST /api/admin/taxonomy/disciplines` (`201`; `200` se `id` no corpo) e `PUT`/`DELETE /api/admin/taxonomy/disciplines/[id]` → `{ discipline }` / `{ ok: true }`. Payload `upsertDisciplineSchema`: `{ id?: uuid, slug?: string (kebab-case 2..96), namePt: 2..100, nameIt: 2..100, descriptionPt?: ≤ 300, descriptionIt?: ≤ 300, position?: 0..999 (padrão 0), isActive?: boolean (padrão true) }`.
- **Categorias em árvore** (`content:manage_taxonomy` — somente `ADMIN` + 2FA; migração `0022`): `POST /api/admin/taxonomy/categories` (`201`/`200`) e `PUT`/`DELETE /api/admin/taxonomy/categories/[categoryId]` → `{ category }` / `{ ok: true }`. Payload `upsertCategorySchema`: `{ id?: uuid, parentId?: uuid | null, disciplineId?: uuid | null, slug?: string (kebab-case 2..96), namePt: 2..100, nameIt: 2..100, descriptionPt?: ≤ 300, descriptionIt?: ≤ 300, position?: 0..999 (padrão 0) }`. **`PATCH /api/admin/taxonomy/categories/[categoryId]`** — move a categoria na árvore com `setCategoryParentSchema` `{ parentId: uuid | null }` → `{ category }`; mover para si mesma ou para descendente → `422 VALIDATION_ERROR` (`adminStudio.errors.categoryCycle`); mãe inexistente/excluída → `422 VALIDATION_ERROR` (`adminStudio.errors.parentCategoryNotFound`); categoria inexistente → `404 NOT_FOUND`. A validação de ciclo (`wouldCreateCategoryCycle`) roda no serviço e é repetida dentro da transação que escreve (`SELECT … FOR UPDATE` em `categories`); o banco ainda impõe `CHECK (parent_id IS NULL OR parent_id <> id)` e `ON DELETE SET NULL`.
- **Tags** (`content:manage_taxonomy` — somente `ADMIN` + 2FA): `POST /api/admin/taxonomy/tags` (`201`) e `PUT`/`DELETE /api/admin/taxonomy/tags/[id]` → `{ tag }` / `{ ok: true }`. Payload `createTagSchema`: `{ slug?: string (kebab-case 2..96), namePt: 1..60, nameIt?: 1..60 }`.
- **Disciplinas N-N por entidade** (`content:manage_taxonomy`; migração `0022`): `TaxonomyService.setEntityDisciplines(entityType, entityId, disciplineIds)` substitui o conjunto em `entity_disciplines(entity_type, entity_id, discipline_id)` (PK composta; enum `taxonomy_entity_type` estendido com `LESSON`, `MODULE`, `COURSE`, `FORMATION`; disciplina inexistente/excluída → `422 VALIDATION_ERROR` `adminStudio.errors.disciplineNotFound`, auditoria `TAXONOMY_ENTITY_DISCIPLINES_UPDATED`); `getEntityDisciplines(entityType, entityId)` devolve os ids vinculados. Os vínculos de categoria/tag de uma entidade de conteúdo (`setEntityTaxonomy`) seguem em `content:manage_blog` (edição de conteúdo do `EDITOR`).
- **Materiais de Apoio** (`content:manage_free_area` — `ADMIN` + 2FA e `EDITOR`): `GET /api/admin/materials` (query `includeDeleted=1`) → `{ materials }`; `POST /api/admin/materials` (`201`/`200` com `id`) e `PUT`/`DELETE /api/admin/materials/[materialId]` → `{ material }` / `{ ok: true }`. Payload `upsertSupportMaterialSchema`:
  - `{ id?: uuid, disciplineId?: uuid | null, legacyDiscipline?: 'ITALIAN' | 'PORTUGUESE' | 'CULTURE' (padrão 'ITALIAN'), cefrLevel?: 'A1'..'C2' | null, levelLabel?: 2..40 (padrão 'A1–A2'), resourceType: 'VIDEO_LESSON' | 'PDF_GUIDE' | 'AUDIO' | 'EXERCISE_SHEET' | 'EXTERNAL_LINK', isFreeArea?: boolean (padrão false), freeAccessGate?: 'PUBLIC' | 'FREE_ACCOUNT' (padrão 'PUBLIC'), status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' (padrão 'PUBLISHED'), coverImagePath?: string (vazio, `/images/...` ou `/api/media/...`), mediaAssetId?: uuid | null, videoProvider?: 'YOUTUBE' | 'BUNNY_STREAM' | 'CLOUDFLARE_STREAM' | null, videoExternalId?: ≤ 120, externalUrl?: string (≤ 600, HTTPS), durationLabel?: ≤ 40, categoryIds?: uuid[] (máx. 20), tagIds?: uuid[] (máx. 30), pt?: { slug?, title: 2..180, summary: 4..600, richContent? }, it?: (mesmo formato) }`.
  - Exige `pt` ou `it`; `EXTERNAL_LINK` exige `externalUrl`; `AUDIO` com `externalUrl` aceita só Spotify, SoundCloud ou Deezer (`parseAudioEmbedUrl`).

#### 2.9.3 Condições Comerciais e Campanhas (`billing:manage_finance_settings` / `billing:manage_coupons` — somente `ADMIN` + 2FA)
- **`GET /api/admin/commercial-rules`** (query `includeDeleted=1`) → `{ rules }`; **`POST /api/admin/commercial-rules`** (`201`; `200` com `id`) e **`PUT`/`DELETE /api/admin/commercial-rules/[ruleId]`** → `{ rule }` / `{ ok: true }`. Payload `upsertCommercialRuleContractSchema`:
  - `{ id?: uuid, name: 2..120, description?: ≤ 400, acceptedPaymentMethods: ('PIX' | 'CREDIT_CARD' | 'BOLETO')[] (1..3, deduplicado), maxInstallments?: 1..12 (padrão 1), minInstallmentCents?: 0..5_000_000 (padrão 0), pixDiscountPct?: 0..50 (padrão 0), isDefault?: boolean (padrão false), isActive?: boolean (padrão true) }`.
  - Regra Padrão da Escola (ADR-0010): desmarcar `isDefault` ou desativar a regra padrão → `409 VALIDATION_ERROR` (`adminStudio.errors.cannotUnsetDefaultRule`); excluir a padrão → `409 VALIDATION_ERROR` (`adminStudio.errors.cannotDeleteDefaultRule`).
- **`GET /api/admin/campaigns`** (query `includeDeleted=1`) → `{ campaigns }`; **`POST /api/admin/campaigns`** (`201`/`200`) e **`PUT /api/admin/campaigns/[campaignId]`** → `{ campaign }`. Payload `upsertOfferCampaignContractSchema`: `{ id?: uuid, name: 2..140, badgePt?: ≤ 80, badgeIt?: ≤ 80, discountType?: 'PERCENTAGE' | 'FIXED_CENTS' (padrão 'PERCENTAGE'), discountValue?: 0..5_000_000 (padrão 0), overrideCommercialRuleId?: uuid | null, applicableProductIds?: uuid[] (máx. 200), startsAt: datetime ISO, endsAt: datetime ISO, isActive?: boolean (padrão true) }` — `endsAt` posterior a `startsAt` e desconto percentual ≤ 100.
- **`PATCH /api/admin/campaigns/[campaignId]`** — `toggleOfferCampaignContractSchema` `{ isActive: boolean }` → `{ ok: true }`. **`DELETE /api/admin/campaigns/[campaignId]`** — soft delete → `{ ok: true }`.

#### 2.9.4 Construtor de Cursos — `module_items` (`lms:manage_courses` — somente `ADMIN` + 2FA)
- **`GET /api/admin/courses/[courseId]/items`** → `{ itemsByModule }` (itens `LESSON`, `QUIZ`, `EXERCISE_LIST` e `MATERIAL` ordenados por módulo).
- **`POST /api/admin/courses/[courseId]/items`** — união discriminada por `action`:
  - `{ action: 'attach', moduleId: uuid, itemType: 'LESSON' | 'QUIZ' | 'EXERCISE_LIST' | 'MATERIAL', lessonId?: uuid | null, assessmentId?: uuid | null, materialId?: uuid | null }` → `201 { itemsByModule }`;
  - `{ action: 'update_course_meta', productId: uuid, disciplineId?: uuid | null, isFreeArea: boolean, freeAccessGate?: 'PUBLIC' | 'FREE_ACCOUNT' (padrão 'PUBLIC'), categoryIds?: uuid[] (máx. 20), tagIds?: uuid[] (máx. 30) }` → `{ ok: true }`.
- **`PATCH /api/admin/courses/[courseId]/items`** — `{ moduleId: uuid, itemId: uuid, direction: 'UP' | 'DOWN' }` → `{ itemsByModule }`.
- **`DELETE /api/admin/courses/[courseId]/items?itemId=<uuid>`** → `{ itemsByModule }` (`itemId` ausente → `400 VALIDATION_ERROR`).

#### 2.9.5 Produtos e Cursos (`lms:manage_courses` — somente `ADMIN` + 2FA)
- **`PUT /api/admin/products/[productId]`** — `upsertProductContractSchema` com `id` da URL → `{ productId }`; o mesmo schema é aceito em `POST`/`PUT /api/admin/products` (§2.8).
  - `{ id?: uuid, productType: 'RECORDED_COURSE' | 'DIGITAL_MATERIAL' | 'LIVE_COHORT' | 'SUBSCRIPTION_PLAN' | 'PRIVATE_LESSON_PACK', discipline: 'ITALIAN' | 'PORTUGUESE' | 'BOTH', level?: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'ALL' (padrão 'ALL'), cefrLevels?: ('A1'..'C2')[] (máx. 6, padrão []), commercialRuleId?: uuid | null, priceCents: 0..5_000_000, billingInterval?: 'ONE_TIME' | 'MONTHLY' | 'ANNUAL' (padrão 'ONE_TIME'), maxInstallments?: 1..12 (padrão 1), creditsGranted?: 0..200 (padrão 0), includesAiTutor?: boolean (padrão false), status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' (padrão 'PUBLISHED'), coverImagePath?, slugPt: kebab-case, titlePt: 3..180, subtitlePt: 3..320, slugIt: kebab-case, titleIt: 3..180, subtitleIt: 3..320, workloadHours?: 0..500 (padrão 10), certificateEnabled?: boolean (padrão true) }`.
- **`PATCH /api/admin/products/[productId]`** — `updateProductStatusContractSchema` `{ status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' }` → `{ ok: true }`.
- **`DELETE /api/admin/products/[productId]`** — soft delete (`deleted_at`, `status = 'ARCHIVED'` e slug tombstonado) → `{ ok: true }`; `404 NOT_FOUND` quando não há produto ativo com esse id.
- **Casca comercial (M3, `juliapontes#111`):** o upsert aceita `sellableType` ∈ `MATERIAL|LESSON|COURSE|FORMATION|LIVE_CLASS|SUBSCRIPTION_PLAN|LESSON_PACK_101` + `sellableId` (refine: `SUBSCRIPTION_PLAN`/`LESSON_PACK_101` são configurados no próprio produto e proíbem `sellableId`; os demais exigem UUID). `FORMATION`/`LIVE_CLASS` → `422 VALIDATION_ERROR` (`adminStudio.errors.sellableTypeUnavailable`, tabelas das Fases 6/7 ainda inexistentes); alvo inexistente (`COURSE`→`courses`, `MATERIAL`→`support_materials` não excluído, `LESSON`→`lessons`) → `422` (`sellableNotFound`); alvo já encapsulado por outro produto ativo → `409 PRODUCT_ALREADY_EXISTS` (`productAlreadyExists`), também barrado pelo índice único parcial `products_sellable_unique_idx`. Com `sellableType` preenchido o produto não cria/atualiza a linha legada de `courses`; `GET /api/admin/courses` devolve `sellableType`/`sellableId` por produto.
- **Taxonomia N-N do curso (fase 6b, `juliapontes#117`):** o upsert aceita `categoryIds?` (máx. 20), `disciplineIds?` (máx. 30) e `tagIds?` (máx. 30) — **ausente mantém** os vínculos atuais (o formulário comercial de produtos não envia taxonomia); array (mesmo `[]`) substitui o conjunto. Gravação transacional via `replaceEntityTaxonomyLinks`: dono canônico é `COURSE` + `courses.id` quando o produto tem linha em `courses`; produtos sem curso (ex.: `PRIVATE_LESSON_PACK`) usam `PRODUCT` + `products.id`. Disciplina inexistente/excluída → `422 VALIDATION_ERROR` (`adminStudio.errors.disciplineNotFound`) **antes de qualquer escrita**. `GET /api/admin/courses` devolve `categoryIds`/`disciplineIds`/`tagIds` por produto (união `COURSE` canônico ∪ legado `PRODUCT`, sem duplicar) e lê `modules` por `course_modules` ∪ legado `modules.course_id`.

#### 2.9.6 Lixeira e Restauração (`trash`)
- **`POST /api/admin/trash/restore`** — `restoreTrashEntityContractSchema` `{ entityType: 'PRODUCT' | 'COMMERCIAL_RULE' | 'OFFER_CAMPAIGN' | 'COUPON' | 'BLOG_POST' | 'SUPPORT_MATERIAL' | 'FREE_RESOURCE' | 'MEDIA_ASSET' | 'QUESTION' | 'ASSESSMENT' | 'DISCIPLINE' | 'CATEGORY' | 'TAG' | 'AVAILABILITY_RULE' | 'AVAILABILITY_BLOCK', id: uuid }` → `{ ok: true }`. Cada tipo delega ao serviço do respectivo domínio (permissão e 2FA do domínio: `ADMIN` + 2FA em comercial, cupons, produtos e agenda; `ADMIN` + 2FA ou `EDITOR` em blog, área gratuita, mídia, taxonomia e questões), grava `audit_logs` e responde `404 NOT_FOUND` quando a entidade não existe.

---

### 2.10 Complemento — Sessão, Avaliações Públicas, LMS, Checkout e Contato
Rotas de `identity`, `assessments`, `lms`, `billing` e `content` que ainda não tinham contrato em §2. Mutações exigem mesma origem (`enforceSameOriginMutation`) e respondem `Cache-Control: no-store`; payload inválido → `400 VALIDATION_ERROR`.

#### 2.10.1 Sessão, OAuth Google, 2FA, e-mail e senha (`identity`)
- **`GET /api/auth/session`** (público) → `{ authenticated, user | null, twoFactorVerified, googleOAuthEnabled, turnstileSiteKey }` (`Cache-Control: private, no-store`); `user` é o `PublicUserProfile` (`id`, `email`, `name`, `role`, `preferredLocale`, `emailVerified`, `hasPassword`, `twoFactorEnabled`, `createdAt`).
- **`POST /api/auth/logout`** — revoga a sessão atual (quando há token), limpa o cookie de sessão e responde `{ loggedOut: true }` (`200`) com `Clear-Site-Data: "cache"`; idempotente quando não há sessão.
- **`POST /api/auth/2fa/setup`** (autenticado; `account:read_self`) — gera segredo TOTP e 10 backup codes; retorna `{ otpAuthUri, qrSvg, manualKey, backupCodes }` (`Cache-Control: private, no-store`). Com 2FA já ativo e sessão ainda não verificada → `403 TWO_FACTOR_REQUIRED`.
- **`POST /api/auth/verify-email`** — `verifyEmailSchema` `{ token: string (16..256) }` → `{ verified: true }`; token inválido/expirado → `400 VALIDATION_ERROR`.
- **`POST /api/auth/password-reset/request`** — `requestPasswordResetSchema` `{ email, locale?: 'pt' | 'it' (padrão 'pt'), turnstileToken? }` → `{ accepted: true }` para e-mail existente ou não (anti-enumeração); rate limit por IP (10 tentativas na janela de login) e Cloudflare Turnstile.
- **`POST /api/auth/password-reset/confirm`** — `confirmPasswordResetSchema` `{ token: string (16..256), newPassword }` → `{ reset: true }`; revoga todas as sessões do usuário e limpa o cookie de sessão; token inválido/expirado → `400 VALIDATION_ERROR`.
- **`GET /api/auth/google/start?locale=pt|it`** — inicia o OAuth Google com PKCE; grava `state` + `codeVerifier` em cookie cifrado (`HttpOnly`, `SameSite=Lax`, `maxAge` 600 s) e redireciona ao provedor. Sem configuração do Google → redirect `/{locale}/entrar?erro=google_indisponivel`.
- **`GET /api/auth/google/callback?code&state`** — compara `state` em tempo constante, troca `code` + `codeVerifier` pelo perfil e cria a sessão (`attachSessionCookie`); redireciona para `/{locale}/conta` (ou `/{locale}/2fa` quando `requiresTwoFactor`). Falha → `/{locale}/entrar?erro=google_estado_invalido` ou `google_falha`.
- **`PATCH /api/account/profile`** (PR `#94` — item 7 do PO; autenticado, `account:read_self`) — `updateProfileContractSchema` `{ name?, contactEmail?, phone? }`; atualiza o perfil do próprio usuário (e-mail de login permanece o mesmo) e responde `{ user }` (`Cache-Control: no-store`).

#### 2.10.2 Avaliações Públicas (`assessments`)
- **`POST /api/assessments/[assessmentId]/start`** — `startAssessmentSchema` `{ courseId?: uuid | null }`; rate limit `assessmentStart` (20/dia, usuário → IP, §1); `404 NOT_FOUND` se a avaliação não estiver `PUBLISHED`. Com `courseId` o modo é `ENROLLED`: exige sessão, avaliação vinculada ao produto do curso (`403 auth.errors.forbidden` se não) e `Entitlement` ativo (ou `ADMIN` com 2FA). Sem `courseId` o modo é `FREE_AREA`: a avaliação precisa ter `isFreeArea = true` (`403 auth.errors.forbidden`) e, em `free_access_gate = 'FREE_ACCOUNT'`, sessão (`401 UNAUTHORIZED`). Retorna `AssessmentStartPayload` `{ attemptId, assessmentId, kind, contextMode, titlePt/titleIt, descriptionPt/descriptionIt, passingScorePct, questions }` (sem gabarito; em `RANDOM_PER_ATTEMPT` o sorteio ocorre aqui).
- **`POST /api/assessments/[assessmentId]/submit`** — `submitAssessmentSchema` `{ attemptId?: uuid | null, courseId?: uuid | null, questionIds?: uuid[] (máx. 200), answers: Record<questionId, string (≤ 4000)> }`; rate limit `assessmentSubmit` (20/dia). Retorna `AssessmentSubmitResult` `{ attemptId, objectiveScorePct, passed, totalObjective, correctObjective, hasEssayQuestions, essayMode, results[] }` — objetivo corrigido no servidor; dissertativas entram na fila de correção da professora.

#### 2.10.3 LMS — Progresso, Comentários, Quizzes, Tarefas e Certificados (`lms`)
- **`POST /api/lms/lessons/[lessonId]/progress`** (autenticado; matrícula ativa) — `updateLessonProgressSchema` `{ completed: boolean, lastPositionSeconds?: 0..86400 (padrão 0) }` → `200 { completed, completedLessons, totalLessons, progressPct, certificate }`. `lessonId` inválido → `400 VALIDATION_ERROR`; sem matrícula → `403 FORBIDDEN`; aula inexistente → `404 NOT_FOUND`. **Aula compartilhada (`ADR-0013`):** o acesso é liberado por entitlement ativo em **qualquer** curso que contenha a aula (via `module_items` `LESSON`); o progresso é único por aluno+aula (compartilhado entre os cursos) e o certificado usa o primeiro curso com matrícula ativa.
- **`POST /api/lms/lessons/[lessonId]/comments`** (autenticado; matrícula ativa) — `createLessonCommentSchema` `{ body: string (2..2000), parentCommentId?: uuid | null }` → `201 { comment }`. Moderação (`moderateStudentText`) só para alunos: `BLOCK_SEVERE` → `422 VALIDATION_ERROR` (`lms.errors.commentBlockedModeration`); `FLAG_FOR_REVIEW` grava com `status = 'FLAGGED'` (invisível aos demais até a moderação); `ADMIN`/`EDITOR` não passam pelo filtro.
- **`POST /api/lms/quizzes/[quizId]/attempts`** (autenticado; matrícula ativa) — `submitQuizAttemptSchema` `{ answers: Record<questionId (uuid), string (≤ 300)> }` (`.strict()` bloqueia `scorePct`/`passed` enviados pelo cliente) → `201 { result }`; idioma por `Accept-Language`.
- **`POST /api/lms/assignments/[assignmentId]/submissions`** (autenticado; matrícula ativa) — aceita `multipart/form-data` (`submissionText` + `file`: PDF ou áudio ≤ 15 MB validado por magic bytes) ou JSON `{ submissionText }` (≤ 8000 caracteres); exige texto ou arquivo (`400 lms.errors.submissionEmpty`); autenticação antes da leitura do corpo e checagem de `Content-Length` antes do parse → `201 { submission }`.
- **`POST /api/lms/submissions/[submissionId]/grade`** (`lms:grade_assignments` — somente `ADMIN` + 2FA; chamado pelo Estúdio a partir de `GET /api/admin/submissions`, §2.8) — `gradeAssignmentSubmissionSchema` `{ status: 'GRADED' | 'RESUBMISSION_REQUESTED', teacherFeedbackText: string (3..4000), grade?: string (≤ 32) | null }` → `{ submission }`.
- **`POST /api/lms/courses/[courseId]/certificate`** (autenticado; matrícula ativa) — emite ou devolve o certificado existente → `201 { certificate }`; `400 VALIDATION_ERROR` (`lms.errors.certificateUnavailable`) quando o produto tem `certificate_enabled = false`; `422 VALIDATION_ERROR` (`lms.errors.courseNotCompleted`) quando há aula pendente.
- **`GET /api/lms/certificates/[certificateId]/pdf?locale=pt|it`** (autenticado) — devolve `200 application/pdf` com `Content-Disposition: attachment; filename="..."`, `X-Content-Type-Options: nosniff` e `Cache-Control: private, no-store`; `certificateId` inválido → `400 VALIDATION_ERROR`; certificado inexistente ou revogado → `404 NOT_FOUND` (`lms.errors.certificateNotFound`); certificado de outro titular → `403 FORBIDDEN` (somente o titular ou `ADMIN` com 2FA).

#### 2.10.4 Checkout e Contato (`billing` / `content`)
- **`POST /api/checkout/preview`** (público; rate limit `checkoutPreview` 30 / 10 min, §1) — `checkoutPreviewSchema` `{ productId: uuid, cohortId?: uuid | null, couponCode?: string (≤ 40) | null, paymentMethod?: 'PIX' | 'CREDIT_CARD' | 'BOLETO' (padrão 'PIX'), installments?: 1..12 (padrão 1) }` → `{ preview: { product, cohort | null, pricing } }`; preço, cupom e vagas calculados no servidor; idioma pelo `Accept-Language`.
- **`POST /api/checkout/sandbox-confirm`** — ativo só em modo sandbox local (HTTP sem `ASAAS_API_KEY`); fora disso `404 NOT_FOUND` antes de qualquer parse. Autenticado; `sandboxConfirmSchema` `{ providerPaymentId: string (1..160), event?: 'PAYMENT_CONFIRMED' | 'PAYMENT_REFUNDED' (padrão 'PAYMENT_CONFIRMED') }` → `{ confirmed: true, ... }`.
- **`POST /api/contact`** — `contactFormSchema` `{ name: 2..120, email, locale?: 'pt' | 'it' (padrão 'pt'), subject: 3..140, message: 10..2000, turnstileToken? }` → `201 { received: true }`; rate limit por IP (5 tentativas / 15 min com lockout de 15 min) e Cloudflare Turnstile.

---

### 2.11 Inventário Completo das Rotas HTTP (128/128)

Levantamento de `src/app/api/**/route.ts` no commit `f113eef` (106 arquivos, 139 handlers exportados). O Squad Audit 26/12 contou 104 porque `/api/admin/contacts` e `/api/admin/orders` entraram na Etapa 2 — ambos já contratados em §2.8. Cada linha aponta a seção onde estão os métodos, o payload Zod, o acesso e as respostas; nenhuma rota fica sem seção. `juliapontes#73` adicionou `/api/metrics` (§2.12) — 107º arquivo (140 handlers). O PR `#94` (pré-go-live) acrescentou `/api/account/profile`, `/api/admin/admin-users`, `/api/admin/admin-users/[userId]` e `/api/admin/contacts/[messageId]` (§2.8/§2.10.1), `juliapontes#83` adicionou `/api/admin/pages` e `/api/admin/pages/[pageId]` (§2.13), `juliapontes#84` adicionou `/api/admin/site-texts`, `/api/admin/navigation` e `/api/admin/navigation/[itemId]` (§2.14), `juliapontes#85` adicionou `/api/admin/theme` (§2.15), `juliapontes#87` adicionou `/api/admin/clients` e `/api/admin/clients/[userId]` (§2.16), `juliapontes#90` adicionou `/api/admin/lessons` e `/api/admin/lessons/[lessonId]` (§2.17) `juliapontes#92` adicionou `/api/admin/reports/overview`, `/api/admin/reports/sales`, `/api/admin/reports/subscriptions`, `/api/admin/reports/abc`, `/api/admin/reports/coupons`, `/api/admin/reports/export` e `/api/admin/subscriptions` (§2.18), `juliapontes#111` adicionou `/api/admin/leads`, `/api/admin/leads/[leadId]`, `/api/admin/leads/[leadId]/notes`, `/api/admin/leads/[leadId]/convert`, `/api/admin/lead-stages`, `/api/admin/lead-stages/[stageId]` e `/api/admin/lead-stages/reorder` (§2.19), e `juliapontes#113` adicionou `/api/newsletter/subscribe`, `/api/newsletter/confirm`, `/api/newsletter/unsubscribe`, `/api/admin/newsletter` e `/api/admin/newsletter/export` (§2.20), e `juliapontes#115` adicionou `/api/admin/formations`, `/api/admin/formations/[formationId]`, `/api/admin/modules`, `/api/admin/modules/[moduleId]`, `/api/admin/modules/[moduleId]/lessons`, `/api/admin/prerequisites`, `/api/admin/prerequisites/[prerequisiteId]` e `/api/admin/content-links` (§2.21) — **148 arquivos (208 handlers)**.

| Rota | Métodos | Contrato |
| :--- | :--- | :--- |
| `/api/account/lgpd/delete` | `POST` | §2.2 |
| `/api/account/lgpd/export` | `POST` | §2.2 |
| `/api/account/profile` | `PATCH` | §2.10.1 |
| `/api/admin/ai-tutor/documents` | `GET`, `POST` | §2.7 |
| `/api/admin/admin-users` | `GET`, `POST` | §2.8 |
| `/api/admin/admin-users/[userId]` | `PATCH` | §2.8 |
| `/api/admin/ai-tutor/reindex` | `POST` | §2.7 |
| `/api/admin/assessments` | `GET`, `POST` | §2.9.1 |
| `/api/admin/assessments/[assessmentId]` | `DELETE`, `PUT` | §2.9.1 |
| `/api/admin/assessments/draw` | `POST` | §2.9.1 |
| `/api/admin/audit-logs` | `GET` | §2.8 |
| `/api/admin/blog` | `GET`, `POST` | §2.8 |
| `/api/admin/blog/[postId]` | `DELETE`, `PUT` | §2.8 |
| `/api/admin/booking/blocks` | `POST` | §2.6 |
| `/api/admin/booking/blocks/[blockId]` | `DELETE` | §2.6 |
| `/api/admin/booking/policy` | `PUT` | §2.6 |
| `/api/admin/booking/rules` | `POST` | §2.6 |
| `/api/admin/booking/rules/[ruleId]` | `DELETE` | §2.6 |
| `/api/admin/booking/schedule` | `GET` | §2.6 |
| `/api/admin/campaigns` | `GET`, `POST` | §2.9.3 |
| `/api/admin/campaigns/[campaignId]` | `DELETE`, `PATCH`, `PUT` | §2.9.3 |
| `/api/admin/clients` | `GET`, `POST` | §2.16 |
| `/api/admin/clients/[userId]` | `GET` | §2.16 |
| `/api/admin/cohorts` | `POST`, `PUT` | §2.8 |
| `/api/admin/comments` | `GET` | §2.8 |
| `/api/admin/comments/[commentId]` | `PATCH` | §2.8 |
| `/api/admin/commercial-rules` | `GET`, `POST` | §2.9.3 |
| `/api/admin/commercial-rules/[ruleId]` | `DELETE`, `PUT` | §2.9.3 |
| `/api/admin/content-links` | `DELETE`, `GET`, `POST` | §2.21 |
| `/api/admin/contacts` | `GET` | §2.8 |
| `/api/admin/contacts/[messageId]` | `PATCH` | §2.8 |
| `/api/admin/coupons` | `GET`, `POST` | §2.8 |
| `/api/admin/coupons/[couponId]` | `DELETE`, `PATCH`, `PUT` | §2.8 |
| `/api/admin/courses` | `GET` | §2.8 |
| `/api/admin/courses/[courseId]/items` | `DELETE`, `GET`, `PATCH`, `POST` | §2.9.4 |
| `/api/admin/courses/[courseId]/modules` | `POST` | §2.8 |
| `/api/admin/courses/lessons` | `POST`, `PUT` | §2.8 |
| `/api/admin/dashboard` | `GET` | §2.8 |
| `/api/admin/enrollments/[entitlementId]` | `PATCH` | §2.8 |
| `/api/admin/enrollments/manual` | `POST` | §2.8 |
| `/api/admin/essays` | `GET` | §2.9.1 |
| `/api/admin/essays/[answerId]/grade` | `POST` | §2.9.1 |
| `/api/admin/free-resources` | `GET`, `POST` | §2.8 |
| `/api/admin/free-resources/[resourceId]` | `DELETE`, `PUT` | §2.8 |
| `/api/admin/formations` | `GET`, `POST` | §2.21 |
| `/api/admin/formations/[formationId]` | `DELETE`, `GET`, `PATCH` | §2.21 |
| `/api/admin/integrations/ai` | `GET` | §2.7 |
| `/api/admin/integrations/ai/providers/[provider]` | `DELETE`, `PUT` | §2.7 |
| `/api/admin/integrations/ai/providers/[provider]/test` | `POST` | §2.7 |
| `/api/admin/integrations/ai/settings` | `PUT` | §2.7 |
| `/api/admin/integrations/media/[provider]` | `DELETE`, `PUT` | §2.8 |
| `/api/admin/lead-stages` | `GET`, `POST` | §2.19 |
| `/api/admin/lead-stages/[stageId]` | `DELETE`, `PATCH` | §2.19 |
| `/api/admin/lead-stages/reorder` | `POST` | §2.19 |
| `/api/admin/leads` | `GET`, `POST` | §2.19 |
| `/api/admin/leads/[leadId]` | `DELETE`, `GET`, `PATCH` | §2.19 |
| `/api/admin/leads/[leadId]/convert` | `POST` | §2.19 |
| `/api/admin/leads/[leadId]/notes` | `POST` | §2.19 |
| `/api/admin/lessons` | `GET`, `POST` | §2.17 |
| `/api/admin/lessons/[lessonId]` | `DELETE`, `PATCH` | §2.17 |
| `/api/admin/materials` | `GET`, `POST` | §2.9.2 |
| `/api/admin/materials/[materialId]` | `DELETE`, `PUT` | §2.9.2 |
| `/api/admin/media` | `GET` | §2.8 |
| `/api/admin/media/[assetId]` | `DELETE` | §2.8 |
| `/api/admin/media/stock/import` | `POST` | §2.8 |
| `/api/admin/media/stock/preview` | `GET` | §2.8 |
| `/api/admin/media/stock/search` | `GET` | §2.8 |
| `/api/admin/media/upload` | `POST` | §2.8 |
| `/api/admin/modules` | `GET`, `POST` | §2.21 |
| `/api/admin/modules/[moduleId]` | `DELETE`, `GET`, `PATCH` | §2.21 |
| `/api/admin/modules/[moduleId]/lessons` | `DELETE`, `GET`, `POST` | §2.21 |
| `/api/admin/navigation` | `GET`, `POST` | §2.14 |
| `/api/admin/navigation/[itemId]` | `DELETE` | §2.14 |
| `/api/admin/newsletter` | `GET` | §2.20 |
| `/api/admin/newsletter/export` | `GET` | §2.20 |
| `/api/admin/orders` | `GET` | §2.8 |
| `/api/admin/pages` | `GET`, `POST` | §2.13 |
| `/api/admin/pages/[pageId]` | `DELETE`, `PATCH` | §2.13 |
| `/api/admin/prerequisites` | `GET`, `POST` | §2.21 |
| `/api/admin/prerequisites/[prerequisiteId]` | `DELETE` | §2.21 |
| `/api/admin/products` | `POST`, `PUT` | §2.8 |
| `/api/admin/products/[productId]` | `DELETE`, `PATCH`, `PUT` | §2.9.5 |
| `/api/admin/questions` | `GET`, `POST` | §2.8 · §2.9.1 |
| `/api/admin/questions/[questionId]` | `DELETE`, `PUT` | §2.9.1 |
| `/api/admin/reports/abc` | `GET` | §2.18 |
| `/api/admin/reports/coupons` | `GET` | §2.18 |
| `/api/admin/reports/export` | `GET` | §2.18 |
| `/api/admin/reports/overview` | `GET` | §2.18 |
| `/api/admin/reports/sales` | `GET` | §2.18 |
| `/api/admin/reports/subscriptions` | `GET` | §2.18 |
| `/api/admin/settings` | `GET`, `PUT` | §2.8 |
| `/api/admin/site-texts` | `GET`, `PUT` | §2.14 |
| `/api/admin/students` | `GET` | §2.8 |
| `/api/admin/subscriptions` | `GET` | §2.18 |
| `/api/admin/submissions` | `GET` | §2.8 |
| `/api/admin/taxonomy` | `GET` | §2.9.2 |
| `/api/admin/taxonomy/categories` | `POST` | §2.9.2 |
| `/api/admin/taxonomy/categories/[categoryId]` | `DELETE`, `PATCH`, `PUT` | §2.9.2 |
| `/api/admin/taxonomy/disciplines` | `POST` | §2.9.2 |
| `/api/admin/taxonomy/disciplines/[id]` | `DELETE`, `PUT` | §2.9.2 |
| `/api/admin/taxonomy/tags` | `POST` | §2.9.2 |
| `/api/admin/taxonomy/tags/[id]` | `DELETE`, `PUT` | §2.9.2 |
| `/api/admin/theme` | `GET`, `PUT` | §2.15 |
| `/api/admin/trash/restore` | `POST` | §2.9.6 |
| `/api/admin/users/[userId]/role` | `PATCH` | §2.8 |
| `/api/ai-tutor/chat` | `POST` | §2.7 |
| `/api/ai-tutor/conversations` | `GET` | §2.7 |
| `/api/ai-tutor/conversations/[conversationId]` | `GET` | §2.7 |
| `/api/assessments/[assessmentId]/start` | `POST` | §2.10.2 |
| `/api/assessments/[assessmentId]/submit` | `POST` | §2.10.2 |
| `/api/auth/2fa/setup` | `POST` | §2.10.1 |
| `/api/auth/2fa/verify` | `POST` | §2.2 |
| `/api/auth/google/callback` | `GET` | §2.10.1 |
| `/api/auth/google/start` | `GET` | §2.10.1 |
| `/api/auth/login` | `POST` | §2.2 |
| `/api/auth/logout` | `POST` | §2.10.1 |
| `/api/auth/password-reset/confirm` | `POST` | §2.10.1 |
| `/api/auth/password-reset/request` | `POST` | §2.10.1 |
| `/api/auth/register` | `POST` | §2.2 |
| `/api/auth/session` | `GET` | §2.10.1 |
| `/api/auth/verify-email` | `POST` | §2.10.1 |
| `/api/booking/[bookingId]/cancel` | `POST` | §2.6 |
| `/api/booking/[bookingId]/reschedule` | `POST` | §2.6 |
| `/api/booking/my-bookings` | `GET` | §2.6 |
| `/api/booking/reserve` | `POST` | §2.6 |
| `/api/booking/slots` | `GET` | §2.6 |
| `/api/certificates/verify/[verificationCode]` | `GET` | §2.5 |
| `/api/checkout/preview` | `POST` | §2.10.4 |
| `/api/checkout/sandbox-confirm` | `POST` | §2.10.4 |
| `/api/checkout/session` | `POST` | §2.3 |
| `/api/contact` | `POST` | §2.10.4 |
| `/api/free-resources/[id]/download` | `GET` | §2.4 |
| `/api/health` | `GET` | §2.1 |
| `/api/lms/assignments/[assignmentId]/submissions` | `POST` | §2.10.3 |
| `/api/lms/attachments/[attachmentId]/download` | `GET` | §2.4 |
| `/api/lms/certificates/[certificateId]/pdf` | `GET` | §2.10.3 |
| `/api/lms/courses/[courseId]/certificate` | `POST` | §2.10.3 |
| `/api/lms/lessons/[lessonId]/comments` | `POST` | §2.10.3 |
| `/api/lms/lessons/[lessonId]/progress` | `POST` | §2.10.3 |
| `/api/lms/quizzes/[quizId]/attempts` | `POST` | §2.10.3 |
| `/api/lms/submissions/[submissionId]/grade` | `POST` | §2.8 · §2.10.3 |
| `/api/media/[assetId]` | `GET` | §2.8 |
| `/api/metrics` | `GET` | §2.12 |
| `/api/newsletter/confirm` | `GET` | §2.20 |
| `/api/newsletter/subscribe` | `POST` | §2.20 |
| `/api/newsletter/unsubscribe` | `POST` | §2.20 |
| `/api/privacy/consent` | `POST` | §2.2 |
| `/api/webhooks/asaas` | `POST` | §2.3 |

---

### 2.12 Métricas Prometheus (`GET /api/metrics` e `/metrics` do worker — juliapontes#73)

- **Rotas:** `GET /api/metrics` (app Next.js, dinâmica) e `GET /metrics` no servidor HTTP interno do worker (`WORKER_METRICS_PORT`, padrão `9464`, `expose` apenas na rede do compose — nunca publicado no host).
- **Acesso:** protegidas por `METRICS_TOKEN` via `Authorization: Bearer <token>` (precedência) ou `?token=<token>`, comparado em tempo constante (`timingSafeEqual` sobre digests SHA-256). `METRICS_TOKEN` ausente/vazio → `401` em ambos (fail closed). `/api/metrics` responde `401` com o envelope canônico `{ error: { code: "UNAUTHORIZED", messageKey: "auth.errors.unauthorized" } }` + `WWW-Authenticate: Bearer realm="metrics"`; o `/metrics` do worker responde `401 text/plain` + `WWW-Authenticate` (e `404` fora de `/metrics`, `405` para métodos ≠ `GET`). O scrape é interno (Prometheus → `http://app:3000/api/metrics` e `http://worker:9464/metrics`); a borda pública deve bloquear `/api/metrics` (Cloudflare Access/WAF) — o token é defesa em profundidade.
- **Formato:** `Content-Type: text/plain; version=0.0.4; charset=utf-8`, `Cache-Control: no-store`. Registry próprio sem dependência externa (`src/infrastructure/metrics/prometheus.ts`) expondo:
  - `http_requests_total{method,route,status}` (counter) e `http_request_duration_seconds{method,route}` (histogram; buckets 5 ms … 10 s + `+Inf`) — instrumentados em `withRouteHandler`; `route` é normalizada (`normalizeRouteLabel`: UUID/numérico/segmento > 24 chars → `:id`, fora de `/api/` → `other`) para manter cardinalidade baixa; `status` é o status HTTP real, incluindo o `500` de exceção não tratada.
  - `outbox_jobs{status}` (gauge) — contagem em `outbox_jobs` por status (`PENDING`, `RUNNING`, `COMPLETED`, `DEAD_LETTER`, zero explícito para status sem linhas); no app é coletada a cada scrape; no worker é renovada após cada ciclo de `runOutboxJobs` e em cada scrape.
  - `worker_heartbeat_age_seconds` (gauge) — idade do último heartbeat do `background-worker` em `system_heartbeats`; `+Inf` quando nunca houve heartbeat ou a consulta falhou.
  - `health_status{check="overall"|"database"|"worker_heartbeat"}` (gauge; 1 = `up`, 0 = `degraded`/`down`).
  - `metrics_collection_errors_total{source="outbox"|"heartbeat"}` (counter) — falhas de coleta no scrape; o gauge anterior é preservado (erro de banco nunca zera `DEAD_LETTER`).
- **Ambiente:** `METRICS_TOKEN` (opcional; ausente → 401) e `WORKER_METRICS_PORT` (0–65535; padrão `9464`; `0` desliga o servidor do worker) no `envSchema` e documentados no `.env.example`.
- **Alerta (runbook §2):** taxa de 5xx = `sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))`; `DEAD_LETTER` = `outbox_jobs{status="DEAD_LETTER"} > 0`; worker morto = `worker_heartbeat_age_seconds > WORKER_HEARTBEAT_MAX_AGE_MS/1000` ou `health_status{check="worker_heartbeat"} == 0`.

---

### 2.13 Páginas Institucionais (`admin` / `content` — ADR-0011, item 2 do PO, juliapontes#83)

- **Rotas administrativas** (todas com `assertPermission(actor, "content:manage_pages")`: `ADMIN` com 2FA verificado ou `EDITOR`; mutações exigem mesma origem; resposta `Cache-Control: no-store`):
  - **`GET /api/admin/pages`** — listagem paginada no servidor (`adminPagedListQuerySchema` `.strict()`: `q`, `page` ≥ 1, `pageSize` 1..100; flags `includeDeleted=1` e `deletedOnly=1`). Resposta `AdminPagedResult<AdminInstitutionalPageRecord>` = `{ items, total, page, pageSize }`, com `translations.pt?`/`it?` (`title`, `summary`, `richContent`, `seoTitle`, `seoDescription`), `status`, `createdAt`, `updatedAt`, `deletedAt`. Busca `ILIKE` em `slug` e no `title`/`summary` das traduções (curingas escapados, máx. 120 caracteres); ordenação `updated_at DESC, id DESC`.
  - **`POST /api/admin/pages`** — cria (`201`, sem `id`) ou atualiza (`200`, com `id`) pelo `upsertInstitutionalPageContractSchema` (`.strict()`): `{ id?: uuid, slug: slugSchema (minúsculas/números/hífens, 2..100), status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' (padrão 'DRAFT'), pt?: { title (2..180), summary (10..400), richContent?: RichTextDoc | null, seoTitle?: ≤180 | null, seoDescription?: ≤320 | null }, it?: idem }`, exigindo ao menos `pt` ou `it`. Resposta `{ page }`. Slug duplicado → `409 VALIDATION_ERROR` (`adminStudio.errors.slugAlreadyExists`). Upsert transacional com `onConflictDoUpdate` em `(page_id, locale)`.
  - **`DELETE /api/admin/pages/[pageId]`** — exclusão lógica: o slug recebe sufixo `--del-<8hex>` (libera o endereço original para reuso) e grava `deleted_at`; resposta `{ ok: true }` (`400` id inválido, `404` inexistente).
  - **`PATCH /api/admin/pages/[pageId]`** — restauração da Lixeira com corpo `{ action: "restore" }` (`restoreInstitutionalPageContractSchema`); remove `deleted_at` e devolve o slug original (ou `-restaurado-<4hex>` se o endereço já foi reutilizado); resposta `{ ok: true }`.
- **Auditoria:** `INSTITUTIONAL_PAGE_CREATED`, `INSTITUTIONAL_PAGE_UPDATED` (metadata segura `{ status, slug }`), `INSTITUTIONAL_PAGE_DELETED` e `INSTITUTIONAL_PAGE_RESTORED` em `audit_logs` com `resource_type = 'institutional_page'` e `resource_id = <pageId>`.
- **Superfície pública** (sem autenticação, `dynamic = "force-dynamic"`):
  - **`/[locale]/paginas/[slug]`** — renderiza páginas `PUBLISHED` não excluídas com fallback de tradução PT→IT; `generateMetadata` usa `seoTitle`/`seoDescription` (fallback título/resumo) e alternates `pt-BR`/`it`/`x-default` (slug único compartilhado). Inexistente/rascunho/arquivada/excluída → `notFound()` (UI 404 editorial + `<meta name="robots" content="noindex">`; com `[locale]/loading.tsx` o streaming inicia antes do `notFound()` e o status HTTP permanece 200, mesmo comportamento de blog/cursos).
  - **Rotas legadas `/sobre`, `/privacidade` e `/termos`** — se existir registro publicado com o mesmo slug, renderizam `InstitutionalPageArticle` (e metadata do registro); sem registro, mantêm o JSX atual como fallback (zero regressão).
  - **Sitemap** (`src/app/sitemap.ts`) — inclui `/pt/paginas/<slug>` e `/it/paginas/<slug>` para cada página publicada fora dos slugs legados (`sobre`, `privacidade`, `termos`).
- **Admin UI:** `/admin/paginas` (`PagesStudioClient` + `PagesListPanel` + `PageEditorDrawer` com `EditorialTiptapEditor` PT/IT, slug, status, SEO, Lixeira e restauração); chaves `adminStudio.pages.*` em `messages/pt.json` e `messages/it.json`.
- **Erros estáveis:** `400 VALIDATION_ERROR` (query/corpo/id inválidos), `401 UNAUTHORIZED`, `403 FORBIDDEN`/`TWO_FACTOR_REQUIRED`, `404 NOT_FOUND`, `409 VALIDATION_ERROR` (slug em uso). Nenhum código novo de `ErrorCode`.

---

### 2.14 Textos da UI e Menus Configuráveis (`admin` / `content` — ADR-0011, item 3 do PO, juliapontes#84)

- **Rotas administrativas** (todas com `assertPermission(actor, "content:manage_site_ui")`: somente `ADMIN` com 2FA verificado; mutações exigem mesma origem; resposta `Cache-Control: no-store`):
  - **`GET /api/admin/site-texts`** — folhas de `messages/pt.json` + `messages/it.json` (1.748 folhas em 30 namespaces) com os overrides de `site_texts`: `adminSiteTextsQuerySchema` `.strict()` (`namespace` 1..60, `q` ≤ 120 — busca case-insensitive em chave/PT/IT). Resposta `{ items: [{ key, namespace, defaultPt, defaultIt, overridePt, overrideIt }], namespaces }`; `namespaces` sempre lista todos.
  - **`PUT /api/admin/site-texts`** — lote pelo `updateSiteTextsContractSchema` (`.strict()`): `{ updates: [{ key (2..160), locale: 'pt' | 'it', value: string ≤ 4000 | null }] }` (1..200 itens). `value` em branco ou `null` remove o override (volta ao default); chave fora de `messages/*.json` → `400 VALIDATION_ERROR` (`adminStudio.texts.errors.unknownKey`). Escrita transacional (`applySiteTextChanges`: upsert `ON CONFLICT (key, locale)` ou `DELETE`); resposta `{ updated, removed }`. Auditoria `SITE_TEXTS_UPDATED` (`resource_type = 'site_texts'`, metadata `{ updated, removed }`).
  - **`GET /api/admin/navigation`** — itens de `navigation_items` (visíveis e ocultos) ordenados por `(area, position, created_at)`; `adminNavigationQuerySchema` `.strict()` (`area?: 'HEADER' | 'FOOTER'`). Resposta `{ items }`.
  - **`POST /api/admin/navigation`** — cria (`201`, sem `id`) ou atualiza (`200`, com `id`) pelo `upsertNavigationItemContractSchema` (`.strict()`): `{ id?: uuid, area: 'HEADER' | 'FOOTER', href (≤ 500; caminho interno `/…` sem `//` ou URL `https://`, validado por `isSafeNavigationHref`), labelPt (1..120), labelIt (1..120), position (1..999, padrão 1), isVisible (padrão true) }`. Upsert por `id` (PK); resposta `{ item }`. Auditoria `NAVIGATION_ITEM_CREATED`/`NAVIGATION_ITEM_UPDATED` (`resource_type = 'navigation_item'`, metadata `{ area, href, position, isVisible }`).
  - **`DELETE /api/admin/navigation/[itemId]`** — remoção física do item (o menu público reflete imediatamente); `400` id inválido, `404 NOT_FOUND` inexistente; resposta `{ ok: true }`. Auditoria `NAVIGATION_ITEM_DELETED`.
- **Merge no render (`src/i18n/request.ts`):** `applyMessageOverrides(base, overrides)` (ADR-0011 §2) só substitui folhas string existentes, ignora chave desconhecida/vazia e não muta o dicionário base; `loadSiteTextOverrides(DATABASE_URL, locale)` devolve `{}` em qualquer falha de banco (log `site_texts.overrides_fallback`), então o render nunca cai.
- **Menu público:** `SiteHeader`/`SiteFooter` chamam `contentService.getPublicNavigation(locale)` (`buildPublicNavigation`: filtra `href` inseguro e cai no fallback `DEFAULT_NAVIGATION_LINKS` por área quando vazia; rótulos do fallback vêm de `nav.*`); itens externos (`https://`) renderizam `<a target="_blank" rel="noopener noreferrer">` e internos usam o `<Link>` i18n.
- **Admin UI:** `/admin/textos` (`TextsStudioClient` + `SiteTextsPanel` + `NavItemsPanel`; abas "Textos da UI" | "Menu do cabeçalho" | "Menu do rodapé"; tabela com `<caption>`/`<th scope="col">`); chaves `adminStudio.texts.*` em `messages/pt.json` e `messages/it.json`.
- **Erros estáveis:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`/`TWO_FACTOR_REQUIRED`, `404 NOT_FOUND`. Nenhum código novo de `ErrorCode`.

---

### 2.15 Aparência Configurável — Tema e Marca (`admin` / `content` — ADR-0011 §4, item 4 do PO, juliapontes#85)

- **Contrato (`src/application/contracts/site-theme.contracts.ts` → schema em `domain/content/theme-schema.ts`):** `uiThemeSchema` `.strict()` em todos os níveis — `public: { light, sepia, dark }` (11 tokens cada: `canvas`, `surface`, `subtle`, `hairline`, `primary`, `secondary`, `onbrand`, `brandPrimary`, `brandPrimaryHover`, `brandSecondary`, `brandAccent`), `admin` (9 tokens: `bg`, `surface`, `surfaceMuted`, `border`, `text`, `textMuted`, `accent`, `accentHover`, `onAccent`), `fonts: { serif, sans }` ∈ `source-serif-4 | ibm-plex-sans | system` e `brand: { logoLightAssetId, logoDarkAssetId, faviconAssetId (uuid | null), logoAltPt, logoAltIt (≤ 200, default "") }`. Hex `#RRGGBB` normalizado em minúsculas. `DEFAULT_UI_THEME` (`domain/content/theme.ts`) espelha `docs/design/tokens.css`; `parseStoredUiTheme` mescla o valor parcial sobre os defaults e qualquer inconsistência cai no default (teste guarda a paridade com `tokens.css`).
- **Rotas administrativas** (`assertPermission(actor, "content:manage_site_ui")` — somente `ADMIN` com 2FA; mutações exigem mesma origem; `Cache-Control: no-store`):
  - **`GET /api/admin/theme`** — `{ theme }` completo (defaults mesclados) lido de `site_settings` key `ui_theme`.
  - **`PUT /api/admin/theme`** — corpo `uiThemeSchema`; valida contraste AA (`findContrastViolations`: 10 pares de texto ≥ 4.5 e 1 par de UI ≥ 3.0 em cada tema público + 9 pares de texto no admin) e responde `422 VALIDATION_ERROR` (`adminStudio.appearance.errors.contrast`) com `details.violations: [{ theme, pair, ratio, min }]`; assets de marca precisam existir, não estar excluídos, ser PNG/WEBP/SVG e ter ≤ 1 MB (`400` `adminStudio.appearance.errors.assetNotFound|assetUnsupported|assetTooLarge`). Resposta `{ theme }` normalizado; auditoria `UI_THEME_UPDATED` (`resource_type = 'site_settings'`, metadata `{ fonts, hasLogoLight, hasLogoDark, hasFavicon }`).
- **CSS dinâmico (`src/infrastructure/content/theme-css.ts`):** `buildThemeCss(theme)` emite `:root:root{…}` (claro), `:root:root[data-theme="sepia"]`, `:root:root[data-theme="escuro"]`, `@media (prefers-color-scheme: dark){:root:root:not([data-theme]){…}}`, `.jp-admin-studio.jp-admin-studio{--admin-*}` (0,2,0: vence o bloco claro de `tokens.css` e preserva os blocos Sépia/Escuro do design system) e `:root:root{--font-serif;--font-sans}` — sem `!important`. Injetado em `<style nonce>` no `<head>` de `src/app/[locale]/layout.tsx` (o mesmo layout serve site público e `/admin`); `generateMetadata` emite `icons.icon = /api/media/<faviconAssetId>` quando configurado (senão mantém `src/app/icon.svg`).
- **Leitura pública:** `contentService.getUiTheme()` / `PgContentRepository.getUiTheme()` (1 query por chave primária); `loadPublicUiTheme` (`components/editorial/public-theme.ts`) usa `cache()` do React (layout + `generateMetadata` + `SiteHeader` compartilham a consulta) e cai em `DEFAULT_UI_THEME` com log `site_theme.fallback` em falha de banco. `SiteHeader` troca o nome em texto pelo logo configurado (`<img src="/api/media/<id>">`, alt PT/IT com fallback `nav.brandName`; com logo claro e escuro, `.jp-brand-logo-light|dark` em `globals.css` escolhe pelo `data-theme`/preferência do sistema).
- **Upload de marca (reuso de `POST /api/admin/media/upload`):** aceita **SVG** além de JPG/PNG/WEBP/AVIF — `detectMediaFormatByMagicBytes` reconhece `image/svg+xml` (BOM, espaços, prólogo `<?xml ?>`), teto próprio de 1 MB (`413` `adminStudio.errors.svgTooLarge`) e `sanitizeSvg` (`domain/media/svg-sanitizer.ts`) aplica allowlist estrita de elementos/atributos (sem `script`, `foreignObject`, `style`, `on*`, `href`/`xlink:href` ou `url()` remoto; fora da allowlist → `400 adminStudio.errors.invalidSvg`); SVG não passa pelo `sharp`. `GET /api/media/[assetId]` responde SVG com `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'` + `nosniff`, e considera o asset referenciado quando citado em `site_settings.ui_theme` (`brand.logoLightAssetId|logoDarkAssetId|faviconAssetId`).
- **Admin UI:** `/admin/aparencia` (`AdminAppearanceClient` + `AppearancePalettePanel` com `SegmentedControl` Claro/Sépia/Escuro/Admin e ratio ao vivo ✔/✘ + `AppearanceFontPanel` + `AppearanceBrandPanel` com upload/preview/remoção/alt + `AppearancePreview`); chaves `adminStudio.appearance.*` (e `adminStudio.errors.invalidSvg|svgTooLarge`) em `messages/pt.json` e `messages/it.json`.
- **Erros estáveis:** `400 VALIDATION_ERROR` (corpo/assets), `401 UNAUTHORIZED`, `403 FORBIDDEN`/`TWO_FACTOR_REQUIRED`, `422 VALIDATION_ERROR` (contraste com `details.violations`), `413 PAYLOAD_TOO_LARGE`/`VALIDATION_ERROR` (SVG > 1 MB). Nenhum código novo de `ErrorCode`; nenhuma migração nova (reaproveita `site_settings` e `media_assets`).

---

### 2.16 Menu Clientes — alunos e gratuitos (`admin` — ADR-0012 §2, item 6 do PO, juliapontes#87)

- **Regra de tipo (derivada no SQL, sem coluna redundante):** cliente = `users.role = 'STUDENT'` com `anonymized_at IS NULL`; **aluno** = cliente com ao menos um `entitlements.status = 'ACTIVE'` (`EXISTS`); **gratuito** = cliente sem entitlement ativo (`NOT EXISTS`).
- **Rotas administrativas** (`assertPermission(actor, "clients:manage")` — somente `ADMIN` com 2FA; mutações exigem mesma origem; `Cache-Control: no-store`):
  - **`GET /api/admin/clients`** — listagem paginada no servidor por `adminClientsListQuerySchema` `.strict()`: `q` (trim ≤ 120), `type: 'ALL' | 'STUDENT' | 'FREE'` (padrão `'ALL'`), `page` ≥ 1 (padrão 1) e `pageSize` 1..100 (padrão 20). Resposta `AdminPagedResult<AdminClientRecord>` = `{ items, total, page, pageSize }`, item `{ id, name, email, phone, preferredLocale, kind: 'STUDENT' | 'FREE', activeEntitlementsCount, creditBalance, createdAt }` (nunca expõe CPF nem hash de senha). Busca `ILIKE` (curingas escapados) em nome/e-mail/telefone; ordenação `created_at DESC, id DESC`; contagem de acessos ativos e saldo de créditos (`lesson_credit_ledger`) agregados em lote só para a página (sem 1+N).
  - **`POST /api/admin/clients`** — criação manual pelo `createClientContractSchema` `.strict()`: `{ name: 2..120, email (≤ 180), phone?: regex ^\+?[0-9 ()-]{8,20}$ | null, cpf: 11..14 válido por isValidCpfOrCnpj (obrigatório), locale: 'pt' | 'it' (padrão 'pt') }`. Cria `users` (`role = 'STUDENT'`, `password_hash NULL`, `email_verified_at NULL`, `cpf_cnpj_encrypted = cipher.encrypt(dígitos)`, `phone`, `preferred_locale`), gera token de redefinição de 24 h e envia o e-mail de convite (`sendInviteWithPasswordReset`, compartilhado com o convite de usuário do admin — `/{locale}/redefinir-senha?token=...`); auditoria `CLIENT_CREATED` (`resource_type = 'user'`, metadata `{ locale }`). Resposta `201` com `AdminClientRecord` (`kind = 'FREE'`). CPF inválido → `400 VALIDATION_ERROR` (`auth.errors.cpfInvalid`); e-mail já cadastrado (comparação em minúsculas) → `409 VALIDATION_ERROR` (`adminStudio.clients.errors.emailTaken`).
  - **`GET /api/admin/clients/[userId]`** — detalhe (`?locale=pt|it`, padrão `pt`) `AdminClientDetailRecord`: dados do cliente + `contactEmail`, `entitlements` (todos: `{ id, productId, productTitle, cohortId, cohortName, sourceType, status, grantedAt, expiresAt }`, título do produto no locale com fallback) e `orders` (10 mais recentes: `{ id, status, totalCents, paymentMethod, productTitles, createdAt }`); consultas em lote (sem 1+N). Id inválido, inexistente ou não-`STUDENT` → `404 NOT_FOUND` (`adminStudio.clients.errors.notFound`).
  - **Conceder/revogar acesso à Área do Aluno (reuso):** `POST /api/admin/enrollments/manual` (§2.8, `grantManualEnrollment` — matrícula manual em produto, decisão do PO 28/12/2026) e `PATCH /api/admin/enrollments/[entitlementId]` (`ACTIVE`/`REVOKED`).
- **Admin UI:** `/admin/clientes` (Server Component com `assertPermission` + `AdminStudioShell currentSection="clients"`, item "Clientes" da sidebar) → `ClientsStudioClient` (orquestrador) com `AdminListToolbar` (busca debounced), `SegmentedControl` Todos/Alunos/Gratuitos, `AdminPagination` e `useAdminPagedList`; `ClientsListPanel` (tabela com `<caption>`/`<th scope="col">`, badge Aluno/Gratuito, acessos ativos e créditos); `ClientCreatePanel` (formulário inline: nome, e-mail, CPF obrigatório, telefone opcional, idioma do convite); `ClientDetailDrawer` (`SideDrawer` com dados, entitlements com revogação inline confirmada e formulário "Liberar acesso à Área do Aluno": produto → turma opcional → créditos 1-a-1). Chaves `adminStudio.clients.*` em `messages/pt.json` e `messages/it.json`.
- **Erros estáveis:** `400 VALIDATION_ERROR` (query/CPF/corpo), `401 UNAUTHORIZED`, `403 FORBIDDEN`/`TWO_FACTOR_REQUIRED`, `404 NOT_FOUND` (detalhe), `409 VALIDATION_ERROR` (e-mail em uso). Nenhum código novo de `ErrorCode`; nenhuma migração nova (reaproveita `users`, `entitlements`, `orders` e `lesson_credit_ledger`).

---

### 2.17 Biblioteca de Aulas Reutilizáveis entre Cursos (`admin` / `lms` — ADR-0013, item 9 do PO, juliapontes#90)

- **Migração (`0020_lessons_library_module_items.sql`):** `lessons.module_id` passa a nullable (FK `ON DELETE SET NULL`, coluna legada marcada `@deprecated`); a mesma migração insere `module_items (item_type = 'LESSON', position = lessons.position)` para toda aula com `module_id` preenchido que ainda não tenha vínculo (`WHERE NOT EXISTS` — backfill idempotente). O vínculo canônico aula↔curso passa a ser `module_items` (unique parcial `(module_id, lesson_id)` impede duplicar a mesma aula no mesmo módulo).
- **Leituras refatoradas para `module_items`:** `listLessonIdsByModule(db, moduleIds)` (`src/infrastructure/lms/lesson-links.ts`) devolve, por módulo, os ids das aulas ordenados por `module_items.position`; `PgLmsRepository` (dashboard do aluno, sala de aula, progresso, anexos, quizzes, tarefas, conclusão/certificado) e `PgAdminRepository` (listagem de cursos/módulos/aulas; fila de submissões e moderação de comentários via subquery do primeiro curso da aula) deixam de ler `lessons.module_id`.
- **Regra de acesso (`LmsService` + `PgLmsRepository`):** aula compartilhada é liberada por entitlement `ACTIVE` (não expirado) em **qualquer** produto dos cursos que a contêm (`hasActiveProductEntitlement(userId, productIds[], now)`); `findLessonOwnership(lessonId, { userId, now })` devolve todos os `productIds` e escolhe o curso primário priorizando um curso com matrícula ativa do usuário. `lesson_progress` continua único por aluno+aula (progresso compartilhado entre os cursos); ao concluir 100% do curso-alvo, o certificado é emitido para esse curso.
- **Rotas administrativas** (`assertPermission(actor, "lms:manage_lessons")` — `ADMIN` com 2FA ou `EDITOR`; mutações exigem mesma origem; `Cache-Control: no-store`):
  - **`GET /api/admin/lessons`** — `adminPagedListQuerySchema` `.strict()` (`q` ≤ 120 busca `ILIKE` em `lesson_translations.title|summary`, `page` ≥ 1, `pageSize` 1..100 padrão 10). Resposta `AdminPagedResult<AdminLibraryLessonRecord>` = `{ items, total, page, pageSize }`, item `{ id, titlePt, titleIt, summaryPt, summaryIt, contentNotesPt, contentNotesIt, videoProvider, videoExternalId, durationSeconds, isFreePreview, indexInTutor, usageCount, courses: [{ courseId, productId, titlePt, titleIt }] }`; `usageCount` = nº de `module_items` (`LESSON`) da aula, `indexInTutor` = `rag_documents` habilitado. Ordenação `created_at DESC, id DESC`; traduções/vínculos/documentos do Tutor carregados em lote (sem 1+N).
  - **`POST /api/admin/lessons`** — cria aula na biblioteca (`upsertLibraryLessonContractSchema` `.strict()`: `{ id?: uuid, videoProvider?, videoExternalId?, durationSeconds (0..36000, padrão 600), isFreePreview (padrão false), titlePt (2..180), titleIt (2..180), summaryPt (2..600), summaryIt (2..600), contentNotesPt (2..8000), contentNotesIt (2..8000), indexInTutor (padrão false) }`) — sem `moduleId`/`position`; resposta `201 { ok: true, id }`. A aula nasce com `lessons.module_id NULL`; o documento do Tutor (`PRODUCT_SPECIFIC`) só é criado/atualizado quando há vínculo com um curso.
  - **`PATCH /api/admin/lessons/[lessonId]`** — mesmo contrato sem `id` (vem do path, UUID validado → `400 VALIDATION_ERROR`); `404 NOT_FOUND` (`lms.errors.lessonNotFound`) quando a aula não existe; resposta `{ ok: true, id }`. Não altera vínculos.
  - **`DELETE /api/admin/lessons/[lessonId]`** — exclui a aula (cascade em `lesson_translations`, `lesson_attachments`, `lesson_comments`, `quizzes`, `assignments`, `module_items` e `rag_documents` do Tutor) dentro de transação com `SELECT … FOR UPDATE` na linha da aula; se houver `lesson_progress` → `409 LESSON_IN_USE` (`adminStudio.lessons.errors.inUse`, novo `ErrorCode`); resposta `{ ok: true }`.
  - **Anexar a cursos (reuso):** `POST /api/admin/courses/[courseId]/items` (`action: "attach"`, `itemType: "LESSON"`, `moduleId`, `lessonId` — §2.9.4) — a mesma aula pode ser anexada aos módulos de N cursos; anexar de novo ao mesmo módulo é idempotente.
  - **Compat (`POST`/`PUT /api/admin/courses/lessons`):** `upsertLessonContractSchema.moduleId` agora é opcional/nullable; quando informado, garante o `module_item` correspondente na mesma transação e usa o módulo como dono do documento do Tutor; a permissão passa a ser `lms:manage_lessons`.
- **Auditoria:** `LESSON_CREATED`, `LESSON_UPDATED`, `LESSON_DELETED` (`resource_type = 'lesson'`, `resource_id = <lessonId>`).
- **Admin UI:** `/admin/cursos` → aba "Aulas" (`CoursesLessonsPanel` + `CoursesLessonForm` + `CoursesLessonAttachForm`): busca debounced, paginação no servidor (`useAdminPagedList`), cards com badges de duração/prévia grátis/Tutor/uso, cursos onde a aula aparece, criação/edição inline, exclusão com `ConfirmInlineAction` e "Anexar a módulo" (curso → módulo); o antigo formulário de aula por módulo do `CourseManagePanel` foi removido. Chaves `adminStudio.lessons.*` e `adminStudio.tabLessons` em `messages/pt.json` e `messages/it.json`.
- **Erros estáveis:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`/`TWO_FACTOR_REQUIRED`, `404 NOT_FOUND`, `409 LESSON_IN_USE`. Novo código: `LESSON_IN_USE` (tabela canônica acima). Migração `0020`.

---

### 2.18 Relatórios Comerciais, Assinaturas e Curva ABC (`admin` — ADR-0015, item 11 do PO partes 1/2 e 2/2, juliapontes#92)

- **Escopo servidor/API (parte 1/2) e UI em abas (parte 2/2):** agregações SQL on-the-fly sobre `orders`, `order_items`, `subscriptions`, `products`, `product_translations`, `users`, `coupons` e `offer_campaigns` (sem tabela de agregados); a UI (`CommercialReportsPanel` + `CommercialSubscriptionsPanel`) consome exatamente estes contratos, sem rota nova.
- **Migração (`0021_report_paid_at_index.sql`):** índice parcial `orders_paid_at_paid_idx` em `orders(paid_at) WHERE status = 'PAID'` (apoia somas/séries por `paid_at`); filtros por `created_at` usam `orders_status_created_idx`/`orders_created_at_idx`.
- **Períodos (`src/domain/admin/report-period.ts`):** `resolveReportPeriods(input, now)` é função pura em UTC com intervalo fechado `[from, to]` (`to = 23:59:59.999Z` em períodos fechados; `to = now` em `current_month`/`last_90_days`). Presets (padrão **`current_month`**):

  | preset | período atual | comparação |
  | :--- | :--- | :--- |
  | `current_month` | 1º dia do mês corrente → `now` | 1º dia do mês anterior → mesmo dia/hora (clamp no último dia do mês anterior) |
  | `previous_month` | mês anterior fechado | mês retrasado fechado |
  | `last_90_days` | `now − 90×24 h` → `now` | os 90×24 h imediatamente anteriores |
  | `quarter` + `quarter` 1–4 + `year` 2000–2100 | trimestre fechado | mesmo trimestre do ano anterior |
  | `month` + `month` 1–12 + `year` 2000–2100 | mês fechado | mesmo mês do ano anterior |
  | `custom` + `from`/`to` ISO (`to > from`) | intervalo informado | período imediatamente anterior de mesma duração |

  Granularidade derivada do período atual: `day` até 62 dias inclusivos, `week` até 180, `month` acima; override opcional `granularity` na query. Rótulos i18n em `adminStudio.reports.period.*` (`messages/pt.json` e `messages/it.json`) e erro de faixa em `adminStudio.reports.errors.invalidRange`.
- **Contratos (`src/application/contracts/admin-reports.contracts.ts`):** `reportPeriodSchema` (união discriminada `.strict()`, `quarter`/`year`/`month` coagidos de string, `custom` com `to > from`), `reportQuerySchema` (`period` com padrão `current_month` + `granularity`), `abcQuerySchema` (`dimension` obrigatória), `reportExportQuerySchema`, `adminSubscriptionsListQuerySchema` e helpers `parseReportQueryFromSearchParams` / `parseAbcQueryFromSearchParams` / `parseReportExportQueryFromSearchParams` (nunca há cast de string de query; parâmetros de outros presets são ignorados). Query inválida → `400 VALIDATION_ERROR` antes de chamar o serviço.
- **Envelope das respostas de período** (`overview`, `sales`, `subscriptions`, `coupons`): `{ period: { from, to, labelKey }, comparison: { from, to, labelKey }, metrics: { <m>: { value, previous, deltaPct } }, … }`; `deltaPct = ((value − previous) / previous) × 100` arredondado em 2 casas, `null` quando `previous <= 0` (a UI exibe "—"); percentuais com 2 casas e ticket médio arredondado ao centavo (`src/domain/admin/report-metrics.ts`).
- **Rotas** (todas com `assertPermission(actor, "reports:view_commercial")` — somente `ADMIN` com 2FA verificado na sessão — e `Cache-Control: no-store`; erros `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`/`TWO_FACTOR_REQUIRED`; nenhum código novo de `ErrorCode`):
  - **`GET /api/admin/reports/overview`** (query `reportQuerySchema`) → `AdminReportOverview`:
    - **R1** `grossRevenueCents` = Σ `total_cents` dos pedidos PAID por `paid_at`; `discountsCents` = Σ `discount_cents` (PAID); `refundsCents`/`chargebacksCents` = Σ `total_cents` de REFUNDED/CHARGEBACK por `paid_at`; `netRevenueCents = gross − refunds − chargebacks`; `paidOrdersCount`; `averageTicketCents = gross ÷ paidOrdersCount`.
    - **R4** `createdOrdersCount` (todos os pedidos por `created_at`); `paidCreatedOrdersCount` (PAID por `created_at`); `conversionRatePct = paidCreated ÷ created × 100`; `failedOrdersCount`; `pendingOrdersCount`; `abandonedPendingCount` = PENDING criado no período há mais de 24 h em relação a `now`.
    - **R6** `granularity` + `series` = `[{ bucket: "AAAA-MM-DD", revenueCents, paidOrdersCount }]` agrupada por `date_trunc(granularity, paid_at AT TIME ZONE 'UTC')` (somente PAID).
  - **`GET /api/admin/reports/sales`** → `AdminReportSales` (R2): `products` por produto (`order_items.unit_price_cents × quantity` de pedidos PAID; `sharePct`, `unitsSold`, `ordersCount`, `previousRevenueCents`, `deltaPct`) — união período atual ∪ comparação (produto que zerou aparece com receita 0 e Δ −100%); `metrics.productRevenueCents` e `metrics.unitsSold`. Observação: a receita por item é bruta do desconto no nível do pedido (`orders.discount_cents` não é rateado).
  - **`GET /api/admin/reports/subscriptions`** → `AdminReportSubscriptions` (R7/R8): `mrrCents` = Σ preço mensal normalizado (`MONTHLY` → `price_cents`; `ANNUAL` → `ROUND(price_cents / 12)`; `ONE_TIME` → 0) das assinaturas ativas em `to`; `arrCents = MRR × 12`; `activeSubscriptionsCount`/`trialingSubscriptionsCount`/`pastDueSubscriptionsCount`; `cancelAtPeriodEndCount`; `newSubscriptionsCount` (`created_at` no período); `canceledSubscriptionsCount` (`status = 'CANCELED'` com `updated_at` no período — o schema não tem `canceled_at`, aproximação documentada); `canceledMrrCents`; `churnRatePct = canceladas ÷ ativas no início × 100`; `revenueChurnRatePct = MRR cancelado ÷ MRR inicial × 100`; `cohorts` (`month` = mês UTC de `created_at` → `total`, `active` = `ACTIVE` hoje, `retentionPct`). Base "ativa em T" reconstruída por `created_at <= T AND (status = 'ACTIVE' OR (status IN ('CANCELED','EXPIRED') AND updated_at > T))` (não há histórico de status, aproximação documentada).
  - **`GET /api/admin/reports/abc`** (`dimension=customer|product` + período) → `AdminReportAbc` (R10/R11): `items` ranqueados (`rank`, `entityId`, `name` e `email` para cliente / `titlePt` e `titleIt` para produto, `revenueCents`, `ordersCount`, `sharePct`, `cumulativePct`, `abcClass`, `previousRevenueCents`, `deltaPct`), `classes` (resumo A/B/C) e `metrics.totalRevenueCents`/`entitiesCount` comparados. Corte (`src/domain/admin/abc-curve.ts`): entidades com receita > 0 ordenadas por receita decrescente (desempate por id); classe definida pelo acumulado **anterior** ao item — `A` enquanto `< 80%` do total, `B` enquanto `< 95%`, `C` no restante (a classe A fecha em até 80%; um item que sozinho supere 80% é A). Cliente = pedidos PAID por `user_id`; produto = itens de pedidos PAID.
  - **`GET /api/admin/reports/coupons`** → `AdminReportCoupons` (R5): pedidos PAID com `coupon_id`/`campaign_id` no período — `metrics` (`couponOrdersCount`, `couponDiscountCents`, `couponRevenueCents`, `couponRevenueSharePct = couponRevenue ÷ receita PAID total`), `coupons` (`couponId`, `code`, `ordersCount`, `discountCents`, `revenueCents`, `averageTicketCents`, `previousRevenueCents`, `deltaPct`) e `campaigns` (`campaignId`, `name`, …) — união atual ∪ comparação.
  - **`GET /api/admin/reports/export`** (`reportExportQuerySchema`: `kind` ∈ `overview` | `sales` | `subscriptions` | `subscriptions-cohorts` | `abc-customer` | `abc-product` | `coupons`; `format` só `csv`, padrão; período/granularidade) → `200 text/csv; charset=utf-8` com `Content-Disposition: attachment; filename="relatorio-<kind>-<AAAAMMDD>-<AAAAMMDD>.csv"`, `Cache-Control: no-store` e `X-Content-Type-Options: nosniff`. Serialização `toCsv` (`src/domain/admin/report-csv.ts`): RFC 4180 (vírgula, CRLF, aspas duplicadas) e proteção anti-fórmula (texto iniciado por `=`, `+`, `-`, `@`, tab ou CR recebe prefixo `'`; números saem sem prefixo). Cabeçalhos estáveis em `snake_case` (`product_id`, `revenue_cents`, …); `overview` exporta a série e `subscriptions` exporta as métricas (`metric,value,previous,delta_pct`).
  - **`GET /api/admin/subscriptions`** (T11.2; `adminSubscriptionsListQuerySchema` `.strict()`: `q` ≤ 120, `status` ∈ `TRIALING|ACTIVE|PAST_DUE|CANCELED|EXPIRED`, `page` ≥ 1, `pageSize` 1..100 padrão 20) → `AdminPagedResult<AdminSubscriptionRecord>` = `{ items, total, page, pageSize }`, item `{ id, userId, userName, userEmail, productId, productTitlePt, productTitleIt, status, priceCents, billingInterval, currentPeriodStart, currentPeriodEnd, cancelAtPeriodEnd, createdAt, updatedAt }`; busca `ILIKE` em nome/e-mail do assinante ou título PT/IT do produto (curingas escapados), ordenação `created_at DESC, id DESC`, títulos em lote (sem 1+N).
- **Serviço/repositório:** `AdminReportsService` (`src/application/admin/admin-reports.service.ts`, exposto como `adminReportsService` no `admin.container.ts`) + `PgAdminReportsRepository` (`src/infrastructure/admin/pg-admin-reports.repository.ts`); `listSubscriptions` em `AdminService`/`PgAdminRepository` (como as demais listagens do Estúdio).
- **Testes:** `tests/unit/report-period.test.ts`, `report-metrics.test.ts`, `abc-curve.test.ts`, `report-csv.test.ts`, `admin-reports-service.test.ts`, `admin-subscriptions.test.ts`, `admin-reports-route.test.ts`, `tests/contract/admin-reports-contracts.test.ts` e `tests/integration/admin-reports.integration.test.ts` (janela isolada em 2030: R1/R2/R4/R5/R6/R7/R8/R10/R11, período sem dados, export CSV e lista de assinaturas).
- **UI (parte 2/2 — `/admin/comercial`):** abas `reports` (`CommercialReportsPanel` — barra de período com presets `current_month`/`previous_month`/`last_90_days`/`quarter`/`month`/`custom` + granularidade `auto|day|week|month`, cards KPI `valor × anterior × Δ%`, série em barras, tabelas de vendas/ABC e resumo de assinaturas/coortes) e `subscriptions` (`CommercialSubscriptionsPanel` — `useAdminPagedList` sobre `GET /api/admin/subscriptions`, busca debounced, filtro de status e paginação; 1ª página pré-carregada no Server Component). `src/components/admin/commercial/reports/report-ui.ts` é puro: monta queries (`reportPeriodQueryParams`, `buildReportApiUrl`, `buildReportExportUrl`, `buildReportRequestUrls`), valida `custom` (`to >= from`) e formata Δ%/moeda/percentual/datas em UTC. Export CSV é link direto (`?kind=…&format=csv` + mesmos parâmetros do período). Ambas as abas exigem `reports:view_commercial` nas rotas (ADMIN com 2FA) — o restante do Comercial segue em `billing:manage_finance_settings`. Testes: `tests/unit/commercial-reports-ui.test.ts` (22) e `tests/e2e/admin-commercial.spec.ts` (1, inclui axe moderate+).

---

### 2.19 Comercial — Produtos (casca vendável) e Kanban de Leads (`admin` / `leads` — Estúdio IA v2, Fase 4, `juliapontes#111`)

- **Migração `0023_comercial_products_leads`** (`npx drizzle-kit generate --name comercial_products_leads` → SQL conferido → `npx drizzle-kit migrate`): enum `product_sellable_enum` (`MATERIAL`, `LESSON`, `COURSE`, `FORMATION`, `LIVE_CLASS`, `SUBSCRIPTION_PLAN`, `LESSON_PACK_101`); em `products` as colunas `sellable_type` (nullable nas linhas legadas) + `sellable_id` (nullable) com índice `products_sellable_idx(sellable_type, sellable_id)` e índice único parcial `products_sellable_unique_idx(sellable_type, sellable_id) WHERE deleted_at IS NULL` (1 produto por entidade vendável); **backfill** de todo produto com linha em `courses` → `sellable_type = 'COURSE'`, `sellable_id = courses.id`; tabelas `lead_stages`, `leads` e `lead_notes` (§3.8 do DER) + **seed das 5 etapas padrão** (`Novo`, `Contatado`, `Proposta`, `Cliente` com `isWon`, `Perdido` com `isLost`). `order_items` já aceita N itens por pedido (índice `order_items_order_id_idx`, sem unique por pedido) — Pedido 1-N Produtos coberto por teste de integração.
- **Permissão nova `commercial:manage_leads`** (`ADMIN` + 2FA, ausente de `EDITOR`), com `assertPermission` em todo o `LeadsService`.
- **Contratos (`productSellableTypeSchema` em `admin.contracts.ts` + `src/application/contracts/leads.contracts.ts`):** `createLeadStageSchema` / `updateLeadStageSchema` (nome 1..80, cor `#RRGGBB` opcional, `isWon`/`isLost` exclusivos, ao menos um campo no update), `reorderLeadStagesSchema` (`stageIds` = permutação de UUIDs sem repetição), `createLeadSchema` / `updateLeadSchema` (e-mail/telefone opcionais validados, `locale` padrão `pt`; `stageId` + `position` 0-based para mover/reordenar), `createLeadNoteSchema` (corpo 1..2000), `convertLeadSchema` (CPF validado por `isValidCpfOrCnpj`).
- **Produtos (`AdminService` + `PgAdminRepository`):** `upsertProductAndCourse` valida a casca (`validateSellable`): `FORMATION`/`LIVE_CLASS` → `422` (`sellableTypeUnavailable`); tipo com entidade exige alvo existente (`COURSE`→`courses`, `MATERIAL`→`support_materials` com `deleted_at IS NULL`, `LESSON`→`lessons`) → senão `422` (`sellableNotFound`); alvo já encapsulado por outro produto ativo → **`409 PRODUCT_ALREADY_EXISTS`** (`productAlreadyExists`), também garantido no banco pelo índice único parcial (`uniqueViolationConstraint` → 409). `SUBSCRIPTION_PLAN`/`LESSON_PACK_101` são configurados no produto (`sellable_id` nulo). Produto com `sellable_type` preenchido **não** cria/atualiza a linha legada de `courses`; `sellableType` ausente mantém o comportamento legado. `listSellableOptions` (exige `lms:manage_courses`) devolve `{ courses, materials, lessons }` com títulos PT/IT para o seletor do formulário; `GET /api/admin/courses` inclui `sellableType`/`sellableId` em cada produto.
- **Leads (`src/application/leads/leads.service.ts` + `PgLeadsRepository` + `leads.container.ts`):**
  - `GET /api/admin/lead-stages` → `{ stages }`; `POST /api/admin/lead-stages` (`201 { stage }`, `position = max + 1`); `PATCH /api/admin/lead-stages/[stageId]` (`{ stage }`; `isWon: true` limpa `isLost` e vice-versa); `DELETE /api/admin/lead-stages/[stageId]` (`409 VALIDATION_ERROR` `adminStudio.leads.errors.stageHasLeads` quando há leads ativos; leads soft-deleted são reaproveitados na primeira etapa restante); `POST /api/admin/lead-stages/reorder` `{ stageIds }` → `{ stages }` (`422` `reorderMismatch` fora de permutação exata).
  - `GET /api/admin/leads` → `{ leads }` (ativos, ordenados por etapa/posição); `POST /api/admin/leads` → `201 { lead }` (anexa ao fim da etapa informada ou da primeira por `position`; `422` `stageNotFound`/`noStages`); `GET /api/admin/leads/[leadId]` → `{ lead }` (`LeadDetailRecord` com `notes`); `PATCH /api/admin/leads/[leadId]` → `{ lead }` (dados pessoais, `source`, `statusNote`; `stageId`/`position` renumeram as etapas envolvidas na mesma transação; etapa inexistente → `422`); `DELETE /api/admin/leads/[leadId]` → soft delete (`deleted_at`); `POST /api/admin/leads/[leadId]/notes` → `201 { note }` (autor = ator); `POST /api/admin/leads/[leadId]/convert` `{ cpf }` → `{ lead, client }`: exige `commercial:manage_leads` e delega ao fluxo de Clientes (`AdminService.createClient`, que revalida `clients:manage`), grava `converted_user_id`/`converted_at` e move o lead ao fim da primeira etapa `isWon` em uma transação (lead já convertido → `409` `alreadyConverted`; sem e-mail → `422` `emailRequired`).
- **UI:** `/admin/comercial/produtos` (`ProductsClient` + `ProductForm` — lista com entidade vinculada/formato/preço/parcelas/créditos/status e formulário inline; exige `lms:manage_courses`) e `/admin/comercial/leads` (`LeadsKanbanClient` + `LeadsBoard` + `NewLeadForm` + `LeadDrawer` — colunas = etapas com editar/reordenar/excluir, cards com mover por `select` acessível e subir/descer, drawer com dados pessoais, origem, status, histórico, conversão e exclusão). i18n `adminStudio.products.*`, `adminStudio.leads.*` e `adminStudio.enums.productSellable.*` em pt/it.
- **Erros estáveis:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`/`TWO_FACTOR_REQUIRED`, `404 NOT_FOUND`, `409 PRODUCT_ALREADY_EXISTS` (produto), `409`/`422 VALIDATION_ERROR` (etapas/leads/conversão).
- **Testes:** `tests/contract/leads-contracts.test.ts`, `tests/unit/leads-service.test.ts`, `tests/unit/leads-route.test.ts`, `tests/unit/products-sellable.test.ts`, `tests/unit/commercial-ui.test.ts`, `tests/integration/leads.integration.test.ts`, `tests/integration/products-sellable.integration.test.ts`; e `tests/e2e/admin-studio.spec.ts` (§5b/§5c).

---

### 2.20 Newsletter do Site (`newsletter`, `admin` — Estúdio IA v2, Fase 5, `juliapontes#113`)

- **Migração `0024_newsletter_subscribers`** (`npx drizzle-kit generate --name newsletter_subscribers` → SQL conferido → `npx drizzle-kit migrate`): enum `newsletter_status` (`PENDING`, `CONFIRMED`, `UNSUBSCRIBED`) + tabela `newsletter_subscribers` (`id`, `email`, `locale`, `status` padrão `PENDING`, `consent_at` padrão `now()`, `confirmed_at`, `unsubscribed_at`, `source`) + índice único funcional **`newsletter_subscribers_email_unique_idx`** em `lower(email)` (§3.9 do DER).
- **Permissão nova `content:manage_newsletter`** (`ADMIN` + 2FA; ausente de `EDITOR`/`STUDENT`), exigida por `listAdmin`/`exportCsv` e pela página `/admin/site/newsletter`. Sem novo `ErrorCode`.
- **Token assinado sem estado** (`src/domain/newsletter/token.ts`): `base64url(JSON{e,x,p}) + "." + HMAC-SHA256(secret, "purpose:email:exp", base64url)`; segredo derivado de `SESSION_SECRET` (`resolveCryptoSecrets`). Finalidades `confirm` (TTL 24 h) e `unsubscribe` (TTL 365 dias); a verificação compara a assinatura em tempo constante (`timingSafeEqual`) antes de conferir finalidade e expiração. Token de uma finalidade não vale para a outra.
- **Contratos** (`src/application/contracts/newsletter.contracts.ts`, todos `.strict()`): `newsletterSubscribeSchema` (`email` 5..254 válido, `locale` padrão `pt`, `source` opcional 1..80), `newsletterTokenSchema` (`token` 16..4096), `newsletterConfirmQuerySchema` (idem via query), `newsletterListQuerySchema` (`search` ≤ 120, `status`, `page` ≥ 1, `pageSize` 1..100 padrão 20), `newsletterExportQuerySchema` (`search`, `status`) + parsers `parseNewsletter{List,Export,Confirm}QueryFromSearchParams`.
- **Serviço** `NewsletterService` (`src/application/newsletter/newsletter.service.ts` + `PgNewsletterRepository` + `newsletter.container.ts`):
  - `subscribe(email, locale, source)` — normaliza (`trim`/lowercase), `upsertPending` transacional (`INSERT … ON CONFLICT DO NOTHING`; conflito → `SELECT … FOR UPDATE`; `PENDING`/`UNSUBSCRIBED` renovam `consent_at`/`locale`/`source` e limpam `confirmed_at`/`unsubscribed_at`; **`CONFIRMED` nunca é rebaixado por POST anônimo** e não reenvia e-mail) e envia `sendNewsletterConfirmationEmail` (Resend, bilíngue; em dev local sem chave o link vai para o log `email.dev_link`) com `confirmUrl = ${APP_URL}/<locale>/newsletter/confirmar?token=…`.
  - `confirm(token)` — `PENDING → CONFIRMED` (CAS `WHERE status='PENDING'`, grava `confirmed_at`), idempotente para `CONFIRMED`; devolve `unsubscribeToken` (365 dias) para o descadastro pós-confirmação; token inválido/expirado → `400 VALIDATION_ERROR` (`newsletter.errors.invalidToken`); inscrito `UNSUBSCRIBED` → `400 VALIDATION_ERROR` (`newsletter.errors.unsubscribed` — revogação soberana).
  - `unsubscribe(token)` — `≠ UNSUBSCRIBED → UNSUBSCRIBED` (CAS, grava `unsubscribed_at`), idempotente.
  - `listAdmin(actor, { search, status, page, pageSize })` → `{ items, total, page, pageSize, counts: { total, pending, confirmed, unsubscribed } }` (busca `ILIKE` por e-mail com curingas escapados; ordenação `consent_at DESC, id DESC`; contadores globais via `GROUP BY status`).
  - `exportCsv(actor, { search, status })` → `text/csv; charset=utf-8`, `filename = newsletter-inscritos-AAAAMMDD.csv`, serialização `toCsv` (`src/domain/admin/report-csv.ts`): RFC 4180 + anti-fórmula (texto iniciado por `=`, `+`, `-`, `@`, tab ou CR recebe `'`); colunas `email,locale,status,source,consent_at,confirmed_at,unsubscribed_at`.
- **Rotas** (públicas com rate limit + `Cache-Control: no-store`; erros `400 VALIDATION_ERROR`, `401`, `403`, `429 RATE_LIMITED` com `Retry-After`, `502`/`500`):
  - `POST /api/newsletter/subscribe` (mesma origem `Sec-Fetch-Site`/`Origin`; rate limit `newsletterSubscribe` 10/15 min por IP) → `201 { received: true }` (resposta neutra — não revela se o e-mail já estava confirmado).
  - `GET /api/newsletter/confirm?token=…` (rate limit `newsletterConfirm` 30/min por IP) → `200 { status: "CONFIRMED", unsubscribeToken }`.
  - `POST /api/newsletter/unsubscribe { token }` (mesma origem; rate limit `newsletterUnsubscribe` 20/15 min por IP) → `200 { status: "UNSUBSCRIBED" }`.
  - `GET /api/admin/newsletter` (admin; `content:manage_newsletter` verificado no serviço) → `NewsletterAdminListResult` (`{ items, total, page, pageSize, counts }`).
  - `GET /api/admin/newsletter/export` (admin; `content:manage_newsletter`) → `200 text/csv; charset=utf-8` com `Content-Disposition: attachment; filename="newsletter-inscritos-AAAAMMDD.csv"`, `Cache-Control: no-store` e `X-Content-Type-Options: nosniff`.
- **UI pública:** formulário `NewsletterForm` (`src/components/editorial/NewsletterForm.tsx`, estados sucesso/erro, validação acessível com `FieldError id="newsletter-email-error"`) no rodapé (`SiteFooter`, `source="footer"`, variante compacta — `showNewsletter` permite ocultar quando a página já tem o formulário principal) e na página `/newsletter` (`src/app/[locale]/newsletter/page.tsx`, `source="page"`); `/newsletter/confirmar?token=…` (`NewsletterConfirmClient`) confirma via API, mostra o resultado e oferece "Cancelar inscrição" (`POST /api/newsletter/unsubscribe` com o token de descadastro). i18n pt/it no namespace `newsletter` (allowlist `PUBLIC_CLIENT_NAMESPACES` + chaves `footer.newsletterTitle`/`newsletterBody`).
- **UI admin:** `/admin/site/newsletter` (substitui o stub da Fase 1) → `NewsletterPanel` (`src/components/admin/site/NewsletterPanel.tsx`): 4 cards de contadores por status, busca debounced por e-mail, filtro de status, tabela paginada (com `<caption>` e `<th scope="col">`) e link "Exportar CSV" com os filtros atuais; exige `content:manage_newsletter`. i18n `adminStudio.newsletter.*` em pt/it.
- **Testes:** `tests/unit/newsletter-token.test.ts`, `tests/unit/newsletter-service.test.ts`, `tests/unit/newsletter-route.test.ts`, `tests/contract/newsletter-contracts.test.ts`, `tests/integration/newsletter.integration.test.ts` (PostgreSQL real: unique em `lower(email)`, máquina de estados, listAdmin/export/RBAC) e `tests/e2e/admin-studio.spec.ts` (§5d: formulário público → linha "Pendente" no painel + axe).

---

### 2.21 Ensino — Relações Reutilizáveis (`teaching`, `admin` — Estúdio IA v2, M2/Fase 6a, `juliapontes#115`)

- **Migração `0025_ensino_relacoes_reutilizaveis`** (`npx drizzle-kit generate --name ensino_relacoes_reutilizaveis` → SQL conferido → `npx drizzle-kit migrate`): enums `teaching_entity_type` (`SUPPORT_MATERIAL`, `LESSON`, `QUESTION`, `ASSESSMENT`, `MODULE`, `COURSE`, `FORMATION`), `content_link_parent` (`LESSON`, `MODULE`, `COURSE`, `FORMATION`) e `content_link_child` (`SUPPORT_MATERIAL`, `ASSESSMENT`); tabelas `course_modules` (PK `(course_id, module_id)`, índice `(course_id, position)`), `module_lessons` (PK `(module_id, lesson_id)`, índice `(module_id, position)`), `content_links` (unique `content_links_unique_idx(parent_type, parent_id, child_type, child_id)`, índices `content_links_parent_pos_idx` e `content_links_child_idx`), `formations` (slug unique), `formation_translations` (unique `(formation_id, locale)`), `formation_courses` (PK `(formation_id, course_id)`, índice `(formation_id, position)`) e `prerequisites` (unique `(entity_type, entity_id, prerequisite_type, prerequisite_id)`, índices por entidade e por pré-requisito, `CHECK prerequisites_not_self`); `modules` ganha `slug` (unique `modules_slug_unique_idx`), `status content_status DEFAULT 'DRAFT'`, `deleted_at` e `course_id` vira legado nullable; `quizzes.lesson_id` vira nullable (Quiz novo = `assessments.kind = 'QUIZ'`). **Backfills**: `modules.course_id` → `course_modules` e `module_items` (`LESSON`) → `module_lessons` (`ON CONFLICT DO NOTHING`); nada de `DROP` (§3.10 do DER).
- **Migração de dados `0026_migrar_module_items_para_content_links`** (`npx drizzle-kit generate --custom --name migrar_module_items_para_content_links` → SQL manual → `npx drizzle-kit migrate`; sem mudança de schema, snapshot 0026 encadeado ao 0025): backfill idempotente (`ON CONFLICT DO NOTHING`) de `module_items` para as tabelas canônicas — `LESSON` → `module_lessons`; `MATERIAL` → `content_links(parent_type='MODULE', child_type='SUPPORT_MATERIAL')`; `QUIZ`/`EXERCISE_LIST` → `content_links(parent_type='MODULE', child_type='ASSESSMENT')`, preservando `id`/`created_at`/`position`. Todo `module_items` tem pai MODULE (a tabela não referencia aulas), então nenhum vínculo `parent_type='LESSON'` é inventado.
- **Permissão nova `lms:manage_curriculum`** (`ADMIN` + 2FA; ausente de `EDITOR`/`STUDENT`), exigida por todas as escritas/leituras administrativas de Formações, Módulos, `content_links` e Pré-requisitos.
- **Domínio puro** `src/domain/teaching/prerequisite-graph.ts`: `hasPrerequisiteCycle(edges)` (Kahn iterativo, O(V+E), detecta auto-laço, ciclos de 2+ nós e componentes desconexos; mesmo id em tipos diferentes são nós distintos) e `wouldCreatePrerequisiteCycle(edges, candidate)` — TDD em `tests/unit/prerequisite-graph.test.ts`.
- **Contratos** (`src/application/contracts/teaching.contracts.ts`, todos `.strict()`): `upsertFormationSchema` (`slug` + `pt`/`it` com `title`/`summary`/`description`, ao menos uma tradução; `status` não é aceito — publicar é ação própria), `formationActionSchema` (`publish` | `add_course` | `remove_course` | `reorder_courses`), `upsertModuleSchema` (`titlePt`/`titleIt`, `slug` opcional, `status` default `DRAFT`, `position` default `1`), `moduleActionSchema` (`link_course` | `unlink_course`), `linkModuleLessonSchema`, `linkContentSchema`, `contentLinksQuerySchema`, `addPrerequisiteSchema` (`blocksAccess` default `false`), `prerequisitesQuerySchema`.
- **Serviços** (`src/application/teaching/` + `PgTeachingRepository` + `teaching.container.ts`):
  - `FormationsService`: `list`/`getById`/`upsert`/`remove` (soft delete) + `addCourse`/`removeCourse`/`reorderCourses`/`publish`. `publish` exige **≥ 2 cursos** (`MIN_FORMATION_COURSES = 2` → `422 FORMATION_MIN_COURSES`, revalidado dentro da transação com `SELECT … FOR UPDATE`); remover curso de formação `PUBLISHED` que a deixaria com < 2 cursos também retorna `422 FORMATION_MIN_COURSES`; `reorderCourses` exige permutação exata dos cursos vinculados (`422`); slug duplicado → `409` (`adminStudio.errors.slugAlreadyExists`).
  - `ModulesService`: CRUD standalone (`modules.course_id` fica `null`; soft delete) + `linkLesson`/`unlinkLesson` (canônico `module_lessons` **espelhado** em `module_items` `LESSON` na mesma transação; posição ausente = fim) + `linkToCourse`/`unlinkFromCourse` (`course_modules`, módulo reutilizável em N cursos).
  - `ContentLinksService`: `link(parentType, parentId, childType, childId, position)` valida existência do pai e do filho (`404`), duplicado → `409` (`teaching.errors.contentLinkExists`); `unlink(id)`; `list(parentType, parentId)` ordenado por `position`.
  - `PrerequisitesService`: `add` valida auto-referência (`422 VALIDATION_ERROR` `teaching.errors.prerequisiteSelf`), existência das duas entidades (`404`), ciclo via `wouldCreatePrerequisiteCycle` sobre todas as arestas (`422 PREREQUISITE_CYCLE`) e duplicidade (`409 teaching.errors.prerequisiteExists`, também pelo unique do banco); `remove`; `list`; `checkAccess(actor, entityType, entityId)` → `403 PREREQUISITE_NOT_MET` (`details.prerequisites = [{ type, id }]`) quando há pré-requisito `blocks_access = true` não concluído (anônimo não é avaliado).
  - **Gate no acesso do aluno** (dependência opcional `PrerequisiteGatePort` injetada nos containers): `LmsService.getCourseWorkspace` bloqueia a aula ativa para `STUDENT` (`ADMIN`/`EDITOR` em preview passam); `AssessmentsService.startAssessment` bloqueia a avaliação para `STUDENT`; `ContentService.downloadFreeResource` bloqueia o material para `STUDENT`. Conclusão avaliada: `LESSON` via `lesson_progress.completed_at`; `ASSESSMENT` via `assessment_attempts.passed`; `MODULE`/`COURSE`/`FORMATION` = todas as aulas exigidas concluídas (`module_lessons` ∪ `module_items`, `course_modules` ∪ legado `modules.course_id`, `formation_courses`); `SUPPORT_MATERIAL`/`QUESTION` não têm rastreamento de conclusão por aluno nesta fase → advisory (`DT-09`).
  - **Leituras canônicas**: `getCourseWorkspace`/`getStudentDashboard`/`upsertLessonProgress`/`lessonCourseLinks` e `listLessonIdsByModule` passam a ler `course_modules`/`module_lessons` em união com o legado (`modules.course_id`/`module_items`), sem duplicar — um módulo vinculado via `linkToCourse` aparece no workspace do curso e os cursos vinculados entram na posse da aula (entitlement).
- **Taxonomia N-N ampliada**: `upsertSupportMaterialSchema`, `upsertQuestionSchema`, `upsertAssessmentSchema` e `upsertLessonContractSchema`/`upsertLibraryLessonContractSchema` aceitam `disciplineIds[]` (default `[]`; validado como disciplina existente e não excluída → `422 adminStudio.errors.disciplineNotFound`) além de `categoryIds[]`/`tagIds[]`; os registros devolvidos (`SupportMaterialRecord`, `QuestionBankItemRecord`, `AssessmentRecord`, `AdminLibraryLessonRecord`) expõem `disciplineIds` (e `categoryIds`/`tagIds` nas aulas). A coluna única legada `discipline_id` permanece.
- **Rotas** (todas com `Cache-Control: no-store`, mesma origem em mutações, erros `400 VALIDATION_ERROR`, `401`, `403 FORBIDDEN`/`TWO_FACTOR_REQUIRED`, `404 NOT_FOUND`, `409`, `422`):
  - `GET /api/admin/formations` → `{ formations }`; `POST /api/admin/formations` (`201`/`200` com `id`) → `{ formation }`; `GET /api/admin/formations/[formationId]` → `{ formation }`; `PATCH /api/admin/formations/[formationId]` (`formationActionSchema`) → `{ formation }`; `DELETE` → `{ ok: true }`.
  - `GET /api/admin/modules` → `{ modules }`; `POST /api/admin/modules` → `{ module }`; `GET /api/admin/modules/[moduleId]` → `{ module }`; `PATCH /api/admin/modules/[moduleId]` (`link_course` | `unlink_course`) → `{ ok: true }`; `DELETE` → `{ ok: true }`; `GET /api/admin/modules/[moduleId]/lessons` → `{ lessons }`; `POST` `{ lessonId, position? }` (`201 { ok: true }`); `DELETE ?lessonId=<uuid>` → `{ ok: true }`.
  - `GET /api/admin/prerequisites?entityType=…&entityId=…` → `{ prerequisites }`; `POST /api/admin/prerequisites` → `201 { prerequisite }`; `DELETE /api/admin/prerequisites/[prerequisiteId]` → `{ ok: true }`.
  - `GET /api/admin/content-links?parentType=…&parentId=…` → `{ links }`; `POST /api/admin/content-links` → `201 { link }`; `DELETE /api/admin/content-links?id=<uuid>` → `{ ok: true }`.
- **Testes:** `tests/unit/prerequisite-graph.test.ts`, `tests/contract/teaching-contracts.test.ts`, `tests/unit/teaching-services.test.ts`, `tests/unit/teaching-routes.test.ts`, `tests/unit/prerequisite-gate.test.ts` e `tests/integration/teaching-relations.integration.test.ts` (aceite a–f: formação 2 cursos publica/1 falha, módulo em 2 cursos + workspace, material em curso e aula, pré-requisito circular rejeitado, gate 403 × advisory, disciplina N-N em aula e curso).
