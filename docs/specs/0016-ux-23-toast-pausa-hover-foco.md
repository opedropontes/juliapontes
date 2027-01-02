---
feature: "UX-23: toast do Estúdio com auto-dismiss pausável em hover/foco e persistente com reduced motion"
issue: "#150"
status: implemented
risco: baixo
---

# UX-23 — Toast com auto-dismiss pausável (hover/foco) e persistente com reduced motion

## Contexto e intenção
A auditoria UI/UX v3 (`docs/design/admin-uiux-audit-v3.md`, §3, UX-23) encontrou no `AdminToast`
(`AdminToast.tsx:196`) um `window.setTimeout(…, 5000)` incondicional disparado dentro do
`pushToast`: o toast some depois de 5 s mesmo com o ponteiro em cima do card ou com o foco no
botão de fechar — contra o DS §7.3 ("pausando automaticamente em `hover` e `focus-within`"). Quem
precisa ler a mensagem, ou está chegando no botão de fechar pelo teclado, perde o aviso no meio.
O conserto dá a cada card de toast um countdown **pausável**: `mouseenter`/`focusin` congelam o
saldo restante e `mouseleave`/`focusout` retomam de onde parou (sem reiniciar os 5 s); com
`prefers-reduced-motion: reduce` o toast **não se auto-dispensa** (fica até o fechamento explícito),
porque o desaparecimento abrupto sem transição é desorientador. Erros continuam sem auto-dismiss e
o restante do contrato (região `role="region"` nomeada, `aria-live`, `Esc`, fechar ≥ 44px, ≤ 3
toasts, `popover="manual"`) não muda.

## User Scenarios & Testing

### User Story 1 — Ler e agir no toast sem que ele suma (Priority: P2)
Como usuário do Estúdio que recebe um toast de sucesso/info, quero que ele pare de contar enquanto
meu ponteiro ou meu foco estão sobre o card e retome a contagem ao sair, para conseguir ler a
mensagem e alcançar o botão de fechar.

**Acceptance Scenarios**:
1. **Given** um toast `success`/`info` recém-exibido, **When** o ponteiro entra no card
   (`mouseenter`), **Then** o countdown para (passa de 6 s sem hover e continua visível) e,
   **When** o ponteiro sai (`mouseleave`) sem foco dentro, **Then** ele retoma do saldo restante e
   é dispensado em ≤ 5 s.
2. **Given** o mesmo toast, **When** o foco entra no botão de fechar (`focusin`) com o ponteiro
   fora do card, **Then** o toast permanece visível além de 6 s; **When** o foco sai (`focusout`),
   **Then** a contagem retoma do saldo e o toast é dispensado.
3. **Given** `prefers-reduced-motion: reduce`, **When** um toast `success`/`info` é exibido,
   **Then** ele não se auto-dispensa (permanece > 6 s sem hover/foco) e só fecha pelo botão/Esc.
4. **Given** um toast `error`, **When** exibido, **Then** continua sem auto-dismiss (como hoje).
5. **Given** um toast pausado e retomado várias vezes, **When** o tempo pausado é descontado,
   **Then** o disparo acontece exatamente após o saldo restante (sem reiniciar nem antecipar).

## Requirements
- **FR-001**: O módulo puro novo `src/components/admin/ui/toast-timer.ts` MUST exportar
  `ADMIN_TOAST_AUTO_DISMISS_MS` (`5000`), `REDUCED_MOTION_QUERY` (`"(prefers-reduced-motion:
  reduce)"`), `shouldAutoDismissToast({ tone, reducedMotion })` (`false` quando `tone === "error"`
  ou `reducedMotion === true`; `true` para `success`/`info` com movimento normal) e
  `createPausableTimeout(onTimeout, durationMs)` → `{ pause, resume, clear }`:
  - `onTimeout` dispara **uma única vez**, ao fim do saldo;
  - `pause()` cancela o timer e desconta só o tempo decorrido; chamar `pause()` de novo é no-op;
  - `resume()` re-arma com o **saldo restante** (nunca reinicia `durationMs`); chamar `resume()`
    com o timer já correndo, depois do disparo ou depois de `clear()` é no-op;
  - `clear()` cancela de vez (o callback nunca dispara; `pause()`/`resume()` posteriores são no-op).
