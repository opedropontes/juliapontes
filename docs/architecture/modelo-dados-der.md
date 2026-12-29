# Modelo de Dados (DER) — PostgreSQL LTS + `pgvector`

## 1. Convenções Globais do Banco

- **Identificadores:** `UUIDv7` (`uuid` com ordenação temporal para excelente localidade de índice B-Tree).
- **Datas e Fusos:** **sempre** `timestamptz` em **UTC** (conversão para fuso do usuário apenas na camada de apresentação).
- **Valores Monetários:** **sempre** inteiros em **centavos (`integer` / `amount_cents`)** com `currency` (`'BRL'`), nunca `float`/`double`.
- **Idiomas:** enum `locale` (`'pt' | 'it'`); conteúdo traduzível armazenado em tabelas `*_translations` com chave única `(parent_id, locale)`.
- **Exclusão Lógica & LGPD:** `deleted_at` (`timestamptz`) nas 15 tabelas de negócio, conteúdo, ensino, comercial e agenda definidas na ADR-0010 (`products`, `blog_posts`, `support_materials`, `free_resources`, `media_assets`, `question_bank_items`, `assessments`, `disciplines`, `categories`, `tags`, `commercial_rules`, `offer_campaigns`, `coupons`, `availability_rules`, `availability_blocks`) e em `institutional_pages` (ADR-0011) — toda leitura pública filtra `deleted_at IS NULL`. A rotina dedicada de **anonimização PII** em `users` (`anonymized_at`) preserva obrigações fiscais de pedidos por 5 anos.
- **Migrações Seguras:** todas as alterações seguem o padrão **Expand-and-Contract** via Drizzle migrations (reversíveis, sem `DROP` destrutivo acoplado a deploy de código).
- **Inventário:** 84 tabelas (migrações `0000`–`0025`; inclui `entity_disciplines` da 0022, `lead_stages`/`leads`/`lead_notes` da 0023, `newsletter_subscribers` da 0024 e `course_modules`/`module_lessons`/`content_links`/`formations`/`formation_translations`/`formation_courses`/`prerequisites` da 0025); todas representadas no diagrama da §2 e detalhadas na §3.

---

## 2. Diagrama Entidade-Relacionamento (DER)

