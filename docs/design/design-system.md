# Design System — Editora Italiana & Estúdio de Estudos (`Júlia Pontes`)

Este documento define o sistema visual, tipográfico e ergonômico para o arquivo **`docs/design/juliapontes.figcraft`** (Fase 1) e para os componentes em `src/components/` (Fase 2+), unindo a autoridade literária de uma editora italiana contemporânea (**Adelphi / Einaudi / Companhia das Letras**) à fluidez funcional de um ambiente de estudo profundo.

---

## 1. Manifesto Anti-AI-Slop (Regras de Bloqueio Visual)

Para evitar a aparência genérica de interfaces geradas por IA, ficam **explicitamente proibidos** no FigCraft e no código:

1. **Fontes genéricas saturadas:** proibido usar `Inter`, `Plus Jakarta Sans`, `Poppins`, `Montserrat`, `Roboto`, `Space Grotesk`, `Playfair Display`, `Cormorant Garamond` ou `Geist`.
2. **Estética "SaaS/AI genérico":** proibido gradientes roxo/azul/neon, *glassmorphism* gratuito (`backdrop-blur` decorativo), *blobs* flutuantes de fundo, bordas brilhantes, sombras difusas pesadas (`shadow-xl`/`shadow-2xl`) e excesso de badges coloridos competindo por atenção.
3. **Layouts clichês:**
   - Proibido *Hero* centralizado genérico com "pill brilhante + título de 2 linhas + 2 botões + mockup flutuante";
   - Proibido repetir grades simétricas de "3 cards iguais com ícone num círculo pastel + título + 2 linhas" em todas as seções;
   - Proibido *cardception* (cards dentro de cards dentro de containers com borda + sombra) — a hierarquia nasce de **tipografia, proporção, espaço negativo intencional e fios finos (`1px` *hairlines*)**;
   - Proibido balão flutuante de chat tampando textos ou botões na Área do Aluno.
4. **Ruído comercial:** zero contadores regressivos falsos, pop-ups agressivos ou animações gratuitas que quebrem o foco de leitura.
5. **UX Writing — Zero jargão técnico na interface:** **nunca** expor siglas ou termos de engenharia/infraestrutura em telas voltadas a visitantes, alunos ou à Júlia (proibido exibir `HttpOnly`, `RAG`, `pgvector`, `SQL`, `ACL`, `SAQ-A`, `PCI-DSS`, `Argon2id`, `TOTP`, `RBAC`, `OAuth`, `R2`, `Entitlement`, `DataTable`, `CLS`, `aria-describedby`, `audit_logs`, etc. na UI). Esses termos pertencem exclusivamente à documentação técnica em `docs/` — na interface, usar linguagem editorial humana, clara e acolhedora (`PT-BR` e `IT`).

---

## 1.5 Direção de Fotografia, Capas e Recursos Visuais (Estímulo sem Poluição)

Um ambiente focado em leitura e estudo **não deve ser árido ou monótono**. Imagens e ícones cumprem papel cognitivo e emocional claro — gerar acolhimento humano, situar culturalmente o aluno (Itália e Brasil) e criar ritmo visual entre blocos de texto:

1. **Fotografia Editorial Autoral (Substituindo "stock genérico"):**
   - **Retrato real da Júlia** na abertura da Home e na página Sobre (luz natural, livros, caderno — vínculo humano imediato);
   - **Fotografia cultural & mesa de estudos** nas capas de artigos do Blog, cards de cursos/materiais e capas personalizadas dos vídeos (luz natural quente, textura de papel/madeira/arquitetura italiana, paleta harmônica com os temas `Claro`, `Sépia` e `Escuro`);
   - **Proporções padronizadas:** `4:5` (retrato editorial), `16:9` (capas de blog, cursos e `VideoPlayerFacade`), `4:3` (destaques secundários), sempre servidas via `next/image` (WebP/AVIF, `sizes` explícitos e `priority` apenas no LCP) e hospedadas no nosso storage (nunca vazando IP do visitante para domínios externos antes do consentimento).
2. **Iconografia Vetorial Limpa (`1.5px` stroke):**
   - Ícones geométricos leves e monocromáticos (`16px` / `20px`, traço `1.5px` estilo Lucide) para dar escaneabilidade imediata em trilhas de aula (vídeo, PDF, áudio, quiz, redação), agenda (calendário, fuso, Zoom/Meet), controles de leitura e barra do Tutor de Idiomas — **nunca** emojis nem ícones 3D genéricos em círculos pastel.
3. **Apoios Visuais Pedagógicos nos Conteúdos:**
   - Tabelas comparativas limpas `PT / IT`, mapas/esquemas gramaticais curtos, cartões de vocabulário e faixas de áudio de pronúncia integrados ao fluxo de leitura para quebrar paredes de texto.

---

## 2. Ergonomia de Leitura e Sessões Longas de Estudo (Princípios de UX)

A plataforma é usada tanto para **leitura imersiva** (blog, literatura, notas culturais) quanto para **sessões de 45–90 minutos de estudo ativo** (vídeo, gramática, exercícios, redação e Tutor IA):

1. **Baixo ofuscamento ocular:** nunca usar branco puro `#FFFFFF` em blocos extensos de leitura nem preto absoluto `#000000` no modo escuro (que causa halo/fadiga em telas OLED).
2. **Controles de conforto de leitura no Blog e no EAD:**
   - Alternância de tema com nomes diretos e imediatos: **`Claro`** *(padrão)*, **`Sépia`** *(leitura prolongada)* e **`Escuro`** *(noturno)* — na versão italiana da interface: **`Chiaro`**, **`Seppia`** e **`Scuro`**;
   - Ajuste instantâneo de escala de texto (`A-` / `A` / `A+`) persistido na preferência local;
   - **Modo Foco (`F`)**: recolhe sidebars e chrome secundário com 1 clique ou tecla para leitura/aula sem distrações.
