---
feature: "UX-06/UX-09/UX-20: copy e enums do Estúdio (status de reserva, subtítulo único, ícone Lucide)"
issue: "#149"
status: implemented
risco: baixo
---

# UX-06 / UX-09 / UX-20 — Copy e enums do Estúdio

## Contexto e intenção
A auditoria de UI/UX v3 (`docs/design/admin-uiux-audit-v3.md` §3) encontrou três desvios de
copy no Estúdio: (UX-06, P1) a aba **Reservas** de Aulas 101 mostra o código cru do enum
(`CANCELED_BY_STUDENT`, `RESCHEDULED`) na coluna Status; (UX-09, P2) o subtítulo da página
aparece **duas vezes** em Formações, Módulos, Relatórios e Aulas ao Vivo; (UX-20, P2) o estado
vazio de Aulas ao Vivo usa o glifo de texto `✦` como ícone em vez de um ícone Lucide.
A entrega traduz todos os status de reserva (pt/it), deixa o subtítulo uma única vez por página
e troca o glifo por ícone do conjunto do Design System.

## User Scenarios & Testing

### User Story 1 — Status de reserva legíveis em Aulas 101 › Reservas (Priority: P1)
Como admin, quero ler o status de cada reserva em português/italiano (ex.: "Cancelada pelo aluno",
"Remarcada") para entender a situação sem decifrar códigos de engenharia.

**Acceptance Scenarios**:
1. **Given** reservas com status `CANCELED_BY_STUDENT`, `RESCHEDULED`, `CANCELED_BY_TEACHER`,
   `HOLD`, `CONFIRMED`, `COMPLETED` e `NO_SHOW`, **When** abro `/pt/admin/ensino/aulas-101`
   (aba Reservas), **Then** a coluna Status mostra o rótulo traduzido de cada um e nenhum texto
   da tabela casa com `/[A-Z]+_[A-Z_]+/`.
2. **Given** a mesma tela em `/it/admin/ensino/aulas-101`, **When** a página renderiza, **Then**
   os rótulos aparecem em italiano ("Annullata dallo studente", "Riprogrammata").
3. **Given** o filtro de status da toolbar, **When** o abro, **Then** ele lista todos os membros
   do enum `booking_status` com o rótulo traduzido (além de "Todos").
4. **Given** um status fora do enum (valor futuro ou legado), **When** a linha é renderizada,
   **Then** aparece um rótulo humano de fallback ("Status desconhecido") — nunca o código cru.

### User Story 2 — Subtítulo uma única vez por página (Priority: P2)
Como admin, quero que o subtítulo da página apareça só no cabeçalho do Estúdio para não reler a
mesma frase duas vezes e para o conteúdo começar direto na ação/lista.

**Acceptance Scenarios**:
1. **Given** `/pt/admin/ensino/formacoes`, `/pt/admin/ensino/modulos` e `/pt/admin/relatorios`,
   **When** a página carrega, **Then** o texto do subtítulo ocorre exatamente **1×** no corpo.
2. **Given** `/pt/admin/ensino/aulas-ao-vivo`, **When** a página carrega, **Then** o `h1` é o nome
   da área ("Aulas Ao Vivo") e "Em construção" + o corpo aparecem só no `EmptyStateCard` (1× cada).

### User Story 3 — Ícone do Design System no estado "Em construção" (Priority: P2)
Como admin, quero que o estado vazio use um ícone Lucide coerente com a área, não um caractere
decorativo.

**Acceptance Scenarios**:
1. **Given** `/pt/admin/ensino/aulas-ao-vivo`, **When** o estado vazio renderiza, **Then** o ícone
   é um `<svg>` Lucide (`Video`, 20px, `aria-hidden="true"`) e não há `✦` no texto da página.
2. **Given** qualquer `EmptyStateCard` do Estúdio (inclui o de produtos), **When** o código é
   varrido, **Then** nenhum usa o glifo `✦`.

## Requirements
- **FR-001**: a aba Reservas de Aulas 101 (`ScheduleBookingsPanel`) MUST mapear **todos** os
  membros do enum `booking_status` (`HOLD`, `CONFIRMED`, `RESCHEDULED`, `CANCELED_BY_STUDENT`,
  `CANCELED_BY_TEACHER`, `COMPLETED`, `NO_SHOW`) para chaves i18n
  `adminStudio.enums.bookingStatus.<STATUS>` existentes em `messages/pt.json` e `messages/it.json`,
  com rótulo humano em cada idioma; status fora do enum MUST cair numa chave humana de fallback
  (`adminStudio.enums.bookingStatus.UNKNOWN`) e o código cru MUST NOT aparecer na tabela; o filtro
  de status da toolbar MUST listar todos os membros do enum com o rótulo traduzido.
- **FR-002**: o texto do subtítulo MUST ocorrer exatamente **1×** por página em
  `/admin/ensino/formacoes`, `/admin/ensino/modulos`, `/admin/relatorios` e
  `/admin/ensino/aulas-ao-vivo`: os painéis (`FormationsPanel`, `ModulesPanel`,
  `CommercialReportsPanel`) MUST NOT repetir o subtítulo do shell; `/admin/relatorios` MUST passar
  `reports.subtitle` ao shell; `/admin/ensino/aulas-ao-vivo` MUST usar o título da área
  (`navLiveClasses`) no shell, sem `subtitle`, deixando "Em construção" + corpo apenas no
  `EmptyStateCard`.