```mermaid
erDiagram
    %% Identidade, sessao, RBAC e auditoria
    USERS ||--o{ SESSIONS : "possui"
    USERS ||--o{ OAUTH_ACCOUNTS : "vincula"
    USERS ||--o| TOTP_CREDENTIALS : "protege_admin"
    USERS ||--o{ EMAIL_VERIFICATION_TOKENS : "verifica_email"
    USERS ||--o{ PASSWORD_RESET_TOKENS : "redefine_senha"
    USERS |o--o{ AUDIT_LOGS : "audita"
    USERS |o--o{ CONSENT_RECORDS : "consente"
    AUTH_RATE_LIMITS

    %% Catalogo, checkout e entitlements
    USERS ||--o{ ORDERS : "realiza"
    USERS ||--o{ SUBSCRIPTIONS : "assina"
    USERS ||--o{ ENTITLEMENTS : "detem_acesso"
    USERS ||--o{ LESSON_CREDIT_LEDGER : "movimenta"
    USERS ||--o{ PRIVATE_LESSON_BOOKINGS : "agenda"
    USERS ||--o{ AI_CONVERSATIONS : "conversa"
    USERS ||--o{ AI_USAGE_QUOTAS : "consome"
    USERS |o--o{ LEADS : "converte"
    LEAD_STAGES ||--o{ LEADS : "organiza"
    LEADS ||--o{ LEAD_NOTES : "historiza"

    DISCIPLINES |o--o{ PRODUCTS : "classifica"
    COMMERCIAL_RULES |o--o{ PRODUCTS : "define_condicoes"
    COMMERCIAL_RULES |o--o{ OFFER_CAMPAIGNS : "sobrepoe_regra"
    PRODUCTS ||--o{ PRODUCT_TRANSLATIONS : "traduz"
    PRODUCTS ||--o| COURSES : "entrega_curso"
    PRODUCTS ||--o{ COHORTS : "abre_turma"
    PRODUCTS ||--o{ ORDER_ITEMS : "compoe"
    PRODUCTS ||--o{ ENTITLEMENTS : "libera"
    PRODUCTS ||--o{ RAG_DOCUMENTS : "alimenta_ia"

    COUPONS ||--o{ ORDERS : "aplica_desconto"
    OFFER_CAMPAIGNS |o--o{ ORDERS : "aplica_campanha"
    ORDERS ||--o{ ORDER_ITEMS : "contem"
    ORDERS ||--o{ ENTITLEMENTS : "concede"
    SUBSCRIPTIONS ||--o{ ENTITLEMENTS : "mantem"
    PAYMENT_WEBHOOK_EVENTS

    %% LMS
    COURSES ||--o{ MODULES : "organiza"
    MODULES ||--o{ LESSONS : "contem"
    MODULES ||--o{ MODULE_ITEMS : "ordena"
    COURSES ||--o{ COURSE_MODULES : "reutiliza_modulo"
    MODULES ||--o{ COURSE_MODULES : "reutilizado_em"
    MODULES ||--o{ MODULE_LESSONS : "reutiliza_aula"
    LESSONS ||--o{ MODULE_LESSONS : "reutilizada_em"
    FORMATIONS ||--o{ FORMATION_TRANSLATIONS : "traduz"
    FORMATIONS ||--o{ FORMATION_COURSES : "agrupa"
    COURSES ||--o{ FORMATION_COURSES : "compoe"
    CONTENT_LINKS
    PREREQUISITES
    LESSONS ||--o{ LESSON_TRANSLATIONS : "traduz"
    LESSONS ||--o{ LESSON_ATTACHMENTS : "anexa_r2"
    LESSONS ||--o{ LESSON_PROGRESS : "acompanha"
    LESSONS ||--o{ LESSON_COMMENTS : "recebe"
    LESSONS ||--o| QUIZZES : "avalia"
    LESSONS ||--o| ASSIGNMENTS : "propoe"
    USERS ||--o{ LESSON_PROGRESS : "registra"
    USERS ||--o{ CERTIFICATES : "conquista"
    USERS ||--o{ LESSON_COMMENTS : "publica"
    USERS ||--o{ QUIZ_ATTEMPTS : "responde"
    USERS ||--o{ ASSIGNMENT_SUBMISSIONS : "envia"

    QUIZZES ||--o{ QUIZ_QUESTIONS : "lista"
    QUIZZES ||--o{ QUIZ_ATTEMPTS : "registra"
    ASSIGNMENTS ||--o{ ASSIGNMENT_SUBMISSIONS : "recebe"

    %% Taxonomia compartilhada, materiais, banco de perguntas e avaliacoes
    DISCIPLINES |o--o{ CATEGORIES : "agrupa"
    CATEGORIES ||--o{ ENTITY_CATEGORIES : "categoriza"
    TAGS ||--o{ ENTITY_TAGS : "etiqueta"
    DISCIPLINES |o--o{ SUPPORT_MATERIALS : "classifica"
    MEDIA_ASSETS |o--o{ SUPPORT_MATERIALS : "capa"
    SUPPORT_MATERIALS ||--o{ SUPPORT_MATERIAL_TRANSLATIONS : "traduz"
    DISCIPLINES |o--o{ QUESTION_BANK_ITEMS : "classifica"
    USERS |o--o{ QUESTION_BANK_ITEMS : "cria"
    QUESTION_BANK_ITEMS ||--o{ QUESTION_BANK_MEDIA : "midia"
    MEDIA_ASSETS |o--o{ QUESTION_BANK_MEDIA : "referencia"
    DISCIPLINES |o--o{ ASSESSMENTS : "classifica"
    ASSESSMENTS ||--o{ ASSESSMENT_ITEMS : "monta"
    QUESTION_BANK_ITEMS ||--o{ ASSESSMENT_ITEMS : "composta"
    ASSESSMENTS ||--o{ ASSESSMENT_RANDOM_RULES : "sorteia"
    ASSESSMENTS ||--o{ ASSESSMENT_ATTEMPTS : "registra"
    USERS |o--o{ ASSESSMENT_ATTEMPTS : "responde"
    COURSES |o--o{ ASSESSMENT_ATTEMPTS : "contexto"
    ASSESSMENT_ATTEMPTS ||--o{ ASSESSMENT_ESSAY_ANSWERS : "discursiva"
    QUESTION_BANK_ITEMS ||--o{ ASSESSMENT_ESSAY_ANSWERS : "avalia"
    USERS ||--o{ ASSESSMENT_ESSAY_ANSWERS : "envia"
    MODULE_ITEMS |o--o| LESSONS : "aponta_aula"
    MODULE_ITEMS |o--o| ASSESSMENTS : "aponta_avaliacao"
    MODULE_ITEMS |o--o| SUPPORT_MATERIALS : "aponta_material"

    %% Agenda 1-a-1 e creditos
    USERS |o--o{ AVAILABILITY_BLOCKS : "bloqueia"
    AVAILABILITY_RULES

    %% Conteudo e biblioteca de midia
    USERS |o--o{ MEDIA_ASSETS : "envia_midia"
    BLOG_POSTS ||--o{ BLOG_POST_TRANSLATIONS : "traduz"
    INSTITUTIONAL_PAGES ||--o{ INSTITUTIONAL_PAGE_TRANSLATIONS : "traduz"
    FREE_RESOURCES ||--o{ FREE_RESOURCE_TRANSLATIONS : "traduz"
    SITE_SETTINGS
    CONTACT_MESSAGES
    SITE_TEXTS
    NAVIGATION_ITEMS
    NEWSLETTER_SUBSCRIBERS
    USERS |o--o{ SITE_TEXTS : "atualiza_texto"

    %% RAG, tutor IA e integracoes
    RAG_DOCUMENTS ||--o{ RAG_CHUNKS : "fragmenta_pgvector"
    AI_CONVERSATIONS ||--o{ AI_MESSAGES : "armazena"
    INTEGRATION_SECRETS

    %% Infraestrutura interna
    OUTBOX_JOBS
    SYSTEM_HEARTBEATS
```

---

## 3. Detalhamento dos Domínios e Constraints Críticas

### 3.1 Identidade, Sessão, RBAC e Auditoria (`identity`)
- **`users`**: `id`, `email` (unique, citext/lowercase), `name`, `password_hash` (Argon2id, nullable se somente OAuth), `role` (`'ADMIN' | 'EDITOR' | 'STUDENT'`), `preferred_locale` (`'pt' | 'it'`), `email_verified_at`, `cpf_cnpj_encrypted` (opcional, coletado no checkout Asaas), `phone`, `birth_date` (`date`, `YYYY-MM-DD` — gate de idade LGPD art. 14, `null` para contas legadas/OAuth), `guardian_name`, `guardian_email`, `guardian_consent_at` (prova do consentimento de responsável legal para 13–17 anos; apagados na anonimização), `marketing_consent_at`, `anonymized_at`, `created_at`.
- **`sessions`**: `id` (hash SHA-256 do token do cookie), `user_id`, `expires_at`, `two_factor_verified_at`, `ip_hash`, `user_agent`, `revoked_at`.
- **`oauth_accounts`**: vínculos OAuth externos (ex.: Google OAuth 2.0 com PKCE) — `id`, `user_id`, `provider`, `provider_account_id`, `email`, `created_at`; unique `(provider, provider_account_id)`.
- **`totp_credentials`**: `user_id` (unique), `secret_encrypted` (AES-256-GCM), `backup_codes_hashed` (jsonb), `enabled_at`. **Regra:** usuários `ADMIN` sem `two_factor_verified_at` na sessão ficam bloqueados de acessar `/admin` e APIs administrativas (exceto tela de setup/verificação 2FA).
- **`audit_logs`**: `id`, `actor_user_id`, `action`, `resource_type`, `resource_id`, `metadata_safe` (sem PII), `ip_hash`, `created_at` (append-only).
- **`consent_records`**: `id`, `user_id` (nullable para visitante anônimo com `consent_token_hash`), `policy_version`, `locale`, `external_media_accepted`, `analytics_accepted`, `marketing_accepted`, `decided_at` (append-only para comprovação de consentimento/revogação perante ANPD/Garante).
- **`email_verification_tokens`** & **`password_reset_tokens`**: `id`, `user_id`, `token_hash` (unique SHA-256), `expires_at`, `used_at`, `created_at` (tokens descartáveis de uso único).
- **`auth_rate_limits`**: `key_hash` (PK HMAC-SHA256 — zero IP/e-mail bruto), `attempts`, `window_started_at`, `locked_until` (proteção anti-força-bruta persistida no PostgreSQL sem exigir Redis na OCI).
- **Retenção e expurgo (worker):** `RETENTION_POLICY` (`src/domain/identity/retention-policy.ts`) define 30 dias para `sessions` (expiradas/revogadas), `email_verification_tokens`, `password_reset_tokens` e `auth_rate_limits`, e 180 dias (6 meses) para `audit_logs`; o job `runRetentionPurge` em `src/worker/index.ts` (`WORKER_RETENTION_INTERVAL_MS`, default 1h) executa o expurgo físico via `PgRetentionRepository` (migração `0012` adiciona `birth_date`/guardião em `users` e os índices de apoio ao expurgo).