3. **Medida tipográfica ideal:** artigos e textos didáticos sempre limitados a **62–68 caracteres por linha (`660px–700px`)**, com entrelinha generosa (`1.72`) e **notas marginais (*sidenotes*)** em telas largas para vocabulário italiano, conjugações ou contexto histórico — o aluno consulta a nota sem perder o ponto do parágrafo.
4. **Fluxo contínuo sem trocas de página desnecessárias:**
   - **Sala de Aula EAD:** layout de painel fluido (*split workspace*) — trilha retrátil à esquerda, vídeo + abas integradas (*Notas*, *Anexos*, *Quiz*, *Tarefa*, *Dúvidas*) no centro, e **Tutor IA acoplável em painel lateral direito** (permite ler a aula e perguntar ao tutor lado a lado, com citações clicáveis); atalhos de teclado (`J`/`K` navegar aulas, `F` foco);
   - **Agenda 1-a-1:** fluxo unificado em **1 única tela** (calendário + lista de horários no fuso local com selo claro de fuso e ícone Zoom/Meet + confirmação imediata usando crédito ou ida ao checkout);
   - **Estúdio de Correção (Admin da Júlia):** tela dividida com a redação/áudio do aluno à esquerda e o editor de feedback textual/áudio à direita, sem abrir novas abas.
5. **Microinterações úteis e rápidas:** transições curtas (`120ms–180ms`, `ease-out`), respeito estrito a `prefers-reduced-motion`, salvamento automático de rascunho no editor e respostas otimistas onde seguro.

---

## 3. Tipografia Autoral (2 Famílias · 5 Tamanhos Estritos · Diacríticos `PT-BR` / `IT`)

Apenas **2 famílias principais** (subconjuntos `latin` via `next/font/google`, zero CLS, menor peso de rede e 100% em conformidade com o limite de 2 famílias no auditor FigCraft):

- **Editorial & Leitura (`font-serif`):** **`Source Serif 4`** (Adobe — padrão ouro para leitura literária/acadêmica prolongada em tela, com itálico genuíno onde expressões em italiano no meio do português brilham naturalmente e diacríticos perfeitos).
- **Interface, Controles, Tabelas & Códigos (`font-sans`):** **`IBM Plex Sans`** (Bold Monday / IBM — humanista-precisa, legibilidade exemplar em tamanhos pequenos, acentuação latina impecável `à è é ì ò ù ç ã õ` e **`tabular-nums` (`tnum`)** nativo para preços BRL, duração de aulas, grade de horários 1-a-1 e códigos de certificado `JP-2026-XXXX`).

| Token | Token CSS (`docs/design/tokens.css`) | Família | Tamanho | Altura de Linha | Peso | Uso |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| `Display/Editorial` | `--text-display` · `text-display` | Source Serif 4 | `40px` | `46px` (`1.15`) | `500` | Abertura assimétrica da Home e títulos principais (`h1` das páginas) |
| `Heading/Section` | `--text-section` · `text-section` | Source Serif 4 | `28px` | `34px` (`1.21`) | `500` | Seções institucionais, subtítulos de artigo e cabeçalhos (`h2`) |
| `Reading/Body` | `--text-reading` · `text-reading` | Source Serif 4 | `18px` | `30px` (`1.67`) | `400` | Corpo de leitura longa (Blog, ensaios, notas de aula — 62–68 chars) |
| `Heading/Block` | `--text-block` · `text-block` | IBM Plex Sans | `18px` | `24px` (`1.33`) | `600` | Títulos de blocos funcionais, painéis e formulários |
| `UI/Body` | `--text-body` · `text-body` | IBM Plex Sans | `14px` | `22px` (`1.57`) | `400/500` | Interface EAD, Admin, chat Tutor IA, formulários (`tabular-nums`) |
| `UI/Meta & Eyebrow` | `--text-meta` · `text-meta` | IBM Plex Sans | `12px` | `16px` (`1.33`) | `500/600` | Rubricas (`uppercase`, `tracking: 1.2px`), metadados, citações RAG, tags, chips e badges |

> **Escala fechada (6 tokens, nenhum tamanho fora da escala):** os utilitários `text-display/section/reading/block/body/meta` são a única tipografia em `src/` — os nomes genéricos do Tailwind (`text-xs`, `text-sm`, `text-base`, `text-2xl`, `text-4xl`…) e valores arbitrários (`text-[11px]`, `text-[10px]`, `text-[1.75rem]`…) são proibidos e há guarda em `tests/unit/design-tokens-guard.test.ts`. O `h1` das páginas públicas usa `text-display` (40px); o título da topbar do Estúdio Admin usa `text-block`/`text-section`. Exceção: o controle de conforto de leitura (`A- / A / A+`, §2) multiplica a escala via `--jp-reading-size`. A família tipográfica usa `font-serif` / `font-sans`.
>
> **Hierarquia de títulos de seção (`UX-15` — título ≠ rótulo):** **nenhum `h1`–`h6` do Estúdio (`src/components/admin/**`) usa `text-meta`** (12px) — título de seção nunca é idêntico a rótulo, chip ou metadado. A escada é `h1` `text-section` (28px) → `h2` `text-block`/`text-reading` (18px) → `h3` de seção `text-body font-semibold` (14px/22px) → `text-meta` reservado a rubricas, rótulos, metadados e captions (`<p>`, `<dt>`, `<span>`). A guarda `tests/unit/admin-heading-hierarchy-guard.test.ts` reprova arquivo e linha de heading do Estúdio em `text-meta` (inclusive em variante) ou sem token da escala (headings `visually-hidden` são isentas); a prova de runtime é o e2e `admin-commercial` (todo `h2`/`h3` de `/admin/relatorios` ≥ 14px) e a métrica `metaHeadings` da auditoria opt-in `UIUX_SHOTS=1`.
>
> **Arquivos sincronizados:** [`juliapontes.figcraft`](./juliapontes.figcraft) (fonte visual e componentes com variantes) e [`tokens.css`](./tokens.css) — **fonte única de tokens** (variáveis CSS/Tailwind v4 + escalas `--text-*`/`--radius-*` + identidade do Estúdio Admin), importado por `src/app/globals.css` (`@import "../../docs/design/tokens.css"`). Nenhum token é redeclarado em `globals.css`.

---

## 4. Paleta de Cores — Temas `Claro`, `Sépia` e `Escuro` (Proporção 90 / 8 / 2 — WCAG AA/AAA)

Regra de contenção cromática: **90% superfícies neutras orgânicas de papel/carvão**, **8% tipografia e fios estruturais**, **2% acentos cirúrgicos com papel semântico claro**.

