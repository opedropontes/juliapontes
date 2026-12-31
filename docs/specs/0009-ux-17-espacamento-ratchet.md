---
feature: "UX-17: Espaçamento do Estúdio — allowlist de passos e ratchet dos meios-passos"
issue: "#145"
status: implemented
risco: baixo
---

# UX-17 — Espaçamento do Estúdio Administrativo: allowlist de passos e ratchet dos meios-passos

## Contexto e intenção
A auditoria UI/UX v3 (`docs/design/admin-uiux-audit-v3.md`, §3, UX-17) contou **473 meios-passos** de
espaçamento (`py-2.5` 93, `gap-1.5` 89, `py-0.5` 69, `px-2.5` 60…) em 86 dos 133 arquivos do Estúdio
— valores de 2, 6, 10 e 14px que não existem na escala do Design System (base 8px, micro 4px). Depois
de UX-04 (alturas de controle em tokens) e UX-05 (células de tabela sem `py-*`), a branch da série
mediu **392 meios-passos em 84 arquivos**. O Estúdio passa a ter uma **allowlist explícita de passos**
`{0, 1, 2, 3, 4, 5, 6, 8, 10}` (0 e 4–40px em múltiplos de 4, mais `auto` em margens), as 3 classes
mais frequentes são migradas agora (218 ocorrências → 0) e os 174 meios-passos restantes ficam sob um
**ratchet por classe** que só pode cair, registrados como dívida técnica `DT-11`.

## User Scenarios & Testing

### User Story 1 — Ritmo de espaçamento previsível, sem regressão silenciosa (Priority: P2)
Como admin, quero que o espaçamento entre elementos do Estúdio siga uma escala única de 4px para
que a densidade das telas seja previsível; como dev, quero uma guarda que reprove qualquer meio-passo
novo e obrigue a baixar a baseline a cada ocorrência removida.

**Acceptance Scenarios**:
1. **Given** `docs/design/design-system.md` §5, **When** leio a seção de espaçamento, **Then** encontro
   a allowlist `{0, 1, 2, 3, 4, 5, 6, 8, 10}` (0 e 4–40px), a regra de arredondamento para cima
   (`0.5→1`, `1.5→2`, `2.5→3`, `3.5→4`), o ratchet `tests/unit/admin-spacing-guard.test.ts` e a dívida
   `DT-11` com a baseline de **174** meios-passos.
2. **Given** `src/components/admin/**`, **When** procuro utilitários de espaçamento, **Then** todos os
   passos estão na allowlist (ou são meios-passos listados na baseline do ratchet) — nenhum passo `7`,
   `9` ou `12` (`28`/`36`/`48px`), nenhum valor arbitrário `p-[…]`/`gap-[…]` e nenhum passo `px`.
3. **Given** os arquivos do Estúdio, **When** conto os meios-passos, **Then** `gap-1.5`, `py-0.5` e
   `px-2.5` estão zerados (218 ocorrências migradas para `gap-2`, `py-1` e `px-3`, incluindo
   `file:px-2.5` → `file:px-3`) e o total caiu de 392 para **174**.
4. **Given** um componente novo com `gap-1.5` (ou `py-0.5`) em `src/components/admin/**`, **When** rodo
   `npx vitest run tests/unit/admin-spacing-guard.test.ts`, **Then** a guarda falha dizendo que a classe
   aumentou acima da baseline.
5. **Given** uma remoção legítima de um `py-1.5` sem atualizar a baseline, **When** rodo a guarda,
   **Then** ela falha exigindo o decremento da baseline (`HALF_STEP_BASELINE`) — o número não pode
   ficar folgado.
6. **Given** um componente novo com `p-7`, `pl-9`, `pl-12` ou `p-[6px]`, **When** rodo a guarda,
   **Then** ela reprova o passo fora da allowlist apontando arquivo e linha.

