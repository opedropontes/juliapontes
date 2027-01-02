# Pipeline SDD + TDD — guia de trabalho para agentes

> **Fonte única da regra:** repo `patterns` (privado; pasta local `C:\Users\pspon\Desktop\20-Areas\Dev-Workspace\patterns`) —
> `processo/SDD-TDD.md` (canônico) e `processo/templates/` (spec, constituição, guarda). Este arquivo é a cópia local
> de referência para agentes que abrem este workspace; em conflito, vale o `patterns`.

Guia **agnóstico de projeto e de ferramenta**: vale para qualquer repositório e qualquer agente de código
(Hermes Agent, Google Antigravity, Cursor, Claude Code…). Tudo o que é específico do projeto aparece como
`<placeholder>` — o próprio projeto define os comandos e caminhos (ex.: `npm run …`, `pytest`, `cargo test`).
As convenções de caminho usadas abaixo são sugestão padrão: `docs/process/constitution.md`,
`docs/specs/NNNN-<slug>.md`, `tests/`.

## Em uma frase
A **spec** define o comportamento (contrato); os **testes derivam da spec** e são escritos **antes** do código (falham primeiro); uma **guarda** de rastreabilidade prova que todo `FR-###` tem teste.

## Artefatos e papéis (não duplicar entre si)

| Artefato | Papel | Onde (convenção sugerida) |
|---|---|---|
| Issue / demanda | tracker do trabalho: demanda do dono, estimativa, status | ferramenta do projeto (ex.: GitHub Issues + Project, Jira, Linear) |
| Plano | plano **técnico** (arquivos, ordem de tarefas, riscos) | onde o agente guarda planos (ex.: `.hermes/plans/`, `docs/plans/`) |
| **Spec** | **contrato de comportamento** (cenários, `FR-###`, `SC-###`, `Test Plan`, `NEEDS CLARIFICATION`) | `docs/specs/NNNN-<slug>.md` |
| Testes | prova executável da spec — cabeçalho `// Spec: docs/specs/NNNN-<slug>.md`, `// FR-###` em cada teste | pasta de testes do projeto (ex.: `tests/`) |
| Código | expressão da spec | código-fonte do projeto (ex.: `src/`) |
| Handoff / entrega | registro da entrega + **matriz FR → teste** | `docs/handoffs/…`, changelog, descrição do PR |
| Constituição | regras normativas do processo | `docs/process/constitution.md` |
| Padrões / lições | padrão durável e lição de incidente | onde o projeto mantém padrões (wiki, `docs/`, repo de padrões) |

**Gate 1** = aprovação humana da **spec + Test Plan** juntos. **Gate 2** = autorização humana do merge.
O resto do fluxo que o projeto já usa (issues, cards/tarefas pequenas, 1 PR por entrega com `Closes #N`,
CI, docs na mesma mudança) **não muda**.

## As 7 regras invioláveis
1. **Especifique antes.** Toda funcionalidade nasce de `docs/specs/NNNN-<slug>.md` (copiada de `docs/specs/_TEMPLATE.md`). Uma spec por entrega/issue. `frontmatter.status`: `draft` → `approved` → `implemented`.
2. **A spec fala comportamento, não tecnologia:** `User Scenarios & Testing` com `Given/When/Then`; requisitos numerados `FR-001…` (`MUST`); critérios `SC-001…`; casos de borda; fora de escopo; `Test Plan` (FR → tipo + arquivo de teste).
3. **Ambiguidade = `NEEDS CLARIFICATION`** na spec — resolvida no Gate 1 **antes** de qualquer teste. Nunca "decidida" no código.
4. **Test-First:** os testes derivam da spec e são escritos **antes** da implementação; têm de falhar primeiro pelo motivo certo (fase **RED**). Esqueleto que compila e lança erro é permitido; implementação mínima até **GREEN**; depois refactor.
5. **Rastreabilidade:** todo arquivo de teste de uma feature derivada de spec começa com `// Spec: docs/specs/NNNN-<slug>.md` e cada teste cita `// FR-###`. Todo `FR-###` tem ≥1 teste; todo teste aponta um `FR-###` (ou é guarda de infraestrutura).
6. **Cobertura honesta:** teste tautológico (repetir a implementação) é defeito; o nome do teste descreve comportamento; casos de borda da spec viram testes explícitos. Ordem de escrita dos testes: **contrato → integração → e2e → unidade** (fronteiras primeiro, detalhes depois).
7. **Co-localização e anti-drift:** spec + testes + código na **mesma mudança/branch/PR**; `status: implemented` no fechamento. Mudança de regra **começa na spec** e desce para os testes.

