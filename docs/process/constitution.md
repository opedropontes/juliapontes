# Constituição de Engenharia — Júlia Pontes (SDD + TDD)

> Curta e normativa. **Não reescreve** `docs/README.md`, `docs/architecture/*`, ADRs nem os padrões
> do repo `patterns` — só acrescenta o que eles não dizem. Regra durável nova entra aqui; lição nova
> continua virando `LL-NNN` (`lessons-learned`).

## 1. Especificar antes (Spec-Driven)
- Toda funcionalidade nasce de `docs/specs/NNNN-<slug>.md` (template `_TEMPLATE.md`): cenários Given/When/Then,
  `FR-###` (MUST), `SC-###`, casos de borda, fora de escopo, `Test Plan` e `NEEDS CLARIFICATION`.
- Ambiguidade vira `NEEDS CLARIFICATION` e é resolvida no Gate 1 junto do Test Plan — nunca "decidida" no código.
- Papéis: a **issue** é o tracker, o **plano** (`.hermes/plans/`) é o plano técnico, a **spec** é o contrato.
- Mudança de regra começa na spec e desce para testes e código (anti-drift).

## 2. Test-First é inegociável (TDD)
- Os testes derivam da spec e são escritos ANTES do código de produção; têm de falhar primeiro pelo
  motivo certo (RED de asserção). Esqueleto que compila e lança é permitido. Depois GREEN e refactor.
- Rastreabilidade no teste: cabeçalho `// Spec: docs/specs/NNNN-<slug>.md` e `// FR-###` em cada teste que
  valida o requisito. Ordem de escrita: contrato → integração → e2e → unidade.
- Guarda executável: `tests/contract/spec-traceability.test.ts` (spec `approved|implemented`: todo FR
  precisa de teste que cite FR + slug; `NEEDS CLARIFICATION` pendente reprova).

## 3. Cobertura honesta
- Todo `FR-###` tem ≥1 teste; todo teste aponta um `FR-###` (ou é guarda de infraestrutura).
- Teste tautológico é defeito: afirma comportamento observável da spec, nunca repete a implementação.
- Casos de borda da spec viram testes explícitos; o nome do teste descreve comportamento.

## 4. Proporcionalidade e co-localização
- Spec + testes + código no mesmo PR/branch; `status` da spec: `draft` → `approved` → `implemented`.
- Mudança trivial (typo/texto/config) dispensa o template: teste de regressão quando aplicável + 1 linha na issue.

## 5. O que continua valendo (não muda)
- Docs-in-same-diff (`docs/README.md`), ADRs, DER/arquitetura, handoffs, DT-nn, roadmap, UX, `patterns` + LL-NN.
- Gates: `npm run lint`, `npm run typecheck`, `npx vitest run`, `DATABASE_URL=… CI=true npm run test:integration`,
  `npm run build`, Playwright do spec tocado; CI com 9 checks; guardas existentes (i18n parity, modularity, a11y…).
- Arquitetura hexagonal (`src/domain` → `src/application` → `src/infrastructure`), Zod `.strict()`,
  `Result<T, AppError>`, migrações Drizzle sequenciais, i18n pt+it.