## Requirements
- **FR-001**: `docs/design/design-system.md` §5 MUST documentar a allowlist de espaçamento do Estúdio
  — `{0, 1, 2, 3, 4, 5, 6, 8, 10}` (0 e 4–40px, 8px base / 4px micro) + `auto` em margens — a regra de
  migração (meio-passo sobe para o próximo passo inteiro) e o ratchet (`tests/unit/admin-spacing-guard.test.ts`,
  baseline **174** em 23 classes, dívida `DT-11`).
- **FR-002**: `src/components/admin/**` MUST NOT usar passo de espaçamento fora da allowlist
  (`7`, `9`, `12`, …), valor arbitrário (`p-[…]`, `gap-[…]`) nem passo `px`; os usos existentes MUST
  ser migrados — `sm:p-7`→`sm:p-8`, `sm:px-7`→`sm:px-8`, `pl-9`→`pl-10` (busca do `AdminListToolbar`) e
  `pl-12`→`pl-10` (`CATEGORY_INDENT_CLASSES` em `taxonomy-multi-helpers.ts`, com o teste do helper
  atualizado) — e a guarda MUST reprovar qualquer passo fora da allowlist que não seja um meio-passo
  listado na baseline.
- **FR-003**: As 3 classes de meio-passo mais frequentes MUST ser zeradas em `src/components/admin/**`
  pelo mapeamento para cima: `gap-1.5`→`gap-2` (89), `py-0.5`→`py-1` (69) e `px-2.5`→`px-3` (60,
  incluindo `file:px-2.5`→`file:px-3`) — 218 dos 392 meios-passos (55,6%), deixando **174**.
- **FR-004**: A guarda `tests/unit/admin-spacing-guard.test.ts` MUST manter um ratchet **por classe**
  com baseline exata dos meios-passos restantes (174 no total): qualquer aumento de uma classe reprova
  apontando a classe e a baseline; qualquer redução obriga a baixar a baseline (decremento
  obrigatório); e a dívida restante MUST estar registrada como `DT-11` em
  `docs/planning/dividas-tecnicas.md` com a contagem (174) e o gatilho de pagamento.

## Success Criteria
- **SC-001**: `tests/unit/admin-spacing-guard.test.ts` passa com 0 passos fora da allowlist, 0
  `gap-1.5`/`py-0.5`/`px-2.5` e baseline total 174; `npx vitest run`, `npm run lint`,
  `npm run typecheck`, `npm run build`, a integração e os e2e `admin-table-density` + `admin-studio`
  (+ axe) verdes; `metrics.json` (`UIUX_SHOTS=1`) sem regressão de densidade — `tableRows` 44px,
  cabeçalho 48px, `smallTargets` não aumenta e os 102 scans axe seguem com 0 violações moderate+.

## Edge Cases & Errors
- **`pl-12` da árvore de taxonomia** (`categoryIndentClass`, 0/4/8/12): `12` está fora da allowlist →
  vira `pl-10` (40px), ainda distinto de `pl-8` (32px); `tests/unit/course-taxonomy-ui.test.ts` passa
  a esperar `pl-10` para profundidade ≥ 3.
- **`py-0.5` em pills/badges** (`rounded-pill … text-meta`): `py-1` (4px) leva a pílula de ~20px para
  ~24px, dentro da linha fixa de 44px das tabelas (UX-05); é ganho de alvo de toque (WCAG 2.5.8,
  UX-11 — card T-H1) e não regressão.
- **`gap-1.5` em botões/pills/rail/topbar** (`AdminStudioFrame` e afins): `gap-2` (8px) só altera o
  vão entre ícone e rótulo; as alturas continuam vindo de `min-h-control-*`/`h-row-*` (UX-04/05).
- **Variantes de classe** (`file:px-2.5`, `sm:p-7`, `hover:…`): a guarda e o codemod reconhecem o
  prefixo de variante e preservam-no (`file:px-3`, `sm:p-8`); a contagem do ratchet usa a classe base
  (`px-2.5`, `p-7`).
