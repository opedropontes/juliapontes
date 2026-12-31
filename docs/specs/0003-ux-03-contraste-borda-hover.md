---
feature: "UX-03/UX-22: Contraste de borda interativa e hover no Estúdio"
issue: "#147"
status: implemented
risco: baixo
---

# UX-03 / UX-22 — Contraste de borda interativa + hover do cabeçalho de grupo

## Contexto e intenção
A auditoria de UI/UX v3 (`docs/design/admin-uiux-audit-v3.md` §3, UX-03 e UX-22) mediu que
`--admin-border` contra `--admin-surface` dá **1,28** (claro) / **1,47** (sépia) / **1,32**
(escuro) — abaixo do mínimo 3:1 da WCAG 2.2 SC 1.4.11 para limites de componentes — e é a única
borda dos inputs/selects do Estúdio. Mediu também `--admin-text-muted` a 85% sobre
`--admin-surface-muted` em **4,49:1** no tema claro (hover do cabeçalho de grupo), abaixo do
mínimo 4,5:1 (WCAG 1.4.3 AA). O Estúdio passa a ter uma borda de componente
(`--admin-border-strong`) ≥3:1 nos 3 temas e o rótulo do grupo passa a usar o token cheio.

## User Scenarios & Testing

### User Story 1 — Limites de componentes visíveis nos 3 temas (Priority: P1)
Como admin, quero distinguir com nitidez os inputs, selects, paginação e botões fantasma do
Estúdio para não confundir controles com texto ou fundo, inclusive nos temas Sépia e Escuro.

**Acceptance Scenarios**:
1. **Given** o tema claro/sépia/escuro, **When** calculo o contraste de `--admin-border-strong`
   contra `--admin-surface`, `--admin-bg` e `--admin-surface-muted`, **Then** a razão é ≥3:1.
2. **Given** um input/select do Estúdio (`.jp-input` ou campo inline), **When** inspeciono a
   borda, **Then** ela usa `--admin-border-strong`; separadores e cartões continuam com
   `--admin-border`.
3. **Given** o tema Claro, **When** passo o mouse sobre o cabeçalho de grupo do menu, **Then** o
   rótulo usa `--admin-text-muted` cheio e mede ≥4,5:1 sobre `--admin-surface-muted`.
4. **Given** a paleta admin configurável (`/admin/aparencia`), **When** `borderStrong` não
   contrasta ≥3:1 com superfície/fundo, **Then** a validação aponta `borderStrong×surface` e
   `borderStrong×bg`.

## Requirements
- **FR-001**: `docs/design/tokens.css` MUST definir `--admin-border-strong` nos 3 temas do
  Estúdio (claro, sépia, escuro) e no fallback de sistema escuro, com contraste ≥3:1 contra
  `--admin-surface`, `--admin-bg` e `--admin-surface-muted`.
- **FR-002**: a paleta admin configurável MUST incluir `borderStrong` (`uiAdminPaletteSchema`,
  `DEFAULT_UI_THEME.admin`, CSS dinâmico `--admin-border-strong`, editor de cores e i18n pt/it) e
  `findContrastViolations` MUST apontar `borderStrong×surface` e `borderStrong×bg` (mínimo 3)
  quando o par não atingir 3:1.
- **FR-003**: os limites de componente do Estúdio MUST usar `--admin-border-strong`
  (`.jp-admin-studio .jp-input`, selects/inputs/textareas inline, paginação, segmented control,
  switch, botões outline/fantasma), mantendo `--admin-border` em separadores, cartões e contêineres
  decorativos.
- **FR-004**: o cabeçalho de grupo do menu (`AdminStudioFrame`) MUST usar `--admin-text-muted`
  sem modificador de opacidade (`/85`), com contraste ≥4,5:1 sobre `--admin-surface-muted` e
  `--admin-surface` nos 3 temas.

## Success Criteria
- **SC-001**: `tests/unit/theme-contrast.test.ts` mede `--admin-border-strong` ≥3:1 nos 3 temas
  (e fallback escuro) e `--admin-text-muted` ≥4,5:1 sobre superfície/faixa nos 3 temas; guarda
  unitária garante `--admin-border-strong` em `.jp-input`, nos componentes interativos
  compartilhados e a ausência de `/85` no cabeçalho de grupo; axe do e2e `admin-studio` continua
  verde; `npx vitest run`, `npm run lint`, `npm run typecheck` e `npm run build` verdes.

## Edge Cases & Errors
- Tema customizado no `/admin/aparencia` com `borderStrong` claro demais: save recusado com
  violação `admin:borderStrong×surface:3`.
- Tema salvo antes do novo token (`site_settings.ui_theme` sem `borderStrong`): `parseStoredUiTheme`
  mescla o default e continua válido.
- Elementos desabilitados (opacidade 60%) e estados de foco/seleção (accent) não usam o token.

## Constraints
- Sem novas dependências; só tokens, CSS e classes existentes; sem mudança de API/contrato
  público além da paleta admin (`borderStrong`); guardas existentes (design tokens, i18n, a11y,
  axe) continuam verdes.

## Out of Scope
- Demais achados da auditoria v3 (UX-02, UX-04 em diante); redesenho de botões/cards; ajuste de
  contraste de texto do site público; estados de foco (já cobertos por `--admin-accent`).

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/theme-contrast.test.ts` |
| FR-002 | unit | `tests/unit/theme-contrast.test.ts` |
| FR-002 | unit | `tests/unit/admin-interactive-border-guard.test.ts` |
| FR-003 | unit | `tests/unit/admin-interactive-border-guard.test.ts` |
| FR-004 | unit | `tests/unit/theme-contrast.test.ts` |
| FR-004 | unit | `tests/unit/admin-interactive-border-guard.test.ts` |

> Cada arquivo de teste começa com `// Spec: docs/specs/0003-ux-03-contraste-borda-hover.md`; cada
> teste cita `// FR-###` e descreve comportamento.

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: ajustar `--admin-border` ou criar borda de interação? → resolvida:
  criar `--admin-border-strong` só para limites de componente (recomendação da auditoria §3
  UX-03), mantendo o hairline em separadores e cartões.
- [x] NEEDS CLARIFICATION: o que fazer com o `muted/85%` do cabeçalho de grupo? → resolvida:
  remover o modificador (`/85`) e usar `--admin-text-muted` cheio (≥6,3:1 no claro).