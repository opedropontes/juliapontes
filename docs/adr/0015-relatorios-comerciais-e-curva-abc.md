# ADR-0015 — Relatórios Comerciais, Períodos Comparados e Curva ABC

- **Status:** Aceita (pré-go-live — item 11 do PO)
- **Data:** 2026-12-28

## Contexto

O menu Comercial tinha abas operacionais (regras, campanhas, cupons, alunos, pedidos, mensagens) e só existia `getDashboard` (receita do mês). O PO pediu controle mais robusto de vendas e assinaturas recorrentes, **relatórios** (após pesquisa) e **Curva ABC**, com comparação entre períodos semelhantes.

## Decisão

### 1. Cálculo on-the-fly (sem tabela de agregados)

- Relatórios são agregações SQL calculadas na requisição sobre `orders`, `order_items`, `subscriptions`, `entitlements`, `users`, `products`, `product_translations`, `coupons`, `offer_campaigns`, `lesson_progress`, `certificates`.
- Repositório dedicado `src/infrastructure/admin/pg-admin-reports.repository.ts` + serviço `AdminReportsService` (wired no `admin.container.ts`), rotas `/api/admin/reports/*` com permissão `reports:view_commercial` (ADMIN com 2FA) e `Cache-Control: no-store`.
- Índice recomendado na migração: `orders(paid_at) WHERE status = 'PAID'`.

### 2. Períodos e comparação

- **Padrão: `current_month`** ("mês atual"). Presets (`reportPeriodSchema`, discriminated union por `preset`):
  - `current_month` — 1º dia do mês corrente → agora; comparação = 1º dia → mesmo dia do mês anterior (clamp no último dia do mês anterior).
  - `previous_month` — mês anterior fechado; comparação = mês anterior a esse.
  - `last_90_days` — últimos 90 dias; comparação = os 90 dias imediatamente anteriores.
  - `quarter` (`quarter` 1–4 + `year`) — trimestre informado; comparação = mesmo trimestre do ano anterior.
  - `month` (`month` 1–12 + `year`) — mês informado; comparação = mesmo mês do ano anterior.
  - `custom` (`from`, `to`) — intervalo informado; comparação = período imediatamente anterior de mesma duração.
- Resolução em função pura `resolveReportPeriods(input, now)` (`src/domain/admin/report-period.ts`), testada com relógio fixo (clamp de fevereiro, virada de ano, custom).
- Granularidade da série temporal derivada da duração: `day` ≤ 62 dias, `week` ≤ 180, `month` acima (override opcional `granularity`).
- **Resposta de cada endpoint:** `{ period: {from,to,labelKey}, comparison: {from,to,labelKey} | null, metrics: { <m>: { value, previous, deltaPct } } }`, com `deltaPct = ((value - previous)/previous)*100` quando `previous > 0` (senão `null` → UI mostra "—").

### 3. Curva ABC

- Ordena entidades por receita decrescente no período e acumula; **A** = acumulado até 80% da receita total, **B** = até 95%, **C** = restante. Dimensões: `customer` (pedidos PAID por usuário) e `product` (itens de pedidos PAID).
- Resposta: lista com receita, nº pedidos, % do total, acumulado e classe + resumo por classe.

### 4. Catálogo de relatórios (pesquisa)

- **P0 (implementar):** R1 resumo de vendas (receita bruta/líquida, pedidos PAID, ticket médio, descontos, reembolsos/chargebacks), R2 receita por produto, R4 conversão do checkout (PAID ÷ criados, pendentes), R6 série temporal, R7 assinaturas (MRR/ARR/base/nuevas/canceladas), R8 churn/coorte/`cancelAtPeriodEnd`/PAST_DUE, R10 Curva ABC clientes, R11 Curva ABC produtos.
- **P1 (segunda leva):** R3 vendas por método de pagamento, R5 desempenho de cupons/campanhas, R12 base de clientes (alunos × gratuitos, recompra), R13 engajamento LMS (conclusão, certificados).
- **P2 (backlog):** R9 LTV simplificado/ARPU (exige ≥ 3 meses de dados), R14 ocupação de turmas.
- Export CSV por endpoint (`?format=csv`, `text/csv; charset=utf-8`).

### 5. UI

- Abas novas em `/admin/comercial`: **Assinaturas** (lista de `subscriptions`) e **Relatórios** (seletor de preset/período + rótulo da comparação; cards KPI com valor atual × comparado × Δ; série em barras CSS/SVG inline, sem biblioteca de gráficos; tabela ABC; botão Exportar CSV).
- Sem multi-moeda: apenas BRL (não existe coluna de moeda além de `orders.currency` default BRL).

## Consequências

- Nenhuma tabela nova; custo das consultas depende de índices em `orders(status, created_at)` (existente) + `orders(paid_at)` (novo).
- Comparação sempre disponível (o usuário nunca "esquece" de comparar); `deltaPct` nulo é exibido como "—".
- Relatórios P1/P2 ficam documentados aqui e podem virar cards próprios sem mudar contrato.

## Alternativas Consideradas

- **Tabela materializada de agregados** — complexidade de refresh e dados defasados; desnecessário para o volume atual; rejeitado.
- **Biblioteca de gráficos (recharts etc.)** — peso/bundle; barras CSS/SVG resolvem; rejeitado.
- **Período padrão 90 dias** — PO decidiu "mês atual" como padrão em 28/12/2026.
