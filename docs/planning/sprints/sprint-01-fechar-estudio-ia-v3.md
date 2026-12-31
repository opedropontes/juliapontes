---
sprint: 1
nome: "Fechar o Estúdio IA v3"
status: ativo
inicio: 2027-01-04
fim: 2027-01-08
milestone: "Sprint 01 — Fechar o Estúdio IA v3"
milestone_numeros: "11"
capacidade: 6
po_aprovado_em: 2026-12-31
release: ""
---

# Sprint 01 — Fechar o Estúdio IA v3

## Objetivo (1 frase)

Fechar o Estúdio IA v3 (épico #120): a11y fina, navegação em grupos, Área Gratuita, ações em lote e E2E/docs.

## Escopo comprometido

| # | Issue | Entregável | Origem | Dono |
|---|---|---|---|---|
| 1 | #150 | UI/UX v3 · T-H — a11y fina: alvos, banner, hierarquia, raios, KPI, tabs, toasts (UX-11, 13, 15, 16, 19, 21, 23) | pool (auditoria #141) | @dev → @sec |
| 2 | #144 | UI/UX v3 · T-B — Navegação: grupos ≤7, default e rail colapsado (UX-02, UX-14) — spec SDD | pool (auditoria #141) | @dev (spec) → Gate 1 → @dev → @sec |
| 3 | #127 | Estúdio IA v3 · fase G — Área Gratuita por flag nas 7 entidades + validade | pool (plano v3) | @dev → @sec |
| 4 | #128 | Estúdio IA v3 · fase H — Rollout das ações em lote em todas as listagens + reset de senha em Usuários | pool (plano v3) | @dev → @sec |
| 5 | #129 | Estúdio IA v3 · fase I — E2E, docs e fechamento do Estúdio IA v3 | pool (plano v3) | @dev → @documentador → @sec |

Ordem de execução: 1 → 2 → 3 → 4 → 5 (a #129 é a última — é ela que fecha o épico #120).

## Fora do escopo (explícito)

- #119 — Aulas Ao Vivo (Estúdio IA v2 · fase 7) → Sprint 02
- Page Builder da home (plano pronto em `.hermes/plans/2026-12-30_223701-page-builder-aparencia-secoes.md`; ainda sem issue) → candidato a Sprint 03
- Icebox IB-01..IB-16 — nada promovido
- Demais projetos (palcotarantino, estudemarxismo, thiol-pdv, minha-saude) — **on hold**
- Ideia nova → Icebox ([`docs/planning/icebox.md`](../icebox.md)), nunca entra no sprint

## Critério de saída

- [ ] Itens do escopo com `APROVADO` do @sec e PR mergeado (Portão 2)
- [ ] Milestone do sprint com 0 issues abertas e fechado
- [ ] Release `v0.2.0-beta.1` publicado (tag + GitHub Release) e `release:` no frontmatter
- [ ] Handoffs em `docs/handoffs/`
- [ ] Sprint Review registrada (data do OK do PO)
- [ ] Icebox triada; proposta do próximo sprint pronta

## Registro (append-only)

| Data | O que | Quem |
|---|---|---|
| 2026-12-31 | Sprint aberta; escopo aprovado pelo PO (chat). | Maestro |

## Resultado (ao fechar)

- Entregue: ...
- Não entregue → destino: ...