**Proporcionalidade (fast path):** correção trivial (typo, texto, config) dispensa o template — teste de regressão quando aplicável + 1 linha no tracker/handoff.

## Fluxo em 7 passos

| Passo | O que fazer | Verificação |
|---|---|---|
| **0. Triagem** | É trivial? → fast path. Senão: risco/Tier, abrir issue. | — |
| **1. Spec (draft)** | Copiar `docs/specs/_TEMPLATE.md` → `docs/specs/NNNN-<slug>.md`; preencher cenários, FRs, SCs, bordas, Test Plan; marcar `NEEDS CLARIFICATION`. | `git diff docs/specs/NNNN-<slug>.md` |
| **2. Gate 1** | Revisor humano aprova **spec + Test Plan**; resolver clarificações; `status: approved`. | — |
| **3. Tasks** | Converter o `Test Plan` em tarefas ordenadas: **(a) Testes (RED)** por arquivo … **(b) Implementação (GREEN)** … | lista de tarefas / cards |
| **4. RED** | Escrever os testes com `// Spec:` e `// FR-###`; rodar e registrar a falha. | `<teste unitário do arquivo>` → **FAIL** (colar a evidência) |
| **5. GREEN** | Implementar o mínimo até passar; refactor; gates do projeto. | `<lint>` · `<typecheck>` · `<suíte de testes>` · `<integração>` · `<build>` · `<e2e do spec tocado>` |
| **6. Guarda + review** | Rodar a guarda de rastreabilidade; review monta a matriz FR → teste e aponta tautológicos/FR sem teste. | `<teste da guarda>` → verde |
| **7. Fechar** | `status: implemented` na spec; handoff com `**Spec:** docs/specs/NNNN-<slug>.md` e a tabela **Matriz FR → teste**; PR com `Closes #N`. | — |

**A guarda de rastreabilidade** (implemente no runner de testes do projeto; arquivo de exemplo
`tests/contract/spec-traceability.test.ts`) reprova: spec `approved|implemented` com `FR-###` sem teste que cite
FR **e** o slug da spec; `NEEDS CLARIFICATION` pendente em spec aprovada; frontmatter ausente; spec sem
nenhum `FR-###`.

## Adotar em qualquer projeto (checklist de ~10 min)
1. `docs/process/constitution.md` — constituição curta: as 7 regras acima + seção "o que continua valendo"
   (gates e convenções que o projeto **já** tem: lint/test/build, arquitetura, i18n, etc.). Não reescrever docs existentes.
2. `docs/specs/README.md` + `docs/specs/_TEMPLATE.md` — convenção e template.
3. Guarda de rastreabilidade no runner de testes do projeto (entra em `<suíte de testes>`, nada novo no CI).
4. Ponteiro nas regras do agente (`AGENTS.md` na raiz, ou equivalente) para a constituição e a spec.
5. Piloto: primeira funcionalidade não-trivial — spec draft → Gate 1 → testes RED → GREEN → PR.
6. Sem retro-specs de entregas já fechadas; sem mudar tracker/CI/labels que já funcionam.

## Google Antigravity — como ligar