- **FR-003**: o `EmptyStateCard` de Aulas ao Vivo MUST usar um ícone Lucide (`Video`, 20px,
  `aria-hidden="true"`) no lugar do glifo `✦`; nenhum `EmptyStateCard` do Estúdio (inclui o de
  produtos) MUST usar o glifo `✦` como ícone.

## Success Criteria
- **SC-001**: e2e `tests/e2e/admin-copy-enums.spec.ts` verde — tabela de Reservas sem
  `/[A-Z]+_[A-Z_]+/`, rótulos pt e it presentes, subtítulo 1× nas 4 rotas, `✦` ausente em Aulas ao
  Vivo; guarda unitária `tests/unit/admin-copy-enums-guard.test.ts` verde (cobertura do enum,
  fallback humano, subtítulo único, ícone Lucide).
- **SC-002**: `npx vitest run`, `npm run lint`, `npm run typecheck`, `npm run build` e o e2e do
  spec verdes; `admin-studio` (axe nos 3 temas) sem regressão.

## Edge Cases & Errors
- Status desconhecido/futuro (ex.: `SOMETHING_NEW`) ou legado `CANCELLED`: rótulo humano de
  fallback (`UNKNOWN`), nunca o código.
- Reserva sem nome do aluno: mantém o fallback atual (`enums.userRole.STUDENT`) — fora do escopo.
- Locale `it`: rótulos italianos; paridade de chaves pt/it preservada (`i18n-parity`).
- Subtítulo longo que quebra linha no layout: `innerText` não insere quebra por wrap; a contagem
  por texto continua 1×.
- Página com estado vazio (Formações/Módulos sem registros): o subtítulo continua 1× (só no shell).

## Constraints
- Sem novas dependências; sem mudança de API/contrato de dados; sem migração.
- Guardas existentes verdes: `i18n-parity`, `client-messages-guard`, `i18n-ui-strings-guard`
  (nada de texto PT literal em `.tsx` do admin), `design-tokens-guard`, `admin-modularity-guard`.
- Ícones Lucide 20px (`h-5 w-5`, `strokeWidth={1.75}`, `aria-hidden="true"`), como nos demais
  `EmptyStateCard` do Estúdio.

## Out of Scope
- Outros enums crus fora de Reservas (ex.: `orderStatus` já é traduzido).
- Redesenho do estado vazio de Aulas ao Vivo (o stub continua "Em construção").
- Textos de `booking.*` da Área do Aluno (já traduzidos em `StudentBookingClient`).
- Ajustes de espaçamento/tipografia do cabeçalho do Estúdio (UX-15/UX-17).

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/admin-copy-enums-guard.test.ts` |
| FR-001 | e2e | `tests/e2e/admin-copy-enums.spec.ts` |
| FR-002 | unit | `tests/unit/admin-copy-enums-guard.test.ts` |
| FR-002 | e2e | `tests/e2e/admin-copy-enums.spec.ts` |
| FR-003 | unit | `tests/unit/admin-copy-enums-guard.test.ts` |
| FR-003 | e2e | `tests/e2e/admin-copy-enums.spec.ts` |

> Ordem de escrita: contrato → integração → e2e → unidade. Cada arquivo de teste começa com
> `// Spec: docs/specs/0005-ux-06-ux-09-ux-20-copy-enums.md`; cada teste cita `// FR-###` e descreve
> comportamento.

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: o que exibir para status fora do enum (valor futuro ou legado
  `CANCELLED`)? → resolvida: chave humana `adminStudio.enums.bookingStatus.UNKNOWN`
  ("Status desconhecido" / "Stato sconosciuto"); o código cru nunca aparece.
- [x] NEEDS CLARIFICATION: o filtro de status da toolbar lista só os 4 status antigos ou todos os
  membros do enum? → resolvida: todos os 7 membros de `booking_status`, cada um com o rótulo
  traduzido (além de "Todos").
- [x] NEEDS CLARIFICATION: em Aulas ao Vivo, qual texto fica no `h1` do shell? → resolvida:
  `navLiveClasses` ("Aulas Ao Vivo" / "Lezioni dal Vivo"), como nas demais rotas do Estúdio;
  "Em construção" + corpo ficam só no `EmptyStateCard` (elimina a duplicação de título e corpo).
- [x] NEEDS CLARIFICATION: o glifo `✦` do estado vazio de produtos (`ProductsClient`) entra nesta
  entrega? → resolvida: sim — o critério da auditoria é "nenhum glifo decorativo em
  `EmptyStateCard`"; troca por ícone Lucide (`Package`).
- [x] NEEDS CLARIFICATION: em Relatórios, o painel mantém o `h2` "Relatórios comerciais"? →
  resolvida: sim — o `h2` é o título da seção de relatórios (não é o subtítulo); só o parágrafo
  do subtítulo sai do painel e passa a ser o `subtitle` do shell.
