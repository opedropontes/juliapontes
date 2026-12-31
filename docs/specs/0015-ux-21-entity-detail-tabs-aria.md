---
feature: "UX-21: ARIA consistente no EntityDetailTabs (radiogroup + painel nomeado)"
issue: "#150"
status: implemented
risco: baixo
---

# UX-21 — ARIA consistente no `EntityDetailTabs` (radiogroup + painel nomeado)

## Contexto e intenção
A auditoria UI/UX v3 (`docs/design/admin-uiux-audit-v3.md`, §3, UX-21) encontrou no
`EntityDetailTabs` (`EntityDetailTabs.tsx:58-76` — abas de detalhe de Formação/Curso/Módulo/Aula)
um híbrido de padrões ARIA: o controle é o `SegmentedControl` (`role="radiogroup"` +
`role="radio"` + `aria-checked`) e o conteúdo da aba ativa era um `<div role="tabpanel">` órfão,
sem `tablist`/`tab`/`aria-selected`. O §11d do benchmark exige OU o padrão APG completo
(`tablist`/`tab`/`tabpanel` + `aria-selected`) OU um padrão assumido de ponta a ponta. O Estúdio
já usa `SegmentedControl` (radiogroup) como seletor de seção em Aparência, Taxonomia, Quizzes e
Agenda; só o `MediaLibraryModal` usa o padrão APG completo. O conserto assume o padrão
**radiogroup** no componente (1ª alternativa da auditoria): o `SegmentedControl` continua
nomeando e operando as abas (setas/Home/End, opções desabilitadas com `tooltip`, roving
`tabIndex`) e o painel da aba ativa vira uma **região nomeada** — `<section aria-label={rótulo da
aba ativa}>` — em vez de um `tabpanel` órfão. Nenhum `role="tabpanel"` fica fora de
`tablist`/`tab`: a guarda de a11y passa a reprovar `tabpanel` sem `role="tab"` controlador,
mantendo o `MediaLibraryModal` como o único consumidor válido do padrão APG.

## User Scenarios & Testing

### User Story 1 — Trocar de aba de detalhe com ARIA coerente e teclado (Priority: P2)
Como admin que usa leitor de tela ou teclado, quero que as abas de detalhe de Formação/Curso/
Módulo/Aula se anunciem como um grupo de opções (uma selecionada) seguido de uma região nomeada
pela aba ativa, sem um `tabpanel` que não pertence a nenhum `tablist`, para entender onde estou
e trocar de aba sem usar o mouse.

**Acceptance Scenarios**:
1. **Given** um item editável aberto em `/pt/admin/ensino/formacoes` (ou cursos/módulos/aulas),
   **When** leio o markup das abas, **Then** o controle é `role="radiogroup"` com `aria-label`
   "Abas do item" e opções `role="radio"` com `aria-checked`, e o conteúdo está em
   `<section aria-label="<rótulo da aba ativa>">` — sem `role="tabpanel"`, `role="tab"` nem
   `role="tablist"` no componente.
2. **Given** a aba "Dados" ativa, **When** foco o rádio ativo e pressiono `→`, `End` e `Home`,
   **Then** o foco e a seleção andam para Pré-requisitos / Quizzes / Dados e a região nomeada
   passa a ser "Pré-requisitos" / "Quizzes" / "Dados".
3. **Given** um item novo (não salvo), **When** vejo as abas, **Then** as abas de relação
   continuam `disabled` com `title` de dica e o aviso fica em `role="note"` fora da região.
4. **Given** `src/` inteiro, **When** rodo `npx vitest run tests/unit/a11y-residual-guard.test.ts
   tests/unit/ux-21-entity-detail-tabs-aria.test.ts`, **Then** nenhum `.tsx` tem `role="tabpanel"`
   fora do padrão `tablist`/`tab`/`tabpanel` (o `MediaLibraryModal` é o único válido) e o
   `EntityDetailTabs` não declara `tabpanel`.
5. **Given** os e2e das abas do Ensino (`admin-ensino-tabs`, `admin-course-tabs`,
   `admin-module-tabs`, `admin-lesson-tabs`, `admin-ensino-relations`), **When** rodo Playwright,
   **Then** o painel é escopado por `getByRole("region", { name: <rótulo>, exact: true })`,
   `getByRole("tabpanel")` tem 0 elementos e o axe com as abas abertas fica sem violações.

## Requirements
- **FR-001**: `src/components/admin/teaching/EntityDetailTabs.tsx` MUST assumir o padrão
  **radiogroup**: manter o `SegmentedControl` nomeado por `adminStudio.entityTabs.ariaLabel` (com
  `role="radio"`, `aria-checked`, `disabled`/`title` e roving `tabIndex` da ativa `0`/demais
  `-1`, setas ←/→/↑/↓ + `Home`/`End` inalterados) e renderizar o conteúdo da aba ativa em
  `<section aria-label={activeTab?.label}>` (região nomeada pelo rótulo da aba ativa) — o arquivo
  MUST NOT conter `role="tabpanel"`, `role="tab"` nem `role="tablist"`.
