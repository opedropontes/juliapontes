# Handoff — Fase 01: Design System & Mockups de UI no FigCraft

- **Data:** 2026-12-26
- **Issue Relacionada:** [#2 — [Fase 1] Design System & Mockups de UI no FigCraft](https://github.com/opedropontes/juliapontes/issues/2)
- **Status:** Concluída e aprovada (commit na `main`, Issue `#2` fechada)

---

## 1. O que foi feito (Entregas e Validações)

1. **Arquivo FigCraft Completo (`docs/design/juliapontes.figcraft` — 179 KB, 6 páginas, ~950 camadas nomeadas):**
   - **Coleções de Variáveis Reais:**
     - `Theme` com **3 modos live**: `Claro` (papel quente `#F6F2EA` / `#FCFBF7`), `Sépia` (leitura prolongada `#EFE6D5` / `#F6EFE0`) e `Escuro` (carvão quente `#161412` / `#1E1B18`) — 18 tokens semânticos vinculados a preenchimentos e fios em todas as páginas;
     - `Motion` com durações (`100 / 160 / 200 / 240ms`) e curvas `cubic-bezier` (`easing/standard`, `easing/panel`).
   - **6 Estilos Tipográficos Canônicos** usando estritamente **2 famílias nativas** (**`Source Serif 4`** + **`IBM Plex Sans`** com `tabular-nums`, zero fontes faltantes no `text.missingFonts`) e **5 tamanhos estritos (`40 / 28 / 18 / 14 / 12`)**.
   - **Página `01 - Foundations & Tokens`:** Manifesto Anti-AI-Slop, preview ao vivo dos 3 temas (`Claro`, `Sépia`, `Escuro`), swatches semânticos, specimen tipográfico e especificações de grid/motion/skeleton/toast.
   - **Página `02 - Component Library`:** 13 componentes / conjuntos de variantes reais reutilizados como instâncias nas páginas seguintes:
     - `Button` (`Primary`, `Secondary`, `Outline`, `Quiet`, `Loading`);
     - `Tag` (`Italiano`, `Portugues`, `AcessoLivre`, `ContaGratuita`, `Pago`);
     - `InputField` (`Default`, `Focus`, `Error` inline acessível);
     - `Toast` (`Success`, `Info`, `Warning`, `Danger` — fio lateral 3px + `Desfazer`);
     - `EditorialCallout` (`Gramatica`, `Cultura`, `FallbackIdioma`);
     - `SkeletonBlock` (`CatalogItem`, `LessonPlayer`, `BookingSlots` — zero CLS);
     - `ReadingComfortBar`, `ProgressBar`, `VideoPlayerFacade` (YouTube Click-to-Load LGPD/GDPR), `CookieConsentBanner` (simetria visual 1ª camada), `CookiePreferencesModal` (2ª camada granular desmarcada por padrão), `Navbar` bilíngue (`PT | IT`) e `Footer` (revogação permanente de cookies).
   - **Página `03 - Site Público (Desktop + Mobile)`:** Home Desktop (`1440px` assimétrica + dossiê USP/Circolo + Cookie Banner), Home Mobile (`390px`), Blog Artigo em tema **`Sépia`** com **notas marginais (*sidenotes*)** e `ReadingComfortBar`, Catálogo Unificado dos 5 formatos + estado `SkeletonBlock`, Área Gratuita com `VideoPlayerFacade` Click-to-Load + gates configuráveis, e Agenda 1-a-1 em tela única (Google Calendar FreeBusy + Zoom/Meet + créditos).
   - **Página `04 - Auth & Checkout`:** Login Google OAuth + E-mail/Senha (Argon2id + Turnstile) + painel obrigatório **2FA Admin (TOTP)**, e **Checkout Seguro Asaas (SAQ-A)** com Pix/Cartão/Boleto, cupom e `Toast`.
   - **Página `05 - Estúdio do Aluno (EAD)`:** Dashboard do Aluno, **Sala de Aula Split-Pane** com trilha retrátil (`J`/`K`/`F`), barra superior de navegação, abas integradas, PDF com marca d'água e **Tutor IA acoplado em painel lateral** (`AiTutorSidePanel` com citações da base da Júlia e cota diária), **Sala de Aula em Tema `Escuro` + Modo Foco**, e **Certificado Verificável PDF** (`JP-2026-8F4A9C`).
   - **Página `06 - Estúdio Admin da Júlia`:** Dashboard Admin com RBAC (`ADMINISTRADORA · PROTEGIDA`), `MetricStrip` e `DataTable`, **Editor Tiptap Bilíngue `PT/IT` + Base do Tutor de Idiomas** (autosave, tabela de conjugação, botão `+ Banco de Imagens` e `ProgressBar`), **Estúdio Dividido de Correções** (redação + áudio da aluna à esquerda, feedback + nota + áudio da Júlia à direita) e **Biblioteca de Mídia & Banco Gratuito (Unsplash · Pexels · Pixabay)** com busca unificada de fotos/vídeos curtos/ilustrações, crédito automático, descrição acessível `PT/IT` e importação segura para a biblioteca própria ([ADR-0008](../adr/0008-banco-midia-royalty-free-e-ingestao-r2.md)).
2. **Tokens CSS Exportados:** [`docs/design/tokens.css`](../design/tokens.css) pronto para o Tailwind CSS v4 na Fase 2.
3. **Validações Objetivas Executadas:**
   - `design.assert` (tema `Claro` — documento completo): **96/100** (`high: 0, medium: 0, ok: true`);
   - `design.assert` (tema `Sépia` — documento completo): **96/100** (`high: 0, medium: 0, ok: true`);
   - `design.assert` (tema `Escuro` — todas as 17 telas de aplicação): **98/100** (`high: 0, medium: 0, ok: true`);
   - `text.missingFonts`: **0 fontes faltantes**;
   - Revisão visual via `screenshot` em todas as 6 páginas (Foundations, Component Library, Home + Blog Pergamena, Auth + Checkout, Sala EAD + Inchiostro, Admin + Tiptap + Estúdio de Correções).

---

## 2. O que deu errado e como foi corrigido

1. **Fonte `Newsreader` não instalada localmente no Windows:** a checagem de fontes do sistema revelou que **`Source Serif 4`** e **`IBM Plex Sans`** já estão instaladas com todos os pesos/itálicos e respeitam a regra estrita de no máximo 2 famílias (`type.families`). Adotamos `Source Serif 4` + `IBM Plex Sans` (`tabular-nums`), atualizando [`design-system.md`](../design/design-system.md) no mesmo diff e zerando avisos de fonte.
2. **Bordas 4-lados em fios editoriais e espaçamentos `gap: 6` fora do grid 4px:** detectados na primeira inspeção visual/auditoria da Página 1; corrigidos com `strokeSides` explícito (`[0,0,1,0]`, `[1,0,0,0]`, `[0,1,0,0]`) e múltiplos exatos de `4px`.
3. **Sobreposição na Página 2 (`CookiePreferencesModal` × `CookieConsentBanner`) e 3 recortes (`layout.clipped`) em textos longos nas Páginas 5 e 6:** detectados combinando inspeção visual (`screenshot`) + `design.audit`; corrigidos ajustando auto-layout (`sizingH: "fill"`, `textAutoResize: "height"`), layout vertical na barra de ação da correção e reposicionamento vertical das linhas de frames na Página 2 e Página 3.
4. **Sandbox de escrita do FigCraft:** `save_file` grava apenas em `C:\Users\pspon\Documents\ArtCraft\Agents\FigCraft\`; salvamos no diretório autorizado pelo FigCraft e sincronizamos a cópia versionada em `docs/design/juliapontes.figcraft`.
5. **Jargões técnicos nos textos das telas:** na primeira revisão visual, termos de engenharia (`HttpOnly`, `RAG`, `pgvector`, `SQL`, `ACL`, `SAQ-A`, `Argon2id`, `TOTP`, `RBAC`, `R2`, `Entitlement`, `aria-describedby`, `audit_logs`) apareceram no texto das telas do FigCraft. Todos os ~80 textos de UI nas Páginas `02` a `06` foram reescritos em linguagem editorial natural e a regra **"Zero jargão técnico na interface"** foi formalizada em [`docs/design/design-system.md`](../design/design-system.md) para guiar também a implementação (`messages/pt.json` e `messages/it.json`).
6. **Apoio visual e ritmo editorial nas telas:** para evitar monotonia visual em um produto rico em texto, foram geradas e incorporadas **fotografias editoriais autorais** harmônicas com os temas *Claro*, *Sépia* e *Escuro* (retrato editorial da professora na Home Desktop/Mobile, terraço literário de Florença no Blog *Sépia*, Catálogo e Dashboard EAD, e canto de estudos/pronúncia como capa do `VideoPlayerFacade` Click-to-Load e Área Gratuita — descartando uma 4ª geração que apresentava erro de grafia em italiano manuscrito) + **conjunto de 8 ícones vetoriais limpos (`1.5px`)** na Página `02`, com `alt` descritivo em todas as imagens e **Seção 1.5** formalizada em [`docs/design/design-system.md`](../design/design-system.md).
7. **Nomenclatura direta dos temas (`Claro`, `Sépia`, `Escuro`):** os nomes poéticos iniciais (*Carta*, *Pergamena*, *Inchiostro*) foram substituídos por nomes diretos e imediatos (`Claro`, `Sépia`, `Escuro` em `PT-BR` e `Chiaro`, `Seppia`, `Scuro` em `IT`) nas variáveis do FigCraft, no `ReadingComfortBar`, no `tokens.css` e no `design-system.md` para eliminar qualquer dúvida de uso.

---

## 3. Lições Aprendidas e Pontos de Atenção para a Fase 2 (`#3` — Scaffold Técnico)

1. **Consumir `docs/design/tokens.css` diretamente** no setup do Tailwind CSS v4 da Fase 2 — garantindo fidelidade exata entre FigCraft e código nos 3 temas (`Claro`, `Sépia`, `Escuro`).
2. **Carregar apenas `Source Serif 4` e `IBM Plex Sans`** via `next/font/google` (subset `latin`, `display: 'swap'`) para manter o *performance budget* (`JS < 100 KB`, `LCP <= 1.8s`, `CLS <= 0.05`).
3. **Mapeamento de componentes:** ao criar `src/components/ui/*`, `editorial/*`, `lms/*` e `admin/*`, espelhar os nomes e variantes da Página 2 (`Button`, `Tag`, `InputField`, `Toast`, `EditorialCallout`, `SkeletonBlock`, `ReadingComfortBar`, `ProgressBar`, `VideoPlayerFacade`, `CookieConsentBanner`, `CookiePreferencesModal`).
4. **Dívidas Técnicas revisadas:** `DT-01` (YouTube → Bunny/Cloudflare Stream) e `DT-02` (Asaas BRL → Stripe EUR/USD) permanecem `aberta`, sem gatilhos atingidos nem novas dívidas criadas na Fase 1.

---

## 4. Como verificar

1. **Artefatos:** `ls -la docs/design/design-system.md docs/design/tokens.css docs/design/juliapontes.figcraft` → os três arquivos existem; `docs/design/juliapontes.figcraft` é um zip com `document.json` de 6 páginas (`unzip -p docs/design/juliapontes.figcraft document.json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).pages.length))"` → `6`).
2. **Tokens dos 3 temas:** `grep -n 'data-theme' docs/design/tokens.css` → `[data-theme="sepia"]` e `[data-theme="escuro"]`, além do tema padrão Claro em `@theme static`; `src/app/globals.css` mantém os tokens alinhados a `docs/design/tokens.css`.
3. **Zero jargão técnico na UI:** `npx vitest run tests/contract/i18n-parity.test.ts` → 2 testes verdes (paridade exata PT/IT e ausência de jargão técnico em `messages/pt.json` e `messages/it.json`).
4. **Temas no E2E:** `expectAxeCleanInThemes` (`tests/e2e/a11y-themes.ts`) audita `data-theme="escuro"` e `"sepia"`; `npm run test:e2e -- tests/e2e/admin-studio.spec.ts` executa o helper com `axe-core`.
5. **Validação no FigCraft:** abrir `docs/design/juliapontes.figcraft` no FigCraft e rodar `design.assert` → `high: 0, medium: 0, ok: true` (96/100 em `Claro` e `Sépia`; 98/100 em `Escuro`, conforme §1.3).

---

## 5. Pendências e Dívidas Técnicas

Revisão de 2026-12-27 ([`dividas-tecnicas.md`](../planning/dividas-tecnicas.md)):

- `DT-01` e `DT-02`: `aberta`, sem gatilho atingido; nenhuma dívida nova aberta na Fase 1.
- `DT-03` (quitada na Fase 9) e `DT-04` (aberta) foram registradas depois desta fase.
- **Próxima fase:** Fase 2 (`#3` — Scaffold Técnico), consumindo `docs/design/tokens.css` e as regras de `design-system.md`.
