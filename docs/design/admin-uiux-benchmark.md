# Benchmark UI/UX — Painéis Administrativos (Admin Dashboards / Back-Office B2B)

> **Contexto:** Auditoria do Estúdio Administrativo de site de cursos de idiomas (Next.js + Tailwind, 3 temas: claro/sépia/escuro, pt-BR/it, desktop-first 1280–1600px, uso diário por 1–3 admins).
>
> **Fontes primárias:** NN/g, Material 3, IBM Carbon, Microsoft Fluent 2, Atlassian, GOV.UK, Refactoring UI, Baymard, WCAG 2.2, W3C ARIA APG.
>
> **Data:** 2026-12-07 | **Autor:** @pesquisador

---

## Resumo Executivo (≤10 bullets)

- **Espaçamento:** base **4px** (Material 3, Fluent 2, Carbon 2x Grid); passos **4/8/12/16/20/24/32**; densidade *comfortable* (padrão) vs *compact* (opcional) — **não forçar compact por default** (M3).
- **Alvos de toque/clique:** **mín. 24×24 CSS px** (WCAG 2.2 AA, SC 2.5.8); **recomendado 48×48 px** (M3) para controles principais; altura de controles **32/40/48 px** (Fluent 2: 24/32/40; M3: 40/48/56).
- **Grid/layout:** largura máx. conteúdo **1280–1440px** (Carbon 4-col, Atlassian main); grid **12-col** (padrão) ou **16/24-col** (Carbon 2x); gutters **24px** (page), **16px** (section), **8px** (control).
- **Hierarquia visual:** **4–6 tamanhos de texto** (display, headline, title, body, label, caption); **3 pesos** (regular 400, medium 500, semibold 600); espaço vertical entre seções **16–24px**; KPI/dashboard domina *above the fold*.
- **Cores/contraste:** WCAG **AA 4.5:1** (texto), **3:1** (não-texto: bordas, ícones, estados) — **dark mode requer tokens contextuais** (Carbon layering); cor de marca **apenas em ações primárias/estados**, nunca em superfícies.
- **Navegação lateral:** **≤7 itens por grupo** (Miller 7±2); **profundidade máx. 2 níveis** (accordion); rail colapsável **56–72px** (ícone only); item ativo com **indicador 3:1** + label; breadcrumbs **sempre** em profundidade ≥2.
- **Tabelas:** densidade *comfortable* **40–48px** row height; números **alinhados à direita** (GOV.UK); header **sticky**; zebra **opcional** (preferir hover row); seleção em lote + ações na toolbar; estados *empty/loading/error* **obrigatórios**.
- **Formulários:** label **acima** (padrão), lateral apenas em *dense*; largura campo **50–75ch**; ajuda/erro **inline** (aria-describedby); ação primária **à direita**, secundária à esquerda; em drawer: densidade *comfortable*.
- **Overlays:** drawer **320–480px** (side), **50–90vw** (bottom); dialog **max 560px**; foco **trap + Esc para fechar**; toasts **top-right**, 4–6s, `aria-live="polite"`, não bloqueiam.
- **Dashboard/KPIs:** grade **4 colunas** (desktop), **2** (tablet), **1** (mobile); cartões **padding 16–24px**; **borda 1px** (preferível a sombra) para separação; KPI: label + valor + delta + sparkline opcional.
- **Acessibilidade WCAG 2.2 AA:** foco visível **2px outline + 3:1** (2.4.13 AAA); **não obscurecido** (2.4.11/2.4.12); target size **24×24px** (2.5.8); ARIA em tabs/accordion/menu; **motion reduzida** (prefers-reduced-motion).
- **Responsividade:** breakpoints **1280 / 1024 / 768px**; sidebar: **fixa ≥1024**, **overlay + rail colapsado ≤1023** (Atlassian); tabelas: **horizontal scroll** + colunas prioritárias fixas.
- **Anti-padrões:** densidade *compact* forçada sem opção; cores de marca em superfícies; navegação >2 níveis; tabelas sem header sticky; formulários sem label associado; modais sem foco trap; toasts que empilham indefinidamente; KPIs sem delta/contexto.

---

## Tabela: Tema → Regra → Números Recomendados (Faixa) → Fonte

