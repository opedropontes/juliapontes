---
feature: "<nome curto>"
issue: "#<N>"
status: draft        # draft | approved | implemented
risco: medio         # baixo | medio | alto
---

<!-- YAML: se o valor tiver `: ` (dois-pontos + espaço) ou `#`, ponha entre aspas — ex.: feature: "Fase F: …", issue: "#126". -->

<!-- Nome do arquivo: docs/specs/NNNN-<slug>.md — NNNN = próximo número sequencial livre (4 dígitos; ex.: 0001). -->

# <Feature> — Especificação

## Contexto e intenção
<Qual problema do usuário resolve e por quê (2–4 linhas, língua do negócio, sem tecnologia).>

## User Scenarios & Testing

### User Story 1 — <título> (Priority: P1)
<Como <papel>, quero <ação> para <benefício>.>

**Acceptance Scenarios**:
1. **Given** <estado inicial>, **When** <ação>, **Then** <resultado observável>.
2. **Given** …, **When** …, **Then** …

## Requirements
- **FR-001**: O sistema MUST <comportamento verificável>.
- **FR-002**: O sistema MUST rejeitar <caso inválido> com <erro/mensagem>.
- **FR-003**: …

## Success Criteria
- **SC-001**: <métrica verificável — ex.: p95 ≤ 300 ms; 0 violações de acessibilidade bloqueantes>.

## Edge Cases & Errors
- <caso de borda + resultado esperado; cada um vira teste explícito>.

## Constraints
- Arquitetura/segurança/performance/a11y/i18n que a implementação precisa respeitar.

## Out of Scope
- <o que NÃO entra nesta entrega>.

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/<x>.test.ts` |
| FR-002 | contract | `tests/contract/<y>.test.ts` |
| FR-003 | integration | `tests/integration/<z>.integration.test.ts` |

> Ordem de escrita: contrato → integração → e2e → unidade. Cada arquivo de teste começa com
> `// Spec: docs/specs/<slug>.md`; cada teste cita `// FR-###` e descreve comportamento.

## Clarifications (Gate 1)
- [ ] NEEDS CLARIFICATION: <dúvida> → resolvida: <decisão>