- **FR-002**: `tests/unit/a11y-residual-guard.test.ts` MUST proibir `role="tabpanel"` fora do
  padrão `tablist`/`tab`/`tabpanel`: todo `role="tabpanel"` precisa de `id` e de um `role="tab"`
  no mesmo arquivo com `aria-controls` igual a esse `id` (e o arquivo precisa ter `role="tablist"`);
  todo `role="tab"` MUST ter `aria-controls` e `aria-selected`. A isenção anterior para `tabpanel`
  órfão em arquivo com `SegmentedControl` (`EntityDetailTabs`) MUST sair — o `MediaLibraryModal`
  permanece o único consumidor válido do padrão APG.
- **FR-003**: `tests/unit/ux-21-entity-detail-tabs-aria.test.ts` (novo) MUST provar por SSR
  (`renderToStaticMarkup` com os rótulos reais de `messages/pt.json`): (a) `role="radiogroup"` com
  `aria-label="Abas do item"` e rádio ativo `aria-checked="true"` + `tabindex="0"` (demais
  `aria-checked="false"` + `tabindex="-1"`); (b) o conteúdo dentro de
  `<section aria-label="<rótulo da aba ativa>">` e ausência de `role="tabpanel"`/`role="tab"`/
  `role="tablist"`; (c) `hint` em `role="note"` fora da região e aba `disabled` com `title`;
  (d) `active` inexistente renderiza o conteúdo sem nomear a `<section>`; (e) varredura estática:
  `EntityDetailTabs.tsx` sem `role="tabpanel"` e `src/**/*.tsx` sem `tabpanel` fora de `tablist`.
- **FR-004**: i18n MUST ficar inalterado: nenhuma chave nova; `adminStudio.entityTabs.ariaLabel`
  continua nomeando o radiogroup (`pt` "Abas do item" / `it` "Schede dell'elemento") e as chaves
  de `adminStudio.entityTabs` têm paridade exata `pt`/`it`.
- **FR-005**: Prova de runtime (`tests/e2e/admin-ensino-tabs.spec.ts`): com a edição da Formação
  aberta, o e2e MUST focar o rádio ativo e provar `ArrowRight`/`End`/`Home` (seleção + foco +
  região nomeada acompanhando a aba), asserir `getByRole("tabpanel")` com 0 elementos e rodar
  `AxeBuilder` (`blockingAxeViolations` = `[]`) com as abas abertas. Os cinco e2e das abas do
  Ensino (`admin-ensino-tabs`, `admin-course-tabs`, `admin-module-tabs`, `admin-lesson-tabs`,
  `admin-ensino-relations`) MUST escopar o painel por
  `getByRole("region", { name: <rótulo da aba ativa>, exact: true })` e asserir `tabpanel` com 0
  elementos ao abrir e ao fechar o detalhe.
- **FR-006**: `docs/design/design-system.md` §9 MUST registrar a regra (`UX-21`): abas de detalhe
  do Ensino usam o padrão radiogroup (`SegmentedControl` + `aria-checked`) com o painel em
  `<section aria-label>` (região nomeada pela aba ativa); `role="tabpanel"` só vale dentro do
  padrão APG (`tablist`/`tab`/`tabpanel` + `aria-selected`, ex.: `MediaLibraryModal`); MUST citar
  `tests/unit/ux-21-entity-detail-tabs-aria.test.ts` e
  `tests/unit/a11y-residual-guard.test.ts`.

## Success Criteria
- **SC-001**: `tests/unit/ux-21-entity-detail-tabs-aria.test.ts`,
  `tests/unit/a11y-residual-guard.test.ts`, `npx vitest run`, `npm run lint`, `npm run typecheck`,
  `npm run build`, a integração (0 pulados) e os cinco e2e das abas do Ensino verdes.
- **SC-002**: Zero `role="tabpanel"` fora de `tablist`/`tab` em `src/` (o `MediaLibraryModal`
  mantém 2 `tab` + 2 `tabpanel` controlados), zero `tabpanel` no `EntityDetailTabs`, axe sem
  violações `moderate+` com as abas de detalhe abertas e teclado (setas/Home/End) operando.

## Edge Cases & Errors
- **`active` inexistente**: a `<section>` fica sem `aria-label` (não vira landmark) e o conteúdo
  continua renderizado — nunca `aria-label="undefined"`.
- **Aba desabilitada**: radio `disabled` com `title` de dica, ignorada por setas/`Home`/`End` e
  fora da ordem de tabulação; o grupo continua nomeado.