### 3.2 Conteúdo Bilíngue, Área Gratuita e Materiais de Apoio (`content`)
- **`blog_posts`** + **`blog_post_translations`**: `slug` (unique por `locale`), `discipline` (`'ITALIAN' | 'PORTUGUESE' | 'CULTURE'`), `status` (`'DRAFT' | 'PUBLISHED' | 'ARCHIVED'`), `title`, `excerpt`, `content_json` (Tiptap JSON), `seo_title`, `seo_description`, `cover_r2_key`, `published_at`, `deleted_at`.
- **`institutional_pages`** + **`institutional_page_translations`** (migração `0018`, ADR-0011 — item 2 do PO): páginas institucionais editáveis no Estúdio — `id`, `slug` (unique global, compartilhado entre PT e IT; índice `institutional_pages_slug_unique_idx`), `status` (`content_status`: `'DRAFT' | 'PUBLISHED' | 'ARCHIVED'`; índice `institutional_pages_status_idx`), `created_at`, `updated_at`, `deleted_at`. Traduções por idioma: `page_id` (FK `institutional_pages` `ON DELETE CASCADE`), `locale`, `title`, `summary`, `rich_content_json` (`RichTextDoc` validado por Zod — mesmo renderer do blog), `seo_title`, `seo_description`; unique `(page_id, locale)` (`institutional_page_translations_page_locale_unique_idx`). No soft delete o slug recebe sufixo `--del-<8hex>` (liberando o endereço para reuso) e a restauração devolve o original ou `-restaurado-<4hex>` (padrão ADR-0010). Leitura pública (`PgContentRepository`) filtra `status = 'PUBLISHED' AND deleted_at IS NULL` com fallback de tradução PT→IT; as rotas legadas `/sobre`, `/privacidade` e `/termos` usam o registro publicado quando existe e mantêm o JSX atual como fallback.
- **`free_resources`** + **`free_resource_translations`**: `resource_type` (`'VIDEO_LESSON' | 'PDF_GUIDE' | 'AUDIO' | 'EXERCISE_SHEET' | 'EXTERNAL_LINK'`), `access_gate` (`'PUBLIC' | 'FREE_ACCOUNT'` — padrão `'PUBLIC'`), `video_provider`, `video_external_id`, `r2_object_key`, `download_count`, `deleted_at`.
- **`media_assets`**: biblioteca central reutilizável de fotos, ilustrações, vídeos curtos, áudios e documentos editoriais — `id`, `kind` (`'IMAGE' | 'VIDEO_CLIP' | 'AUDIO_CLIP' | 'DOCUMENT'`), `source_provider` (`'UPLOAD' | 'UNSPLASH' | 'PEXELS' | 'PIXABAY'`), `external_id`, `r2_object_key` (unique), `file_name`, `mime_type`, `file_size_bytes` (`CHECK media_assets_size_positive`, `> 0`), `width`, `height`, `alt_pt`, `alt_it`, `author_name`, `author_url`, `license_label`, `uploaded_by_user_id` (nullable, FK `users`), `created_at`, `deleted_at`. Aceita também upload de **SVG** (`mime_type = 'image/svg+xml'`, ≤ 1 MB) para logo/favicon: o conteúdo passa por `sanitizeSvg` (allowlist de elementos/atributos) antes de persistir e é servido com CSP própria (`juliapontes#85`).
- **`support_materials`** + **`support_material_translations`**: biblioteca de materiais de apoio pedagógico (migração `0008`, ampliada pela `0009`) — `discipline_id` (nullable, FK `disciplines`), `legacy_discipline` (`content_discipline`, default `'ITALIAN'`), `cefr_level` (nullable, enum `cefr_level`), `level_label` (default `'A1–A2'`), `resource_type` (`free_resource_type`, inclui `'EXTERNAL_LINK'`), `is_free_area`, `free_access_gate`, `status` (`'DRAFT' | 'PUBLISHED' | 'ARCHIVED'`), `cover_image_path`, `media_asset_id` (nullable, FK `media_assets`), `video_provider`, `video_external_id`, `external_url`, `duration_label`, `r2_object_key`, `download_file_name`, `download_count`, `published_at`, `deleted_at`; traduções em `support_material_translations` (`material_id`, `locale`, `slug`, `title`, `summary`, `rich_content_json`), unique `(material_id, locale)` e `(locale, slug)`.
- **`site_texts`** (migração `0019`, ADR-0011 §2 — item 3 do PO): overrides de textos da interface por chave i18n — `key` (caminho pontuado da folha em `messages/<locale>.json`, ex.: `nav.catalog`), `locale` (`'pt' | 'it'`), `value` (nunca vazio), `updated_by_user_id` (nullable, FK `users` `ON DELETE SET NULL`), `updated_at`; PK composta `(key, locale)`. Ausência de linha = usar o default versionado no Git; `applyMessageOverrides` em `src/i18n/request.ts` só substitui folhas string existentes e ignora chave desconhecida/vazia.
- **`navigation_items`** (migração `0019`, ADR-0011 §3 — item 3 do PO): itens configuráveis dos menus do cabeçalho e do rodapé — `id`, `area` (`navigation_item_area`: `'HEADER' | 'FOOTER'`), `href` (caminho interno `/…` ou URL `https://…`, validado por `isSafeNavigationHref`), `label_pt`, `label_it`, `position` (default `1`), `is_visible` (default `true`), `created_at`, `updated_at`; índice `navigation_items_area_pos_idx` em `(area, position)`. Leitura pública (`PgContentRepository.listVisibleNavigationItems`) filtra `is_visible = true` e ordena por `(area, position, created_at)`; área sem itens visíveis cai no menu padrão `nav.*`.
- **`site_settings`**: configurações gerenciáveis no Admin (ex.: `whatsapp_enabled`, `whatsapp_number`, `default_meeting_provider`, `ai_daily_quota_default`, `reschedule_min_hours`). A chave **`ui_theme`** (ADR-0011 §4 — item 4 do PO, `juliapontes#85`, sem migração nova) guarda o tema configurável validado por `uiThemeSchema`: paletas `light`/`sepia`/`dark` + `admin`, fontes e marca (`logoLightAssetId`, `logoDarkAssetId`, `logoAltPt`, `logoAltIt`, `faviconAssetId` — UUIDs de `media_assets` ou `null`). Ausência da linha ou JSON inválido = `DEFAULT_UI_THEME` (espelho de `docs/design/tokens.css`).
- **`contact_messages`**: `id`, `name`, `email`, `locale`, `subject`, `message`, `ip_hash`, `created_at` (mensagens enviadas pelo formulário público com Turnstile e rate limit).

