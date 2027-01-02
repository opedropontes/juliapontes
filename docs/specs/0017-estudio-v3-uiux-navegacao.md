---
feature: "Estúdio IA v3 — T-B: navegação (grupos ≤7, estado default e rail colapsado)"
issue: "#144"
status: implemented
risco: medio
---

# Estúdio v3 · T-B — Navegação: grupos ≤7, estado default e rail colapsado (UX-02 / UX-14)

## Contexto e intenção
A auditoria UI/UX v3 (`docs/design/admin-uiux-audit-v3.md`, §3 — **UX-02** P1 e **UX-14** P2;
benchmark `docs/design/admin-uiux-benchmark.md` §6) mostrou que a barra lateral é o ponto mais
frágil do Estúdio: o grupo **Ensino tem 11 itens** (grupos 4-11-5-5-3-6 = 34 itens), **os 34 itens
nascem abertos** no primeiro acesso (`NAV_EXPANDED`: `scrollHeight 1961` contra `clientHeight 713`
— 62% do menu exige rolagem) e, colapsado, o rail de **76px** mostra 34 ícones **sem rótulo de
grupo** e com tooltip só por `title` (não aparece no foco de teclado; `headingsVisible 0`).

Esta entrega divide o Ensino em três grupos temáticos (cada grupo com ≤ 7 itens), faz o menu abrir
por padrão **somente no grupo da rota ativa** (lembrando as escolhas do usuário) e torna o rail
colapsado acessível: **72px**, tooltip `role="tooltip"` em hover **e** foco, grupos com nome
acessível e separadores visíveis.

Muda a estrutura do menu → **spec SDD + Gate 1 do PO** antes de qualquer teste ou código.

## User Scenarios & Testing

### User Story 1 — Menu enxuto e legível no primeiro acesso (Priority: P1)
Como admin do Estúdio, quero no máximo 7 itens por grupo e que a barra lateral abra só o grupo da
página em que estou, para achar qualquer tela sem rolar um menu de 34 itens abertos.

**Acceptance Scenarios**:
1. **Given** um ADMIN em `/pt/admin` sem nenhuma preferência salva (`localStorage` vazio), **When**
   a página carrega, **Then** a sidebar tem exatamente 1 grupo com `aria-expanded="true"`
   ("Visão geral", 4 links visíveis) e os outros 7 grupos com `aria-expanded="false"` e lista
   oculta (`hidden`).
2. **Given** o mesmo ADMIN em `/pt/admin/ensino/materiais`, `/pt/admin/ensino/quizzes` ou
   `/pt/admin/ensino/aulas-101`, **When** a página carrega, **Then** somente "Conteúdo",
   "Avaliações" ou "Ao Vivo" (respectivamente) está expandido.
3. **Given** a árvore ADMIN, **When** `buildAdminNavGroups` é chamada, **Then** há 8 grupos na
   ordem Visão geral → Conteúdo → Avaliações → Ao Vivo → Site → Comercial → Marketing →
   Configurações, com 1–7 itens cada (4/5/4/2/5/5/3/6) e os mesmos 34 itens/hrefs de antes, sem
   duplicatas.

### User Story 2 — O menu lembra o que abri (Priority: P1)
Como admin, quero abrir/fechar grupos livremente (mais de um aberto) e que a escolha sobreviva ao
próximo carregamento, porque trabalho em várias seções na mesma sessão.

**Acceptance Scenarios**:
1. **Given** `/pt/admin` no default, **When** clico no cabeçalho "Configurações", **Then** o grupo
   abre (`aria-expanded="true"`), a preferência é gravada em
   `localStorage["jp_admin_nav_groups_v2"]` (`{"settings":true}`) e "Visão geral" continua aberto
   (múltiplos abertos permitidos).
2. **Given** "Configurações" aberto e "Visão geral" recolhido por clique, **When** recarrego a
   página, **Then** os dois estados persistem.
3. **Given** "Conteúdo" com preferência salva `false`, **When** abro `/pt/admin/ensino/materiais`,
   **Then** "Conteúdo" abre automaticamente (grupo da rota ativa); se eu o recolher nessa rota,
   navegar para `/pt/admin` e voltar, **Then** "Conteúdo" reabre.