- **`hint` presente**: `<p role="note">` dentro da barra (fora da região), antes da `<section>`.
- **Rótulos prefixados**: "Cursos" (aba) × "Cursos da formação: …" (região interna do editor) e
  "Aulas" × "Aulas do módulo: …" — os e2e usam `exact: true` para não colidir em strict mode.
- **Painel fechado** (Cancelar/Fechar): o `EntityDetailTabs` desmonta — 0 regiões das abas, 0
  `tabpanel`, 0 radiogroup "Abas do item".
- **Sem mudança de texto**: nenhuma chave i18n, rótulo de aba, `aria-label` de grupo ou
  `title`/tooltip muda; o `aria-label` do painel passa a viver na `<section>`.

## Constraints
- Sem dependências novas, sem tokens novos em `docs/design/tokens.css`, sem migração e sem tocar
  em `src/app/globals.css`.
- Em `src/`, só `EntityDetailTabs.tsx` muda (mais `docs/design/design-system.md`); o
  `SegmentedControl`, o `MediaLibraryModal` e os demais radiogroups (Aparência, Taxonomia,
  Quizzes, Agenda) ficam intactos.
- `docs/specs/estudio-v3-fase-g-area-gratuita.md` (WIP não rastreado de outro card) e
  `docs/planning/roadmap-fases.md` (mudança de outro card/PO) ficam fora do stage.

## Out of Scope
- Migrar Aparência, Taxonomia, Quizzes ou Agenda para `tablist`/`tab` (são radiogroups sem
  `tabpanel` — consistentes como estão) e reescrever o `MediaLibraryModal`.
- Mudar layout, estilo, ordem ou rótulos das abas; alterar o `SegmentedControl`.
- Demais achados T-H (UX-22, UX-23 — cards seguintes).

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/ux-21-entity-detail-tabs-aria.test.ts` |
| FR-002 | unit | `tests/unit/a11y-residual-guard.test.ts` |
| FR-003 | unit | `tests/unit/ux-21-entity-detail-tabs-aria.test.ts` |
| FR-004 | unit | `tests/unit/ux-21-entity-detail-tabs-aria.test.ts` |
| FR-005 | e2e | `tests/e2e/admin-ensino-tabs.spec.ts` + `admin-course-tabs`/`admin-module-tabs`/`admin-lesson-tabs`/`admin-ensino-relations` |
| FR-006 | unit | `tests/unit/ux-21-entity-detail-tabs-aria.test.ts` |

> Ordem de escrita: contrato → integração → e2e → unidade. Cada arquivo de teste começa com
> `// Spec: docs/specs/0015-ux-21-entity-detail-tabs-aria.md`; cada teste cita `// FR-###` e descreve
> comportamento. A prova de runtime é o e2e `admin-ensino-tabs` (teclado + região nomeada + axe)
> e a prova de SSR é a guarda unitária (rótulos reais de `messages/pt.json`).

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: migrar `EntityDetailTabs` para `tablist`/`tab`/`tabpanel` (padrão APG) ou assumir o radiogroup? → resolvida: assumir o radiogroup (1ª alternativa da auditoria) — `SegmentedControl` já é o seletor de seção do Estúdio (Aparência, Taxonomia, Quizzes, Agenda) e o card escopa `EntityDetailTabs.tsx:58-76`; trocar só o painel para `<section aria-label>` mantém teclado/`disabled`/tooltip e elimina o `tabpanel` órfão. O padrão APG completo fica onde já existe e é controlado (`MediaLibraryModal`).
- [x] NEEDS CLARIFICATION: qual o nome acessível da região? → resolvida: o rótulo da aba ativa — o mesmo `aria-label` que o `tabpanel` já carregava —, então o leitor de tela anuncia "Pré-requisitos, região" logo após a troca; com `active` inexistente a `<section>` fica sem nome (não vira landmark) e o conteúdo continua renderizado.
- [x] NEEDS CLARIFICATION: os e2e que escopam por `getByRole("tabpanel")` mudam? → resolvida: sim — passam a escopar por `getByRole("region", { name: <rótulo da aba ativa>, exact: true })` (`exact` para não casar com "Cursos da formação: …"/"Aulas do módulo: …"), e as asserções de painel aberto/fechado passam a exigir `getByRole("tabpanel")` com 0 elementos.
- [x] NEEDS CLARIFICATION: como se prova "teclado continua funcionando"? → resolvida: e2e real (`admin-ensino-tabs`): foco no rádio ativo + `ArrowRight`/`End`/`Home` movem foco e seleção, e a região nomeada acompanha a aba; o SSR da guarda fixa o roving `tabIndex` (ativa `0`, demais `-1`).
- [x] NEEDS CLARIFICATION: muda i18n? → resolvida: não — `adminStudio.entityTabs.ariaLabel` continua nomeando o radiogroup e nenhuma chave nova entra em `messages/pt.json`/`messages/it.json`.