| Token Semântico | Tema `Claro` (Padrão) | Tema `Sépia` (Leitura) | Tema `Escuro` (Noturno) | Papel Semântico & Contraste |
| :--- | :---: | :---: | :---: | :--- |
| `bg.canvas` | `#F6F2EA` | `#EFE6D5` | `#161412` | Fundo principal sem ofuscamento |
| `bg.surface` | `#FCFBF7` | `#F6EFE0` | `#1E1B18` | Superfície elevada limpa (zero `#FFFFFF` duro) |
| `bg.subtle` | `#ECE5D8` | `#E4D8C1` | `#27231F` | Notas didáticas, cabeçalhos de tabela, hovers suaves |
| `border.hairline` | `#D9D0C1` | `#CFC0A6` | `#36302A` | Fios editoriais `1px` (substituem sombras pesadas) |
| `text.primary` | `#1C1917` | `#241D15` | `#EAE3D7` | Texto principal (≥ 12:1 AAA) |
| `text.secondary` | `#595147` | `#5E5142` | `#B5AA9C` | Metadados, legendas, notas marginais (≥ 6:1 AA+) |
| `brand.primary` (Terracota) | `#8E3524` | `#842F1F` | `#DF7A63` | CTA principal, foco ativo, marca autoral (≥ 6.5:1) |
| `brand.primaryHover` | `#72281A` | `#692316` | `#EB917C` | Hover de ação primária |
| `brand.secondary` (Verde Oliva) | `#2D4A3E` | `#274237` | `#78A893` | Progresso de estudo, aulas concluídas, trilha Italiano |
| `brand.accent` (Azul Tinta) | `#233D58` | `#1F364F` | `#7FA6CC` | Links acadêmicos, trilha Português, citações do Tutor |
| `status.success` | `#25593A` (bg `#E8F2EC`) | idem | `#7AC596` (bg `#1A2D21`) | Confirmação, quiz correto, acesso liberado |
| `status.warning` | `#865310` (bg `#FBF1DF`) | idem | `#E3B261` (bg `#302311`) | Renovação, janela 24h de reagendamento |
| `status.danger` | `#9A2626` (bg `#FAE9E9`) | idem | `#EB8080` (bg `#351919`) | Erro de validação, cancelamento |

### 4.1 Identidade do Estúdio Admin — "Caderno Modular" (Opção 4, Fase 9)

O Estúdio Administrativo (`/admin/**`, escopado em `.jp-admin-studio`) tem identidade própria de **caderno modular**: fundo cinza-papel, cartões claros, azul-tinta italiano e acentos terracota/verde-oliva. A paleta vive em `docs/design/tokens.css` (blocos `.jp-admin-studio`), que publica também os aliases `--color-*` → `--admin-*` para os componentes compartilhados herdarem o tema **sem alterar** o site público nem a Área do Aluno.

| Token do Estúdio | Tema `Claro` | Tema `Sépia` | Tema `Escuro` | Papel semântico |
| :--- | :---: | :---: | :---: | :--- |
| `--admin-bg` | `#F1F0EC` | `#ECE4D5` | `#13161A` | Fundo do Estúdio (canvas) |
| `--admin-surface` | `#FFFFFF` | `#FAF6EC` | `#1B1F25` | Cartões, painéis e superfícies elevadas |
| `--admin-surface-muted` | `#F7F6F2` | `#F2E9D8` | `#232830` | Faixas internas, cabeçalhos de tabela, hovers |
| `--admin-border` | `#E5E3DC` | `#D9CCB6` | `#2E343F` | Fios e bordas estruturais (separadores e cartões — decorativo) |
| `--admin-border-strong` | `#87857D` | `#897B64` | `#6B7890` | Limites de componente interativo (inputs, selects, paginação, botões outline/fantasma) — ≥3:1 contra `--admin-surface`/`--admin-bg`/`--admin-surface-muted` nos 3 temas (WCAG 2.2 SC 1.4.11) |
| `--admin-text` | `#1A1D21` | `#241D15` | `#ECEFF4` | Texto principal |
| `--admin-text-muted` | `#545B64` | `#5E5142` | `#A8B0BC` | Metadados, legendas e rótulos |
| `--admin-accent` (Azul Tinta) | `#213A57` | `#213A57` | `#8BB4E3` | Ação primária, foco e links do Estúdio |
| `--admin-accent-hover` | `#182B42` | `#172A40` | `#A5C6EC` | Hover de ação primária |
| `--admin-on-accent` | `#FFFFFF` | `#FAF6EC` | `#11161D` | Texto/ícone sobre acento (≥ 4.5:1 em todos os temas) |
| `--admin-accent-soft` | `#EBF0F6` | `#E4E9EE` | `#1F2B3A` | Fundo suave de destaque/informação |
| `--admin-alert` (Terracota) | `#A63D26` | `#9A3822` | `#EC927A` | Erro, exclusão, alerta |
| `--admin-alert-soft` | `#FBF0ED` | `#F7E6E0` | `#311F1B` | Fundo suave de erro/alerta |
| `--admin-positive` (Verde Oliva) | `#265D43` | `#24573F` | `#6DC496` | Sucesso, publicado, ativo |
| `--admin-positive-soft` | `#EAF4EF` | `#E4EFE9` | `#182D23` | Fundo suave de sucesso |

- **Exceções deliberadas do Estúdio (documentadas):**
  1. `--admin-surface: #FFFFFF` no tema `Claro` é permitido — os cartões claros do "Caderno Modular" ficam sobre `--admin-bg` (`#F1F0EC`), nunca em blocos extensos de leitura (a regra de "zero `#FFFFFF`" do §2 vale para o texto do site/EAD);
  2. o Estúdio **não** redefine `status.warning` — avisos usam os tokens globais `--color-warning-text`/`--color-warning-bg` (definidos apenas no `@theme`, fora dos aliases do Estúdio);
  3. sombras e overlays do Estúdio usam `--admin-shadow`, `--admin-shadow-elevated` e `--admin-overlay` (§5); o tema do sistema (`prefers-color-scheme: dark` sem `data-theme`) tem bloco próprio `:root:not([data-theme]) .jp-admin-studio`.

---

## 5. Grid Editorial, Ritmo e Proporções

