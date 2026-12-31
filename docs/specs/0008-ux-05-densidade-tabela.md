---
feature: "UX-05: Densidade única de linha nas tabelas do Estúdio"
issue: "#145"
status: implemented
risco: baixo
---

# UX-05 — Densidade única de linha nas tabelas do Estúdio Administrativo

## Contexto e intenção
A auditoria UI/UX v3 (`docs/design/admin-uiux-audit-v3.md`, §3, UX-05) mediu **cinco alturas de
linha** nas tabelas do Estúdio — 36px (Registro de Atividades) × 40px (Relatórios e Aulas 101) ×
56px (Pedidos) × 62–66px (Clientes, Cupons, Usuários) — porque cada célula tinha o seu próprio
`py-*` (10px ou 12px) e cada linha comportava controles de alturas diferentes. O Estúdio passa a
ter **uma única densidade de linha** — *comfortable*, 44px, com cabeçalho sticky de 48px —
tokenizada no Design System (`--spacing-row-comfortable` / `--spacing-row-header`) e aplicada pelo
CSS compartilhado `.jp-table-wrap`; as células não carregam mais espaçamento vertical nem altura
crua, e uma guarda de ratchet impede a volta das alturas divergentes.

## User Scenarios & Testing

### User Story 1 — Tabelas com a mesma densidade em todo o Estúdio (Priority: P1)
Como admin, quero que todas as tabelas do Estúdio tenham a mesma altura de linha para varrer
listas rapidamente sem o ritmo mudar de tela para tela.

**Acceptance Scenarios**:
1. **Given** `docs/design/tokens.css`, **When** leio o `@theme static`, **Then** existem exatamente
   `--spacing-row-comfortable: 44px` e `--spacing-row-header: 48px` — nenhum terceiro token
   `--spacing-row-*` (a variante compacta fica fora desta entrega).
2. **Given** uma tabela dentro de `.jp-admin-studio .jp-table-wrap`, **When** renderizada,
   **Then** as células `tbody td` medem 44px de altura (faixa *comfortable* 40–48 da auditoria) e os
   `thead th` medem 48px, ambos sem `padding-block` próprio e com o cabeçalho sticky preservado.
3. **Given** uma célula `<td>`/`<th>` de `src/components/admin/**`, **When** inspeciono a classe,
   **Then** ela não tem `py-*`/`pt-*`/`pb-*` nem `h-[NNpx]`/`min-h-[NNpx]` — o ritmo vertical vem
   do token.
4. **Given** um componente novo com `<td className="px-4 py-3">` em `src/components/admin/**`,
   **When** rodo `npx vitest run tests/unit/admin-table-density-guard.test.ts`, **Then** a guarda
   falha apontando arquivo e linha.
5. **Given** as 7 rotas com tabela populada da auditoria (`/admin/registro-atividades`,
   `/admin/relatorios`, `/admin/ensino/aulas-101`, `/admin/comercial/pedidos`,
   `/admin/comercial/clientes`, `/admin/comercial/cupons`, `/admin/usuarios`), **When** meço as
   linhas no navegador, **Then** toda linha de dados mede 44px (dentro de 40–48) e todo cabeçalho
   mede 48px.
6. **Given** a linha de Usuários com o select de papel, **When** renderizada, **Then** o select usa
   a altura de controle `md` (40px, `h-control-md` + `py-0`) e cabe dentro da linha de 44px.

## Requirements
- **FR-001**: `docs/design/tokens.css` MUST declarar, em `@theme static`, exatamente 2 tokens de
  densidade de tabela — `--spacing-row-comfortable: 44px` (linha) e `--spacing-row-header: 48px`
  (cabeçalho) — de forma que o Tailwind gere `h-row-comfortable`/`h-row-header`; e
  `docs/design/design-system.md` §5 MUST documentar os 2 tokens, os utilitários e o uso de cada um.
- **FR-002**: `src/app/globals.css` MUST, no escopo `.jp-admin-studio .jp-table-wrap`, fixar
  `thead th { height: var(--spacing-row-header); padding-block: 0; }` e
  `tbody td { height: var(--spacing-row-comfortable); padding-block: 0; }` — preservando o
  cabeçalho sticky (`position: sticky`) e a rolagem interna do contêiner — de modo que toda tabela
  do Estúdio receba a mesma densidade sem classe vertical por célula.
- **FR-003**: Em `src/components/admin/**`, nenhuma célula `<td>`/`<th>` MUST carregar espaçamento
  vertical (`py-*`, `pt-*`, `pb-*`) nem altura (`h-[NNpx]`/`min-h-[NNpx]` ou `h-row-*`); controles
  dentro de célula MUST caber na linha de 44px usando os tokens de controle do DS (o select de
  papel de `AdminTeamClient` usa `h-control-md` + `py-0`, 40px).
