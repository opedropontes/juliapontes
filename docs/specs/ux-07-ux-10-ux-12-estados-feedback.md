---
feature: "UX v3 T-F — Estados: navegação, vazio e busca (UX-07/UX-10/UX-12)"
issue: "#148"
status: implemented
risco: baixo
---

# UX v3 T-F — Estados de navegação, vazio e busca — Especificação

## Contexto e intenção
A auditoria UI/UX v3 (`docs/design/admin-uiux-audit-v3.md`, §3) apontou que o Estúdio Administrativo
não dá retorno visual nem acessível enquanto uma rota ou uma busca carrega (UX-07 P1, UX-12 P2) e que
três listagens vazias (Formações, Páginas institucionais e Newsletter) não oferecem a ação primária
dentro do bloco vazio (UX-10 P2). O objetivo é o admin sempre saber que algo está carregando e o que
fazer quando não há nada na lista.

## User Scenarios & Testing

### User Story 1 — Feedback ao navegar entre rotas do Estúdio (Priority: P1)
Como admin, quero ver um indicador acessível enquanto a próxima rota do Estúdio carrega para saber que
meu clique foi registrado.

**Acceptance Scenarios**:
1. **Given** estou em `/pt/admin`, **When** clico em "Newsletter" com a resposta RSC atrasada, **Then** vejo o esqueleto do Estúdio (`role="status"`, `aria-busy="true"`) e a barra ultrafina no topo.
2. **Given** a navegação é instantânea, **When** o RSC responde em menos de 150ms, **Then** a barra não pisca (atraso proposital).

### User Story 2 — Estados vazios com a ação primária (Priority: P2)
Como admin, olhando uma lista vazia, quero o botão principal no bloco vazio para criar o primeiro item
ou sair do filtro.

**Acceptance Scenarios**:
1. **Given** nenhuma formação cadastrada, **When** abro Formações, **Then** o estado vazio traz o botão "Nova formação" que abre o formulário.
2. **Given** nenhuma página institucional, **When** abro Páginas, **Then** o estado vazio traz o botão "Nova página" que abre o drawer de criação.
3. **Given** nenhum inscrito na newsletter, **When** abro Newsletter, **Then** o estado vazio traz o link para a página pública `/newsletter`; com filtro ativo e zero resultados, traz "Limpar filtros".

### User Story 3 — Busca/filtro com estado de carregamento acessível (Priority: P2)
Como admin que usa leitor de tela, quero ouvir "carregando" enquanto a busca/filtro consulta a API.

**Acceptance Scenarios**:
1. **Given** a lista de newsletter preenchida, **When** digito na busca com a API atrasada, **Then** a região fica `aria-busy="true"`, o conteúdo antigo escurece e um `role="status"` anuncia o carregamento.
2. **Given** o filtro termina, **When** os dados chegam, **Then** o anúncio se esvazia e a região volta a `aria-busy="false"`.

## Requirements
- **FR-001**: O Estúdio Administrativo MUST ter `src/app/[locale]/admin/loading.tsx` como estado de carregamento de rota com `role="status"`, `aria-busy="true"`, rótulo traduzido (`loading.adminLabel`), esqueleto (`jp-skeleton`) na forma do shell (rail + cabeçalho + linhas de tabela) e uma barra ultrafina de 2px (`jp-route-progress`) que aparece só após 150ms (respeitando `prefers-reduced-motion`).
- **FR-002**: Os `EmptyStateCard` das listas de Formações, Páginas institucionais e Newsletter MUST receber `action` com a ação primária: "Nova formação" (abre o formulário), "Nova página" (abre o drawer de criação) e, na Newsletter, link para `/newsletter` (sem filtro) ou botão "Limpar filtros" (com filtro ativo).
- **FR-003**: Toda região de lista do Estúdio marcada com `aria-busy` MUST anunciar o carregamento via `role="status"` (`AdminLoadingStatus`, rótulo padrão `adminStudio.listLoading`) e escurecer o conteúdo antigo enquanto a busca/filtro está em andamento (`jp-table-wrap[aria-busy="true"]`).

## Success Criteria
- **SC-001**: `npx vitest run` verde (incluindo `tests/contract/spec-traceability.test.ts`), `npm run lint` e `npm run typecheck` com 0 erros, `npm run build` ok; e2e novo verde com axe sem violações bloqueantes.

## Edge Cases & Errors
- Busca sem resultado → estado vazio filtrado mantém o CTA "Limpar filtros" (limpa busca e status e volta para a página 1).
- Lixeira de páginas ativa → estado vazio não oferece "Nova página" (não faz sentido criar dentro da lixeira).
- `prefers-reduced-motion: reduce` → barra de rota aparece sem atraso/animacão e shimmer do esqueleto fica estático.

## Constraints
- Sem texto PT/IT literal em `.tsx`: tudo via `next-intl` (`messages/pt.json` e `messages/it.json` em paridade).
- Só tokens de tipografia/raio do DS (`text-meta`, `text-body`, `rounded-sm|control|card|bento|pill`).
- Skip link e landmarks preservados: o esqueleto mantém um único `main` durante a espera e não introduz `h1` falso.

## Out of Scope
- Estados vazios com CTA de outras listas fora das três telas auditadas (Módulos, Leads, Cupons, Campanhas ficam para card próprio).
- Skeleton por linha dentro das tabelas (a auditoria aceita `aria-busy` + escurecimento + anúncio).

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/admin-states-feedback-guard.test.ts` |
| FR-002 | unit | `tests/unit/admin-states-feedback-guard.test.ts` |
| FR-003 | unit | `tests/unit/admin-states-feedback-guard.test.ts` |
| FR-001/002/003 | e2e | `tests/e2e/admin-states-feedback.spec.ts` |

> Ordem de escrita: contrato → integração → e2e → unidade. Cada arquivo de teste começa com
> `// Spec: docs/specs/<slug>.md`; cada teste cita `// FR-###` e descreve comportamento.

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: qual ação primária da Newsletter vazia? → resolvida: link para a página pública `/newsletter` (origem dos inscritos); com filtro ativo, "Limpar filtros".