- **Unidade base:** `8px` (`4px` interno apenas em micro-elementos).
- **Grades intencionais por contexto:**
  - **Público / Editorial:** contêiner `1240px` em 12 colunas com **composições assimétricas** (ex.: coluna de índice/rubrica `3 col` + conteúdo principal `9 col`, ou texto principal `7 col` + notas marginais `4 col`), separados por fios finos `1px` horizontais e verticais discretos;
  - **Artigo de Blog:** coluna central de leitura `680px` + margem lateral direita `240px` para notas gramaticais/índice (em mobile, notas recolhíveis inline);
  - **Workspace EAD & Admin:** largura fluida até `1480px`, margens enxutas (`16px–24px`), painéis redimensionáveis/recolhíveis para maximizar área de vídeo/leitura/edição. No Estúdio, a coluna de conteúdo (`<header>` + `<main>`) é limitada a `max-w-[1480px]` e centralizada ao lado do rail; campos `.jp-input` de formulários inline (`.jp-inline-form`) têm largura máxima de leitura de `480px` (50–75ch; §8b do benchmark), nunca 100% em telas largas.
- **Raios (`border-radius`) contidos e tokenizados —** nenhum valor literal fora dos tokens em `src/` (guarda em `tests/unit/design-tokens-guard.test.ts`):

| Token (`docs/design/tokens.css`) | Utilitário | Valor | Uso |
| :--- | :--- | :---: | :--- |
| `--radius-sm` | `rounded-sm` | `4px` | Inputs, botões, chips e linhas de tabela do site público e da Área do Aluno |
| `--radius-md` | `rounded-md` | `8px` | Containers, modais, player e controles secundários (público/EAD) |
| `--radius-control` | `rounded-control` | `10px` | Inputs, botões e controles do Estúdio Admin ("Caderno Modular") |
| `--radius-card` | `rounded-card` | `12px` | Cards, tabelas, toasts, tooltips e drawers do Estúdio Admin |
| `--radius-bento` | `rounded-bento` | `16px` | Cards-bento do dashboard e do hub do Estúdio Admin (`.jp-bento-card`) |
| `--radius-pill` | `rounded-pill` | `999px` | Tags de idioma `PT | IT`, níveis `A1–C1`, badges e avatares |

> **Raios do Estúdio (`UX-16` — escala fechada em `src/components/admin/**`):** nenhum componente do Estúdio usa a escala do site público (`rounded-sm` 4px / `rounded-md` 8px). Em `src/components/admin/**` só valem `rounded-control` (10px — botões, inputs, selects, links e itens clicáveis), `rounded-card` (12px — cards, listas, previews de mídia, thumbnails, skeletons, células de agenda e barras de gráfico), `rounded-bento` (16px — `.jp-bento-card`), `rounded-pill` (999px — chips/badges) e `rounded-none` (reset 0px dos `jp-table-wrap` dentro de card). Zero cor literal `bg-white*`: badge sobre acento usa `bg-[var(--admin-on-accent)]/20` e o polegar do `ModuleSwitch` usa `--admin-on-accent` (ligado) / `--admin-text-muted` (desligado). A guarda `tests/unit/admin-radius-guard.test.ts` reprova `rounded-sm`/`rounded-md`/outros (inclusive variantes `focus-visible:`, `file:`, `sm:`) e qualquer `bg-white*`; a prova de runtime é o e2e `admin-commercial` (raio computado de `<main>` em `/admin/relatorios` ∈ {0, 10, 12, 16, 999}px) e o SSR dos primitivos na guarda.

- **Alvo de toque ≥ 24×24 (`UX-11` — WCAG 2.2 SC 2.5.8):** todo controle clicável do Estúdio tem alvo mínimo de **24×24px** — `h-6 w-6` (24px) nos `<input type="checkbox">` e `<input type="radio">` nativos (mantém o visual nativo com `accent-[var(--admin-accent)]`), `inline-flex min-h-6 min-w-6 items-center` nos títulos clicáveis (`AdminTitleEditButton`) e `min-h-6` em links/pills compactos. A guarda `tests/unit/admin-target-size-guard.test.ts` reprova checkbox/radio do Estúdio sem `h-6 w-6`/`min-h-6 min-w-6` e `AdminTitleEditButton` sem `min-h-6`/`min-w-6`; a evidência de runtime é a auditoria opt-in `UIUX_SHOTS=1` (`metrics.json` com `smallTargets` vazio nas 34 rotas).

- **KPI com Δ e período (`UX-19` — benchmark §13h):** todo KPI do Estúdio traz **rótulo + valor + Δ% + período explícito** — o "Resumo do Mês" do Painel do Dia (`/admin`) mostra o valor em BRL, o badge de Δ% com seta (`▲`/`▼`/`•`) + percentual assinado + tom semântico (`reportDeltaToneClass`/`reportDeltaToneArrow`, nunca só cor), o valor do período comparado (`Período anterior: R$ …`) e as datas do período (`Período: dd/mm/aaaa – dd/mm/aaaa`, `formatReportDateRange`). Todos os números vêm do snapshot do servidor (`buildDashboardMonthlyRevenue` com `resolveReportPeriods({ preset: "current_month" })` + `computeDeltaPct`/`formatReportDeltaView`, o mesmo Δ dos Relatórios comerciais), sem relógio no cliente. A guarda `tests/unit/admin-dashboard-kpi-delta.test.ts` cobre o builder puro (clamp, virada de ano, Δ positivo/negativo/zero/null), o SSR do card (rótulos reais de `messages/pt.json`) e a paridade i18n; a prova de runtime é o e2e `admin-studio` (card + `GET /api/admin/dashboard`).

- **Altura de controles (`--spacing-control-*`, UX-04):** o Estúdio Administrativo tem **3 alturas** de controle — nenhuma altura literal `h-[NNpx]`/`min-h-[NNpx]` em `src/components/admin/**` (guarda `tests/unit/admin-uiux-guard.test.ts`; alvo WCAG 2.5.8 ≥ 24px):