O Antigravity descobre regras do workspace automaticamente (docs: <https://antigravity.google/docs/rules>):

- **`AGENTS.md`** (raiz do workspace; pastas acima do repo são acumuladas) ou `GEMINI.md` — **sempre ativo**, sem frontmatter.
- **`.agents/rules/*.md`** — regra com escopo por YAML frontmatter: `trigger: always_on | model_decision | glob | manual`, com `description` (obrigatório em `model_decision`; recomendado nos demais) e `globs` (obrigatório em `glob`, separados por vírgula, ex.: `"docs/specs/**, tests/**, src/**"`). Pastas reconhecidas: `.agents/` (padrão), `.agent/`, `_agents/`, `_agent/`. O scan em `rules/` é **raso** (sem subpastas, salvo registro em `.agents/rules.json`).
- **Skills (passo a passo)** em `.agents/skills/<nome>/SKILL.md`; **regra = invariante/restrição**, **skill = workflow multi-passo**.
- **Global (todos os projetos):** `~/.gemini/AGENTS.md` ou `~/.gemini/config/rules/*.md`.
- Limites: **24 KB** por arquivo de regra; **20 000 tokens** agregados para regras `always_on`; dá para incluir outro arquivo com `@label` (ex.: `@../../docs/process/constitution.md` — o frontmatter do incluído é removido).

### 1) Bloco para o `AGENTS.md` da raiz (sempre ativo)
```md
## Pipeline SDD + TDD (spec-driven + test-first)
- Leia `docs/process/constitution.md` e a spec da entrega em `docs/specs/NNNN-<slug>.md` antes de escrever qualquer código.
- Implemente apenas o que a spec pede (`FR-###`). Ambiguidade → `NEEDS CLARIFICATION` na spec; não decida no código.
- Testes primeiro: cabeçalho `// Spec: docs/specs/NNNN-<slug>.md` e `// FR-###` em cada teste; rode e veja falhar (RED) antes de implementar.
- Nunca teste tautológico: o teste afirma comportamento da spec; nome descreve comportamento; bordas viram testes.
- Spec + testes + código no mesmo PR; `status` da spec: `draft → approved → implemented`.
- Guarda: `<comando do teste de rastreabilidade do projeto>`.
- Mudança trivial (typo/texto/config): teste de regressão quando aplicável + 1 linha; sem template.
```

### 2) Regra com escopo por arquivo — `.agents/rules/sdd-tdd.md`
```md
---
trigger: glob
description: "Pipeline SDD+TDD: spec FR-### antes do teste; teste antes do código"
globs: "docs/specs/**, tests/**, src/**"
---
- Antes de tocar em `src/**`, encontre o `FR-###` correspondente na spec em `docs/specs/`.
- Antes de implementar, crie/edite o teste em `tests/` com `// Spec: docs/specs/NNNN-<slug>.md` e `// FR-###`, rode e registre a falha RED.
- Não implemente comportamento que a spec não pede (scope creep); não altere teste para "fazer passar" sem antes atualizar a spec.
- Rode o teste da guarda de rastreabilidade antes de concluir.
```
(use `trigger: model_decision` com só `description` se preferir carregar sob demanda em vez de por glob.)

### 3) Prompts prontos (copiar/colar no Antigravity)
- **Spec:** "Leia a issue #<N> e o plano `<caminho>`. Escreva `docs/specs/NNNN-<slug>.md` usando `docs/specs/_TEMPLATE.md` (status draft). Liste dúvidas como `NEEDS CLARIFICATION`. Não escreva código."
- **Testes (RED):** "Da spec `docs/specs/NNNN-<slug>.md`, crie os testes do Test Plan. Cada arquivo começa com `// Spec: docs/specs/NNNN-<slug>.md`; cada teste cita `// FR-###`. Rode e mostre a falha. Não implemente."
- **Implementação (GREEN):** "Implemente o mínimo para os `FR-###` passarem. Não mude a spec nem os testes sem antes me avisar. Rode os gates do projeto (lint, typecheck, testes, build)."
- **Auditoria:** "Rode o teste da guarda de rastreabilidade, monte a tabela FR → teste e aponte FR sem teste, teste sem FR e testes tautológicos."

### 4) Dicas específicas do Antigravity
- Regra no `AGENTS.md` é o jeito mais simples de deixar o pipeline sempre ativo; `.agents/rules/sdd-tdd.md` com `trigger: glob` só injeta quando o agente mexe em spec/teste/código.
- Para a constituição/spec (textos maiores), use ponteiro/`model_decision` ou um `@label` — evite estourar o orçamento de 20k tokens de regras `always_on`.
- O agente lê `docs/specs/*.md` do workspace: peça explicitamente para ele citar o arquivo da spec no cabeçalho dos testes (é o que a guarda verifica).

## Sinais de alerta (pare e corrija)
- `NEEDS CLARIFICATION` aberto e já "resolvido" no código.
- Teste escrito depois do código e nunca visto falhando.
- Teste que repete a implementação (asserta detalhe interno em vez de comportamento).
- Teste sem `FR-###` (fora de guarda de infraestrutura).
- Spec desatualizada depois de mudança de regra (drift) — a guarda não pega semântica; o Gate 1 pega.
- FR sem teste na matriz do handoff; comportamento fora da spec (scope creep).

## Verificação rápida (por mudança)
```bash
<teste da guarda de rastreabilidade>   # verde
<suíte de testes do projeto>           # verde
<lint> && <typecheck>                  # 0 erros
<build>                                # ok
```
