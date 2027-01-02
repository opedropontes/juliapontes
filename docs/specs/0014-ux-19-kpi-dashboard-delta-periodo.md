---
feature: "UX-19: KPI \"Resumo do Mês\" do Painel do Dia com Δ e período explícito"
issue: "#150"
status: implemented
risco: baixo
---

# UX-19 — KPI "Resumo do Mês" do Painel do Dia com Δ% e período explícito

## Contexto e intenção
A auditoria UI/UX v3 (`docs/design/admin-uiux-audit-v3.md`, §3, UX-19) encontrou no Painel do Dia
(`/admin`, `admin-1600.png`) o KPI **"Resumo do Mês"** mostrando só o valor (`R$ 2.008,00`) e a
linha `4 pedidos pagos · 3 alunos · 4 artigos` — **sem Δ e sem período explícito** (o período fica
só implícito no título). Os Relatórios comerciais (`relatorios-1600.png`) já exibem Δ% com seta e
cor semântica e o valor do período comparado (`ReportsKpiCards`), mas o dashboard não. O benchmark
(`admin-uiux-benchmark.md` §13h) exige que **todo KPI traga label + valor + Δ + período**. O
conserto leva ao card "Resumo do Mês" o mesmo Δ% dos Relatórios — receita do mês corrente (1º dia
→ agora) contra o mesmo trecho do mês anterior, com o valor do período anterior — e um período
explícito (`Período: 01/12/2026 – 31/12/2026`), calculado no servidor pelo mesmo
`resolveReportPeriods({ preset: "current_month" })` e `computeDeltaPct` que já alimentam os
Relatórios (fonte única, sem relógio no cliente).

## User Scenarios & Testing

### User Story 1 — Ler a variação e o período do mês no primeiro olhar (Priority: P2)
Como admin, quero que o card "Resumo do Mês" mostre quanto a receita variou em relação ao mesmo
trecho do mês anterior e qual é o período exato do número, para confiar no KPI sem abrir os
Relatórios.

**Acceptance Scenarios**:
1. **Given** um admin com receita no mês corrente e no mesmo trecho do mês anterior, **When** abro
   `/pt/admin`, **Then** o card "Resumo do Mês" mostra o valor, o badge de Δ% com seta (`▲`/`▼`/`•`)
   e cor semântica (nunca só cor), a linha `Período anterior: R$ …` e `Período: dd/mm/aaaa – dd/mm/aaaa`.
2. **Given** o mesmo admin com `GET /api/admin/dashboard`, **When** leio o JSON do snapshot,
   **Then** ele traz `revenueMonthCents`, `revenuePreviousMonthCents`, `revenueMonthDeltaPct`,
   `period` e `comparison` (`from`/`to` ISO UTC + `labelKey`) coerentes com `computeDeltaPct`.
3. **Given** que não houve receita no período comparativo (`previous = 0`), **When** o card renderiza,
   **Then** o badge fica no tom neutro (`•`, `—`, fundo `--admin-surface-muted`) — nunca `Infinity`,
   `NaN` ou `+100%`.
4. **Given** um usuário EDITOR/SUPPORT (sem finanças), **When** abro `/pt/admin`, **Then** vejo o
   "Resumo Editorial" de sempre — sem Δ, sem `Período anterior`, sem `Período:` financeiro.
5. **Given** um novo componente/rota que exija o KPI, **When** rodo
   `npx vitest run tests/unit/admin-dashboard-kpi-delta.test.ts`, **Then** a guarda cobre o builder
   puro, o SSR do card (positivo, negativo, zero, neutro e não-admin), a paridade i18n e a regra no DS.

## Requirements
- **FR-001**: O domínio MUST expor o builder puro `buildDashboardMonthlyRevenue(currentCents,
  previousCents, now)` em `src/domain/admin/dashboard-kpi.ts`, retornando
  `{ revenueMonthCents, revenuePreviousMonthCents, revenueMonthDeltaPct, period, comparison }`: o
  `period` e o `comparison` são `ReportPeriodRangeView` (`from`/`to` ISO UTC reais + `labelKey`)
  resolvidos por `resolveReportPeriods({ preset: "current_month" }, now)` — mês corrente do 1º dia
  00:00 UTC até `now`; comparação do 1º dia 00:00 UTC do mês anterior até o mesmo dia/hora (com
  clamp no último dia do mês anterior); `revenueMonthDeltaPct` MUST ser `computeDeltaPct(current,
  previous)` (2 casas; `null` quando `previous <= 0`/não finito) e o valor MUST ser idêntico ao
  `deltaPct` de `buildMetricValue`. `AdminDashboardSnapshot` MUST estender esse contrato
  (`extends DashboardMonthlyRevenue`) — `revenueMonthCents` deixa de ser declarado à parte e os
  campos viram parte obrigatória do snapshot (API `/api/admin/dashboard` e página `/admin`).
