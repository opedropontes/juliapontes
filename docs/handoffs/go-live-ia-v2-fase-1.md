# Handoff — Estúdio IA v2, Fase 1: Navegação v2 (sidebar hierárquica) + rotas canônicas (`#104`)

- **Data:** 2026-12-28
- **Issue:** [#104 — [Estúdio IA v2][fase 1] Navegação v2 (sidebar hierárquica) + rotas canônicas](https://github.com/opedropontes/juliapontes/issues/104) (épico [#102](https://github.com/opedropontes/juliapontes/issues/102))
- **Plano:** `.hermes/plans/2026-12-28_201317-ia-v2-ensino-site-comercial-configuracoes.md` § Fase 1 (T1.1–T1.8)
- **Branch:** `feat/issue-104-sidebar-v2` (base `6fa0d67`, Fase 0)
- **Commits:** `302ecec` (T1.1–T1.5: navegação v2 + i18n), `100d637` (T1.6: rotas canônicas), + este handoff (T1.7: redirects)

---

## 1. O que foi feito (Entregas e Validações)

1. **T1.1 — TDD `tests/unit/admin-nav.test.ts`** (RED primeiro: módulo `@/components/admin/admin-nav` não existia → GREEN após T1.3).
   - **Conflito resolvido no plano:** o teste transcrito no plano omitia `correcoes`/`comentarios` do grupo Ensino do ADMIN e esperava `overview` só com `/admin` para o EDITOR. A árvore do plano (§"Nova árvore de navegação" + código de `admin-nav.ts` + resumo da Issue) pede Ensino ADMIN com os 12 itens (inclui Correções e Comentários) e EDITOR com Visão geral só do Painel do Dia (EDITOR não tem `billing:manage_finance_settings`/`reports:view_commercial`). O teste foi alinhado à árvore (2 itens acrescentados na expectativa do ADMIN) e o código devolve overview sem Mensagens/Relatórios para EDITOR.
2. **T1.2 — `AdminStudioFrame.tsx`:** `AdminNavSubItem {key,href,label}`; `AdminNavItem.children?: readonly AdminNavSubItem[]`; `AdminNavIconKey` + 20 chaves novas (`messages, reports, materials, lessons, questions, lists, quiz, modules, formations, newsletter, leads, media, freeArea, products, orders, taxonomy, comments, corrections, day101, liveClasses`) com `case` no `NavIcon` (ícones lucide: Mail, BarChart3, BookOpen, PlayCircle, HelpCircle, ListChecks, ClipboardCheck, Layers, GraduationCap, Send, Kanban, FileText, ClipboardList, MessageSquareText, Calendar); `NavList` renderiza `<ul>` indentada dos children com `aria-current` no filho ativo (código do plano). Removido o prop `footerItem` (frame + NavList) e exportado `AdminNavSubItem` em `ui/index.ts`.
3. **T1.3 — `src/components/admin/admin-nav.ts`:** `AdminNavLabels`, `BuildAdminNavGroupsInput` e `buildAdminNavGroups({role, labels, pendingCoursesCount})` com a árvore: Visão geral (admin, mensagens, relatorios) · Ensino (12 itens) · Site (artigos, paginas, newsletter, aparencia→menus+textos, midia, area-gratuita) · Comercial (8 itens) · Configurações (taxonomia→disciplinas+categorias+palavras-chave, usuarios, integracoes, configuracoes); EDITOR = Visão geral (admin) · Ensino (aulas, comentarios, correcoes) · Site. Badge só no item Cursos quando `pendingCoursesCount > 0`.
4. **T1.4 — `AdminStudioShell.tsx`:** union `AdminStudioSection` com as 38 chaves (itens + subitens), `pathMap`, `sectionLabelMap`, `navLabels` (mapeando `tStudio(...)`/`tInt("navIntegrations")`) e uso do `buildAdminNavGroups`; removidos o `footerItem` e o `tBook` (o label de Aulas 101 agora vem de `navLive101`).
5. **T1.5 — `messages/pt.json` + `messages/it.json`:** adicionadas as 5 chaves de grupo (`shell.groupOverview/groupTeaching/groupSite/groupCommercial/groupSettings`), `shell.navSettingsGeneral`, os 29 `nav*` novos (`navMessages`…`navComments`), `comingSoon.title/body`; removidas `groupStudio`/`groupPeople`/`groupSystem` (grep vazio em `src`/`tests`). `i18n-parity` verde.
6. **T1.6 — Rotas canônicas (28 páginas novas + 9 redirects):**
   - **Clientes extraídos dos orquestradores** (sem duplicar painel): `site/SiteArticlesClient`, `site/SiteMediaClient`, `site/SiteUiTextsClient`, `site/SiteMenusClient`, `content/ContentMaterialsClient`, `content/TaxonomyClient`, `courses/CoursesCatalogClient`, `courses/CoursesSubmissionsClient`, `courses/CoursesCommentsClient`, `exercises/ExercisesBankClient`, `exercises/ExercisesListsClient`, `commercial/CommercialRulesClient`, `CommercialCampaignsClient`, `CommercialCouponsClient`, `CommercialOrdersClient`, `CommercialContactsClient`.
   - **Painéis ajustados sem quebra:** `ExercisesListsPanel` ganhou `fixedKind?: AssessmentKind` (esconde o filtro de tipo e restringe listagem) e `ExercisesAssessmentForm` ganhou `defaultKind?: AssessmentKind` — `/admin/ensino/listas` fixa `EXERCISE_LIST` e `/admin/ensino/quizzes` fixa `QUIZ`.
   - **Páginas:** Visão geral (`/admin/mensagens`, `/admin/relatorios`) · Ensino (`/admin/ensino/{cursos,aulas,materiais,listas,quizzes,perguntas,aulas-101,correcoes,comentarios}` + stubs `formacoes,modulos,aulas-ao-vivo`) · Site (`/admin/site/{artigos,paginas,midia,area-gratuita,newsletter(stub),aparencia,aparencia/menus,aparencia/textos}`) · Comercial (`/admin/comercial/{clientes,condicoes,campanhas,cupons,pedidos,assinaturas}` + stubs `produtos,leads`) · Configurações (`/admin/configuracoes/taxonomia` + `disciplinas|categorias|palavras-chave`). Stubs seguem o template do plano (`EmptyStateCard` + `comingSoon.*`, gate `admin:access_studio`).
   - **Permissões por página:** artigos=`content:manage_blog`; mídia=`content:manage_media`; página/área gratuita=`content:manage_free_area`; páginas=`content:manage_pages`; aparência/menus/textos=`content:manage_site_ui`; cursos=`lms:manage_courses`; aulas=`lms:manage_lessons` (EDITOR recebe `products=[]` pois não tem `lms:manage_courses`); perguntas/listas/quizzes=`content:manage_blog`; correções=`lms:grade_assignments`; comentários=`lms:moderate_comments`; aulas-101=`booking:manage_schedule`; taxonomia=`content:manage_blog`; mensagens=`billing:manage_finance_settings`; relatórios=`reports:view_commercial`; clientes=`clients:manage`; comercial (condições/campanhas/cupons/pedidos/assinaturas)=`billing:manage_finance_settings`.
   - **Links internos atualizados** para as rotas canônicas (`AdminDashboardClient`, `CourseBuilderContextPanel`, `CourseProductForm`, `HubDrawers`, `SchedulingDrawer`, `CommercialRuleSelectField` default `manageRulesHref`).
   - **E2E atualizados** para navegar nas rotas/páginas novas em vez de abas: `admin-studio`, `admin-site-config` (textos e menus separados), `admin-lessons-library`, `admin-commercial` (Relatórios→`/admin/relatorios`, Assinaturas→`/admin/comercial/assinaturas`), `admin-appearance`, `admin-clients`, `admin-pages` (esta com a célula "Publicada" escopada à linha `/imprensa`).
7. **T1.7 — Redirects server-side (9 rotas legadas):** `/admin/conteudo`→`/admin/site/artigos`; `/admin/cursos`→`/admin/ensino/cursos`; `/admin/exercicios`→`/admin/ensino/perguntas`; `/admin/agenda`→`/admin/ensino/aulas-101`; `/admin/comercial`→`/admin/comercial/condicoes`; `/admin/paginas`→`/admin/site/paginas`; `/admin/textos`→`/admin/site/aparencia/menus`; `/admin/aparencia`→`/admin/site/aparencia`; `/admin/clientes`→`/admin/comercial/clientes`. `/admin/usuarios`, `/admin/integracoes`, `/admin/configuracoes` permanecem. Teste novo `tests/unit/admin-legacy-redirects.test.ts` cobre as 9 rotas nos dois locales.

## 2. Validação executada

- `npm run typecheck` → exit 0 (sem saída)
- `npm run lint` → exit 0 (sem saída)
- `npx vitest run tests/unit/admin-nav.test.ts tests/contract/i18n-parity.test.ts tests/unit/i18n-ui-strings-guard.test.ts tests/unit/hardcoded-ui-text-guard.test.ts tests/unit/admin-logout-guard.test.ts tests/unit/admin-legacy-redirects.test.ts` → **6 arquivos / 23 testes passed**
- `npm run test` → **124 arquivos / 828 testes passed**
- `npm run build` → exit 0
- `npx playwright test tests/e2e/admin-studio.spec.ts tests/e2e/admin-site-config.spec.ts tests/e2e/admin-lessons-library.spec.ts tests/e2e/admin-commercial.spec.ts tests/e2e/admin-appearance.spec.ts tests/e2e/admin-clients.spec.ts tests/e2e/admin-pages.spec.ts --project=chromium` (standalone + Postgres local, `DATABASE_URL` e `ASAAS_API_BASE_URL` exportados) → **7 passed**
- `tests/unit/admin-nav.test.ts` ganhou guarda extra: **toda rota da árvore ADMIN (itens + subitens) tem `page.tsx` canônico** no App Router.

## 3. O que deu errado e como foi corrigido

- **Conflito interno do plano (teste × código do `admin-nav`):** resolvido pela árvore do plano/Issue (ver T1.1 acima).
- **`SiteMenusClient` duplicava headings e ampliava o seletor e2e:** `NavItemsPanel` já renderiza `<h2>` próprio (`menu.headerTitle`/`menu.footerTitle`); removidos os `<h2>` extra do wrapper. O wrapper era `<section>`, o que fazia `main section` + `filter({ has: heading })` casar também o container externo (2 botões "Adicionar item") → trocado por `<div>`.
- **Linha residual `/teste` no Postgres local** (`institutional_pages`, criada por execução manual anterior) quebrava o seletor não escopado `getByRole("cell", { name: "Publicada" })` do `admin-pages.spec.ts` → linha removida do banco local **e** assertiva escopada à linha `/imprensa` (mais precisa, não enfraquecida).
- **E2E local:** o processo do Playwright lê `process.env.DATABASE_URL` diretamente (via `pg`) para promover o usuário a ADMIN — sem exportar `DATABASE_URL` do `.env.local`, o admin fica STUDENT e o teste vê "Acesso restrito". O `serve-standalone.mjs` carrega `.env.local` para o servidor, mas não para o runner.

## 4. Lições aprendidas / pontos de atenção

- **Depois de mexer em `src/`, rebuildar antes do Playwright** (`webServer` serve `.next/standalone`).
- **Streaming do Next:** usar o helper `waitForStreamedPage` (sem `div[hidden][id^="S:"]`, 1 `<main>`, `h1` presente) antes de interagir com páginas recém-navegadas; evita duplicatas transitórias de botões/campos.
- **Headings da sidebar são `<p>`** (não `role=heading`): `getByRole("heading", { name: "<título>", level: 1 })` é seguro para o `h1` da página.
- **Páginas com dois painéis iguais (Menus HEADER/FOOTER):** escopar botões/labels ao painel pelo heading.
- **EDITOR sem `lms:manage_courses`:** `/admin/ensino/aulas` carrega `products=[]` para EDITOR (o painel de anexar a módulo só funciona para ADMIN); serviço segue sendo a defesa em profundidade.

## 5. Como verificar

```bash
npm run typecheck && npm run lint
npx vitest run tests/unit/admin-nav.test.ts tests/contract/i18n-parity.test.ts \
  tests/unit/i18n-ui-strings-guard.test.ts tests/unit/hardcoded-ui-text-guard.test.ts \
  tests/unit/admin-logout-guard.test.ts tests/unit/admin-legacy-redirects.test.ts
npm run test
npm run build

export DATABASE_URL="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)"
export ASAAS_API_BASE_URL="https://api-sandbox.asaas.com/v3"
npx playwright test tests/e2e/admin-studio.spec.ts tests/e2e/admin-site-config.spec.ts \
  tests/e2e/admin-lessons-library.spec.ts tests/e2e/admin-commercial.spec.ts \
  tests/e2e/admin-appearance.spec.ts tests/e2e/admin-clients.spec.ts \
  tests/e2e/admin-pages.spec.ts --project=chromium
```

**Roteiro manual:** logar como ADMIN (2FA) → sidebar mostra 5 grupos (Visão geral · Ensino · Site · Comercial · Configurações) com os itens da árvore; Aparência expande Menus/Textos da UI; Taxonomia expande Disciplinas/Categorias/Palavras-chave; visitar cada rota canônica (ex.: `/pt/admin/site/artigos`, `/pt/admin/ensino/aulas`, `/pt/admin/comercial/condicoes`) e confirmar o item ativo na sidebar; abrir uma rota legada (ex.: `/pt/admin/conteudo`) e ver o redirecionamento para `/pt/admin/site/artigos`; com EDITOR, confirmar sidebar reduzida (Visão geral → Painel do Dia · Ensino → Aulas/Comentários/Correções · Site completo).

## 6. Pendências e dívidas técnicas (próximas fases do plano)

- **Fase 2:** extrair/completar Mensagens e Relatórios (as páginas canônicas já existem e funcionam; `AdminCommercialClient` mantém as abas `contacts`/`reports` no código legado até a limpeza).
- **Fase 3:** taxonomia em árvore (categoria mãe) + N-N — as 4 rotas `/admin/configuracoes/taxonomia*` renderizam hoje o mesmo `TaxonomyPanel` completo; a Fase 3 separa disciplinas/categorias/palavras-chave e adiciona `content:manage_taxonomy` (as páginas usam `content:manage_blog` por ora).
- **Fase 4/5/6/7/8:** stubs (`formacoes`, `modulos`, `aulas-ao-vivo`, `produtos`, `leads`, `newsletter`) e subpáginas do Comercial (`pedidos` já funcional com página própria; `produtos`/`leads` são stub); `/admin/site/area-gratuita` mostra materiais `isFreeArea` + `free_resources` legados via `ContentMaterialsClient`; `/admin/ensino/aulas-101` mantém o título antigo de booking ("Gestão da Agenda 1-a-1") até a Fase 7 renomear a UI.
- **Fase 9 (limpeza):** orquestradores antigos (`AdminContentClient`, `AdminCoursesClient`, `AdminExercisesClient`, `AdminCommercialClient`, `TextsStudioClient`) ficaram no repo sem rota (ainda referenciados por `admin-modularity-guard`/`commercial-reports-ui`); remover abas/estados/chaves i18n órfãs (`navContent`, `navTexts`, `tab*`, `contentTitle`, `coursesTitle`, `commercialTitle`) junto com eles.
