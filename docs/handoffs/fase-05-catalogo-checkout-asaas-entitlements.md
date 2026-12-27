# Handoff — Fase 05: Catálogo Unificado (5 Formatos), Checkout Asaas (SAQ-A), Webhooks Idempotentes, Entitlements e Créditos 1-a-1

- **Data:** 2026-12-26
- **Issue Relacionada:** [#6 — [Fase 5] Catálogo Unificado (5 Formatos), Checkout Asaas (SAQ-A), Webhooks e Entitlements](https://github.com/opedropontes/juliapontes/issues/6)
- **Status:** Concluída e aprovada (commit na `main` e Issue `#6` fechada)

---

## 1. O que foi feito (Entregas e Validações)

1. **Ajuste de Privacidade YouTube — Opção B (`VideoPlayerFrame.tsx`):**
   - A fachada Click-to-Load agora **sempre** aguarda clique explícito do visitante no botão de reprodução (`"Assistir vídeo"` / `"Guarda video"`) mesmo após o aceite global de cookies, mantendo **0 conexões ao YouTube/Google** ao carregar `/pt/gratis` ou `/it/gratis`.
2. **Esquema PostgreSQL, Migração e Seed Idempotente (`drizzle/0003_catalog_billing_module.sql`):**
   - 10 novas tabelas financeiras e de catálogo (total de 26 tabelas no projeto): `products` (com `CHECK price_cents >= 0` e `max_installments` 1..12), `product_translations`, `cohorts` (com `CHECK enrolled_count >= 0 AND enrolled_count <= max_seats`), `coupons`, `orders` (únicos `idempotency_key` e `provider_payment_id`; **zero colunas de cartão PAN/CVV**), `order_items`, `subscriptions`, `entitlements` (único `(user_id, product_id, source_type, source_id)`), `payment_webhook_events` (único `(provider, provider_event_id)`) e `lesson_credit_ledger` (único `(user_id, reason, reference_id)`).
   - Seed idempotente (`src/infrastructure/db/seed-catalog.ts`) criando todos os **5 formatos comerciais** bilíngues (`RECORDED_COURSE`, `DIGITAL_MATERIAL`, `LIVE_COHORT`, `SUBSCRIPTION_PLAN`, `PRIVATE_LESSON_PACK`), turma ao vivo inicial (`Turma 2027.1 · Terças 19h30`, 12 vagas / 4 ocupadas) e cupom `ITALIA10` (10%).
3. **Domínio Puro e Portas Hexagonais (`src/domain/catalog/`, `src/domain/billing/`, `src/domain/ports/billing.ports.ts`):**
   - `pricing.ts`: cálculo de subtotal, desconto percentual/fixo e parcelamento exclusivamente em inteiros (`price_cents` BRL), eliminando erros de ponto flutuante;
   - `cpf-cnpj.ts`: validação matemática completa de CPF (11 dígitos) e CNPJ (14 dígitos) com dígitos verificadores módulo 11;
   - `order-state-machine.ts`: máquina de estados determinística de pedidos/assinaturas e mapeamento oficial de eventos Asaas;
   - Portas `PaymentGatewayPort` (SAQ-A) e `CatalogBillingRepositoryPort`.
4. **Adaptadores, Casos de Uso, Contratos SAQ-A & Worker (`src/infrastructure/billing/`, `src/application/billing/`, `src/worker/index.ts`):**
   - `AsaasPaymentAdapter`: integração REST v3 (`/customers`, `/payments`, `/payments/{id}/pixQrCode`, `/subscriptions`), verificação de `asaas-access-token` estritamente em tempo constante (`crypto.timingSafeEqual`) e modo sandbox local determinístico em HTTP sem `ASAAS_API_KEY` (falha fechado em produção HTTPS);
   - `PgCatalogBillingRepository`: reserva atômica de vagas em turmas ao vivo com **`SELECT ... FOR UPDATE`**, incremento atômico de cupom, liberação automática em falha do gateway, processamento estritamente idempotente de webhooks (`payment_webhook_events ON CONFLICT DO NOTHING`), concessão/revogação de `entitlements` (pedidos e assinaturas), lançamentos no `lesson_credit_ledger` e trilha `audit_logs`;
   - `billing.contracts.ts`: schemas Zod `.strict()` rejeitando qualquer tentativa de injeção de preço ou campo de cartão PAN/CVV;
   - `src/worker/index.ts`: varredura periódica de reconciliação ativa (`reconcilePendingOrders`) contra o Asaas em intervalo configurável (`WORKER_RECONCILIATION_INTERVAL_MS`).
5. **Endpoints HTTP & SEO (`src/app/api/`, `src/app/sitemap.ts`):**
   - `POST /api/checkout/preview` (cálculo server-side de cupom/vagas/parcelas);
   - `POST /api/checkout/session` (autenticado, proteção CSRF Fetch Metadata, contrato SAQ-A `.strict()`, idempotência por UUID);
   - `POST /api/webhooks/asaas` (público servidor-a-servidor, assinatura `timingSafeEqual` → `401` se inválido);
   - `POST /api/checkout/sandbox-confirm` (ativo **somente** em sandbox HTTP local sem `ASAAS_API_KEY`; retorna `404` em produção HTTPS ou com chave Asaas real);
   - `src/app/sitemap.ts` atualizado com `/pt/cursos`, `/it/cursos` e todas as páginas de produto com `hreflang`.
6. **UI Editorial Bilíngue (`PT-BR` / `IT`, zero jargão técnico):**
   - `/cursos`: catálogo unificado dos 5 formatos com filtros, capas clicáveis, preços em `tabular-nums`, contagem de vagas em turmas ao vivo e selo de Tutor de Idiomas;
   - `/cursos/[slug]`: detalhe completo, destaques, seletor de turma ao vivo e JSON-LD `Product`;
   - `/checkout`: exige login com retorno automático seguro (`?next=` validado contra Open Redirect em `/entrar` e `/cadastro`), cupom em tempo real, seleção acessível de Pix / Cartão parcelado / Boleto (radios nativos + `<fieldset>`/`<legend>` seguindo **Modern Web Guidance**), zero campos de cartão no site e confirmação sandbox local;
   - `/conta`: seção **"Meus cursos, acessos e créditos"** exibindo acessos ativos, saldo de créditos 1-a-1 e histórico de pedidos.
7. **Pirâmide Completa de Testes (4 Camadas Verdes):**
   - **Unitários + Contrato (`npm run test`):** 12 arquivos / **46 testes passando** (incl. rejeição SAQ-A de PAN/CVV e preços injetados, validação CPF/CNPJ, `timingSafeEqual`, rollback em falha de gateway, reconciliação e paridade PT/IT sem jargão técnico);
   - **Integração Real PostgreSQL 16 (`npm run test:integration`):** 4 arquivos / **6 testes passando**, incluindo:
     - **Concorrência de vagas (`STRIDE §1.2`):** 10 chamadas simultâneas `Promise.all` para turma de 2 vagas → **exatamente 2 sucessos**, **8 conflitos `409 CONFLICT_COHORT_FULL`** e `enrolled_count === 2`;
     - **Webhook forjado + 3× Replay + Estorno:** token inválido → `401` sem alterar banco; 3× replay do mesmo `PAYMENT_CONFIRMED` para pacote de 4 aulas → **1 entitlement** e **exatamente `+4` créditos** (nunca `+12`); `PAYMENT_REFUNDED` → status `REFUNDED`, entitlement `REVOKED`, créditos zerados (`-4`) e `audit_logs` gravados;
   - **E2E + `axe-core` (`npm run test:e2e`):** 6/6 cenários passando (incl. jornada catálogo → cadastro com `?next=` → cupom `ITALIA10` → Pix sandbox → confirmação → `/conta` com `4 aula(s)` + webhook `401` + Opção B do YouTube + WCAG AA com 0 violações críticas/sérias).

---

## 2. O que deu errado e como foi corrigido

1. **Revogação de `entitlements` de assinatura em estorno/cancelamento:** durante revisão do `PgCatalogBillingRepository`, identificamos que `entitlements.sourceId` de assinaturas aponta para `subscriptions.id` (e não `orders.id`). Corrigido revogando também os `entitlements` de `sourceType = "SUBSCRIPTION"` associados à assinatura atualizada.
2. **Nomes de tipos e códigos de erro na camada de aplicação (`tsc --noEmit`):** alinhados `"UNAUTHORIZED"`, `preferredLocale`, `ClockPort` (`health-check.port.ts`) e `SecretCipherPort` (`security.ports.ts`) aos contratos canônicos estabelecidos nas Fases 2–3.
3. **Seletor estrito no teste E2E do catálogo:** como tanto a capa fotográfica quanto o título do produto são links clicáveis para `/cursos/[slug]`, ajustamos o seletor Playwright para `.first()`.
4. **Links de verificação/redefinição saindo com porta `:3000` quando o servidor sobe em `:3001`:** adicionado `resolveEffectiveAppUrl` em `src/application/env.ts` e conectado aos containers de `identity` e `billing`. Em ambiente local loopback (`http://localhost:*` / `http://127.0.0.1:*`), os links acompanham automaticamente a porta ativa da requisição; em produção, ignora qualquer origem externa e usa estritamente `APP_URL` (prevenindo Host Header Injection).
5. **Falso erro ao abrir `/verificar-email?token=...` em `next dev` (React 19 StrictMode):** a dupla montagem do `useEffect` enviava dois `POST /api/auth/verify-email` seguidos — o primeiro confirmava o e-mail (`200`) e era descartado pelo cleanup, enquanto o segundo recebia `400` de token já consumido. Resolvido com deduplicação da Promise por token em `VerifyEmailClient.tsx` e remoção do subtítulo estático `"Confirmando..."` em `verificar-email/page.tsx`.
6. **Feedback visual apenas por cor em campos inválidos (`:user-invalid`, WCAG 1.4.1):** criado componente reutilizável `FieldError` + regra CSS `.jp-input:is(:user-invalid, [aria-invalid="true"]) + .jp-field-error` e aplicado de forma padronizada nos 5 formulários da plataforma (`LoginForm`, `RegisterForm`, `PasswordResetClient`, `ContactForm` e `CheckoutForm`), com verificação E2E dedicada.

---

## 3. Lições Aprendidas e Pontos de Atenção para a Fase 6 (`#7` — Módulo `lms`: Área do Aluno, PDFs com Marca d'Água, Certificados, Quizzes e Tarefas)

1. **`Entitlements` já prontos como fonte única de autorização:** toda rota/API da Área do Aluno (aulas, downloads de anexos pagos, quizzes, tarefas e certificados) deve consultar exclusivamente `entitlements` (`status = 'ACTIVE'` e `expires_at IS NULL OR expires_at > NOW()`) na camada `src/application/lms/`, jamais no cliente ou apenas no middleware.
2. **Revisão de Dívidas Técnicas (`docs/planning/dividas-tecnicas.md`):** `DT-01` (YouTube → Bunny/Cloudflare Stream, usada na Fase 6 via `VideoProviderPort`) e `DT-02` (Asaas BRL → Stripe EUR/USD) revisadas e permanecem `aberta`; nenhuma dívida nova precisou ser aberta na Fase 5.
3. **Atenção crítica na Fase 6:** aplicar marca d'água dinâmica com `pdf-lib` apenas para PDFs pagos `<= 25 MB` (com fallback seguro ou streaming), validar `Content-Type` + magic bytes no envio de tarefas e gerar certificados verificáveis com código público único.

---

## 4. Como verificar

Pré-requisitos: `docker compose up -d`, `npm run db:migrate` e `npm run db:seed` para os itens 3–5 (ver [`README.md`](../../README.md#como-rodar-localmente)).

1. **Domínio e contratos SAQ-A:** `npx vitest run tests/unit/billing.test.ts tests/contract/billing-contracts.test.ts` → 2 arquivos / 19 testes verdes (centavos inteiros, CPF/CNPJ, máquina de estados, `timingSafeEqual`, rejeição de PAN/CVV e de preço injetado, condições comerciais/campanhas).
2. **Migração `0003`:** `grep -c 'CREATE TABLE' drizzle/0003_catalog_billing_module.sql` → `10` tabelas (total de 26 ao fim da Fase 5).
3. **Integração PostgreSQL real:** `DATABASE_URL=$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-) npm run test:integration -- tests/integration/billing.integration.test.ts` → 3 testes verdes (overbooking sob 10 checkouts simultâneos, webhook forjado `401` + 3× replay idempotente + estorno, fila `SEND_EMAIL ORDER_PAID`).
4. **E2E + `axe-core`:** `npm run test:e2e -- tests/e2e/catalog-checkout.spec.ts` → 1 cenário verde (catálogo bilíngue → login com `?next=` → cupom `ITALIA10` → Pix sandbox → créditos e pedido em `/conta`).
5. **Seed idempotente:** `npm run db:seed` cria os 5 formatos comerciais, a turma `Turma 2027.1 · Terças 19h30` (12 vagas) e o cupom `ITALIA10` (10%) — executar duas vezes mantém o mesmo estado.

---

## 5. Pendências e Dívidas Técnicas

Revisão de 2026-12-27 ([`dividas-tecnicas.md`](../planning/dividas-tecnicas.md)):

- `DT-01` (`lms` / `VideoProviderPort` — consumida na Fase 6) e `DT-02` (`billing` / `PaymentGatewayPort` — BRL/Asaas exclusivo): `aberta`, sem gatilho atingido; nenhuma dívida nova aberta na Fase 5.
- **Pendências:** nenhuma aberta nesta fase.
- **Próxima fase:** Fase 6 (`#7` — Módulo `lms`: Área do Aluno, PDF com Marca d'Água, Certificados, Quizzes e Tarefas).