### 3.3 Catálogo Unificado, Checkout Asaas & Entitlements (`catalog` / `billing`)
- **`commercial_rules`** (ADR-0010): condições comerciais reutilizáveis — `id`, `name`, `description`, `accepted_payment_methods_json` (jsonb, default `["PIX","CREDIT_CARD","BOLETO"]`), `max_installments` (`1`–`12`), `min_installment_cents` (`>= 0`), `pix_discount_pct` (`0`–`50`), `is_default`, `is_active`, `created_at`, `updated_at`, `deleted_at`. Checks `commercial_rules_max_installments_range`, `commercial_rules_min_installment_non_negative`, `commercial_rules_pix_discount_range`; índice parcial único `commercial_rules_single_default_idx` (`WHERE is_default = true AND deleted_at IS NULL`) garante no máximo 1 regra padrão ativa.
- **`offer_campaigns`** (ADR-0010): campanhas promocionais com janela de vigência automática — `id`, `name`, `badge_pt`, `badge_it`, `discount_type` (`'PERCENTAGE' | 'FIXED_CENTS'`, default `'PERCENTAGE'`), `discount_value` (default `0`), `override_commercial_rule_id` (nullable, FK `commercial_rules`), `applicable_product_ids` (jsonb), `starts_at`, `ends_at`, `is_active`, `created_at`, `updated_at`, `deleted_at`. Checks `offer_campaigns_valid_window` (`ends_at > starts_at`) e `offer_campaigns_discount_non_negative`; índice parcial `offer_campaigns_window_idx` (`WHERE deleted_at IS NULL`).
- **`products`** + **`product_translations`**:
  - `product_type`: `'RECORDED_COURSE' | 'DIGITAL_MATERIAL' | 'LIVE_COHORT' | 'SUBSCRIPTION_PLAN' | 'PRIVATE_LESSON_PACK'`;
  - **Casca comercial (migração `0023`, `juliapontes#111`):** `sellable_type` (`product_sellable_enum`: `'MATERIAL' | 'LESSON' | 'COURSE' | 'FORMATION' | 'LIVE_CLASS' | 'SUBSCRIPTION_PLAN' | 'LESSON_PACK_101'`, nullable nas linhas legadas) + `sellable_id` (uuid, nullable) — 1 produto por entidade vendável garantido pelo índice único parcial **`products_sellable_unique_idx`** `(sellable_type, sellable_id) WHERE deleted_at IS NULL` + índice `products_sellable_idx(sellable_type, sellable_id)`; o backfill da migração grava `COURSE` + `courses.id` em todo produto com linha em `courses`. `product_type` permanece legado; com `sellable_type` preenchido o produto não cria/atualiza `courses`.
  - `discipline`: `'ITALIAN' | 'PORTUGUESE' | 'BOTH'` e `discipline_id` (nullable, FK `disciplines`);
  - `level`: `'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'ALL'` e `cefr_levels_json` (jsonb de `cefr_level[]`, default `[]` — ADR-0010; `[]` significa "Todos os níveis");
  - `commercial_rule_id` (nullable, FK `commercial_rules` — `NULL` herda a Regra Padrão global);
  - `price_cents`, `currency` (`'BRL'`), `billing_interval` (`'ONE_TIME' | 'MONTHLY' | 'ANNUAL'`), `max_installments`, `credits_granted` (para pacotes 1-a-1), `includes_ai_tutor` (`boolean`), `ai_daily_quota_override` (nullable), `is_free_area`, `free_access_gate` (`'PUBLIC' | 'FREE_ACCOUNT'`), `cover_image_path`, `position`, `status`, `deleted_at`. Checks `products_price_cents_non_negative` e `products_max_installments_range`.