| Token (`docs/design/tokens.css`) | Utilitário | Valor | Uso |
| :--- | :--- | :---: | :--- |
| `--spacing-control-sm` | `min-h-control-sm` / `h-control-sm` | `32px` | Controles compactos: pills, toggles, ações de linha, paginação, breadcrumbs e inputs pequenos |
| `--spacing-control-md` | `min-h-control-md` / `h-control-md` | `40px` | Padrão do Estúdio: botões, inputs, selects (`.jp-toolbar-select`), segmented control e toolbar |
| `--spacing-control-lg` | `min-h-control-lg` / `h-control-lg` | `44px` | Toque e navegação: itens do rail, submit de formulário, switch e botões de ícone (fechar) |

- **Densidade de tabela (`--spacing-row-*`, UX-05):** as tabelas do Estúdio (`.jp-table-wrap`) têm **uma única densidade** — linha *comfortable* de 44px e cabeçalho sticky de 48px (faixa da auditoria: 40–48px); a célula não usa `py-*`/`pt-*`/`pb-*` nem altura própria (guarda `tests/unit/admin-table-density-guard.test.ts`):

| Token (`docs/design/tokens.css`) | Utilitário | Valor | Uso |
| :--- | :--- | :---: | :--- |
| `--spacing-row-comfortable` | `h-row-comfortable` | `44px` | Altura de toda linha de dados (`tbody td`) das tabelas do Estúdio — cabe botão de 40px, selo e duas linhas de texto |
| `--spacing-row-header` | `h-row-header` | `48px` | Altura do cabeçalho sticky (`thead th`) das tabelas do Estúdio |

> A altura vem do CSS compartilhado `.jp-admin-studio .jp-table-wrap` (`height: var(--spacing-row-*)` e `padding-block: 0`), não de classe por célula; tabelas com campos editáveis na célula (Textos) partem de 44px e crescem com o campo. O select de papel de Usuários usa `h-control-md` (40px) + `py-0` para caber na linha.

- **Espaçamento (`UX-17` — allowlist + ratchet):** os utilitários de espaçamento do Estúdio (`p`/`px`/`py`/`pt`/`pb`/`pl`/`pr`, `m`/`mx`/`my`/`mt`/`mb`/`ml`/`mr`/`ms`/`me`, `gap`/`gap-x`/`gap-y`, `space-x`/`space-y`) só usam os passos da allowlist **`{0, 1, 2, 3, 4, 5, 6, 8, 10}`** — `0` e `4–40px` em múltiplos de 4 (`8px` é a base; `4px` fica para micro-elementos) — mais `auto` em margens; nenhum meio-passo (`0.5`/`1.5`/`2.5`/`3.5` = 2/6/10/14px), valor arbitrário (`p-[…]`) ou passo `7`/`9`/`12` (`28`/`36`/`48px`). O que ainda resta em meios-passos é dívida técnica **`DT-11`** sob ratchet: `tests/unit/admin-spacing-guard.test.ts` compara a contagem por classe com a baseline (hoje **174** em 23 classes — `py-1.5` 35 · `space-y-1.5` 24 · `mt-0.5` 19 · `gap-2.5` 17 · `py-2.5` 11 · `px-1.5` 10 · `space-y-0.5`/`px-3.5`/`p-3.5` 8 cada · …) e só aceita queda — remover uma ocorrência obriga a baixar a baseline; adicionar qualquer uma reprova. Meio-passo novo nunca entra na baseline: o mapeamento de migração arredonda **para cima** (`0.5→1` = 4px, `1.5→2` = 8px, `2.5→3` = 12px, `3.5→4` = 16px).

- **Elevação tokenizada:** padrão **flat com `1px solid border.hairline`**; sombras vivem em `tokens.css` e são reservadas a elementos flutuantes reais — `--shadow-dialog` (modais `<dialog>`), `--shadow-toast` (toasts), `--shadow-banner` (banner de cookies); overlays `--overlay-backdrop` (modais) e `--overlay-drawer` (drawer mobile). No Estúdio Admin: `--admin-shadow` (cards `.jp-bento-card`) e `--admin-shadow-elevated` (drawers, toasts, tooltips), com overlay `--admin-overlay`.

---

## 6. Inventário de Componentes Reutilizáveis (FigCraft → `src/components/`)

Todos os componentes abaixo serão construídos no FigCraft com **Variants** e **Properties** reais (e mapeados para o código via `component_mappings`):

1. **Primitivos & Privacidade (`ui/`):**
   - `Button` (`variant: primary | secondary | quiet | outline | danger`, `size: sm | md | lg`, `state: default | hover | focus | disabled | loading`)
   - `Input`, `Textarea`, `Select`, `Checkbox`, `Switch` (labels sempre visíveis, foco nítido `2px solid brand.primary`, erro inline via `aria-describedby`)
   - `Tag` (`discipline: italiano | portugues | cultura`, `level: A1..C1`, `access: livre | conta-gratuita | pago`)
   - `EditorialCallout` (nota gramatical com fio lateral `brand.accent`, nota cultural com `brand.secondary`, aviso de idioma original PT/IT)
   - `ReadingComfortBar` (controles `Claro | Sépia | Escuro`, `A- | A | A+` e toggle `Modo Foco`)
   - `Modal` / `Drawer` / `InlineConfirm` (confirmações inline sem `window.confirm`)
   - `DataTable` reutilizável (ordenação, filtros, busca, paginação, empty state — Admin e Histórico do Aluno)
   - `Tabs`, `Toast` (`success | info | warning | danger`, com suporte a ação `Desfazer`, empilhamento até 3 e `aria-live`), `Skeleton` (variantes geométricas sem CLS), `ProgressBar` (determinada para uploads/PDF e barra ultrafina `2px` de navegação), `Pagination`
   - `CookieConsentBanner` (1ª camada ANPD/GDPR: 3 ações com **paridade visual estrita** — Aceitar todos, Recusar não essenciais, Gerenciar preferências — sem *dark patterns* e com links diretos para Política de Cookies/Privacidade; **escopo:** só site público e Área do Aluno — no Estúdio Administrativo, ferramenta interna com apenas cookies essenciais de sessão, o banner não é renderizado em `/admin/**`; guarda `tests/unit/cookie-banner-admin-guard.test.ts` + e2e `admin-studio`)
   - `CookiePreferencesModal` (2ª camada granular com toggles desmarcados por padrão por finalidade e versão da política)
