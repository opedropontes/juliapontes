# Handoff — Estúdio IA v2, Fase 0: Layout do Estúdio em largura total (`#103`)

- **Data:** 2026-12-28
- **Issue:** [#103 — [Estúdio IA v2][fase 0] Layout do Estúdio em largura total (100vw)](https://github.com/opedropontes/juliapontes/issues/103) (épico [#102](https://github.com/opedropontes/juliapontes/issues/102))
- **Plano:** `.hermes/plans/2026-12-28_201317-ia-v2-ensino-site-comercial-configuracoes.md` § Fase 0 (T0.1–T0.3)
- **Branch:** `feat/issue-103-estudio-100vw`
- **Commit:** `70acd98` (+ este handoff)

---

## 1. O que foi feito (Entregas e Validações)

1. **T0.1 — Teste e2e da largura total (TDD, RED primeiro):** em `tests/e2e/admin-studio.spec.ts`, no teste do Painel do Dia, após as asserções dos cards: muda o viewport para 1600×900, mede `getBoundingClientRect().width` de `.jp-admin-studio .flex.w-full.gap-4` e exige `width >= window.innerWidth - 1`; depois volta o viewport para 1280×720. Rodado contra o build anterior → **falhou como esperado**: `Expected: >= 1599 · Received: 1440`.
2. **T0.2 — Implementação:** em `src/components/admin/ui/AdminStudioFrame.tsx` (container flex rail + coluna), removidos `mx-auto` e os limites `max-w-[1440px]` / `max-w-[1680px]` (Modo Estúdio Expandido) e adicionado `min-w-0`:
   - `flex w-full min-w-0 gap-4 p-3 sm:p-4 lg:gap-5 ${focusMode ? "lg:p-3" : "lg:p-5"}`
   - Usa `w-full` (viewport menos a barra de rolagem), **não** `100vw` literal — `100vw` inclui a scrollbar vertical e criaria scroll horizontal (`hasOverflow` do e2e).
3. **T0.3 — Verificação:**
   - `npm run typecheck` → exit 0 (sem saída)
   - `npm run lint` → exit 0 (sem saída)
   - `npx vitest run tests/unit/admin-logout-guard.test.ts tests/unit/ui-states-resilience.test.ts tests/unit/admin-studio.test.ts` → **3 arquivos / 55 testes passed**
   - `npm run test` → **122 arquivos / 814 testes passed**
   - `npm run build` → exit 0
   - `npx playwright test tests/e2e/admin-studio.spec.ts --project=chromium --workers=1` (standalone, `DATABASE_URL` + `ASAAS_API_BASE_URL` exportados) → **1 passed** (inclui a nova asserção de largura, `hasOverflow`/`collapsedOverflow` = `false` e axe limpo)

## 2. O que deu errado e como foi corrigido

- **Nada novo.** O flake pré-existente do `#register-cpf` (duplicata transitória do chunk `S:n` do streaming RSC, documentado nos handoffs dos itens 6, 9 e 11) **não ocorreu** nesta rodada — o spec completo passou de primeira após o rebuild.

## 3. Lições Aprendidas e Pontos de Atenção

- **`w-full` e não `100vw`:** em Chromium headless (Playwright) a scrollbar é overlay e `window.innerWidth` = 1600; em navegador desktop com scrollbar clássica `w-full` acompanha o `clientWidth` sem gerar overflow. Nunca trocar por `100vw` literal.
- **Modo Estúdio Expandido (`focusMode`)**: perdeu o teto de 1680px junto com o de 1440px (intencional — o pedido é largura total do viewport). O rail colapsado e a coluna `min-w-0 flex-1` já se adaptam.
- **Viewports ultra-largos (≥ 1920px):** os grids do Painel do Dia (`lg:grid-cols-3`) e tabelas esticam — aceitável (é o pedido). Se alguma página ficar estranha, limitar **na página**, nunca no frame.
- **E2E local usa o standalone:** depois de mudar `src/`, é preciso `npm run build` antes do Playwright (o `webServer` serve `.next/standalone`).

## 4. Como verificar

```bash
# 1. Unitários/contrato (rápido)
npm run typecheck && npm run lint
npm run test

# 2. Build + E2E (standalone + Postgres local)
export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)"
export SESSION_SECRET="$(grep -E '^SESSION_SECRET=' .env.local | cut -d= -f2-)"
export ENCRYPTION_KEY="dev_only_local_encryption_key_min_32_chars"
export ASAAS_API_BASE_URL="https://api-sandbox.asaas.com/v3"
npm run build
npx playwright test tests/e2e/admin-studio.spec.ts --project=chromium --workers=1
```

**Roteiro manual:** abrir `/pt/admin` em janela ≥ 1600px de largura → o cartão/rail do Estúdio ocupa toda a largura (sem margens laterais de container centralizado); redimensionar para 1280px → sem barra de rolagem horizontal; abrir "Novo artigo" (Modo Estúdio Expandido) → editor em largura total sem scroll horizontal.

## 5. Pendências e Dívidas Técnicas

- **Follow-up pré-existente (fora do escopo):** extrair `waitForStreamedPage` para helper compartilhado em `tests/e2e/` e aplicá-lo nos specs antigos que usam `#register-cpf` (`admin-studio.spec.ts`, `admin-appearance.spec.ts`, `admin-site-config.spec.ts`, `admin-pages.spec.ts`) — já registrado nos handoffs dos itens 6, 9 e 11.