- **`cohorts`**: `product_id`, `name`, `max_seats`, `enrolled_count`, `starts_at`, `ends_at`, `meeting_provider` (`'ZOOM' | 'GOOGLE_MEET'`), `meeting_url`, `schedule_description_pt`, `schedule_description_it`. Constraint `CHECK (enrolled_count <= max_seats)`.
- **`coupons`**: `code` (unique uppercase), `discount_type` (`'PERCENTAGE' | 'FIXED_CENTS'`), `discount_value`, `max_uses`, `current_uses`, `valid_from`, `valid_until`, `applicable_product_ids`, `stackable_with_campaign` (`boolean`, default `false` — ADR-0010: quando `false`, o checkout aplica só o maior desconto entre campanha e cupom), `is_active`, `created_at`, `deleted_at`.
- **`orders`** & **`order_items`**: `user_id`, `coupon_id` (nullable), `campaign_id` (nullable, FK `offer_campaigns`), `status` (`'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'CHARGEBACK' | 'CANCELED'`), `subtotal_cents`, `discount_cents`, `total_cents`, `payment_method` (`'PIX' | 'CREDIT_CARD' | 'BOLETO'`), `installments`, `provider` (`'ASAAS'`), `provider_payment_id` (nullable, unique), `provider_checkout_url`, `pix_copy_paste`, `idempotency_key` (unique), `paid_at`. Índice parcial **`orders_paid_at_paid_idx`** (migração `0021`, ADR-0015) em `orders(paid_at) WHERE status = 'PAID'` apoia as agregações dos relatórios comerciais; filtros por `created_at` usam `orders_status_created_idx`/`orders_created_at_idx`. **Pedido 1-N Produtos:** `order_items` aceita N itens por pedido (só o índice `order_items_order_id_idx`; nenhum unique por pedido) — coberto por integração em `tests/integration/products-sellable.integration.test.ts`.
- **`subscriptions`**: `user_id`, `product_id`, `provider` (`'ASAAS'`), `provider_subscription_id` (unique), `status` (`'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'CANCELED' | 'EXPIRED'`), `current_period_start`, `current_period_end`, `cancel_at_period_end`.
- **`entitlements`**: **fonte única de verdade para autorização de acesso!**
  - `user_id`, `product_id`, `cohort_id` (nullable), `source_type` (`'ORDER' | 'SUBSCRIPTION' | 'MANUAL_GRANT'`), `source_id`, `status` (`'ACTIVE' | 'REVOKED' | 'EXPIRED'`), `granted_at`, `expires_at` (nullable), `granted_by_admin_id` (para cortesias/matrículas manuais).
- **`payment_webhook_events`**: `provider`, `provider_event_id` (unique — garante idempotência!), `event_type`, `payload_json`, `processed_at`, `processing_error`.

### 3.4 EAD Pedagógico, Taxonomia, Banco de Perguntas e Avaliações (`lms`)
- **`courses`**, **`modules`**, **`lessons`**, **`lesson_translations`**:
  - Em `lessons`: `video_provider` (`'YOUTUBE' | 'BUNNY_STREAM' | 'CLOUDFLARE_STREAM'`), `video_external_id`, `duration_seconds`, `is_free_preview`, `position`. `module_id` é **legado/deprecado** desde a migração `0020` (`nullable`, FK `ON DELETE SET NULL`, ADR-0013): a aula é entidade de biblioteca e o vínculo canônico com cursos é `module_items` (`item_type = 'LESSON'`, ordenado por `position`); a migração `0020` fez backfill idempotente dos vínculos existentes.
- **`module_items`** (migração `0008`; vínculo canônico aula↔curso desde a `0020`): ordenação unificada do módulo — `module_id` (FK `modules`), `position`, `item_type` (`'LESSON' | 'QUIZ' | 'EXERCISE_LIST' | 'MATERIAL'`), `lesson_id` / `assessment_id` / `material_id` (FKs opcionais com `ON DELETE CASCADE`), `created_at`. Índices únicos parciais `module_items_lesson_unique_idx`, `module_items_assessment_unique_idx` e `module_items_material_unique_idx` (`(module_id, <coluna>) WHERE <coluna> IS NOT NULL`) impedem o mesmo item duplicado no módulo.
- **Taxonomia compartilhada** (`taxonomy_entity_type`: `'BLOG_POST' | 'SUPPORT_MATERIAL' | 'PRODUCT' | 'QUESTION' | 'ASSESSMENT'`):
  - **`disciplines`**: `slug` (unique), `legacy_code` (unique, nullable), `name_pt`, `name_it`, `description_pt`, `description_it`, `position`, `is_active`, `deleted_at`;
  - **`categories`**: `discipline_id` (nullable, FK `disciplines`), `slug` (unique), `name_pt`, `name_it`, `description_pt`, `description_it`, `position`, `deleted_at`;
  - **`tags`**: `slug` (unique), `name_pt`, `name_it`, `deleted_at`;
  - **`entity_categories`** e **`entity_tags`**: vínculos polimórficos — PK composta `(entity_type, entity_id, category_id)` / `(entity_type, entity_id, tag_id)`; `entity_id` não tem FK física (aponta para a entidade nomeada em `entity_type`).