2. **Editorial & Público (`editorial/`):**
   - `Navbar` bilíngue limpa (marca tipográfica *Júlia Pontes*, navegação enxuta, `LocaleSwitcher PT | IT`, seletor de tema, Entrar / Área do Aluno)
   - `Footer` editorial em colunas por fios finos (bio USP/Circolo, navegação PT/IT, links legais LGPD/GDPR — Privacidade, Termos, Política de Cookies, botão fixo **"Preferências de Cookies"**, WhatsApp opcional)
   - `EditorialIndexRow` & `CatalogItemBlock` (apresentação editorial de cursos, materiais, turmas, assinatura e pacotes 1-a-1 — evitando grade monótona de cards idênticos)
   - `BlogArticleRow` & `MarginalNote` (lista editorial limpa + notas marginais de vocabulário/gramática no artigo)
   - `FreeResourceRow` (acesso direto com badge "Acesso Livre" ou "Conta Gratuita", filtro por idioma/nível/formato)
   - `AcademicCredentialsBand` (faixa tipográfica sóbria com linha do tempo real: USP 2007–2011 · USP 2010–2014 · Mestrado USP 2018–2020 · Circolo Italiano San Paolo)
3. **Estúdio de Estudos EAD & Agenda (`lms/`):**
   - `LessonRail` (trilha retrátil de módulos/aulas com busca rápida, progresso contínuo e indicador de quiz/tarefa)
   - `VideoPlayerFrame` (`16:9`, preparado para `VideoProviderPort` com **Facade / Click-to-Load** — capa leve local/R2 sem injetar `<iframe>` do YouTube antes do consentimento de *Mídia Externa* ou clique explícito)
   - `LessonWorkspaceTabs` (*Notas & Transcrição*, *Anexos R2*, *Quiz*, *Tarefa*, *Dúvidas*) com controle `Concluir e próxima aula`
   - `QuizCard` (múltipla escolha / lacunas com explicação pedagógica imediata por alternativa)
   - `AssignmentBox` (envio de texto/PDF/áudio + feedback textual e em áudio da Júlia)
   - `AiTutorSidePanel` (**painel lateral acoplável**, nunca balão flutuante — exibe cota diária restante, citações clicáveis da base da Júlia e aviso pedagógico)
   - `SingleScreenBooking` (calendário + horários no fuso local com `tabular-nums` + badge Zoom/Meet + saldo de créditos e ação imediata)
   - `CertificateSheet` (layout diplomático editorial com QR Code e código `IBM Plex Mono`)
4. **Estúdio Admin da Júlia (`admin/`) — identidade "Caderno Modular" (`.jp-admin-studio`, §4.1):**
   - `AdminStudioShell` / `AdminStudioFrame`: rail lateral flutuante colapsável (`240px ↔ 72px`), topbar com `ReadingThemeControl variant="studio"`, título `h1` em `text-section` e drawer `<dialog>` nativo no mobile;
   - `AdminRail` (navegação agrupada por permissão RBAC)
   - `MetricStrip` (faixa limpa de métricas operacionais/financeiras com `tabular-nums`, sem poluição de widgets; KPIs em `text-section`)
   - Primitivos do Estúdio (`admin/ui/`): `HelpTooltip`, `ModuleSwitch`, `SegmentedControl`, `SideDrawer`, `EmptyStateCard`, `AdminToast`, `ConfirmInlineAction`, `AdminBreadcrumb`, `AdminPagination`, `AdminSearchableEntityPicker`, `AdminInlineFormPanel` — todos em `.jp-bento-card`/`--radius-card`/`--radius-control` e sombras `--admin-shadow*`;
   - `TiptapStudioEditor` (editor calmo com indicador de *autosave*, blocos didáticos de tabela de conjugação/áudio/nota marginal, edição paralela `PT-BR | IT` e toggle "Usar esta aula no Tutor de Idiomas")
   - `MediaLibraryModal` (seletor unificado com 3 abas: *Meus Arquivos*, *Enviar Arquivo* e *Banco Gratuito — Unsplash · Pexels · Pixabay*, filtros de fotos/vídeos curtos/ilustrações, descrição acessível `PT/IT` e atribuição automática de crédito)
   - `SplitGradingView` (tela dividida: entrega do aluno à esquerda + correção/nota/áudio da Júlia à direita)

---

## 7. Feedback Visual: Carregamentos (`Skeleton`), Transições (`Motion`) e Notificações (`Toast`)

### 7.1 Estratégia de Carregamento (Zero CLS e Zero Spinner de Tela Inteira)
Cada tipo de espera usa o padrão mais informativo e menos intrusivo para o contexto:

| Cenário | Padrão Obrigatório | Detalhes de Implementação & Ergonomia |
| :--- | :--- | :--- |
| **Carregamento de página / listas / troca de filtro** | **Skeleton Loading geométrico** | Espelha exatamente a estrutura real (mesma altura de linha, proporção `16:9` do vídeo, colunas de tabela) para garantir `CLS <= 0.05`. *Shimmer* sutil e lento (`1.6s linear` entre `bg.subtle` e `bg.surface` — estático em `prefers-reduced-motion`). Variantes padronizadas no FigCraft: `SkeletonTextLine`, `SkeletonEditorialRow`, `SkeletonCatalogBlock`, `SkeletonLessonWorkspace`, `SkeletonBookingGrid` e `SkeletonTableRows`. |
| **Ação disparada em botão (submit/checkout/reserva)** | **`Button state=loading`** | Preserva a largura original do botão (sem salto lateral), exibe indicador discreto inline + verbo em andamento (*"Gerando Pix..."*, *"Reservando horário..."*) e bloqueia cliques duplicados. |
| **Navegação entre rotas / troca de aula** | **Barra superior ultrafina (`2px`, `brand.primary`)** | Só aparece após **150ms de atraso proposital** (*anti-flash*: navegações instantâneas não piscam indicadores). |
| **Upload de arquivos / tarefas / PDFs / indexação RAG** | **`ProgressBar` determinada + status** | Progresso `0–100%` em `IBM Plex Mono` (`tabular-nums`) com opção de cancelar upload; processos em background (embeddings `pgvector`) exibem etapas claras (`Na fila` → `Indexando` → `Pronto` / `Tentar novamente`). |
| **Respostas do Tutor IA (`AiTutorSidePanel`)** | **Streaming progressivo com estágio** | Etapas reais (*"Consultando base da Júlia..."* → texto chegando em streaming contínuo → cards de citação consolidados ao fim), sem bloquear leitura da aula. |
| **Salvamento automático no Editor (`TiptapStudioEditor`)** | **Indicador calmo na barra superior** | *"Alterações não salvas"* → *"Salvando..."* → *"Salvo às 14:32"* — nunca disparar `Toast` repetitivo a cada autosave. |