- **Tokens vizinhos que não são espaçamento**: `scroll-mt-2`, `max-w-[10px]`, `tracking-[0.07em]`,
  `top-*`/`left-*`/`right-*`/`bottom-*` (posicionamento) e `max-h-[…]` ficam fora da guarda pelo
  limite de token (`(?<![\w-])` … `(?![\w.-])`).
- **Margens automáticas** (`mx-auto`, `mr-auto`, `ml-auto`): passo `auto` é permitido.
- **Comentários**: a guarda varre `.ts`/`.tsx` de `src/components/admin/**` como texto-fonte
  (comentários incluídos); um exemplo com meio-passo em comentário reprova — use a descrição textual.

## Constraints
- Sem dependências novas e sem tokens novos em `docs/design/tokens.css` (a allowlist usa a escala
  padrão de 4px do Tailwind/`@theme`); a fonte única da escala é `docs/design/design-system.md` §5.
- Sem tocar em `src/app/globals.css` (o CSS compartilhado já vem de UX-04/UX-05), em texto de UI
  (nenhuma chave i18n muda) ou em API/banco.
- Sem `try/catch` silencioso; a guarda lança erro do sistema de arquivos se `src/components/admin`
  não existir.

## Out of Scope
- Os **174 meios-passos restantes** em 23 classes (`py-1.5` 35, `space-y-1.5` 24, `mt-0.5` 19,
  `gap-2.5` 17, `py-2.5` 11, `px-1.5` 10, …) — dívida técnica `DT-11`, paga por ratchet.
- Espaçamento fora de `src/components/admin/**` (site público, Área do Aluno) e valores literais
  inline/`style={{}}`.
- Posicionamento (`top-*`, `left-*`, `right-*`, `bottom-*`, `inset-*`) e larguras/alturas.
- Alvos de toque < 24px (UX-11, card T-H1) e demais achados da auditoria UX v3.

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/admin-spacing-guard.test.ts` |
| FR-002 | unit | `tests/unit/admin-spacing-guard.test.ts` |
| FR-003 | unit | `tests/unit/admin-spacing-guard.test.ts` |
| FR-004 | unit | `tests/unit/admin-spacing-guard.test.ts` |

> Cada arquivo de teste começa com `// Spec: docs/specs/0009-ux-17-espacamento-ratchet.md`; cada teste
> cita `// FR-###` e descreve comportamento. A verificação de runtime (sem regressão de densidade e
> axe) usa os e2e existentes `admin-table-density`, `admin-studio` e `admin-uiux-screens`.

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: qual baseline do ratchet — 473 da auditoria ou o número atual? →
  resolvida: o total de 473 caiu para **392** (84 arquivos) depois de UX-04 (alturas de controle) e
  UX-05 (células de tabela sem `py-2.5`) na mesma branch; a baseline nasce em 392 e desce para **174**
  nesta entrega, com o restante em `DT-11`.
- [x] NEEDS CLARIFICATION: qual o mapeamento de meio-passo para a allowlist? → resolvida: arredonda
  para cima — `0.5→1` (4px), `1.5→2` (8px), `2.5→3` (12px), `3.5→4` (16px) — mantendo 8px como base e
  4px em micro-elementos.
- [x] NEEDS CLARIFICATION: quanto migrar nesta entrega? → resolvida: as 3 classes mais frequentes
  (`gap-1.5`, `py-0.5`, `px-2.5` = 218 ocorrências) + os 6 usos fora da allowlist; os 174
  meios-passos restantes ficam sob ratchet como `DT-11`.
- [x] NEEDS CLARIFICATION: o `pl-12` da indentação da taxonomia fica fora da allowlist? → resolvida:
  não — vira `pl-10` (40px), com o teste do helper (`course-taxonomy-ui.test.ts`) atualizado.