- **`question_bank_items`** (banco de perguntas): `discipline_id` (nullable, FK `disciplines`), `question_type` (`'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'ESSAY' | 'FILL_BLANK'`), `cefr_level` (`cefr_level`: `'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'`, default `'A1'`), `difficulty` (`'EASY' | 'MEDIUM' | 'HARD'`), `prompt_pt`, `prompt_it` (`CHECK question_bank_items_prompt_required`: ao menos um preenchido), `options_json` (jsonb), `correct_answer`, `explanation_pt`, `explanation_it`, `is_active`, `created_by_user_id` (nullable, FK `users`), `created_at`, `updated_at`, `deleted_at`.
- **`question_bank_media`**: mídia da questão — `question_id` (FK `question_bank_items`, cascade), `media_kind` (`CHECK question_bank_media_kind_check`: `'AUDIO' | 'IMAGE' | 'VIDEO'`), `media_asset_id` (nullable, FK `media_assets`), `video_provider`, `video_external_id`, `caption_pt`, `caption_it`, `position`.
- **`assessments`** (listas e quizzes unificados): `kind` (`'QUIZ' | 'EXERCISE_LIST'`), `selection_mode` (`'MANUAL' | 'RANDOM_FIXED' | 'RANDOM_PER_ATTEMPT'`), `discipline_id` (nullable, FK `disciplines`), `cefr_level`, `difficulty`, `slug` (unique), `title_pt`, `title_it` (`CHECK assessments_title_required`), `description_pt`, `description_it`, `passing_score_pct` (default `70`, `CHECK assessments_passing_score_range` `0`–`100`), `show_model_answer_immediately` (default `true`), `is_free_area`, `free_access_gate`, `status`, `legacy_quiz_id` (unique, nullable), `created_at`, `updated_at`, `deleted_at`.
- **`assessment_items`**: questões fixas da avaliação — `assessment_id`, `question_id` (FKs `assessments` / `question_bank_items`, cascade), `position`, `points` (`CHECK assessment_items_points_positive`, `> 0`); unique `(assessment_id, question_id)`.
- **`assessment_random_rules`**: regras de sorteio por posição — `assessment_id` (FK `assessments`, cascade), `position`, `discipline_id` (nullable, FK `disciplines`), `cefr_levels_json`, `difficulties_json`, `question_types_json`, `category_ids_json`, `tag_ids_json` (jsonb de arrays, default `[]`), `question_count` (default `5`, `CHECK assessment_random_rules_count_range` `1`–`100`).
- **`assessment_attempts`**: tentativa do aluno — `assessment_id` (FK `assessments`, cascade), `course_id` (nullable, FK `courses`), `user_id` (nullable, FK `users`, cascade), `context_mode` (`CHECK assessment_attempts_context_check`: `'ENROLLED' | 'FREE_AREA'`), `question_snapshot_json` (jsonb), `answers_json` (jsonb), `objective_score_pct`, `passed`, `started_at`, `submitted_at`.
- **`assessment_essay_answers`**: correção de questões discursivas — `attempt_id` (FK `assessment_attempts`, cascade), `question_id` (FK `question_bank_items`, cascade), `user_id` (FK `users`, cascade), `answer_text`, `status` (`'PENDING_REVIEW' | 'GRADED' | 'SELF_ASSESSED'`), `teacher_feedback_text`, `grade`, `graded_by_user_id` (nullable, FK `users`), `graded_at`, `created_at`; unique `(attempt_id, question_id)`.
- **`lesson_attachments`**: `lesson_id`, `title_pt`, `title_it`, `r2_object_key`, `mime_type`, `file_size_bytes`, `apply_watermark` (`boolean` — marca d'água dinâmica via `pdf-lib` para PDFs pagos até 25 MB).
- **`lesson_progress`**: `(user_id, lesson_id)` unique, `completed_at`, `last_position_seconds`.
- **`certificates`**: `id`, `verification_code` (unique curto legível, ex.: `JP-2026-8F4A9C`), `user_id`, `course_id`, `student_name_snapshot`, `course_title_snapshot`, `workload_hours`, `issued_at`, `revoked_at`.
- **`lesson_comments`**: `lesson_id`, `user_id`, `parent_comment_id` (1 nível de resposta), `body`, `status` (`'VISIBLE' | 'HIDDEN' | 'FLAGGED'`), `answered_by_teacher_at`.
- **`quizzes`**, **`quiz_questions`**, **`quiz_attempts`** (legado anterior à migração `0008`, mantido para retrocompatibilidade): suporte a múltipla escolha e preencher lacunas com correção automática e pontuação salva.
- **`assignments`** & **`assignment_submissions`**: `user_id`, `assignment_id`, `submission_text`, `attachment_r2_key` (PDF/áudio), `status` (`'SUBMITTED' | 'IN_REVIEW' | 'GRADED' | 'RESUBMISSION_REQUESTED'`), `teacher_feedback_text`, `teacher_feedback_audio_r2_key`, `grade`, `graded_at`.

### 3.5 Agenda 1-a-1 & Créditos (`booking`)
- **`availability_rules`**: `id`, `weekday` (`0..6` com `CHECK availability_rules_weekday_range`), `start_time_local`, `end_time_local`, `timezone` (`'America/Sao_Paulo'`), `slot_duration_minutes` (`30`–`120`), `buffer_minutes` (`0`–`60`), `is_active`, `created_at`, `updated_at`, `deleted_at`.
- **`availability_blocks`**: bloqueios manuais de férias/feriados/compromissos da Júlia (`id`, `starts_at`, `ends_at`, `reason`, `created_by_user_id`, `created_at`, `deleted_at`, `CHECK (ends_at > starts_at)`).
- **`lesson_credit_ledger`**: ledger imutável (`user_id`, `delta` positivo ou negativo, `reason`, `reference_id`, `expires_at`, `created_at`). Saldo do aluno = soma consistente em transação protegida por `pg_advisory_xact_lock`.
- **`private_lesson_bookings`**:
  - `id`, `student_user_id`, `discipline` (`'ITALIAN' | 'PORTUGUESE'` — serviços independentes), `starts_at`, `ends_at`, `slot_range` (`tstzrange` UTC), `student_timezone`, `status` (`'HOLD' | 'CONFIRMED' | 'RESCHEDULED' | 'CANCELED_BY_STUDENT' | 'CANCELED_BY_TEACHER' | 'COMPLETED' | 'NO_SHOW'`), `hold_expires_at`, `meeting_provider` (`'ZOOM' | 'GOOGLE_MEET'`), `meeting_join_url`, `meeting_external_id`, `google_calendar_event_id`, `student_notes`, `idempotency_key` (unique), `rescheduled_from_booking_id` (self-FK nullable), `canceled_at`, `created_at`, `updated_at`;
  - **Constraint crítica de concorrência (extensão `btree_gist`):**
    ```sql
    EXCLUDE USING gist (slot_range WITH &&)
    WHERE (status IN ('HOLD', 'CONFIRMED'))
    ```
    Impede fisicamente *double-booking* no banco mesmo sob duas requisições simultâneas no mesmo milissegundo.

### 3.6 Base de Conhecimento RAG, Tutor IA & Cofre de Integrações (`ai-tutor` / `integrations`)
- **`integration_secrets`**: cofre criptografado em repouso (AES-256-GCM + HKDF, ADR-0009) para credenciais multi-provedor gerenciáveis via menu **Integrações** no Admin (`ADMIN` + 2FA obrigatório): `provider` (PK: `'AI_TUTOR_SETTINGS'`, `'GEMINI'`, `'OPENAI'`, `'OPENROUTER'`, `'ANTHROPIC'`, `'OPENAI_COMPATIBLE'`), `api_key_encrypted` (nullable), `key_hint` (máscara segura, nunca a chave completa), `config_json` (roteamento ativo de chat/embeddings, `baseUrl` validada anti-SSRF, cotas), `last_tested_at`, `last_test_status`, `last_test_message`, `updated_by_user_id`, `updated_at`.
- **`rag_documents`**: `id`, `title`, `discipline`, `locale`, `scope_type` (`'GLOBAL_PAID' | 'PRODUCT_SPECIFIC'`), `product_id` (nullable), `source_type` (`'LESSON_CONTENT' | 'PDF_UPLOAD' | 'MANUAL_NOTE'`), `source_ref_id`, `raw_content`, `r2_object_key`, `index_status` (`'PENDING' | 'INDEXING' | 'READY' | 'FAILED'`), `embedding_signature` (ex.: `'GEMINI:gemini-embedding-001:768'`, `'OPENAI:text-embedding-3-small:768'`, `'LOCAL_DEV:deterministic:768'`), `content_hash`, `is_enabled`, `last_indexed_at`, `last_error`.
- **`rag_chunks`**: `id`, `document_id`, `product_id` (desnormalizado para filtro ACL rápido!), `discipline`, `scope_type`, `chunk_index`, `section_label` (para citação exata da fonte), `content`, `token_count`, `embedding` (`vector(768)` via `gemini-embedding-001` MRL com normalização L2).
  - Índice vetorial **HNSW** (`USING hnsw (embedding vector_cosine_ops)`) + índice B-Tree em `(scope_type, product_id, discipline)` para consultas rápidas com filtro de permissão.
- **`ai_conversations`** & **`ai_messages`**: histórico do chat com `citations_json` (referência exata aos documentos/seções citados), `role` (`'USER' | 'ASSISTANT'`), `grounded` e contagem de tokens (`tokens_in`/`tokens_out`).
- **`ai_usage_quotas`**: `(user_id, usage_date_utc)` PK composta, `messages_count`, `tokens_in`, `tokens_out` — atualizado atomicamente com `INSERT ... ON CONFLICT DO UPDATE` checando cota individual e teto global antes de chamar a API Gemini.

### 3.7 Infraestrutura Interna (`notifications` / `operations`)
- **`outbox_jobs`**: `id`, `job_type` (`'SEND_EMAIL' | 'INDEX_RAG_DOC' | 'CREATE_MEETING_LINK' | 'CANCEL_MEETING_EVENT' | 'RECONCILE_ASAAS' | 'SEND_LESSON_REMINDER'`), `dedupe_key` (unique nullable para idempotência), `payload_json`, `status` (`'PENDING' | 'RUNNING' | 'COMPLETED' | 'DEAD_LETTER'`), `attempts`, `max_attempts`, `next_run_at`, `last_error`, `locked_at`, `completed_at`, `created_at`, `updated_at`. Índice em `(status, next_run_at)` drenado via `FOR UPDATE SKIP LOCKED`.
- **`system_heartbeats`**: batimento operacional dos workers exposto em `GET /api/health` (Coolify e UptimeRobot) — `service_name` (PK), `last_seen_at` (default `now()`), `status` (default `'up'`).

### 3.8 Comercial — Kanban de Leads (`leads` / `lead_notes` / `lead_stages`, migração `0023`, `juliapontes#111`)
- **`lead_stages`**: etapas configuráveis do funil (colunas do kanban) — `id` (UUIDv7), `name`, `position` (default `0`), `is_won` (etapa de cliente convertido), `is_lost` (etapa de lead perdido), `color` (hex opcional), `created_at`; índice `lead_stages_position_idx(position, id)`. Seed da migração: `Novo`, `Contatado`, `Proposta`, `Cliente` (`is_won = true`), `Perdido` (`is_lost = true`).
- **`leads`**: `id`, `stage_id` (FK `lead_stages` `ON DELETE RESTRICT`), `position` (ordem manual dentro da etapa, renumerada em transação ao mover/reordenar), `name`, `email` (nullable), `phone` (nullable), `locale` (`'pt' | 'it'`, default `'pt'`), `source` ("como conheceu", nullable), `status_note` (nullable), `converted_user_id` (nullable, FK `users` `ON DELETE SET NULL` — cliente criado pelo fluxo de Clientes), `converted_at` (nullable), `created_at`, `updated_at`, `deleted_at` (soft delete). Índices `leads_stage_pos_idx(stage_id, position, id)` e `leads_deleted_at_idx(deleted_at)`.
- **`lead_notes`**: histórico de conversas do lead — `id`, `lead_id` (FK `leads` `ON DELETE CASCADE`), `author_user_id` (nullable, FK `users` `ON DELETE SET NULL`), `body`, `created_at`; índice `lead_notes_lead_id_idx(lead_id, created_at, id)`.

### 3.9 Newsletter do Site (`newsletter_subscribers`, migração `0024`, `juliapontes#113`)

- **Enum `newsletter_status`**: `'PENDING' | 'CONFIRMED' | 'UNSUBSCRIBED'`.
- **`newsletter_subscribers`**: inscritos na newsletter pública (double opt-in) — `id` (UUIDv7), `email` (normalizado em lowercase pela aplicação; **unique funcional** pelo índice único `newsletter_subscribers_email_unique_idx` em `lower(email)`, usado por todas as buscas/upserts), `locale` (`'pt' | 'it'`, padrão `'pt'`), `status` (`newsletter_status`, padrão `'PENDING'`), `consent_at` (timestamptz, padrão `now()` — renovado a cada inscrição/reinscrição), `confirmed_at` (nullable — preenchido em `PENDING → CONFIRMED`), `unsubscribed_at` (nullable — preenchido em `→ UNSUBSCRIBED`), `source` (nullable — origem do formulário: `footer`, `page`).
- **Máquina de estados**: `PENDING → CONFIRMED → UNSUBSCRIBED`; nova inscrição de `UNSUBSCRIBED` volta para `PENDING` (novo `consent_at`, limpa `confirmed_at`/`unsubscribed_at`); `CONFIRMED` **não** é rebaixado por POST anônimo; `UNSUBSCRIBED` não é reativado por link de confirmação antigo. Transições são CAS no banco (`UPDATE … WHERE status = …`) dentro do serviço; o upsert roda em transação (`INSERT … ON CONFLICT DO NOTHING` → `SELECT … FOR UPDATE` → `UPDATE`).
- **Sem tabela de tokens**: os links de confirmação/descadastro usam token assinado (HMAC-SHA256, `src/domain/newsletter/token.ts`) com finalidade + e-mail + expiração (24 h confirmar / 365 dias descadastrar).
- **Exclusão física**: não há `deleted_at` (o próprio `UNSUBSCRIBED` é o estado de saída e preserva a prova de consentimento/revogação — LGPD).

### 3.10 Ensino — Relações Reutilizáveis (`course_modules`, `module_lessons`, `content_links`, `formations`, `prerequisites`, migração `0025`, `juliapontes#115`)

- **Enums novos:** `teaching_entity_type` (`'SUPPORT_MATERIAL' | 'LESSON' | 'QUESTION' | 'ASSESSMENT' | 'MODULE' | 'COURSE' | 'FORMATION'`), `content_link_parent` (`'LESSON' | 'MODULE' | 'COURSE' | 'FORMATION'`) e `content_link_child` (`'SUPPORT_MATERIAL' | 'ASSESSMENT'`).
- **`course_modules`**: vínculo N-N Curso ↔ Módulo reutilizável — `course_id` (FK `courses`, cascade), `module_id` (FK `modules`, cascade), `position` (default `1`); PK `(course_id, module_id)`, índice `course_modules_course_pos_idx(course_id, position)`. Backfill da 0025: `modules.course_id` → `course_modules` (`ON CONFLICT DO NOTHING`); `modules.course_id` fica legado nullable (como `lessons.module_id` no ADR-0013).
- **`module_lessons`**: vínculo N-N Módulo ↔ Aula reutilizável — `module_id` (FK `modules`, cascade), `lesson_id` (FK `lessons`, cascade), `position` (default `1`); PK `(module_id, lesson_id)`, índice `module_lessons_module_pos_idx(module_id, position)`. Backfill da 0025: `module_items` (`item_type = 'LESSON'`) → `module_lessons`. Durante a transição o service espelha o vínculo em `module_items` (`item_type = 'LESSON'`) na mesma transação (`DT-10`).
- **`modules`** (alterada): ganha `slug` (nullable, unique `modules_slug_unique_idx`), `status content_status DEFAULT 'DRAFT'` e `deleted_at`; `course_id` passa a nullable (legado). `created_at` já existia.
- **`content_links`**: vínculo polimórfico pai → filho — `id` (UUIDv7), `parent_type` (`content_link_parent`), `parent_id` (uuid, sem FK), `child_type` (`content_link_child`), `child_id` (uuid, sem FK), `position` (default `1`), `created_at`; unique `content_links_unique_idx(parent_type, parent_id, child_type, child_id)`, índices `content_links_parent_pos_idx(parent_type, parent_id, position)` e `content_links_child_idx(child_type, child_id)`. Integridade (pai/filho existem) validada no `ContentLinksService` + testes de integração (tradeoff de polimorfismo sem FK já aceito no plano).
- **`formations`**: agrupamento pedagógico de cursos — `id`, `slug` (unique `formations_slug_unique_idx`), `status` (`content_status`, default `'DRAFT'`), `position` (default `0`), `created_at`, `updated_at`, `deleted_at`. Publicação exige ≥ 2 cursos (`422 FORMATION_MIN_COURSES`).
- **`formation_translations`**: `id`, `formation_id` (FK `formations`, cascade), `locale`, `title`, `summary`, `description` (default `''`); unique `formation_tr_formation_locale_unique_idx(formation_id, locale)`.
- **`formation_courses`**: vínculo N-N Formação ↔ Curso — `formation_id` (FK `formations`, cascade), `course_id` (FK `courses`, cascade), `position` (default `1`); PK `(formation_id, course_id)`, índice `formation_courses_formation_pos_idx(formation_id, position)`.
- **`prerequisites`**: pré-requisito configurável entre entidades de Ensino — `id`, `entity_type` (`teaching_entity_type`), `entity_id` (uuid, sem FK), `prerequisite_type` (`teaching_entity_type`), `prerequisite_id` (uuid, sem FK), `blocks_access` (boolean, default `false`); unique `prerequisites_unique_idx(entity_type, entity_id, prerequisite_type, prerequisite_id)`, índices `prerequisites_entity_idx(entity_type, entity_id)` e `prerequisites_prereq_idx(prerequisite_type, prerequisite_id)`, `CHECK prerequisites_not_self` (`NOT (entity_type = prerequisite_type AND entity_id = prerequisite_id)`). Ciclo barrado no service (`hasPrerequisiteCycle`, Kahn) → `422 PREREQUISITE_CYCLE`; `blocks_access = true` não concluído → `403 PREREQUISITE_NOT_MET` no acesso do aluno.
- **`quizzes.lesson_id`** (alterada): nullable desde a 0025 — o Quiz novo é independente de aula (`assessments.kind = 'QUIZ'`, anexável via `content_links`); a tabela `quizzes` fica legada.
- **`entity_disciplines`** (0022) passa a receber `disciplineIds[]` de materiais, questões, avaliações, aulas e cursos (N-N); a coluna única legada `discipline_id` permanece. Cursos (`COURSE` + `courses.id`, canônico desde a fase 6b — `juliapontes#117`) guardam também `categoryIds`/`tagIds` em `entity_categories`/`entity_tags`; produtos sem linha em `courses` (ex.: `PRIVATE_LESSON_PACK`) usam `PRODUCT` + `products.id` como fallback.
- **Migração de dados `0026_migrar_module_items_para_content_links`** (fase 6b — `juliapontes#117`, sem DDL): backfill idempotente de `module_items` → `module_lessons` (`LESSON`) e `content_links` (`MODULE → SUPPORT_MATERIAL` para `MATERIAL`; `MODULE → ASSESSMENT` para `QUIZ`/`EXERCISE_LIST`), preservando `id`, `position` e `created_at`. `module_items` segue no schema como espelho legado até a Fase 9 (`DT-10`).