### 7.2 Sistema de Transições & Motion (Editorial e Funcional)
Toda transição comunica relação espacial ou suaviza troca de estado — sem animações decorativas que atrasem o estudo:

- **Tokens de duração e curva:**
  - `motion.instant` (`100ms`, `cubic-bezier(0.2, 0, 0, 1)`): hover, foco, troca de aba, checkbox/switch;
  - `motion.fast` (`160ms`, `cubic-bezier(0.2, 0, 0, 1)`): dropdowns, tooltips, notas marginais mobile, entrada/saída de `Toast`;
  - `motion.moderate` (`240ms`, `cubic-bezier(0.22, 1, 0.36, 1)`): recolher/expandir `LessonRail`, acoplar/desacoplar `AiTutorSidePanel`, abrir `Modal`/`Drawer`, alternar **Modo Foco**;
  - `motion.surface` (`200ms`, `ease-out`): transição suave de cor ao alternar tema de leitura (`Claro` ↔ `Sépia` ↔ `Escuro`).
- **Performance e A11y:** animar exclusivamente propriedades compostas (`transform`, `opacity`) para proteger `INP <= 150ms`; respeitar integralmente `prefers-reduced-motion: reduce` (substituindo deslocamentos e *shimmer* por troca imediata ou crossfade mínimo).

### 7.3 Arquitetura de Notificações (`Toast` vs. Inline vs. Banner)
Nem todo feedback deve virar `Toast`:
1. **Erros de validação em formulários:** sempre **inline** abaixo do campo com `aria-describedby` (nunca apenas em toast efêmero).
2. **Avisos persistentes de contexto** (ex.: assinatura em carência, prazo `< 24h` de reagendamento, falha de indexação RAG, aviso de idioma original PT/IT): **`EditorialCallout` inline** na área afetada.
3. **Confirmações de ação e feedback transitório** (ex.: *"Aula marcada como concluída"*, *"Cupom aplicado"*, *"Horário reservado — link Zoom enviado"*, *"Preferências de cookies salvas"*): **`Toast`**!

**Especificação do componente `Toast`:**
- **Estética editorial limpa:** superfície `bg.surface`, borda `1px solid border.hairline`, sombra sutil quente e **fio lateral esquerdo `3px`** na cor semântica (`status.success`, `status.warning`, `status.danger`, `brand.accent` para info) — jamais blocos inteiros em cor neon chapada;
- **Posicionamento & fila:** canto inferior direito no desktop (e área segura sem cobrir navegação no mobile), limite de **3 toasts simultâneos**;
- **Tempo e controle:** auto-dismiss de `4s` (sucesso/info) e `6s` (aviso), **pausando automaticamente em `hover` e `focus-within`**; erros críticos e toasts com botão **"Desfazer"** permanecem visíveis até ação ou fechamento explícito;
- **Acessibilidade:** `role="status"` + `aria-live="polite"` (sucesso/info) e `role="alert"` + `aria-live="assertive"` (erros críticos).

### 7.4 Estados de Rota (`loading`, `error`, `not-found`) e Falha de Dados ≠ Lista Vazia

| Estado | Arquivo / Componente | Regra |
| :--- | :--- | :--- |
| **Carregando rota** | `src/app/[locale]/loading.tsx` | Skeleton editorial (`jp-skeleton`, shimmer respeita `prefers-reduced-motion`) com `role="status"`, `aria-busy` e rótulo traduzido (`loading.label`). |
| **Erro inesperado** | `src/app/[locale]/error.tsx` | Client Component com `retry()` do Next.js 16 (`loading.tsx` não captura; o boundary fica dentro do layout de locale): copy PT-BR/IT (`errorPage.*`), `role="alert"`, botão **"Tentar novamente"** (`errors.retry`), atalho para a home e `digest` técnico quando presente. |
| **404 de página** | `src/app/[locale]/not-found.tsx` | 404 editorial PT-BR/IT (`notFound.*`) com cabeçalho/rodapé do site e atalhos (home, blog, cursos, contato). `notFound()` só para recurso inexistente — falha de serviço lança erro (cai em `error.tsx`). |
| **404 de rota inexistente** | `src/app/global-not-found.tsx` (`experimental.globalNotFound`) | Documento próprio com `globals.css`, locale lido do header `X-NEXT-INTL-LOCALE` (fallback `pt`) e os mesmos atalhos do 404 de página. |
| **Falha de dados em lista** | `ErrorRetryCallout` (`errors.loadFailed*`) | Sempre `EditorialCallout tone="danger"` + `role="alert"` + botão **"Tentar novamente"** (`router.refresh()` ou `onRetry`). Só renderiza o estado vazio ("Nenhum…") quando a chamada teve sucesso; `ok=false`/exceção nunca vira `[]`. |

---

## 8. Plano de Páginas do Arquivo `docs/design/juliapontes.figcraft` (Fase 1)