| # | Tema | Regra Prática | Faixa Numérica Recomendada | Fonte (Primária) |
|---|------|---------------|----------------------------|------------------|
| **1** | **Espaçamento** | Base unit = **4px**; escala consistente; *comfortable* por default, *compact* opt-in | Passos: **4, 8, 12, 16, 20, 24, 32, 40**; page padding **24px**; section gap **16px**; control gap **8px**; card padding **16–24px** | Material 3 (Density), Fluent 2 (spacing tokens), Carbon 2x Grid |
| **1b** | Espaçamento | Densidade não muda automaticamente por breakpoint | Oferecer **seletor de densidade** (comfortable/compact/condensed) acessível; não forçar compact em mobile | Material 3 Density, NN/g "Dashboard Density" |
| **2** | **Tamanhos e Alvos** | Altura de controles (button, input, select) | **32px (sm) / 40px (md, default) / 48px (lg)** — Fluent 2: 24/32/40; M3: 40/48/56 | Fluent 2 (control heights), Material 3 (targets ≥48×48) |
| **2b** | Tamanhos e Alvos | **WCAG 2.2 Target Size (Minimum) AA** — SC 2.5.8 | **Mín. 24×24 CSS px**; se menor, **espaçamento** tal que círculos de 24px não se toquem | W3C WCAG 2.2 Understanding 2.5.8 |
| **2c** | Tamanhos e Alvos | Altura de linha de tabela (row height) | **Comfortable: 40–48px**; Compact: 32–36px; linha de header **48px** | GOV.UK Table, Carbon Data Table, NN/g |
| **2d** | Tamanhos e Alvos | Tamanho de ícone em controles | **16×16px** (inline), **20×20px** (botão), **24×24px** (standalone) | Fluent 2 icon sizes, Material 3 iconography |
| **3** | **Grid/Layout** | Largura máxima de conteúdo (content max-width) | **1280px** (padrão 1440px monitor); **1440px** (wide); nunca >**1600px** legível | Carbon 4-col layout, Atlassian Layout main, NN/g |
| **3b** | Grid/Layout | Sistema de colunas | **12-col** (padrão web); **16/24-col** (Carbon 2x Grid para densidade); gutter **24px** (page), **16px** (component) | Carbon 2x Grid, Material 3 grids, Fluent 2 layout |
| **3c** | Grid/Layout | Proporção áurea (1:1.618) em painel/drawer e escala tipográfica | Drawer lateral: **320–400px** (≈1/1.618 de 640); escala type: **1.25 (major third)** ou **1.618** entre tamanhos consecutivos | Refactoring UI (modular scale), Carbon type scale |
| **4** | **Hierarquia Visual** | Quantidade de tamanhos de texto | **4–6 níveis**: Display (48/40), Headline (32/28), Title (24/22), Body (16/14), Label (12/11), Caption (11/10) | Fluent 2 type ramp, Material 3 type scale, Refactoring UI |
| **4b** | Hierarquia Visual | Pesos de fonte | **3 pesos**: Regular **400**, Medium **500**, Semibold **600** (bold 700 só em headlines) | Refactoring UI, Material 3, Fluent 2 |
| **4c** | Hierarquia Visual | Espaço vertical entre seções (section gap) | **16–24px** (spacingVerticalL/XL); entre cards **16px**; entre KPIs **24px** | Fluent 2 spacingVerticalL/XL, Carbon layout modules |
| **4d** | Hierarquia Visual | O que domina a tela (visual weight) | **KPI row + primary action** no topo; navegação lateral **subordinada**; conteúdo principal **≥60% largura** | NN/g Dashboard, Baymard Cards Dashboard |
| **5** | **Cores e Contraste** | WCAG AA texto | **4.5:1** (normal), **3:1** (large text ≥18px/14px bold) | WCAG 2.2 SC 1.4.3 |
| **5b** | Cores e Contraste | WCAG não-texto (bordas, ícones, estados) | **3:1** mínimo (SC 1.4.11) — Carbon `$border-strong` = 3.32:1 on white | WCAG 2.2 SC 1.4.11, Carbon Color Guidelines |
| **5c** | Cores e Contraste | Dark mode — tokens contextuais / layering | **4 camadas**: base, layer1, layer2, layer3; cada nível **alterna tom** (light: white → gray10 → white; dark: cada nível um passo mais claro) | Carbon Layering Tokens, Atlassian Elevation |
| **5d** | Cores e Contraste | Cor de marca em admin | **Apenas**: ação primária (button), link, estado *selected/active*, focus ring; **nunca** em backgrounds de cards, tabelas, sidebars | Refactoring UI, Material 3, Fluent 2 |
| **5e** | Cores e Contraste | Estados (hover/focus/active/selected/disabled) | **Hover**: +1 tonal step / shadow4; **Focus**: outline 2px + 3:1 (2.4.13); **Active/Selected**: brand color + indicator 3:1; **Disabled**: 38% opacity / 3:1 vs adjacent | Fluent 2 states, Material 3 states, Carbon interaction states |
| **6** | **Navegação / Sidebar** | Itens por grupo / total | **≤7 itens por grupo** (Miller 7±2); **total ≤15–20** itens visíveis (com accordion) | NN/g Navigation, Atlassian Side Nav, Baymard |
| **6b** | Navegação / Sidebar | Chunking e profundidade | **Agrupar em seções** com divider; **profundidade máx. 2 níveis** (accordion); evitar 3º nível | Atlassian Navigation System, GOV.UK Patterns |
| **6c** | Navegação / Sidebar | Accordion — aberto/fechado | **Default: primeiro grupo aberto**; permitir múltiplos abertos; `aria-expanded` em header | W3C ARIA APG Accordion Pattern |
| **6d** | Navegação / Sidebar | Rail colapsado (icon-only) | **56–72px** largura; tooltip no hover/focus; persistir estado do usuário | Atlassian Layout, Fluent 2 Navigation |
| **6e** | Navegação / Sidebar | Item ativo — indicação | **Lateral indicator 3–4px** (brand color, 3:1 vs bg) + **label weight 500/600** + background sutil (layer1) | Atlassian, Material 3, Carbon |
| **6f** | Navegação / Sidebar | Ícone + label / badges | **Sempre ícone + label** (não só ícone); badges/chips **máx. 2 dígitos** ou "9+"; cor semântica (vermelho=alerta) | NN/g, Baymard, Material 3 |
| **6g** | Navegação / Sidebar | Breadcrumbs | **Obrigatório** em profundidade ≥2; home → seção → página; `aria-label="Breadcrumb"` | GOV.UK Breadcrumbs, W3C ARIA APG Breadcrumb |
| **7** | **Tabelas e Listagens** | Densidade / row height | **Comfortable: 40–48px**; Compact: 32–36px; header **48px sticky** | GOV.UK Table, Carbon Data Table, Fluent 2 |
| **7b** | Tabelas e Listagens | Alinhamento | **Números/datas à direita** (`text-align: right` / `tabular-nums`); texto à esquerda; ações alinhadas à direita | GOV.UK Table "Numbers in a table", NN/g |
| **7c** | Tabelas e Listagens | Zebra vs linhas | **Preferir hover row highlight** (layer1 bg) + **linha sutil 1px** (border-subtle); zebra só se >20 linhas sem hover | NN/g, Baymard, Carbon |
| **7d** | Tabelas e Listagens | Header sticky + filtros | **Header sticky** (position:sticky top:0); filtros **acima da tabela** ou em toolbar lateral; *saved views* | Carbon Data Table, Atlassian Table |
| **7e** | Tabelas e Listagens | Seleção em lote + ações | **Checkbox coluna 1** (header = select all visíveis); toolbar flutuante aparece com **contagem + ações** | Carbon, Atlassian, Material 3 |
| **7f** | Tabelas e Listagens | Estados empty/loading/error | **Empty**: ilustração + texto + CTA; **Loading**: skeleton rows (3–5); **Error**: banner + retry; todos com `aria-live` | GOV.UK Empty State, Carbon, Atlassian |
| **8** | **Formulários** | Label acima vs lateral | **Label acima** (padrão, acessível); **lateral** apenas em *dense/compact* com largura ≥1200px | GOV.UK Form Patterns, NN/g Forms, Material 3 |
| **8b** | Formulários | Largura de campo | **50–75ch** (≈320–480px); max-width **480px**; nunca 100% em telas largas | Refactoring UI, GOV.UK, Baymard |
| **8c** | Formulários | Agrupamento / fieldset | **`<fieldset>` + `<legend>`** para grupos relacionados; spacing **16px** entre campos; **24px** entre grupos | WCAG 1.3.1, GOV.UK, Fluent 2 Field |
| **8d** | Formulários | Ajuda/erro inline | **Ajuda**: `aria-describedby` + ícone info; **Erro**: `aria-invalid="true"` + `aria-describedby` + texto vermelho + ícone; **sucesso**: verde sutil | WCAG, GOV.UK Error Message, Fluent 2 |
| **8e** | Formulários | Ações primária/secundária | **Primária à direita** (brand, filled); **Secundária à esquerda** (outline/subtle); **Cancel** à esquerda de tudo; em drawer: empilhadas vertical se <480px | Material 3, Fluent 2, Refactoring UI |
| **8f** | Formulários | Densidade em drawer | **Comfortable** (mesmo padding da página: 24px); não compactar só porque é drawer | Material 3 Density, NN/g |
| **9** | **Overlays** | Largura drawer / dialog | **Drawer side: 320–480px** (mobile: 100vw / bottom-sheet 50–90vh); **Dialog: max 560px**, centered; **Panel (Atlassian): 320–720px** resizable | Atlassian Panel, Material 3 Dialog, Fluent 2 Drawer |
| **9b** | Overlays | Foco / Esc / ARIA | **Focus trap** (Tab ciclo dentro); **Esc fecha**; `role="dialog"` + `aria-modal="true"` + `aria-labelledby`; **restore focus** ao fechar | W3C ARIA APG Dialog, WCAG 2.4.3 |
| **9c** | Overlays | Toasts — posição/duração/ARIA | **Top-right** (desktop), **bottom-center** (mobile); **4–6s** auto-dismiss; `aria-live="polite"`; **não empilhar >3**; action button opcional | Material 3 Snackbar, NN/g Toast, Atlassian Toast |
| **10** | **Dashboards / Cartões** | KPIs em grade | **Desktop: 4 col** (min 200px); **Tablet: 2 col**; **Mobile: 1 col**; `grid-template-columns: repeat(auto-fit, minmax(200px, 1fr))` | Baymard Cards Dashboard, ApexCharts, Refactoring UI |
| **10b** | Dashboards / Cartões | Cartões por linha / padding | **Padding: 16–24px**; **borda 1px** (border-subtle) **preferível a sombra** para separação; **gap 16px** | Carbon Cards, Baymard (consistência), Refactoring UI |
| **10c** | Dashboards / Cartões | Estrutura KPI card | **Label (12–14px) + Valor (24–32px semibold) + Delta (12px, semântico) + Sparklines opcional**; ícone opcional | Baymard, Astrato KPI, Refactoring UI |
| **11** | **Acessibilidade WCAG 2.2 AA** | Foco visível | **Outline 2px sólido + offset 2px** + **contraste 3:1** (2.4.13 AAA); **não obscurecido** (2.4.11 AA / 2.4.12 AAA) | WCAG 2.2 2.4.11, 2.4.12, 2.4.13 |
| **11b** | Acessibilidade WCAG 2.2 AA | Teclado / Target size | **Todos controles** acessíveis por Tab; **24×24px mínimo** (2.5.8 AA); **48×48px recomendado** (2.5.5 AAA) | WCAG 2.2 2.5.8, 2.5.5 |
| **11c** | Acessibilidade WCAG 2.2 AA | Contraste / Cores | **4.5:1 texto**, **3:1 não-texto**; **não usar cor como único meio** (1.4.1); dark mode testado | WCAG 2.2 1.4.3, 1.4.11, 1.4.1 |
| **11d** | Acessibilidade WCAG 2.2 AA | ARIA em tabs/accordion/menu | **Tabs**: `role="tablist"` + `tab` + `tabpanel` + `aria-selected`; **Accordion**: `heading` + `button[aria-expanded]` + `aria-controls`; **Menu**: `role="menu"` + `menuitem` | W3C ARIA APG Tabs, Accordion, Menu |
| **11e** | Acessibilidade WCAG 2.2 AA | Motion reduzida | **Respeitar `prefers-reduced-motion: reduce`**; animações ≤200ms; sem parallax/auto-play | WCAG 2.3.3, Material 3 Motion |
| **12** | **Responsividade** | Breakpoints práticos | **1280px** (desktop lg), **1024px** (tablet/desktop sm — sidebar collapse), **768px** (mobile) | Atlassian (1023px sidebar overlay), Material 3 Breakpoints, Fluent 2 |
| **12b** | Responsividade | Comportamento sidebar | **≥1024px**: fixa (260–280px); **≤1023px**: overlay + **rail colapsado 56–72px**; **≤768px**: bottom-sheet ou hamburger | Atlassian Layout, Material 3 Scaffold |
| **12c** | Responsividade | Tabelas em mobile | **Horizontal scroll** com `overflow-x:auto` + **colunas prioritárias fixas** (sticky left); card view alternativo | GOV.UK, Carbon Responsive Table |
| **13** | **Erros Comuns / Anti-padrões** | Densidade compact forçada | **Não forçar compact** sem opção; oferecer seletor; *comfortable* default | Material 3 Density, NN/g |
| **13b** | Erros Comuns | Cor de marca em superfícies | **Não usar brand color** em backgrounds de cards, tabelas, sidebar — só em ações/estados | Refactoring UI, Material 3 |
| **13c** | Erros Comuns | Navegação >2 níveis | **Máx. 2 níveis** (accordion); 3º nível → página dedicada | Atlassian, NN/g IA |
| **13d** | Erros Comuns | Tabelas sem header sticky | **Header sticky obrigatório** em tabelas >10 linhas | GOV.UK, Carbon |
| **13e** | Erros Comuns | Formulários sem label associado | **Todo input tem `<label for>`** ou `aria-label`/`aria-labelledby`; placeholder ≠ label | WCAG 1.3.1, GOV.UK |
| **13f** | Erros Comuns | Modais sem focus trap | **Focus trap + Esc + restore focus** obrigatórios | W3C ARIA APG Dialog |
| **13g** | Erros Comuns | Toasts que empilham/bloqueiam | **Máx. 3 simultâneos**; `aria-live="polite"`; não bloqueiam interação | Material 3, NN/g |
| **13h** | Erros Comuns | KPIs sem delta/contexto | **Todo KPI tem label + valor + variação (Δ) + período**; sparkline se tendência importa | Baymard, Refactoring UI |
| **13i** | Erros Comuns | Contraste só testado em light | **Testar dark mode** com tokens contextuais (Carbon layering); 3:1 em bordas/estados | Carbon, WCAG 1.4.11 |
| **13j** | Erros Comuns | Scroll horizontal na página inteira | **Nunca** `overflow-x` no body; apenas em tabelas/painéis específicos | NN/g, Refactoring UI |

