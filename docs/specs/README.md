# Specs (SDD) — Especificações versionadas

A spec é o **contrato** de comportamento de uma entrega: nasce antes de qualquer teste ou código.
A **issue** do GitHub continua sendo o tracker do trabalho, o plano em `.hermes/plans/` continua
sendo o plano técnico do Maestro, e os docs de `docs/` (ADR, DER, UX) continuam valendo — a spec
aponta para eles em vez de duplicá-los.

Template: [`_TEMPLATE.md`](./_TEMPLATE.md) · Constituição: [`../process/constitution.md`](../process/constitution.md).

## Convenção
- Nome: `<slug-kebab>.md` — uma spec por issue/fase (ex.: `estudio-v3-fase-f-aparencia-menu.md`).
- `frontmatter.status`: `draft` → `approved` (Gate 1 do PO aprova spec + Test Plan) → `implemented` (merge).
- Cenários em `Given/When/Then`; requisitos **`FR-###`** (MUST); critérios **`SC-###`**; dúvidas como
  **`NEEDS CLARIFICATION`**, resolvidas no Gate 1 antes de escrever testes.
- Seções obrigatórias: `User Scenarios & Testing`, `Requirements`, `Edge Cases & Errors`, `Out of Scope`,
  `Test Plan (derivado da spec → TDD)` (FR → tipo + arquivo de teste) e `Clarifications (Gate 1)`.
- Em cada arquivo de teste: cabeçalho `// Spec: docs/specs/<slug>.md`; cada teste cita `// FR-###`.
  A guarda `tests/contract/spec-traceability.test.ts` reprova spec `approved|implemented` com FR sem
  teste que cite FR + slug.
- Spec + testes + código no mesmo PR/branch (`feat/issue-<N>-<slug>`); mudança de regra começa na spec.
- Proporcionalidade: correção trivial (typo/texto/config) dispensa o template — teste de regressão
  quando aplicável + uma linha na issue/handoff.