| Página no FigCraft | Escopo de Telas e Artefatos |
| :--- | :--- |
| **01 — Foundations & Tokens** | Variáveis `Claro` (padrão), `Sépia` (leitura) e `Escuro` (noturno), escala `Source Serif 4` + `IBM Plex Sans`, grid editorial 12 col / 8px, raios, tokens de Motion, manifesto anti-slop e `design.configure`. |
| **02 — Component Library** | Todos os componentes da Seção 6 com `variants` e `properties` reais — incluindo `Skeleton` (variantes geométricas), `ProgressBar`, `Toast` (`success/info/warning/danger` + `Desfazer`), `Button state=loading`, `ReadingComfortBar`, `CookieConsentBanner`, `CookiePreferencesModal`, `VideoPlayerFrame` Click-to-Load e `AiTutorSidePanel`. |
| **03 — Site Público (Desktop + Mobile)** | Home assimétrica editorial (com estado `CookieConsentBanner` e `CookiePreferencesModal`), Sobre (linha do tempo USP & Circolo), Catálogo dos 5 formatos (incluindo estado `Skeleton`), Blog + Artigo aberto (com notas marginais e barra de conforto de leitura), Área Gratuita (com vídeo Click-to-Load) e Aulas Particulares 1-a-1 (tela única). |
| **04 — Auth & Checkout** | Login/Cadastro (Google + E-mail + Turnstile), Verificação 2FA Admin, Checkout Asaas (Pix/Cartão/Assinatura + Cupom + estado `Button loading` e `Toast`). |
| **05 — Estúdio do Aluno (EAD)** | Dashboard do Aluno (retomar estudo, turmas ao vivo, créditos/próximas aulas 1-a-1), Sala de Aula Split-Pane (Vídeo + Abas + `AiTutorSidePanel` acoplado + estado streaming IA + `SkeletonLessonWorkspace` + Modo Foco) e Certificado verificável. |
| **06 — Estúdio Admin da Júlia** | Dashboard operacional/financeiro enxuto, Editor Tiptap `PT/IT` (com autosave, progresso do Tutor de Idiomas e acesso ao Banco de Imagens), **Biblioteca de Mídia & Banco Gratuito (Unsplash · Pexels · Pixabay)** e `SplitGradingView` (fila de correções). |

---

## 9. Padrões de Acessibilidade & Performance Budget (Mensuráveis)

- **Acessibilidade (WCAG 2.1 AA):** contraste mínimo verificado em todos os 3 temas (`Claro`, `Sépia`, `Escuro`), foco visível inequívoco, navegação 100% por teclado (inclusive atalhos do EAD, calendário 1-a-1, banner de cookies e painel IA), `lang="pt-BR"` / `lang="it"` dinâmico e checagem automatizada com `axe` nos fluxos críticos E2E.
- **ARIA em abas do Estúdio (`UX-21` — §11d do benchmark):** abas de detalhe do Ensino (`EntityDetailTabs`: Formação, Curso, Módulo, Aula) usam o padrão **radiogroup** do `SegmentedControl` (`role="radiogroup"` + `role="radio"` + `aria-checked`, setas/`Home`/`End`, `disabled` com `title`) e renderizam o painel da aba ativa em `<section aria-label>` (região nomeada pelo rótulo da aba ativa) — nunca um `role="tabpanel"` órfão. `role="tabpanel"` só vale dentro do padrão APG completo `tablist`/`tab`/`tabpanel` + `aria-selected` (ex.: `MediaLibraryModal`, com `aria-controls`/`aria-labelledby`). A guarda `tests/unit/a11y-residual-guard.test.ts` reprova `tabpanel` sem `role="tab"` controlador e `tab` sem `aria-selected`; a guarda `tests/unit/ux-21-entity-detail-tabs-aria.test.ts` prova o SSR do `EntityDetailTabs` (radiogroup + `<section aria-label>` + roving `tabIndex`), e o e2e `admin-ensino-tabs` prova teclado (`ArrowRight`/`End`/`Home`) e axe com as abas abertas.
- **Toasts com auto-dismiss pausável (`UX-23` — DS §7.3):** o toast do Estúdio (`AdminToast`) não agenda `setTimeout` no `pushToast`: cada card roda um countdown pausável de 5 s (`createPausableTimeout` em `src/components/admin/ui/toast-timer.ts`) que **pausa em `hover`/`focus-within`** (`mouseenter`/`focusin`) e **retoma de onde parou em `mouseleave`/`focusout`** (só quando o ponteiro não está sobre o card, `:hover`, nem o foco segue dentro dele). Com `prefers-reduced-motion: reduce` o toast **não se auto-dispensa** (fica até o fechamento explícito pelo botão ou `Esc`); `error` continua sem auto-dismiss. A guarda `tests/unit/ux-23-toast-pause.test.ts` prova o countdown com timers falsos e a fiação do componente, e o e2e `tests/e2e/admin-toast-pause.spec.ts` prova foco/hover > 6 s, a dispensa ao sair e o reduced motion.
- **Navegação do Estúdio (`UX-02`/`UX-14` — §6, spec `docs/specs/0017-estudio-v3-uiux-navegacao.md`):** a barra lateral tem 8 grupos de **até 7 itens** cada (Visão geral, Conteúdo, Avaliações, Ao Vivo, Site, Comercial, Marketing, Configurações — o antigo Ensino virou três grupos temáticos) e, no primeiro acesso, só o grupo da rota ativa nasce aberto; as escolhas do usuário ficam em `localStorage["jp_admin_nav_groups_v2"]` (`Record<groupId, boolean>`, com migração de leitura do formato v1). O rail colapsado tem **72px** (expandido 240px, inclusive em Modo Estúdio Expandido), cada grupo é `role="group"` com nome acessível igual ao heading e separador visível (sem accordion no modo ícone), e cada link expõe em hover e foco de teclado um tooltip `role="tooltip"` no padrão visual do `HelpTooltip` (`aria-describedby` enquanto visível, fecha em `mouseleave`/`blur`/`Esc`/rolagem do rail, no máximo 1 montado, sem `title` nativo) com a contagem de badge via `adminStudio.shell.navBadgeCount` no nome acessível e no tooltip. Guardas: `tests/unit/ux-14-rail-guard.test.ts` (FR-006…FR-011), `tests/unit/admin-nav-accordion.test.ts` (default, preferências v2 e migração v1), `tests/unit/admin-width-guard.test.ts` (72px, sem resquício de 76px) e `tests/unit/admin-nav.test.ts` (8 grupos, ≤ 7 itens); e2e: `tests/e2e/admin-nav-rail.spec.ts` (72px, tooltip em hover/foco, `role="group"`, badge e Axe nos 3 temas) e `tests/e2e/admin-studio.spec.ts` (8 grupos, default e accordion).
- **Performance Budget (Páginas Públicas):**
  - `LCP <= 1.8s` | `CLS <= 0.05` | `INP <= 150ms` (verificado via Lighthouse CI);
  - JS inicial nas páginas públicas/blog `< 100 KB` gzipped (Server Components + YouTube Click-to-Load + carregamento sob demanda de Tiptap/Player/Calendário).
