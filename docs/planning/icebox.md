# Icebox — Júlia Pontes

> Ideias em espera. **Nada aqui é compromisso**: só entra em sprint depois da triagem do Maestro e do OK do PO no planejamento semanal.
> Regra: **uma linha por ideia**. Qualquer um pode escrever a coluna `Ideia`; `Área`, `Esforço`, `Status` e `Destino` são do Maestro.
> Convenção: [patterns/processo/SPRINTS.md](https://github.com/opedropontes/patterns/blob/main/processo/SPRINTS.md) · template: [patterns/processo/templates/icebox.md](https://github.com/opedropontes/patterns/blob/main/processo/templates/icebox.md).

| ID    | Ideia (uma frase)                                                                                                   | Origem                                                                   | Área         | Esforço | Status | Destino |
| ----- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------ | ------- | ------ | ------- |
| IB-01 | Page Builder em Aparência › Seções: seções da home como widgets, drag & drop, conteúdo pt/it                        | [plano](../../.hermes/plans/2026-12-30_223701-page-builder-aparencia-secoes.md) | admin/design | G       | triado | —       |
| IB-02 | [Estúdio IA v3][Fase G] Área Gratuita por flag nas 7 entidades + validade (`is_free_area`, `free_area_until`)       | issue #127                                                               | admin        | M       | triado | #127    |
| IB-03 | [Estúdio IA v3][Fase H] Ações em lote em todas as listagens + reset de senha em Usuários                            | issue #128                                                               | admin        | M       | triado | #128    |
| IB-04 | [Estúdio IA v3][Fase I] E2E, docs e fechamento do Estúdio IA v3                                                     | issue #129                                                               | admin/docs   | M       | triado | #129    |
| IB-05 | [Estúdio IA v3][T-B] Navegação: grupos ≤7, default e rail colapsado (UX-02, UX-14)                                  | issue #144                                                               | design       | M       | triado | #144    |
| IB-06 | [Estúdio IA v3][T-C] Geometria de controle e densidade de tabela (UX-04, UX-05, UX-17)                              | issue #145                                                               | design       | M       | triado | #145    |
| IB-07 | [Estúdio IA v3][T-H] A11y fina: alvos, banner, hierarquia, raios, KPI, tabs, toasts (UX-11, 13, 15, 16, 19, 21, 23) | issue #150                                                               | design       | M       | triado | #150    |
| IB-08 | [Estúdio IA v2][Fase 7] Ensino: Aulas Ao Vivo — M5 (`live_classes` + links) + serviço/rotas + UI                    | issue #119                                                               | ensino       | G       | triado | #119    |
| IB-09 | Arquitetura modular por plugins: todos os recursos do admin viram módulos ativáveis/desativáveis (essenciais não desativáveis; opcionais: Newsletter, Quiz/Listas de exercícios, Aulas 101, Aulas Ao Vivo, Assinaturas, Leads, Cupons, Campanhas…) | Pedro (chat) 2026-12-31 | arquitetura/admin | G | triado | — |
| IB-10 | Plataforma genérica multi-professor/instituição: setup guiado na instalação + configurável por outros professores, escolas de idiomas e instituições de ensino | Pedro (chat) 2026-12-31 | arquitetura/produto | G | triado | — |
| IB-11 | Configuração individual × empresa: o tipo de uso (indivíduo ou organização) define quais recursos/módulos ficam disponíveis | Pedro (chat) 2026-12-31 | arquitetura/produto | M | triado | — |
| IB-12 | Suporte a múltiplos idiomas (i18n) no sistema: conteúdo e interface em mais de um idioma configurável | Pedro (chat) 2026-12-31 | i18n/produto | M | triado | — |
| IB-13 | Onboarding guiado no primeiro uso do painel admin, revisitável a partir das Configurações | Pedro (chat) 2026-12-31 | admin/ux | M | triado | — |
| IB-14 | Multi-tenant para uso por empresas: um único painel admin administra diferentes filiais/unidades da escola | Pedro (chat) 2026-12-31 | arquitetura/dados | G | triado | — |
| IB-15 | Gateways de pagamento como plugins: diferentes gateways ativáveis/desativáveis pela central de plugins | Pedro (chat) 2026-12-31 | pagamentos/plugins | M | triado | — |
| IB-16 | Provedores de e-mail como plugins: diferentes provedores ativáveis/desativáveis pela central de plugins | Pedro (chat) 2026-12-31 | email/plugins | M | triado | — |

- **Ordem das linhas** = prioridade sugerida pelo Maestro (topo = primeiro candidato a sprint).
- **Status**: `novo` · `triado` · `promovido` · `descartado`
- **Esforço**: `P` ≤ 1 dia · `M` 2–3 dias · `G` 4–10 dias (G precisa quebrar antes de entrar em sprint)
- **Próximo ID**: `IB-17`
- **Última triagem**: 2026-12-31 (varredura inicial: issues abertas + planos)

**Notas da varredura (31/12/2026):**

- Épicos `#120` (Estúdio IA v3) e `#102` (Estúdio IA v2) são trilhas, não itens de sprint.
- DTs abertas (`DT-01`, `DT-02`, `DT-05`, `DT-06`, `DT-07`, `DT-08`, `DT-09`, `DT-10`) ficam em
  [`dividas-tecnicas.md`](./dividas-tecnicas.md) e só viram item quando o gatilho objetivo disparar.
- A Fase 10 (`#11`) está fechada; [`roadmap-fases.md`](./roadmap-fases.md) segue como marco macro (fase ≠ sprint).