---

## Checklist de Auditoria Objetivo (20 itens)

> **Como usar:** Marcar **✅ Conforme** / **❌ Não conforme** / **⚠️ Parcial** para cada item no Estúdio Administrativo.

| # | Item de Verificação | Critério de Aceite (Resumido) | Tema |
|---|---------------------|-------------------------------|------|
| 1 | **Escala de espaçamento 4px** | Todos paddings/margins/gaps são múltiplos de 4px (4, 8, 12, 16, 20, 24, 32, 40) | 1 |
| 2 | **Densidade com opção** | Existe seletor *comfortable/compact*; *comfortable* é default; não muda auto por breakpoint | 1 |
| 3 | **Altura de controles ≥40px** | Botões, inputs, selects têm **min-height 40px** (md); 32px só sm; 48px lg | 2 |
| 4 | **Target size WCAG 2.5.8** | Todos alvos clicáveis ≥**24×24px**; se menores, espaçamento com círculos 24px não se tocam | 2 |
| 5 | **Row height tabela** | *Comfortable* 40–48px; header 48px sticky; compact opcional 32–36px | 2, 7 |
| 6 | **Max-width conteúdo 1280–1440px** | Container principal limitado a **≤1440px**; gutters 24px página, 16px seção, 8px controle | 3 |
| 7 | **Hierarquia tipográfica 4–6 níveis** | Display/Headline/Title/Body/Label/Caption com escala 1.25 ou 1.618; 3 pesos (400/500/600) | 4 |
| 8 | **Contraste AA + não-texto 3:1** | Texto 4.5:1; bordas/ícones/estados **3:1**; testado nos **3 temas** (claro/sépia/escuro) | 5 |
| 9 | **Tokens contextuais dark mode** | Cores usam alias/tokens semânticos (não hex literais); layering em 4 níveis (base, L1, L2, L3) | 5 |
| 10 | **Cor de marca só em ações/estados** | Brand color aparece **apenas** em primary button, link, focus ring, selected/active — nunca em superfícies | 5 |
| 11 | **Sidebar ≤7 itens/grupo, máx 2 níveis** | Grupos com divider; accordion para sub-itens; profundidade **máx. 2**; rail colapsado 56–72px | 6 |
| 12 | **Item ativo com indicador 3:1** | Lateral indicator 3–4px (brand, 3:1 vs bg) + label weight 500/600 + bg sutil | 6 |
| 13 | **Breadcrumbs em profundidade ≥2** | Presentes, `aria-label="Breadcrumb"`, home → seção → página | 6 |
| 14 | **Tabelas: header sticky + números à direita** | `<th scope="col">` sticky top:0; `text-align: right` + `tabular-nums` em numéricos | 7 |
| 15 | **Seleção em lote + toolbar** | Checkbox coluna 1 (header = select all visíveis); toolbar flutuante com contagem + ações | 7 |
| 16 | **Estados empty/loading/error** | Empty: ilustração + CTA; Loading: skeleton 3–5 linhas; Error: banner + retry; todos `aria-live` | 7 |
| 17 | **Formulários: label acima + 50–75ch** | `<label for>` acima do campo; max-width 480px (50–75ch); fieldset+legend para grupos | 8 |
| 18 | **Erro inline com ARIA** | `aria-invalid="true"` + `aria-describedby` pointing to error text + ícone + cor semântica | 8 |
| 19 | **Overlays: focus trap + Esc + restore** | Dialog/Drawer: `role="dialog" aria-modal="true"`, Tab cycle interno, Esc fecha, foco volta ao trigger | 9 |
| 20 | **Toasts: top-right, 4–6s, polite, ≤3** | `aria-live="polite"`, auto-dismiss 4–6s, action button opcional, máx 3 simultâneos, não bloqueiam | 9 |
| 21 | **KPIs: grade 4/2/1 + label+valor+Δ** | Desktop 4 col (min 200px), tablet 2, mobile 1; card: label + valor semibold + delta semântico + sparkline opcional | 10 |
| 22 | **Cartões: borda 1px + padding 16–24px** | Borda `border-subtle` 1px (preferível a sombra); padding 16–24px; gap 16px | 10 |
| 23 | **Foco visível 2px + 3:1 + não obscurecido** | Outline 2px offset 2px, contraste 3:1 (2.4.13), não coberto por sticky/header/modal (2.4.11/2.4.12) | 11 |
| 24 | **ARIA em tabs/accordion/menu** | Tabs: `tablist/tab/tabpanel` + `aria-selected`; Accordion: `heading>button[aria-expanded]` + `aria-controls`; Menu: `menu/menuitem` | 11 |
| 25 | **prefers-reduced-motion respeitado** | Animações ≤200ms ou desligadas; sem auto-play/parallax quando `prefers-reduced-motion: reduce` | 11 |
| 26 | **Breakpoints 1280/1024/768 + sidebar behavior** | ≥1024px sidebar fixa 260–280px; ≤1023px overlay + rail 56–72px; ≤768px bottom-sheet/hamburger | 12 |
| 27 | **Tabelas mobile: horizontal scroll + sticky cols** | `overflow-x:auto` na tabela; colunas prioritárias `position:sticky left`; card view alternativo opcional | 12 |
| 28 | **Sem anti-padrões críticos** | Nenhum dos 10 anti-padrões (linhas 13a–13j) presente | 13 |