- **FR-004**: A guarda `tests/unit/admin-table-density-guard.test.ts` MUST reprovar: (a) um
  terceiro token `--spacing-row-*` ou valor fora de 44px/48px, (b) o CSS do `.jp-table-wrap` sem
  as duas alturas por token ou com altura literal, (c) qualquer `<td>`/`<th>` de
  `src/components/admin/**` com `py-*`/`pt-*`/`pb-*` ou altura crua/`h-row-*`; e o e2e
  `tests/e2e/admin-table-density.spec.ts` MUST provar, nas rotas com tabela populada, linhas de
  44px (faixa 40–48) e cabeçalhos de 48px.

## Success Criteria
- **SC-001**: `tests/unit/admin-table-density-guard.test.ts` passa com 0 células com `py-*`/altura
  e exatamente 2 tokens `--spacing-row-*`; `npx vitest run`, `npm run lint`, `npm run typecheck`,
  `npm run build`, a integração e o e2e `admin-table-density` (+ `admin-studio`) verdes.

## Edge Cases & Errors
- Tabelas com campos editáveis na célula (`/admin/site/textos`: input de override + texto padrão)
  partem da linha de 44px e **crescem** com o campo — a altura do token é um mínimo de linha, não
  um teto; essas células mantêm `align-top` para o campo colar no topo.
- Linhas com duas linhas de texto (Pedidos/Assinaturas: nome + e-mail; Cupons: selo empilhado) e
  com botões de ação (`AdminActionButton`, 40px) cabem em 44px sem padding vertical de célula.
- A confirmação inline (`ConfirmInlineAction`) troca o botão por um grupo com texto e dois botões:
  é um estado transitório da linha e pode exceder 44px enquanto aberto.
- `max-h-[…]`, `min-h-[calc(…)]` e alturas de ícone/avatar não são altura de linha e ficam fora da
  guarda; `h-[NNpx]` de contêiner continua sob a guarda da UX-04 (`admin-uiux-guard.test.ts`).

## Constraints
- Sem dependências novas; sem tocar nos tokens de controle da UX-04 nem no `Button` compartilhado
  (site público/EAD); tokens vivem em `docs/design/tokens.css` (fonte única —
  `tests/unit/design-tokens-guard.test.ts`).
- Sem texto de UI novo (nenhuma chave i18n muda) e sem mudança de API/banco.
- Acessibilidade: cabeçalho sticky, `scope="col"` e `<caption>` preservados; contraste e axe sem
  regressão.

## Out of Scope
- Variante compacta de tabela (`data-density="compact"`, 32–36px) — nenhuma tabela a usa.
- Meios-passos de espaçamento (`py-2.5`, `gap-1.5`, …) de UX-17 (card T-C3) e o restante da
  auditoria UX v3.
- Alturas de linha fora do Estúdio (site público, Área do Aluno e tabela de cookies).

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/admin-table-density-guard.test.ts` |
| FR-002 | unit | `tests/unit/admin-table-density-guard.test.ts` |
| FR-003 | unit + e2e | `tests/unit/admin-table-density-guard.test.ts` · `tests/e2e/admin-table-density.spec.ts` |
| FR-004 | unit + e2e | `tests/unit/admin-table-density-guard.test.ts` · `tests/e2e/admin-table-density.spec.ts` |

> Cada arquivo de teste começa com `// Spec: docs/specs/0008-ux-05-densidade-tabela.md`; cada teste
> cita `// FR-###` e descreve comportamento.

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: qual altura única de linha? → resolvida: *comfortable* 44px
  (`--spacing-row-comfortable`), dentro da faixa 40–48 exigida pela auditoria §3 UX-05; cabeçalho
  48px (`--spacing-row-header`), como recomenda a auditoria.
- [x] NEEDS CLARIFICATION: existe variante compacta? → resolvida: não nesta entrega — nenhuma
  tabela declara `data-density="compact"`; a auditoria a trata como opcional.
- [x] NEEDS CLARIFICATION: como garantir linha igual com conteúdos diferentes (botões de 40px,
  select, duas linhas de texto)? → resolvida: a altura vem do CSS `.jp-admin-studio .jp-table-wrap`
  (token) com `padding-block: 0` nas células, e os controles dentro de célula usam os tokens da
  UX-04 (`h-control-md` 40px no select de papel); a linha de 44px é mínimo e comporta todos eles.
