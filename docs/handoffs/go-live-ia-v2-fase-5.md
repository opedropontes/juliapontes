# Handoff — Estúdio IA v2, Fase 5: Site — Newsletter (`#113`)

- **Data:** 2026-12-29
- **Issue:** [#113 — [Estúdio IA v2][fase 5] Site: Newsletter (assinatura/confirmação/export) + fechamento das páginas do Site](https://github.com/opedropontes/juliapontes/issues/113) (épico [#102](https://github.com/opedropontes/juliapontes/issues/102))
- **Plano:** `.hermes/plans/2026-12-28_201317-ia-v2-ensino-site-comercial-configuracoes.md` → **M4 — Site** + § Fase 5
- **Branch:** `feat/issue-113-site-newsletter` (base `3a12806`, Fase 4)
- **Commits:** `99cb2a5` (migração 0024) · `0382327` (domínio/aplicação/rotas/testes) · `b62bf29` (UI pública/admin + i18n) · `d43b78e` (chave `emptyValue`) · `2344f9e` (e2e) · `fc8e2a6` (docs de arquitetura) · este handoff

---

## 1. O que foi feito (Entregas e Validações)

1. **Migração `0024_newsletter_subscribers`** (`npx drizzle-kit generate --name newsletter_subscribers` → SQL conferido → `npx drizzle-kit migrate` aplicada no PG local):
   - enum `newsletter_status` (`PENDING`, `CONFIRMED`, `UNSUBSCRIBED`);
   - tabela `newsletter_subscribers` (`id`, `email`, `locale` default `pt`, `status` default `PENDING`, `consent_at` default `now()`, `confirmed_at`, `unsubscribed_at`, `source`);
   - índice único funcional **`newsletter_subscribers_email_unique_idx`** em `lower(email)` (única alteração de índice; nada de `DROP`);
   - `tests/unit/schema-snapshots.test.ts` atualizado (diff 23→24, enum/tabela/índice `lower(email)`, asserção de não-destrutivo); `drizzle-kit` no-op confirmado.
2. **Permissão nova `content:manage_newsletter`** em `PermissionAction` + `ADMIN_2FA_ENFORCED_ACTIONS` + `ROLE_PERMISSIONS.ADMIN` (somente `ADMIN` + 2FA; `EDITOR`/`STUDENT` sem). `tests/unit/rbac.test.ts` atualizado. Nenhum `ErrorCode` novo.
3. **Token assinado sem estado** (`src/domain/newsletter/token.ts`): `base64url(JSON{e,x,p}) + "." + HMAC-SHA256(secret, "purpose:email:exp", base64url)`; finalidades `confirm` (TTL 24 h) e `unsubscribe` (TTL 365 dias); verificação compara assinatura em tempo constante (`timingSafeEqual`) **antes** de conferir finalidade e expiração; segredo derivado de `SESSION_SECRET` (`resolveCryptoSecrets`) — sem variável de ambiente nova.
4. **Contratos** (`src/application/contracts/newsletter.contracts.ts`, todos `.strict()`): `newsletterSubscribeSchema`, `newsletterTokenSchema`, `newsletterConfirmQuerySchema`, `newsletterListQuerySchema` (defaults `page=1`/`pageSize=20`, máx. 100), `newsletterExportQuerySchema` + `parseNewsletter{List,Export,Confirm}QueryFromSearchParams`.
5. **`NewsletterService`** (`src/application/newsletter/newsletter.service.ts` + `PgNewsletterRepository` + `newsletter.container.ts`):
   - `subscribe(email, locale, source)`: normaliza (`trim`/lowercase), `upsertPending` transacional (`INSERT … ON CONFLICT DO NOTHING` → conflito → `SELECT … FOR UPDATE` → `UPDATE`); `PENDING`/`UNSUBSCRIBED` renovam `consent_at`/`locale`/`source` e limpam `confirmed_at`/`unsubscribed_at`; **`CONFIRMED` nunca é rebaixado por POST anônimo** (responde sucesso sem reenviar e-mail); dispara `sendNewsletterConfirmationEmail` (Resend, bilíngue; em dev local sem chave o link vai para o log `email.dev_link`) com `confirmUrl = ${APP_URL}/<locale>/newsletter/confirmar?token=…`.
   - `confirm(token)`: `PENDING → CONFIRMED` via CAS `WHERE status='PENDING'` (grava `confirmed_at`), idempotente para `CONFIRMED`, devolve `unsubscribeToken` (365 dias); token inválido/expirado/ausente → `400 VALIDATION_ERROR` (`newsletter.errors.invalidToken`); inscrito `UNSUBSCRIBED` → `400 VALIDATION_ERROR` (`newsletter.errors.unsubscribed` — revogação soberana).
   - `unsubscribe(token)`: `≠ UNSUBSCRIBED → UNSUBSCRIBED` via CAS (grava `unsubscribed_at`), idempotente.
   - `listAdmin(actor, { search, status, page, pageSize })` → `{ items, total, page, pageSize, counts: { total, pending, confirmed, unsubscribed } }` (busca `ILIKE` por e-mail com curingas escapados, ordenação `consent_at DESC, id DESC`, contadores globais via `GROUP BY status`).
   - `exportCsv(actor, { search, status })`: reutiliza `toCsv` dos relatórios (`src/domain/admin/report-csv.ts` — RFC 4180 + anti-fórmula), colunas `email,locale,status,source,consent_at,confirmed_at,unsubscribed_at`, `filename = newsletter-inscritos-AAAAMMDD.csv`.
   - `NewsletterEmailPort` + `ResendEmailAdapter.sendNewsletterConfirmationEmail` (porta segregada; não altera `EmailProviderPort`).
6. **Rotas novas (5)** + rate limits públicos novos em `PUBLIC_RATE_LIMITS` (`newsletterSubscribe` 10/15 min, `newsletterConfirm` 30/min, `newsletterUnsubscribe` 20/15 min):
   - públicas: `POST /api/newsletter/subscribe` (mesma origem; `201 { received: true }` neutro — anti-enumeração), `GET /api/newsletter/confirm?token=…` (`200 { status: "CONFIRMED", unsubscribeToken }`), `POST /api/newsletter/unsubscribe { token }` (`200 { status: "UNSUBSCRIBED" }`);
   - admin: `GET /api/admin/newsletter` (lista paginada + counts) e `GET /api/admin/newsletter/export` (CSV `attachment` + `nosniff` + `no-store`).
   - `tests/unit/public-rate-limit-coverage.test.ts` e `tests/unit/public-rate-limits.test.ts` atualizados (3 rotas/regras novas).
7. **UI pública** (decisão documentada: formulário no **rodapé** `SiteFooter.tsx` — `source="footer"`, variante compacta — **e** página dedicada `/newsletter` — `source="page"`; confirmação em `/<locale>/newsletter/confirmar?token=…`):
   - `NewsletterForm` (`src/components/editorial/NewsletterForm.tsx`): validação acessível (`useFieldValidation` + `FieldError id="newsletter-email-error"`), estados sucesso ("Quase lá!") e erro (mensagem da API traduzida via `messageKey`);
   - `/[locale]/newsletter/page.tsx` (h1 `text-display`, metadata + alternates, `SiteFooter showNewsletter={false}` para não duplicar ids de campo com o formulário principal);
   - `/[locale]/newsletter/confirmar/page.tsx` + `NewsletterConfirmClient`: chama `GET /api/newsletter/confirm`, exibe confirmado/erro traduzido e oferece "Cancelar inscrição" (`POST /api/newsletter/unsubscribe` com o token de descadastro devolvido); `robots noindex`;
   - i18n pt/it: namespace novo `newsletter` (incluído em `PUBLIC_CLIENT_NAMESPACES`) + `footer.newsletterTitle`/`footer.newsletterBody`.
8. **UI admin** (`/admin/site/newsletter` substitui o stub): `NewsletterPanel` (`src/components/admin/site/NewsletterPanel.tsx`) — 4 cards de contadores por status (`counts`), busca debounced por e-mail, filtro de status, tabela paginada (`<caption>` + `<th scope="col">`, `AdminPagination`) e link "Exportar CSV" com os filtros atuais; a página server carrega a 1ª página + counts e exige `content:manage_newsletter`. i18n `adminStudio.newsletter.*` em pt/it.
9. **Páginas do Site da Fase 1 — conferência sem regressão:** Artigos/Mídia/Área Gratuita cobertos pelo e2e `admin-studio`; Páginas (`admin-pages.spec.ts`), Aparência (`admin-appearance.spec.ts`) e Aparência → Menus/Textos (`admin-site-config.spec.ts`) executados e verdes. `AdminContentClient.tsx` segue órfão (rota `/admin/conteudo` → redirect desde a Fase 1) — remoção fica para a **Fase 9** junto com `AdminCoursesClient`/`AdminExercisesClient`, conforme § Fase 9 do plano (as guardas `admin-clients-split`/`admin-modularity-guard` ainda os referenciam).
10. **Docs viva:** `docs/architecture/contratos-schema-first.md` (tabela de rate limits, inventário **140 arquivos / 189 handlers** + 5 rotas, nova **§2.20**) e `docs/architecture/modelo-dados-der.md` (inventário **77 tabelas** `0000`–`0024`, `NEWSLETTER_SUBSCRIBERS` no diagrama, nova **§3.9**).

## 2. Validação executada

- `npm run typecheck` → **exit 0** (sem saída)
- `npm run lint` → **exit 0** (sem saída)
- `npx vitest run` → **138 arquivos / 960 testes passed**
- `export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)" && CI=true npm run test:integration` → **28 arquivos / 73 testes passed** (`[strict-skipped] executados=73 pulados=0`)
- `npm run build` → **exit 0** (rotas `/api/newsletter/{subscribe,confirm,unsubscribe}`, `/api/admin/newsletter`, `/api/admin/newsletter/export` e páginas `/[locale]/newsletter*` no manifest)
- `export DATABASE_URL=… && export ASAAS_API_BASE_URL="https://api-sandbox.asaas.com/v3" && npx playwright test tests/e2e/admin-studio.spec.ts --project=chromium` → **1 passed (55.1 s)** — inclui §5d: formulário público `/pt/newsletter` → "Quase lá!" → linha "Pendente" no painel `/admin/site/newsletter` + axe limpo
- `npx playwright test tests/e2e/admin-pages.spec.ts tests/e2e/admin-site-config.spec.ts --project=chromium` → **2 passed (10.0 s / 10.5 s)** (Páginas, Textos e Menus)
- `npx playwright test tests/e2e/admin-appearance.spec.ts --project=chromium` → **1 passed (6.5 s)** (Aparência)

## 3. O que deu errado e como foi corrigido

- **Lint `react-hooks/set-state-in-effect` no `NewsletterConfirmClient`:** o `useEffect` chamava função que fazia `setState` síncrono (ramo sem token). Estado inicial passou a derivar do token (`loading` com token / `error` sem token) e o efeito usa `fetch(...).then(...).catch(...)` (setState só após `await`), com `AbortController`.
- **Guarda `tests/unit/accessible-field-errors.test.ts`:** exige `<FieldError id="literal">` e campo com `aria-describedby` dinâmico contendo esse id. Adotados ids estáticos `newsletter-email` / `newsletter-email-error`; para não duplicar ids na página `/newsletter`, `SiteFooter` ganhou `showNewsletter` (default `true`) e a página passa `false`.
- **Guarda `tests/unit/a11y-residual-guard.test.ts`:** contagens fixas de tabelas/`<th>` — 15→16 tabelas e 73→79 `<th scope="col">` (tabela do `NewsletterPanel`).
- **Teste de rota do export:** `?page=1` era ignorado (parser lê só `search`/`status` da query, mesmo padrão do export de relatórios) — o teste passou a validar `?status=ACTIVE` → `400`.
- **E2E `admin-studio` falhou no cadastro com `#register-cpf` duplicado (strict mode):** flake de streaming do RSC (chunk oculto `div[hidden][id^="S:"]` presente antes da hidratação). Adicionado `waitForStreamedPage(page)` após `goto("/pt/cadastro")` — mesmo helper já usado em `admin-clients.spec.ts`; aplicado também a `admin-pages`, `admin-site-config` e `admin-appearance`, que falhavam na mesma corrida pré-existente.
- **E2E `content-and-privacy` (CI):** `getByLabel("Seu e-mail")` em `/pt/contato` passou a casar com 2 campos (contato + newsletter do rodapé) — o spec passou a usar `#contact-email` (campo do formulário de contato).
- **Playwright local:** `PLAYWRIGHT_BROWSERS_PATH` do ambiente apontava para diretório sem o `chromium_headless_shell-1260`; execução local com `PLAYWRIGHT_BROWSERS_PATH="$LOCALAPPDATA/ms-playwright"` (sem alteração no repo).
- **Integração (unique funcional):** o Drizzle embrulha o erro do pg em `error.cause`; a asserção verifica `cause.code === "23505"` e `cause.constraint === "newsletter_subscribers_email_unique_idx"`.

## 4. Lições aprendidas / pontos de atenção

- **Token HMAC sem estado não tem "geração":** um link de confirmação ainda dentro das 24 h continua válido se o inscrito se reinscrever; `CONFIRMED` nunca é rebaixado por POST anônimo e `UNSUBSCRIBED` não é reativado por link antigo. Se for preciso invalidar tokens por evento no futuro, persistir `token_version`/`generation`.
- **Descadastro em e-mails futuros:** quando houver campanhas, o e-mail deve carregar um token `unsubscribe` (TTL 365 dias) — hoje ele só é exposto na página pós-confirmação (`/newsletter/confirmar`).
- **Anti-enumeração:** `POST /api/newsletter/subscribe` sempre responde `201 { received: true }`; e-mail já `CONFIRMED` não gera novo envio.
- **Cards de contadores** (`adminStudio.newsletter.counts`) são globais (não filtrados por busca/status) — intencional.
- **Namespace `newsletter` no payload público:** o formulário do rodapé existe em todas as páginas públicas e está na allowlist `PUBLIC_CLIENT_NAMESPACES` (chaves pequenas).
- **`AdminContentClient`/`AdminCoursesClient`/`AdminExercisesClient`** seguem no repo como código órfão desde a Fase 1 (rotas legadas redirecionam) — remoção na Fase 9.

## 5. Como verificar

```bash
npm run typecheck && npm run lint
npx vitest run
npm run build

export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)"
CI=true npm run test:integration

export ASAAS_API_BASE_URL="https://api-sandbox.asaas.com/v3"
npx playwright test tests/e2e/admin-studio.spec.ts --project=chromium
```

**Roteiro manual:**
1. Site público (`/pt/newsletter`): preencher "Seu e-mail" → "Quero receber" → chamado "Quase lá!" (o link de confirmação aparece no log `email.dev_link` em dev sem `RESEND_API_KEY`; abra-o) → `/pt/newsletter/confirmar?token=…` mostra "Inscrição confirmada!" e o botão "Cancelar inscrição" → clicar → "Inscrição cancelada". Conferir o mesmo formulário no rodapé de qualquer página (ex.: `/pt`) e reenviar o mesmo e-mail já confirmado → continua "Quase lá!" sem rebaixar o status.
2. Estúdio: logar como ADMIN (2FA) → **Site → Newsletter** (`/pt/admin/site/newsletter`): cards Total/Confirmados/Pendentes/Descadastrados; buscar o e-mail usado; filtrar por status; "Exportar CSV" baixa `newsletter-inscritos-AAAAMMDD.csv` com o cabeçalho `email,locale,status,source,consent_at,confirmed_at,unsubscribed_at`; conferir paginação.
3. Regressão do Site: `/pt/admin/site/artigos`, `/pt/admin/site/paginas`, `/pt/admin/site/aparencia` (+ `menus`/`textos`), `/pt/admin/site/midia`, `/pt/admin/site/area-gratuita` abrem normalmente.

## 6. Pendências e dívidas técnicas (próximas fases do plano)

- **Fase 6 (M2):** Ensino — CRUDs próprios (Formações, Módulos), reutilização, taxonomia N-N, pré-requisitos.
- **Fase 7 (M5):** Aulas 101 + Aulas Ao Vivo; liberar `sellable_type = 'LIVE_CLASS'`.
- **Fase 8 (M6):** Notificações para Alunos (Área do Aluno + e-mail/outbox; opt-in em `/conta`).
- **Fase 9 (limpeza):** remover `AdminContentClient`/`AdminCoursesClient`/`AdminExercisesClient` e abas/chaves i18n órfãs; ajustar guardas que os referenciam; remover `comingSoon` do stub antigo se ficar sem uso.
- **Evolução possível da newsletter (fora do escopo):** envio de campanhas (com link `unsubscribe` em cada e-mail), `token_version` para invalidar links antigos e inclusão de `/newsletter` no `sitemap.ts`.