---

## Links das Fontes Primárias (para referência rápida)

| Fonte | URL | O que Cobre |
|-------|-----|-------------|
| **Material 3 — Grids & Spacing / Density** | https://m3.material.io/foundations/layout/grids-spacing/density | Espaçamento base 4px, densidade comfortable/compact, target size ≥48×48px |
| **Material 3 — Targets** | https://m3.material.io/foundations/layout/grids-spacing/density#targets | 48×48px recomendado, component scaling |
| **IBM Carbon — 2x Grid Guidelines** | https://www.carbondesignsystem.com/building-blocks/foundations/2x-grid/guidelines | Grid 16/24-col, 4-col layout backbone, micro layouts |
| **IBM Carbon — Color / Layering Tokens** | https://www.carbondesignsystem.com/building-blocks/foundations/color/guidelines | 4 camadas de layering, contextual tokens, dark mode, border-strong 3:1 |
| **Microsoft Fluent 2 — Design Tokens / Layout** | https://fluent2.microsoft.design/design-tokens | Spacing tokens (2–32), control heights 24/32/40, radius, shadows, type ramp |
| **Fluent 2 — Enterprise Workbench Analysis** | https://www.interfacelab.design/design-md/fluent2-enterprise-workbench/preview.html | Dense/compact defaults, semantic alias tokens, graduated depth |
| **Atlassian — Navigation System Layout** | https://atlassian.design/components/navigation-system/layout/usage | Sidebar fixa/overlay (≤1023px), rail colapsado, panel/chat panel, landmarks |
| **GOV.UK Design System — Table** | https://design-system.service.gov.uk/components/table/ | Números à direita, caption, header scope, numeric header class |
| **GOV.UK — Form Patterns / Error Message** | https://design-system.service.gov.uk/patterns/ | Label acima, fieldset/legend, error inline com aria-describedby |
| **W3C WCAG 2.2 — Target Size Minimum (2.5.8)** | https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum | Mín. 24×24px ou espaçamento equivalente; AA |
| **W3C WCAG 2.2 — What's New (2.4.11, 2.4.12, 2.4.13)** | https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/ | Focus not obscured (min/enhanced), focus appearance (AAA) |
| **W3C ARIA APG — Accordion Pattern** | https://www.w3.org/WAI/ARIA/apg/patterns/accordion/ | `heading>button[aria-expanded]`, `aria-controls`, keyboard (Enter/Space) |
| **W3C ARIA APG — Tabs Pattern** | https://www.w3.org/WAI/ARIA/apg/patterns/tabs/ | `tablist/tab/tabpanel`, `aria-selected`, keyboard (arrows, Home/End) |
| **W3C ARIA APG — Dialog Pattern** | https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/ | `role="dialog" aria-modal="true"`, focus trap, Esc, restore focus |
| **Baymard — Dashboard Cards Consistency** | https://baymard.com/research-articles/cards-dashboard-layout | Cards consistentes, headers claros, evitar visuals proeminentes |
| **Solarise — Dashboard UI Language Research** | https://solarise.dev/admin-system/design-language/research.md | 4 surface roles, layering alternado, 3:1 interactive boundaries, contextual tokens |
| **Refactoring UI — Principles** | https://www.refactoringui.com/ | Modular scale 1.25/1.618, 4–6 type sizes, 3 weights, brand color só em ações |
| **NN/g — Dashboard / Navigation / Forms** | https://www.nngroup.com/ | Density, chunking 7±2, label acima, target sizes, toast patterns |

---

## Como Aplicar na Auditoria do Estúdio

1. **Abra o checklist** (tabela acima) no Notion/Planilha.
2. **Teste os 3 temas** (claro/sépia/escuro) — contraste e tokens contextuais mudam por tema.
3. **Use ferramentas:** axe-core / WAVE / Lighthouse (acessibilidade), Figma DevMode (tokens), browser dev tools (grid, sticky, focus).
4. **Registre achados** com: item #, tema(s) afetado(s), evidência (print/código), severidade (crítico/maior/menor), sugestão de correção com regra/número da tabela.
5. **Priorize:** itens 3, 4, 8, 9, 11, 12, 14, 17, 19, 23, 24, 25 são **bloqueadores de conformidade WCAG 2.2 AA**.

---

*Documento gravado em:* `C:/Users/pspon/Desktop/20-Areas/Dev-Workspace/juliapontes/docs/design/admin-uiux-benchmark.md`  
*Versão:* 1.0 | *Próxima revisão:* conforme evolução do Estúdio Administrativo