- **FR-002**: `PgAdminRepository.getDashboardSnapshot(now, includeFinance)` MUST calcular a receita
  e a contagem de pedidos `PAID` por `paid_at` **dentro das janelas resolvidas** (`>= from AND <=
  to`, limites inclusivos): `revenueMonthCents` + `paidOrdersMonthCount` em `period`
  (`[1º do mês, now]`) e `revenuePreviousMonthCents` em `comparison` (`[1º do mês anterior, mesmo
  dia/hora]`) — numa única consulta agregada com `FILTER` dentro do `Promise.all` existente (sem
  N+1), ignorando `paid_at` nulo, status ≠ `PAID` e pagamentos 1 ms fora das janelas. Quando
  `includeFinance` é `false` (não-ADMIN), os três valores MUST ser `0`/`0`/`null` — o `period` e o
  `comparison` continuam resolvidos.
- **FR-003**: O card "Resumo do Mês" (ramo ADMIN de `AdminDashboardClient`) MUST exibir, mantendo
  título, `HelpTooltip` e a linha `summaryMeta` atuais: (a) o valor em BRL; (b) o badge de Δ% com
  seta e tom semânticos — `formatReportDeltaView` + helpers de tom/seta compartilhados com
  `ReportsKpiCards` via `src/components/admin/commercial/reports/report-ui.ts`
  (`reportDeltaToneClass`/`reportDeltaToneArrow`), com seta `aria-hidden` e o percentual textual
  ao lado (o sinal nunca depende só da cor); (c) a linha `Período anterior: R$ …`
  (`adminStudio.reports.previousValue`) com o valor de `revenuePreviousMonthCents`; (d) a linha de
  período explícito `Período: dd/mm/aaaa – dd/mm/aaaa` (`adminStudio.dashboard.summaryPeriod` +
  `formatReportDateRange(snapshot.period.from, snapshot.period.to, locale)`). O ramo
  não-ADMIN ("Resumo Editorial") MUST ficar inalterado. Só utilitários de espaçamento inteiros
  (`gap-1`/`gap-2`/`px-2`/`py-1`/`my-4`), raios da escala do Estúdio (`rounded-pill`) e tokens de
  cor do Estúdio; nenhum texto literal (tudo por `t()`).
- **FR-004**: i18n: a chave nova `adminStudio.dashboard.summaryPeriod` MUST existir em
  `messages/pt.json` (`"Período: {period}"`) e `messages/it.json` (`"Periodo: {period}"`), com
  paridade exata de chaves (`tests/contract/i18n-parity.test.ts`); a linha do valor comparado MUST
  reutilizar `adminStudio.reports.previousValue` (pt `"Período anterior: {value}"` / it
  `"Periodo precedente: {value}"`), sem duplicar a chave.
- **FR-005**: Prova de runtime (`tests/e2e/admin-studio.spec.ts`, Painel do Dia): com um pedido
  `PAID` de R$ 300,00 no mês corrente (agora) e outro de R$ 100,00 no 1º dia 00:00 UTC do mês
  anterior (início da janela de comparação), **When** abro `/pt/admin`, **Then** o card "Resumo do
  Mês" contém `Período: dd/mm/aaaa – dd/mm/aaaa`, o badge com seta + percentual assinado e
  `Período anterior: R$ …`; e `GET /api/admin/dashboard` devolve `revenueMonthCents >= 30000`,
  `revenuePreviousMonthCents >= 10000`, `revenueMonthDeltaPct` igual a `computeDeltaPct` dos dois
  valores, `period.from`/`comparison.from` no dia 1º 00:00 UTC com `labelKey`
  `adminStudio.reports.period.currentMonth`/`previousMonth`; o axe do dashboard segue sem violações.
- **FR-006**: `docs/design/design-system.md` §5 MUST registrar a regra (`UX-19`): todo KPI do
  Estúdio = rótulo + valor + Δ% (seta + percentual assinalado + tom semântico, nunca só cor) +
  período explícito; o "Resumo do Mês" usa `formatReportDeltaView`/`formatReportDateRange` e o
  período do servidor (`resolveReportPeriods`) — e MUST citar `tests/unit/admin-dashboard-kpi-delta.test.ts`
  e o e2e `admin-studio`.

## Success Criteria
- **SC-001**: `tests/unit/admin-dashboard-kpi-delta.test.ts`, `tests/integration/admin-dashboard-kpi.integration.test.ts`
  e `tests/e2e/admin-studio.spec.ts` verdes; `npx vitest run`, `npm run lint`, `npm run typecheck`,
  `npm run build` e a integração (0 pulados) sem erros.
- **SC-002**: O snapshot do dashboard (API `/api/admin/dashboard`) carrega os 5 campos novos sem
  regressão de contrato: `revenueMonthCents`/`paidOrdersMonthCount` continuam batendo com a janela
  do mês corrente (`[1º do mês, now]`) e os demais contadores/`recentAuditLogs` ficam intactos.

## Edge Cases & Errors
- **Sem base anterior (`previous = 0`)**: `revenueMonthDeltaPct = null` → badge neutro `• —`
  (`--admin-surface-muted`/`--admin-text-muted`), nunca `Infinity`/`NaN`.
- **Mês corrente zerado com anterior > 0**: `deltaPct = -100` → badge negativo `▼ -100%`.
- **Virada de ano**: em 10/01 o comparativo é 01/12–10/12 do ano anterior.
- **Clamp de dia**: em 31/03 o comparativo termina em 28/02 (último dia de fevereiro) às mesmas
  horas — nunca 31/02/03.
