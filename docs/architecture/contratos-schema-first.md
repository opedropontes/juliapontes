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
- `POST /api/auth/register`: `{ name, email, password (min 12 chars), preferredLocale: 'pt' | 'it', acceptedTerms: true, marketingOptIn: boolean, turnstileToken }`
- `POST /api/auth/login`: `{ email, password, turnstileToken }` → define cookie `HttpOnly; Secure; SameSite=Lax; Path=/`
- `POST /api/auth/2fa/verify`: `{ code: /^\d{6}$/ | backupCode }` → marca `two_factor_verified_at` na sessão atual
- `POST /api/account/lgpd/export`: gera JSON com dados pessoais do titular autenticado
- `POST /api/account/lgpd/delete`: exige reautenticação + executa anonimização PII preservando registros fiscais obrigatórios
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
  - Comercial, Configurações & Chaves de Mídia (`ADMIN` + 2FA): `GET`/`POST /api/admin/coupons`, `PATCH /api/admin/coupons/[couponId]`, `GET /api/admin/students`, `POST /api/admin/enrollments/manual`, `PATCH /api/admin/enrollments/[entitlementId]`, `PATCH /api/admin/users/[userId]/role`, `GET`/`PUT /api/admin/settings`, `PUT`/`DELETE /api/admin/integrations/media/[provider]`.