- **FR-002**: `src/components/admin/ui/AdminToast.tsx` MUST remover o `setTimeout` do `pushToast`
  e dar ao `AdminToastCard` um timer por card criado com
  `createPausableTimeout(…, ADMIN_TOAST_AUTO_DISMISS_MS)` num `useEffect` (limpo com `clear()` no
  unmount), armado apenas quando `shouldAutoDismissToast({ tone, reducedMotion })` é `true` —
  `reducedMotion` lido de `window.matchMedia(REDUCED_MOTION_QUERY).matches` (guardado para SSR,
  onde é `false`). O card MUST pausar em `mouseenter`/`focusin` (`onMouseEnter`/`onFocus`) e
  retomar em `mouseleave`/`focusout` (`onMouseLeave`/`onBlur`) somente quando o ponteiro não está
  sobre o card (`:hover`) e o foco não segue dentro dele (`relatedTarget`/`document.activeElement`).
  O markup e o ARIA do toast (região `role="region"` nomeada por `adminStudio.toastRegionLabel`,
  `aria-live="polite"`, botão de fechar ≥ 44px com `aria-label`, `Esc`, `data-tone`,
  `popover="manual"`, ≤ 3 toasts) MUST permanecer inalterados e nenhuma chave i18n nova entra.
- **FR-003**: `tests/unit/ux-23-toast-pause.test.ts` (novo) MUST provar com timers falsos o
  `createPausableTimeout` (disparo único, `pause()` inibe o disparo por 10 s, `resume()` completa o
  saldo exato, pausas/retomadas múltiplas acumulam, idempotência de `pause()`/`resume()`, `clear()`)
  e o `shouldAutoDismissToast` (`error` sempre `false`; `reducedMotion` `false` em todos os tons);
  MUST também fixar a fiação do `AdminToast.tsx` (card com os quatro handlers, `:hover`/
  `activeElement`/`relatedTarget` no resume, ausência de `setTimeout`, `matchMedia` com a query de
  reduced motion) e o SSR da região de toasts inalterado.
- **FR-004**: Prova de runtime (`tests/e2e/admin-toast-pause.spec.ts`): em
  `/pt/admin/whatsapp-contato` (toast `info` "Alterações descartadas." disparado ao editar
  `#cfg-contact-email` e clicar em "Descartar"), o e2e MUST provar: foco no botão de fechar mantém
  o toast visível por 6 s; ao tirar o foco e deixar o ponteiro sobre o card (`hover`), ele continua
  visível por mais 6 s; ao afastar o ponteiro o toast é dispensado em ≤ 5 s do saldo; com
  `emulateMedia({ reducedMotion: "reduce" })` o toast permanece visível por 6 s sem hover/foco e
  fecha pelo botão.
- **FR-005**: `docs/design/design-system.md` §9 MUST registrar a regra (`UX-23`): o auto-dismiss do
  toast do Estúdio **pausa em `hover`/`focus-within` e retoma de onde parou em `mouseleave`/
  `focusout`**, e com `prefers-reduced-motion: reduce` o toast não se auto-dispensa; MUST citar
  `tests/unit/ux-23-toast-pause.test.ts` e `tests/e2e/admin-toast-pause.spec.ts`.

## Success Criteria
- **SC-001**: `tests/unit/ux-23-toast-pause.test.ts`, `npx vitest run`, `npm run lint`,
  `npm run typecheck`, `npm run build`, a integração (0 pulados) e
  `tests/e2e/admin-toast-pause.spec.ts` verdes.
- **SC-002**: Com foco ou ponteiro no card, um toast `info`/`success` permanece > 6 s; ao sair, é
  dispensado em até 5 s do saldo restante; com `prefers-reduced-motion: reduce` o toast só fecha
  por ação explícita; toasts `error` continuam sem auto-dismiss.

## Edge Cases & Errors
- **Foco passa para outro elemento do mesmo card**: não retoma (`relatedTarget` interno) — só
  quando o foco sai do card.