4. **Given** uma preferência legada em `jp_admin_nav_groups_v1` (`{"teachingContent":true}` =
   colapsado) e nenhuma chave `jp_admin_nav_groups_v2`, **When** a sidebar monta, **Then** a
   preferência é lida como `{"teachingContent":false}` e os demais grupos seguem o default.

### User Story 3 — Rail colapsado navegável por teclado e leitor de tela (Priority: P2)
Como admin que recolhe a barra (ou usa o Modo Estúdio Expandido), quero ícones com tooltip
acessível no mouse e no foco e saber a que grupo cada ícone pertence, para navegar sem ver rótulos.

**Acceptance Scenarios**:
1. **Given** a sidebar expandida, **When** clico em "Recolher barra lateral", **Then** o rail fica
   com **72px** de largura, os 34 links continuam presentes (sem accordion) e há separador visível
   entre os 8 grupos.
2. **Given** o rail colapsado, **When** passo o mouse sobre um item, **Then** aparece à direita um
   elemento `role="tooltip"` com o rótulo do item (sem `title` nativo); ao sair com o mouse, **Then**
   ele some.
3. **Given** o rail colapsado, **When** tabulo até um item, **Then** o mesmo tooltip aparece e o
   link tem `aria-describedby` apontando para ele; **When** pressiono `Escape`, **Then** o tooltip
   fecha e o foco permanece no item.
4. **Given** o rail colapsado, **When** inspeciono os grupos, **Then** cada grupo é `role="group"`
   com nome acessível ("Visão geral", "Conteúdo", "Avaliações", "Ao Vivo", "Site", "Comercial",
   "Marketing", "Configurações") e contém apenas os seus links.
