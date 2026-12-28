# Handoff — Pré-go-live item 11, parte 1/2: Relatórios comerciais, assinaturas e Curva ABC — servidor/API (`#92`)

- **Data:** 2026-12-28
- **Issue:** [#92 — [Pré-go-live][item 11] Comercial: vendas, assinaturas, relatórios comparados e Curva ABC](https://github.com/opedropontes/juliapontes/issues/92) (épico [#81](https://github.com/opedropontes/juliapontes/issues/81))
- **Plano:** `.hermes/plans/2026-12-28_030802-pre-golive-admin-evolucoes.md` §17 (T11.1–T11.3 — parte servidor)
- **ADR:** [`ADR-0015`](../adr/0015-relatorios-comerciais-e-curva-abc.md)
- **Branch:** `feat/issue-92-comercial-relatorios`
- **Escopo desta parte:** **somente servidor/API** (contratos, domínio, repositório, serviço, rotas, migração, testes, docs). **Sem UI** — a UI em abas do Comercial (`CommercialReportsPanel`) é a parte 2/2 (`t_d28ecce9`).

---

## 1. O que foi feito (Entregas e Validações)

1. **T11.1 — Domínio puro (TDD, `tests/unit/report-*.test.ts` e `abc-curve.test.ts`):**
   - `src/domain/admin/report-period.ts`: `resolveReportPeriods(input, now)` em UTC, intervalo fechado `[from, to]`; presets `current_month` (padrão), `previous_month`, `last_90_days`, `quarter`, `month`, `custom`; comparação automática (mês anterior com clamp, mesmo trimestre/mês do ano anterior, 90 dias anteriores, período anterior de mesma duração); granularidade derivada (`day` ≤ 62 dias inclusivos, `week` ≤ 180, `month` acima); `REPORT_PERIOD_LABEL_KEYS` + `REPORT_PERIOD_LABEL_KEYS.currentMonth` etc.; entradas inválidas lançam `RangeError`.
   - `src/domain/admin/report-metrics.ts`: `computeDeltaPct` (2 casas, `null` quando `previous <= 0`), `buildMetricValue`, `pctOf`, `averageCents`.
   - `src/domain/admin/abc-curve.ts`: `buildAbcCurve` — ordena por receita desc (desempate por id), classe pelo acumulado **anterior** ao item (`< 80%` → A, `< 95%` → B, resto C), `sharePct`/`cumulativePct` em 2 casas e resumo por classe (sempre A/B/C). Entidades com receita ≤ 0 são ignoradas.
   - `src/domain/admin/report-csv.ts`: `toCsv` — RFC 4180 (vírgula, CRLF, aspas duplicadas) + proteção anti-fórmula (`=`, `+`, `-`, `@`, tab, CR em texto → prefixo `'`; números saem sem prefixo).
2. **T11.1 — Contratos Schema-First (`src/application/contracts/admin-reports.contracts.ts` + `tests/contract/admin-reports-contracts.test.ts`):**
   - `reportPeriodSchema` (união discriminada `.strict()`; `quarter`/`year`/`month` coagidos; `custom` exige datetime ISO e `to > from`), `reportQuerySchema` (padrão `current_month` + `granularity` opcional), `abcQuerySchema` (`dimension` obrigatória), `reportExportQuerySchema` (`kind` + `format: "csv"` padrão + período), `adminSubscriptionsListQuerySchema` (`q` ≤ 120, `status`, `page`/`pageSize` padrão 20).
   - Helpers `parseReportQueryFromSearchParams`, `parseAbcQueryFromSearchParams`, `parseReportExportQueryFromSearchParams` (sem cast de string de query).
3. **T11.1 — Serviço + porta (`src/application/admin/admin-reports.service.ts`, `src/domain/ports/admin-reports.ports.ts`, `src/domain/admin/report-types.ts`):**
   - `AdminReportsService` com `getOverview` (R1+R4+R6), `getSalesByProduct` (R2), `getSubscriptionsReport` (R7+R8), `getAbcCurve` (R10/R11), `getCouponsReport` (R5) e `exportCsv` (7 kinds). Todos exigem `reports:view_commercial` (ADMIN + 2FA) via `assertPermission`.
   - Repositório dedicado `src/infrastructure/admin/pg-admin-reports.repository.ts` (SQL agregado com `FILTER`, `date_trunc(... AT TIME ZONE 'UTC')`, `COUNT(DISTINCT)`, títulos PT/IT em lote — sem 1+N; parâmetros vinculados; `::bigint` convertido com `Number`).
   - Wiring no `admin.container.ts`: `adminReportsService` (mesmo `SystemClockAdapter` do `adminService`).
4. **T11.1 — Migração `0021_report_paid_at_index.sql`:** índice parcial `orders_paid_at_paid_idx` em `orders(paid_at) WHERE status = 'PAID'` (recomendado na ADR-0015). Gerada com `drizzle-kit generate` (snapshot `0021` + `_journal.json`); aplicada no banco local; `tests/unit/schema-snapshots.test.ts` atualizado (índice entra na lista de parciais e no diff 20→21).
5. **T11.1 — Rotas + export CSV (todas com `Cache-Control: no-store` e envelope canônico de erro):**
   - `GET /api/admin/reports/overview` · `/sales` · `/subscriptions` · `/abc?dimension=customer|product` · `/coupons`;
   - `GET /api/admin/reports/export?kind=overview|sales|subscriptions|subscriptions-cohorts|abc-customer|abc-product|coupons&format=csv` → `text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="relatorio-<kind>-<AAAAMMDD>-<AAAAMMDD>.csv"`, `X-Content-Type-Options: nosniff`;
   - `GET /api/admin/subscriptions` (T11.2) — `AdminService.listSubscriptions` + `PgAdminRepository.listSubscriptions` (busca `ILIKE` em nome/e-mail/título PT-IT com curingas escapados, filtro `status`, ordenação `created_at DESC, id DESC`, `total` real, títulos em lote).
6. **i18n:** `adminStudio.reports.period.*` (11 rótulos) + `adminStudio.reports.errors.invalidRange` em `messages/pt.json` e `messages/it.json` (paridade exata). A UI da parte 2 deve usar essas chaves para os `labelKey` retornados pela API.
7. **Docs:** `docs/architecture/contratos-schema-first.md` §2.18 nova + §2.11 (→ **128 arquivos / 171 handlers**); `docs/architecture/modelo-dados-der.md` (inventário `0000`–`0021` + índice `orders_paid_at_paid_idx`); `docs/adr/0015-...` (§3 regra do acumulado anterior, §4 R5 incluído, §4.1 notas de implementação); este handoff.
8. **Commits (branch `feat/issue-92-comercial-relatorios`, sobre `a750a1e`):**
   - `667fff4` feat(reports): domínio puro de períodos comparados, métricas, Curva ABC e CSV
   - `31a36dd` feat(reports): contratos Zod dos relatórios comerciais, ABC, export e assinaturas
   - `7c9bace` feat(reports): AdminReportsService com comparação Δ%, Curva ABC, cupons e export CSV
   - `0ad6789` feat(reports): repositório SQL agregado e índice parcial orders(paid_at) PAID — migração 0021
   - `79e6aa4` feat(reports): rotas /api/admin/reports/* com export CSV, lista de assinaturas e i18n de períodos
   - (+ commit de docs deste handoff)

## 2. Testes e gates

| Camada | Arquivos novos | Resultado |
| :--- | :--- | :--- |
| Unit (puros) | `tests/unit/report-period.test.ts` (10), `report-metrics.test.ts` (5), `abc-curve.test.ts` (5), `report-csv.test.ts` (6) | verdes |
| Unit (serviço) | `tests/unit/admin-reports-service.test.ts` (10 — RBAC/2FA, overview Δ%, granularidade, sales, subscriptions, ABC, coupons, export, propagação de erro) | verdes |
| Unit (rotas) | `tests/unit/admin-reports-route.test.ts` (7 — parsing de query, 400, CSV headers, propagação 403) | verdes |
| Unit (admin) | `tests/unit/admin-subscriptions.test.ts` (2 — delegação e RBAC/2FA) | verdes |
| Contract | `tests/contract/admin-reports-contracts.test.ts` (8) | verdes |
| Integração PostgreSQL real | `tests/integration/admin-reports.integration.test.ts` (9 — janela isolada em **2030/03** × compar. **2030/02-01..15** com relógio fixo) | verdes |

Comandos executados (todos com resultado real):

1. `npm run test` → **121 arquivos / 792 testes verdes**.
2. `export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)"; CI=true npm run test:integration` → **24 arquivos / 54 testes verdes, 0 pulados** (novo arquivo 9/9).
3. `npm run typecheck` → 0 erros; `npm run lint` → 0 erros.
4. `npm run build` → sucesso; as 7 rotas novas aparecem como `ƒ` (dinâmicas) no output.
5. Migração local: `npx drizzle-kit migrate` aplicou `0021`; `pg_indexes` confirma `CREATE INDEX orders_paid_at_paid_idx ON public.orders USING btree (paid_at) WHERE (status = 'PAID'::order_status)`.

## 3. O que deu errado e como foi corrigido

- **ABC — fronteira 80%/95%:** o pseudo-SQL do plano (`running <= 0.80 * total THEN 'A'`) colocaria em B um item que sozinho vale 85% — contra a definição clássica de Curva ABC. Implementado com o acumulado **anterior** ao item (`before < 80% → A`, `before < 95% → B`, resto C) em função pura testada (fronteira exata 500+300=80% → A; item seguinte já é B) e documentado na ADR-0015 §3 e §2.18.
- **Assinaturas sem `canceled_at`/histórico:** o schema não guarda data de cancelamento nem transições de status. Cancelamento no período = `status = 'CANCELED' AND updated_at BETWEEN from AND to`; "ativa em T" é reconstruída por `created_at <= T AND (status = 'ACTIVE' OR (status IN ('CANCELED','EXPIRED') AND updated_at > T))`. Aproximação documentada (ADR-0015 §4.1 e §2.18) — se virar limitação de negócio, abrir migração de `canceled_at`/histórico em card próprio.
- **`no-console-guard`:** o `@example` de `getOverview` usava `console.info(...)` e foi acusado pela guarda de `console` fora do logger — trocado por atribuição simples.
- **`schema-snapshots.test.ts`:** a lista `PARTIAL_INDEXES` é compartilhada pelo diff 0009→0010 (`slice(3)`); com o novo índice de `orders` ela passou a exigir o índice no diff errado — ajustado para `slice(3, 5)` e adicionado o diff 20→21.
- **Teste de integração isolado:** como o banco local pode conter pedidos de seed/outros testes em 2026, o teste usa relógio fixo em **2030-03-15T12:00:00Z** e seeds em março/fevereiro de 2030 (mais um pedido em janeiro/2030 para provar o filtro de período). Cleanup em `afterAll` na ordem `order_items → orders → subscriptions → coupons → offer_campaigns → product_translations → products → users`.

## 4. Lições Aprendidas e Pontos de Atenção (para a parte 2/2)

- **Consumo da API pela UI:** todos os endpoints de período devolvem `{ period, comparison, metrics: { <m>: { value, previous, deltaPct } }, … }`. `deltaPct === null` → exibir "—". `period.labelKey`/`comparison.labelKey` são chaves i18n reais (`adminStudio.reports.period.*` já existem em PT/IT).
- **Export CSV pela UI:** basta um link/botão para `/api/admin/reports/export?kind=<kind>&format=csv&<mesmos parâmetros do período>`; o arquivo vem com `Content-Disposition: attachment`. Cabeçalhos em `snake_case` (ex.: `product_id`, `revenue_cents`, `delta_pct`).
- **Curva ABC:** `items` já vêm ranqueados com `abcClass`, `previousRevenueCents` e `deltaPct`; `classes` traz o resumo A/B/C pronto. `name` já resolve cliente (nome) ou produto (título PT com fallback IT).
- **Receita por produto vs receita bruta:** `sales` soma `unit_price_cents × quantity` (bruto do desconto no nível do pedido); `overview.grossRevenueCents` soma `orders.total_cents`. A diferença é `orders.discount_cents` não rateado — documentado na §2.18.
- **`last_90_days` e `quarter` têm granularidade `week`** por padrão (90–92 dias > 62) — a UI deve renderizar os buckets `YYYY-MM-DD` (início do bucket: segunda-feira em `week`, 1º do mês em `month`).
- **Permissão:** as rotas exigem `reports:view_commercial` (ADMIN com 2FA). Para `EDITOR` a UI não deve exibir as abas Relatórios/Assinaturas (o `page.tsx` do admin já carrega listagens administrativas só para ADMIN).
- **Nada de auditoria:** endpoints somente leitura não gravam `audit_logs` (nenhum código novo de `ErrorCode`).
- **Sem superfície pública nova:** `/api/admin/reports/*` e `/api/admin/subscriptions` são privadas (sem mudança de CORS/Cloudflare Access).

## 5. Pendências da parte 2/2 (`t_d28ecce9` — UI)

- `CommercialReportsPanel` + `CommercialSubscriptionsPanel` em `/admin/comercial` (abas "Relatórios" e "Assinaturas"), seletor de preset/período + rótulo da comparação, cards KPI com valor atual × comparado × Δ%, barras CSS/SVG inline da série e por produto, tabela ABC cliente/produto com classe colorida e Δ, botão "Exportar CSV", lista de assinaturas com busca/filtro/paginação (reusar `useAdminPagedList`/`AdminListToolbar`/`AdminPagination`), acessibilidade (axe) e responsividade.
- Chaves i18n `adminStudio.reports.*` (além de `period.*`/`errors.*` já criadas) e `adminStudio.subscriptions.*` em PT/IT.
- Atualizar guardas de modularidade (`admin-clients-split.test.ts`, `admin-modularity-guard.test.ts`, `ui-states-resilience.test.ts`).
- E2E `tests/e2e/admin-commercial.spec.ts` (abrir `/pt/admin/comercial` → aba Relatórios → KPIs/ABC sem erro; filtrar período; exportar CSV; aba Assinaturas).
- Handoff final `docs/handoffs/go-live-11-comercial-relatorios.md` (consolidar esta parte + UI) e PR com `Closes #92`.
- Fora de escopo (P1/P2 da ADR-0015): R3 vendas por método de pagamento, R12 base de clientes, R13 engajamento LMS, R9 LTV/ARPU, R14 ocupação de turmas.