- **Limites inclusivos**: `paid_at` exatamente em `period.from`, `period.to`, `comparison.from` ou
  `comparison.to` conta; 1 ms depois de `period.to`/`comparison.to` não conta.
- **Pedido não-PAID ou `paid_at` nulo**: fora da soma e da contagem.
- **Não-ADMIN (EDITOR/SUPPORT)**: `includeFinance = false` → `0`/`0`/`null` e o card continua
  "Resumo Editorial" (sem bloco financeiro).
- **Histórico**: `paidOrdersMonthCount` passa a ser limitado por `paid_at <= now` (mesma janela de
  `revenueMonthCents`); pedidos com `paid_at` futuro não entram.

## Constraints
- Sem dependências novas, sem migração, sem tokens novos em `docs/design/tokens.css` e sem tocar
  em `src/app/globals.css`.
- Reusar `resolveReportPeriods`/`computeDeltaPct`/`formatReportDeltaView`/`formatReportDateRange`
  (nenhuma lógica de período/Δ duplicada).
- `AdminDashboardClient` continua client component sem relógio próprio: período, comparativo e Δ
  vêm todos do snapshot do servidor (SSR determinístico, zero hidratação divergente).
- Sem alterar textos existentes (`summaryTitle`, `summaryTooltip*`, `summaryMeta`, ramo editorial),
  o layout Bento (3 cards) nem os demais achados da série T-H.
- `docs/specs/estudio-v3-fase-g-area-gratuita.md` (WIP não rastreado de outro card) fica fora do
  stage.

## Out of Scope
- Sparkline no KPI (opcional no benchmark §10c) e Δ nos demais cards do dashboard (Agenda de Hoje,
  Fila de Atenção) ou no "Resumo Editorial".
- Δ de `paidOrdersMonthCount`/alunos/artigos (o KPI financeiro mostra o Δ da receita, como em
  `ReportsKpiCards`).
- Demais achados T-H (UX-21, UX-22, UX-23 — cards seguintes) e os relatórios comerciais.

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/admin-dashboard-kpi-delta.test.ts` |
| FR-002 | integration | `tests/integration/admin-dashboard-kpi.integration.test.ts` |
| FR-003 | unit | `tests/unit/admin-dashboard-kpi-delta.test.ts` |
| FR-004 | unit | `tests/unit/admin-dashboard-kpi-delta.test.ts` |
| FR-005 | e2e | `tests/e2e/admin-studio.spec.ts` |
| FR-006 | unit | `tests/unit/admin-dashboard-kpi-delta.test.ts` |

> Ordem de escrita: contrato → integração → e2e → unidade. Cada arquivo de teste começa com
> `// Spec: docs/specs/0014-ux-19-kpi-dashboard-delta-periodo.md`; cada teste cita `// FR-###` e
> descreve comportamento. A prova de runtime é o e2e `admin-studio` (card + JSON da API) e a prova
> de SSR é a guarda unitária (rótulos reais de `messages/pt.json`).

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: o dashboard busca o overview de Relatórios no cliente ou o Δ vem no snapshot do servidor? → resolvida: vem no snapshot (`getDashboardSnapshot`), como todo o resto do Painel do Dia — o card nasce renderizado no SSR, sem waterfall de fetch nem flash de `—`; o repositório calcula as duas janelas em uma única consulta agregada (mesmo padrão `FILTER` de `PgAdminReportsRepository`).
- [x] NEEDS CLARIFICATION: qual janela de comparação — mês anterior fechado ou mesmo trecho do mês anterior? → resolvida: mesmo trecho (equivalente ao preset `current_month` dos Relatórios), via `resolveReportPeriods({ preset: "current_month" }, now)`: `[1º do mês, now]` × `[1º do mês anterior, mesmo dia/hora com clamp]` — comparar mês parcial com mês fechado distorceria o Δ nos primeiros dias.
- [x] NEEDS CLARIFICATION: o período exibido é o rótulo ("Mês atual") ou as datas? → resolvida: as datas (`Período: 01/12/2026 – 31/12/2026`, `formatReportDateRange` UTC) — é o que o benchmark pede por "período explícito" e não depende de interpretação do título; o rótulo i18n do período segue nos Relatórios.
- [x] NEEDS CLARIFICATION: o badge de Δ precisa de `aria-label` próprio? → resolvida: não — a seta é `aria-hidden` e o percentual assinado (`+25,5%`) fica no fluxo de texto ao lado de `Período anterior: R$ …`, igual ao `ReportsKpiCards` que já passa no axe (o sinal nunca é só a cor nem só a seta).
- [x] NEEDS CLARIFICATION: a linha `paidOrdersMonthCount` muda de critério? → resolvida: sim, passa a usar a mesma janela de `revenueMonthCents` (`paid_at` entre `period.from` e `period.to`, inclusive `<= now`) — antes era só `>= startOfMonth`; na prática só exclui `paid_at` futuro, mantendo o número coerente com o período exibido.