5. **Given** uma mensagem de contato não lida (badge em "Mensagens"), **When** o rail está
   colapsado, **Then** o link "Mensagens" tem nome acessível e tooltip com a contagem ("3
   pendências" no exemplo) e o ponto colorido continua `aria-hidden`.

## Requirements
- **FR-001**: `buildAdminNavGroups` (`src/components/admin/admin-nav.ts`) MUST devolver, para
  `role: "ADMIN"`, 8 grupos nesta ordem e composição: `overview` [overview, agenda, messages,
  reports] · `teachingContent` [formations, courses, modules, lessons, materials] ·
  `teachingAssessments` [assessments, questions, corrections, comments] · `teachingLive`
  [live101, liveClasses] · `site` [articles, pages, media, newsletter, appearance] · `commercial`
  [clients, products, commercialRules, orders, subscriptions] · `marketing` [leads, coupons,
  campaigns] · `settings` [adminUsers, integrations, whatsappContact, activityLog, taxonomy,
  settingsGeneral] — os mesmos 34 itens e hrefs de hoje (nenhum item perdido, duplicado ou em dois
  grupos) e sem o grupo `teaching`/heading "Ensino". Para `role: "EDITOR"` MUST devolver `overview`
  [overview] · `teachingContent` [lessons] · `teachingAssessments` [comments, corrections] ·
  `site` [articles, pages, media, newsletter, appearance]. Nenhum grupo pode ter `items` vazio.
- **FR-002**: Todo grupo devolvido por `buildAdminNavGroups` (ADMIN e EDITOR) MUST ter entre 1 e 7
  itens; o teste MUST fixar a contagem por grupo ADMIN (4, 5, 4, 2, 5, 5, 3, 6) e reprovar qualquer
  grupo com mais de 7 itens. Os badges continuam só em `courses` (pendências) e `messages` (não
  lidas), como hoje.
- **FR-003**: Estado default da expansão. `AdminStudioFrame` MUST calcular a abertura dos grupos por
  regra pura: um grupo está aberto se (a) é o grupo da rota/seção ativa e não foi recolhido por
  clique do usuário nessa rota, **ou** (b) tem preferência explícita `true` salva. Sem preferência,
  grupos não-ativos MUST nascer colapsados. Vale para a sidebar expandida (desktop) e para o drawer
  mobile (`<dialog>`); com `activeGroupId === null` (rota fora da árvore) todos os grupos nascem
  colapsados. O HTML do SSR MUST refletir esse default (snapshot de servidor = sem preferências), sem
  hydration mismatch.
- **FR-004**: Interação e persistência. Clicar no cabeçalho do grupo MUST alternar aberto/fechado
  (múltiplos grupos abertos permitidos) e gravar a preferência explícita em
  `localStorage["jp_admin_nav_groups_v2"]` como `Record<groupId, boolean>` (`true` aberto, `false`
  colapsado; só grupos clicados), preservando as demais entradas; o estado MUST sobreviver a reload e
  sincronizar entre abas pelo evento `storage` da mesma chave. O grupo ativo MUST abrir
  automaticamente ao se entrar numa rota dele, mesmo com preferência `false` salva; o usuário pode
  recolhê-lo por clique, e esse recolhimento (override em memória, não persistido como "aberto") MUST
  valer somente enquanto o grupo ativo não mudar — ao trocar para a rota de outro grupo ativo, o
  override é descartado e, ao voltar, o grupo reabre. Grupos não-ativos com `true` salvo continuam
  abertos; sem preferência, continuam colapsados. `aria-expanded`/`aria-controls` MUST refletir o
  estado (ids `nav-group-<groupId>` na sidebar e `nav-group-mobile-<groupId>` no drawer) e o `<ul>`
  fechado MUST usar `hidden`.
- **FR-005**: Migração e robustez. Ler `jp_admin_nav_groups_v2`; se a chave não existir e existir
  `jp_admin_nav_groups_v1` (formato antigo `{groupId: true}` = colapsado), MUST migrar cada `true`
  para `{groupId: false}` (colapsado) e descartar o resto; se `v2` existir, MUST usar só `v2` (lixo
  → default). JSON inválido, lista, valores não booleanos ou `localStorage` indisponível/que lança
  exceção MUST degradar para o estado default (só grupo ativo aberto), sem lançar nem derrubar a
  página; o toggle continua funcionando em memória na sessão.
- **FR-006**: Largura do rail. Colapsado MUST ter 72px (`w-[72px]`) e expandido 240px (`w-[240px]`)
  — nada de 76px — inclusive em Modo Estúdio Expandido (`focusMode`), que mantém o rail no modo
  ícone. O rail MUST continuar `sticky` e sem causar rolagem horizontal da página em 1280×800. A
  guarda `tests/unit/admin-width-guard.test.ts` MUST exigir `w-[72px]` e nenhum resquício de `76px`
  em `src/` (comentários inclusos).
- **FR-007**: Tooltip do rail. No rail colapsado (e somente nele), cada link de navegação MUST
  expor, em **hover do mouse** e em **foco de teclado**, um tooltip `role="tooltip"` visível com o
  rótulo do item (e a contagem de badge, FR-009), posicionado à direita do item e não recortado pelo
  contêiner de rolagem do rail nem pela viewport; o link MUST manter nome acessível (`aria-label`) e
  receber `aria-describedby` apontando para o tooltip enquanto visível; o tooltip MUST fechar em
  `mouseleave`, `blur`, `Escape` (sem tirar o foco) e ao rolar o contêiner do rail; MUST existir no
  máximo 1 elemento `role="tooltip"` montado no rail por vez; os links do rail MUST NOT usar o
  atributo `title` nativo (remover `title={item.label}`). O tooltip MUST seguir o padrão visual do
  `HelpTooltip` do DS (superfície `--admin-surface`, borda `--admin-border`, `rounded-card`,
  `--admin-shadow-elevated`, `z-50`, `text-meta`).
- **FR-008**: Grupos no rail. No rail colapsado, cada grupo MUST ser um `role="group"` com nome
  acessível igual ao `heading` do grupo (`aria-label` ou `aria-labelledby`), contendo apenas os
  links do grupo, com separador visível entre grupos (divisor/borda) e sem accordion (todos os 8
  grupos e 34 links presentes, na mesma ordem da sidebar expandida). A ordem de tabulação segue a
  ordem dos grupos e itens; o item ativo mantém `aria-current="page"` e o fundo
  `--admin-accent`/`--admin-on-accent` atuais; Axe sem violações bloqueantes nos 3 temas com o rail
  colapsado.
- **FR-009**: Badge acessível no rail. Quando um item tem `badge > 0`, no rail colapsado o nome
  acessível do link e o conteúdo do tooltip MUST anunciar a contagem pela chave i18n
  `adminStudio.shell.navBadgeCount` (pt/it, ICU plural) — ex.: pt "Mensagens — 3 pendências", it
  "… — 3 pendenze" — mantendo o ponto colorido (`aria-hidden`) e o anel visual atuais; item sem
  badge mostra só o rótulo. No modo expandido nada muda (o número fica no chip dentro do link).
- **FR-010**: i18n. `messages/pt.json` e `messages/it.json` MUST ganhar
  `adminStudio.shell.groupContent` ("Conteúdo" / "Contenuti"), `groupAssessments` ("Avaliações" /
  "Valutazioni"), `groupLive` ("Ao Vivo" / "Dal Vivo") e `adminStudio.shell.navBadgeCount`
  (pt `"{count, plural, one {# pendência} other {# pendências}}"`, it
  `"{count, plural, one {# pendenza} other {# pendenze}}"`), com paridade exata de chaves (guarda
  `i18n-parity`), e MUST remover `adminStudio.shell.groupTeaching` (sem uso). `AdminNavLabels.headings`
  (`admin-nav.ts`) e `AdminStudioShell` MUST refletir os 8 headings; nenhum texto literal em `.tsx`
  (guarda `i18n-ui-strings-guard`).
- **FR-011**: Docs e guardas. `docs/design/design-system.md` §6 MUST atualizar o rail para
  `240px ↔ 72px` e §9 MUST registrar a regra UX-02/UX-14 (grupos ≤7; default só o grupo ativo; rail
  72px com tooltip `role="tooltip"` em hover/foco, `role="group"` por grupo e separadores; storage
  `jp_admin_nav_groups_v2`), apontando as guardas e o e2e. `tests/unit/admin-width-guard.test.ts` e
  `tests/e2e/admin-studio.spec.ts` MUST ser atualizados ao novo menu (8 botões de grupo; itens de
  grupos colapsados só asseridos com o grupo expandido ou `includeHidden`), e a guarda
  `tests/unit/ux-14-rail-guard.test.ts` MUST cobrir FR-006 a FR-011 no nível unitário. Nenhuma
  guarda existente pode ser enfraquecida: as atualizações são de contrato (76→72, 6→8 grupos,
  default), mantendo ou aumentando a cobertura.

## Success Criteria
- **SC-001**: `npx vitest run` verde, incluindo `admin-nav.test.ts` (8 grupos, ≤7 itens, EDITOR),
  `admin-nav-accordion.test.ts` (default, preferências v2, override do grupo ativo, migração v1),
  `ux-14-rail-guard.test.ts`, `admin-width-guard.test.ts` e a guarda
  `tests/contract/spec-traceability.test.ts` verde para esta spec (todo FR citado com o slug).
- **SC-002**: e2e `tests/e2e/admin-studio.spec.ts` (atualizado) e `tests/e2e/admin-nav-rail.spec.ts`
  (novo) verdes: no 1º acesso exatamente 1 grupo `aria-expanded="true"` e ≤ 7 links visíveis na
  sidebar (antes: 34); rail colapsado com `asideWidth === 72`; hover e foco expõem `role="tooltip"`;
  `role="group"` nomeia os 8 grupos; Axe com 0 violações bloqueantes (moderate+) nos 3 temas com a
  sidebar expandida e com o rail colapsado; sem overflow horizontal em 1280×800.
- **SC-003**: gates completos verdes — `npm run lint`, `npm run typecheck`, `npx vitest run`,
  `CI=true npm run test:integration`, `npm run build`; `UIUX_SHOTS=1` (opcional) sem regressão nas
  34 rotas (`h1Count 1`, `hasPageOverflowX 0`, `axe 0`).

## Edge Cases & Errors
- Primeiro acesso sem `localStorage` → só o grupo ativo aberto; o SSR já sai assim e a hidratação
  aplica preferências salvas sem aviso de mismatch.
- Grupo ativo por rota: `/admin` → Visão geral; `/admin/ensino/materiais` → Conteúdo;
  `/admin/ensino/quizzes` → Avaliações; `/admin/ensino/aulas-101` → Ao Vivo; `/admin/site/artigos`
  → Site; `/admin/comercial/leads` → Marketing; `/admin/usuarios` → Configurações.
- Rota fora da árvore (`activeGroupId === null`, ex.: `/admin/rota-inexistente`) → todos os grupos
  colapsados; os cliques abrem e persistem normalmente.
- Preferência `false` salva para o grupo ativo → o grupo abre ao entrar na rota; recolhê-lo por
  clique vale enquanto o grupo ativo for o mesmo (trocar de página dentro do mesmo grupo ativo
  mantém o override); trocar para outro grupo ativo descarta o override e, ao voltar, reabre.
- EDITOR em rota fora do seu subconjunto (ex.: `/admin/ensino/quizzes`) → `activeGroupId === null`
  → todos colapsados; a navegação direta pela URL continua funcionando.
- `jp_admin_nav_groups_v2` com JSON inválido, array, `null` ou valores não booleanos → só entradas
  booleanas válidas valem; sem nenhuma válida → default.
- `jp_admin_nav_groups_v2` ausente + `jp_admin_nav_groups_v1` `{"teachingContent":true,"site":false}`
  → migra só `teachingContent: false`; `site:false` do v1 não significava nada (v1 só guardava
  `true`).
- `localStorage` que lança (modo privado/desabilitado) → default, sem crash; o toggle funciona em
  memória na sessão e o erro de storage é ignorado.
- Evento `storage` de outra aba na chave v2 → re-renderiza com as preferências novas; evento da
  chave v1 → ignorado.
- Rail colapsado: tooltip único — ao mover o mouse de um item para outro o tooltip acompanha; sair
  do último item com o ponteiro e sem foco fecha; foco de teclado (Tab/Shift+Tab) percorre os 34
  links na ordem dos grupos, mostra o tooltip do focado e fecha no `blur`; `Esc` fecha o tooltip sem
  mover o foco.
- Rolar o contêiner de rolagem do rail com o tooltip aberto → o tooltip fecha.
- Tooltip perto da borda inferior da viewport → deslocado para cima (clamp vertical) para não ser
  cortado.
- Badge `0`/ausente → sem ponto e sem contagem; `badge > 0` → ponto + contagem no tooltip e no
  `aria-label`, também no modo expandido o texto do link segue com o número no chip.
- Modo Estúdio Expandido (`focusMode`) → rail forçado a 72px com tooltips e grupos iguais; ao sair
  do modo foco, volta ao estado do usuário (`jp_admin_sidebar_collapsed`).
- Viewport < 1024 (mobile) → sem rail; o drawer `<dialog>` usa o accordion com o mesmo default (só
  grupo ativo aberto) e ids `nav-group-mobile-*`.

## Constraints
- Sem dependências novas, sem tokens novos, sem mudança de API/banco/migração.
- Reusar tokens e utilitários do DS (`rounded-control`/`rounded-card`, `--admin-surface`,
  `--admin-border`, `--admin-shadow-elevated`, `z-50`, `text-meta`, foco visível global); tooltip no
  padrão visual do `HelpTooltip` (WCAG 1.4.13: hover e foco, descartável com `Esc`, persistente
  enquanto hover/foco).
- Guardas existentes precisam continuar verdes: `design-tokens-guard`, `admin-radius-guard`,
  `admin-spacing-guard` (passos {0,1,2,3,4,5,6,8,10}), `admin-heading-hierarchy-guard` (não criar
  heading `h*` em `text-meta`), `admin-target-size-guard`, `admin-interactive-border-guard` (sem
  `/85` no cabeçalho de grupo), `i18n-ui-strings-guard`, `i18n-parity`, `a11y-residual-guard`,
  `admin-states-feedback-guard` (`AdminNavPendingIndicator` continua em cada link do rail),
  `admin-profile-shell` (`AdminProfileMenu` no rail e no drawer), `cookie-banner-*`.
- Um só `role="tooltip"` montado por vez; o tooltip não desloca layout (sem CLS); acessos a
  `localStorage` sempre em `try/catch` e nunca no SSR.
- Alvos de toque ≥ 44px nos itens (`min-h-[44px]` mantido).
- Sem enfraquecer testes: `admin-width-guard` (76→72), `admin-nav.test.ts` (6→8 grupos/headings),
  `admin-studio.spec.ts` (novo default) são atualizações de contrato com cobertura igual ou maior.

## Out of Scope
- Demais achados da auditoria v3 (UX-03/22, UX-04, UX-05, UX-07, UX-17 etc.) e a dívida `DT-11`.
- Remover ou reordenar itens fora do Ensino; mudar rotas, permissões (RBAC) ou o subconjunto do
  EDITOR além da divisão nos mesmos subgrupos.
- Subitens `children` do modelo de navegação (não usados no v3).
- Eliminar a rolagem interna do rail colapsado (ex.: mostrar só o grupo ativo) — ver Clarifications.
- Tooltips de controles fora da navegação (logo/marca, botão de colapsar, topbar, tema, idioma,
  perfil) e os `title` deles.
- Redesenho visual do rail (cores, ícones, item ativo), animações novas, `admin/loading.tsx`/barra
  de rota (UX-07) e layout do drawer mobile.
- Atualizar a auditoria `admin-uiux-audit-v3.md` (documento datado); a regra entra no DS §6/§9.

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/admin-nav.test.ts` |
| FR-002 | unit | `tests/unit/admin-nav.test.ts` |
| FR-003 | unit | `tests/unit/admin-nav-accordion.test.ts` |
| FR-003 | e2e | `tests/e2e/admin-studio.spec.ts` |
| FR-004 | unit | `tests/unit/admin-nav-accordion.test.ts` |
| FR-004 | e2e | `tests/e2e/admin-studio.spec.ts` |
| FR-005 | unit | `tests/unit/admin-nav-accordion.test.ts` |
| FR-006 | unit | `tests/unit/admin-width-guard.test.ts` |
| FR-006 | unit | `tests/unit/ux-14-rail-guard.test.ts` |
| FR-006 | e2e | `tests/e2e/admin-nav-rail.spec.ts` |
| FR-007 | unit | `tests/unit/ux-14-rail-guard.test.ts` |
| FR-007 | e2e | `tests/e2e/admin-nav-rail.spec.ts` |
| FR-008 | unit | `tests/unit/ux-14-rail-guard.test.ts` |
| FR-008 | e2e | `tests/e2e/admin-nav-rail.spec.ts` |
| FR-009 | unit | `tests/unit/ux-14-rail-guard.test.ts` |
| FR-009 | e2e | `tests/e2e/admin-nav-rail.spec.ts` |
| FR-010 | unit | `tests/unit/admin-nav.test.ts` |
| FR-011 | unit | `tests/unit/ux-14-rail-guard.test.ts` |

> Ordem de escrita: contrato → integração → e2e → unidade. Não há mudança de API/banco (sem
> contrato/integração novos); as guardas de contrato existentes (`i18n-parity`,
> `i18n-ui-strings-guard`, `design-tokens-guard`, `admin-radius-guard`, `admin-spacing-guard`,
> `admin-heading-hierarchy-guard`, `a11y-residual-guard`, `admin-states-feedback-guard`,
> `admin-profile-shell`) continuam valendo. Cada arquivo de teste começa com
> `// Spec: docs/specs/estudio-v3-uiux-navegacao.md`; cada teste cita `// FR-###` e descreve
> comportamento.
>
> Notas para a implementação: os helpers puros do accordion (`admin-nav-accordion.ts`) ganham as
> funções de preferência/abertura por grupo (default, override do grupo ativo, parse v2 e migração
> v1) testadas na unidade; o rail colapsado é provado em runtime pelo e2e `admin-nav-rail` (largura
> 72, hover/foco → `role="tooltip"`, `role="group"`, Esc, badge) e, no nível unitário, pelo SSR de
> um subcomponente puro do rail ou por AST/leitura de fonte das garantias estáticas
> (`w-[72px]` sem `76px`, sem `title` nos links do rail, `role="tooltip"`/`aria-describedby`,
> `role="group"`, chave `navBadgeCount`, DS §6/§9). O e2e novo segue o padrão de cadastro +
> promoção ADMIN + 2FA do `admin-studio.spec.ts` (precisa de `DATABASE_URL` e
> `ASAAS_API_BASE_URL` no processo do Playwright e `cleanupE2eTestUser` no `finally`).

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: os "subgrupos do Ensino" são grupos de topo ou sub-níveis dentro de
  "Ensino"? → resolvida: **três grupos de topo** (`teachingContent`, `teachingAssessments`,
  `teachingLive`) que substituem `teaching`; o heading "Ensino" deixa de existir. Um sub-nível
  dentro de "Ensino" criaria 3 níveis (grupo → subgrupo → item), proibido pelo benchmark §6b/§13c
  ("profundidade máx. 2 níveis"); com 8 grupos de ≤ 7 itens o accordion atual dá conta sem mudar o
  modelo `AdminNavGroup`.
- [x] NEEDS CLARIFICATION: o benchmark §6c diz "default: primeiro grupo aberto" e a auditoria pede
  "só o grupo ativo aberto" — qual vale? → resolvida: **grupo da rota ativa** (critério de aceite
  da auditoria UX-02 e e2e "no 1º acesso só 1 grupo `aria-expanded=\"true\"`"); em `/admin`
  (Painel do Dia) os dois coincidem (primeiro grupo = Visão geral = ativo).
- [x] NEEDS CLARIFICATION: o critério sugerido pela auditoria "rail sem scroll interno em 1280×800"
  é atingível? → resolvida: **não** — com 34 destinos de 44px e 8 cabeçalhos/separadores o rail
  colapsado continua rolando internamente. O alvo mensurável adotado é o do benchmark §6 ("total
  ≤ 15–20 itens visíveis com accordion"): no 1º acesso só o grupo ativo abre (≤ 7 links + 8
  cabeçalhos = ≤ 15 linhas visíveis, antes 34 links) e o menu expandido deixa de ter 1961px. O rail
  colapsado ganha 72px, tooltip acessível e grupos nomeados (a rolagem interna do rail permanece;
  ver Out of Scope).
- [x] NEEDS CLARIFICATION: como dar rótulo de grupo ao rail de 72px sem texto visível que caiba? →
  resolvida: cada grupo vira `role="group"` com nome acessível igual ao `heading`
  (`aria-label`/`aria-labelledby`), separados por divisor visível; não há heading visual no rail
  (não cabe em 72px com `text-meta` 12px e criaria heading `h*` fora da escala aprovada pelo
  UX-15) — atende ao critério "headings visíveis **ou** aria-label equivalente".
- [x] NEEDS CLARIFICATION: manter o `title` nativo como fallback do tooltip? → resolvida:
  **remover** `title` dos links de navegação do rail — o tooltip nativo não aparece no foco de
  teclado, duplicaria o custom no hover e não é descartável com `Esc` (WCAG 1.4.13). Marca (logo),
  botão de colapsar e topbar ficam fora do escopo.
- [x] NEEDS CLARIFICATION: a contagem do badge se perde no rail (ponto `aria-hidden`)? → resolvida:
  o nome acessível e o tooltip do item no rail passam a incluir a contagem pela nova chave
  `adminStudio.shell.navBadgeCount` (pt/it, ICU plural); o modo expandido fica inalterado.
- [x] NEEDS CLARIFICATION: migrar ou descartar `jp_admin_nav_groups_v1`? → resolvida: **migrar na
  leitura** (`{id: true}` colapsado → `{id: false}`) e gravar no formato v2
  (`jp_admin_nav_groups_v2`, `Record<groupId, boolean>`) na próxima interação; a chave antiga não é
  apagada (inofensiva).