- **Ponteiro sai com foco ainda dentro**: continua pausado até o foco sair.
- **Foco sai com ponteiro ainda sobre o card**: continua pausado até `mouseleave`.
- **`pause()` já pausado / `resume()` já correndo**: no-op (não desconta duas vezes nem reinicia).
- **`clear()` / unmount / fechar manual**: cancela sem disparar; o callback dispara no máximo 1×.
- **Novo toast empilhado (até 3)**: não reinicia o timer dos toasts existentes (timer por card).
- **SSR (`typeof window === "undefined"`)**: `reducedMotion` é `false`; nenhum timer roda no servidor.
- **Toast `error`**: sem auto-dismiss (regra preservada), com ou sem reduced motion.

## Constraints
- Sem dependências novas, sem tokens novos, sem migração, sem tocar em `src/app/globals.css`.
- Em `src/`, só `AdminToast.tsx` muda e o módulo novo `toast-timer.ts` nasce; nenhum outro
  primitivo do Estúdio muda.
- i18n inalterado (nenhuma chave nova em `messages/pt.json`/`messages/it.json`).
- `docs/specs/estudio-v3-fase-g-area-gratuita.md` (WIP não rastreado de outro card) e
  `docs/planning/roadmap-fases.md` (mudança de outro card/PO) ficam fora do stage.

## Out of Scope
- Mudar a duração de 5 s para os 4 s/6 s do DS §7.3 (UX-23 é a pausa; a divergência de duração,
  posição e tom `warning` já está registrada na auditoria §3, tabela 20).
- Tom `warning` ou botão "Desfazer" no toast; pausa em `pointerdown`/arraste; persistir o saldo
  entre navegações.
- Demais achados da auditoria UX v3 (série T-H encerra em UX-23).

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/ux-23-toast-pause.test.ts` |
| FR-002 | unit | `tests/unit/ux-23-toast-pause.test.ts` |
| FR-003 | unit | `tests/unit/ux-23-toast-pause.test.ts` |
| FR-004 | e2e | `tests/e2e/admin-toast-pause.spec.ts` |
| FR-005 | unit | `tests/unit/ux-23-toast-pause.test.ts` |

> Ordem de escrita: contrato → integração → e2e → unidade. Cada arquivo de teste começa com
> `// Spec: docs/specs/0016-ux-23-toast-pausa-hover-foco.md`; cada teste cita `// FR-###` e descreve
> comportamento. O commit `test` traz o esqueleto RED de `toast-timer.ts` com o comportamento atual
> (timer sem pausa e sem reduced motion); a implementação vem no commit `feat`. A prova de runtime
> é o e2e `admin-toast-pause` (foco/hover > 6 s, dispensa após sair, reduced motion) e a prova da
> contagem exata é a guarda unitária com timers falsos.

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: o que significa "idealmente reduced-motion" em UX-23? → resolvida: com `prefers-reduced-motion: reduce` o toast não se auto-dispensa (fica até fechamento explícito pelo botão ou `Esc`); sem a transição de saída (já desligada no CSS), o sumiço abrupto é desorientador — e a pausa em hover/foco continua valendo.
- [x] NEEDS CLARIFICATION: muda a duração de 5 s para 4 s/6 s do DS §7.3? → resolvida: não — UX-23 é a pausa; a divergência de duração, posição e tom `warning` do DS já está documentada na auditoria (§3, tabela 20) e fica fora do escopo.
- [x] NEEDS CLARIFICATION: o timer fica no provider (`pushToast`) ou passa a ser por card? → resolvida: por card (`AdminToastCard`), criado num `useEffect` e limpo no unmount; hover/foco pausam só o toast interagido e empilhar um novo toast não reinicia os existentes.
- [x] NEEDS CLARIFICATION: como se prova hover/foco em teste unitário sem DOM? → resolvida: a contagem fica num módulo puro (`toast-timer.ts`) testada com timers falsos; a fiação React (`onMouseEnter`/`onFocus`/`onMouseLeave`/`onBlur` + `:hover`/`activeElement`/`relatedTarget`) é fixada por guarda estática/AST no unit e provada em browser no e2e `admin-toast-pause`.
- [x] NEEDS CLARIFICATION: o estado pausado precisa de atributo no DOM para o e2e? → resolvida: não — o e2e prova comportamento (visível após 6 s com foco/hover; dispensado após sair; persistente com reduced motion) sem novo `data-*`.
