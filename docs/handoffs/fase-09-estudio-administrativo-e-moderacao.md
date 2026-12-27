# Handoff — Fase 09: Estúdio Administrativo Completo (`admin`) & Moderação de Conteúdo (`#10` + `#26` / `DT-03`)

- **Data:** 2026-12-26
- **Issues Relacionadas:**
  - [#10 — [Fase 9] Painel Administrativo Completo da Júlia (Tiptap PT/IT, RAG, Correções e Dashboard)](https://github.com/opedropontes/juliapontes/issues/10)
  - [#26 — [Segurança / Fase 9] Moderação de conteúdo no Tutor IA e comentários de aula (anti-ilícitos, ódio e fila FLAGGED)](https://github.com/opedropontes/juliapontes/issues/26)
- **Status:** Concluída e aprovada (commit `3986e7e` na `main`; Issues `#10` e `#26` fechadas em 2026-12-27)

---

## 1. O que foi feito (Entregas e Validações)

1. **Dependências Estáveis, Storage Local & Migração `0007` (`drizzle/0007_admin_media_assets.sql`):**
   - Instalados `@tiptap/react@3.35.3`, `@tiptap/pm@3.35.3`, `@tiptap/starter-kit@3.35.3`, `@tiptap/extension-table@3.35.3` e `sharp@0.35.6` — **zero conflitos de `peerDependencies`** e **`0` vulnerabilidades** no `npm audit --omit=dev` (compatível com `linux/arm64` / Coolify).
   - Adicionada tabela `media_assets` (migração `0007`, que leva o total a 50; ao fim da Fase 9, com as migrações `0008`–`0010`, o PostgreSQL 16 tem **67 tabelas** — `0008` acrescenta 15 e `0010` mais 2 — ver [`modelo-dados-der.md`](../architecture/modelo-dados-der.md)) e enums `media_asset_kind` e `media_source_provider`.
   - Estendido `CloudflareR2StorageAdapter` com persistência local em `.local-storage/` (ignorado no Git, validado contra path traversal `..`) e `deleteObject`, garantindo uploads/mídia consistentes em dev/E2E mesmo sem credenciais R2.
   - Atualizados `modelo-dados-der.md` e `contratos-schema-first.md` (§2.8) no mesmo diff.
2. **Moderação de Conteúdo em Camadas (Issue `#26` / `DT-03` quitada):**
   - `src/domain/moderation/content-moderator.ts`: filtro determinístico PT/IT/EN por **palavra/frase inteira** normalizada (sem acentos), retornando `ALLOW`, `FLAG_FOR_REVIEW` ou `BLOCK_SEVERE` com suíte anti-falso-positivo (`"computador"`, `"análise"`, `"cassetto"`, `"classico"`, `"scuola"`, `"fatto"`).
   - **Tutor IA:** reforço de regra de segurança em `prompt-guard.ts`, pré-filtro antes da chamada externa em `ai-tutor.service.ts` (protegendo chaves/contas dos provedores) e `safetySettings` explícitos (`BLOCK_MEDIUM_AND_ABOVE`) + tratamento de `promptFeedback.blockReason` / `finishReason === "SAFETY"` em `multi-provider-ai.adapter.ts`.
   - **Comentários de Aula (`lms`):** `BLOCK_SEVERE` bloqueia com `422`, `FLAG_FOR_REVIEW` grava automaticamente com `status = "FLAGGED"` (invisível para os demais alunos até revisão no Admin) e `CourseWorkspaceClient.tsx` exibe feedback informativo ao aluno.
3. **Editor Visual Tiptap, Mídia Royalty-Free & Segurança Anti-SSRF (`ADR-0008`):**
   - `src/domain/content/tiptap-converter.ts`: conversão segura `EditorialBlock[]` ↔ JSON Tiptap (títulos `H2`/`H3`, citações, **tabelas de conjugação/comparação**, dicas gramaticais e bloco `media` restrito a `/api/media/*` e `/images/*`, zero HTML cru/hotlink) + `editorialBlocksToRagMarkdown`.
   - `src/domain/media/media-security.ts`: whitelist estrita de hosts oficiais (Unsplash, Pexels, Pixabay), HTTPS obrigatório, validação por magic bytes (`JPEG`, `PNG`, `WEBP`, `AVIF`, `MP4`) e teto (`10 MB` imagem / `20 MB` vídeo curto).
   - `SharpImageOptimizerAdapter`: conversão automática para WebP (`maxWidth: 1600`, `quality: 82`, remoção EXIF).
   - `StockMediaHttpAdapter`: busca/download server-side com checagem DNS anti-SSRF, ping `download_location` no Unsplash e acervo local de demonstração fora de produção HTTPS.
4. **Repositório, Serviço & 28 Rotas HTTP (`/api/media/[assetId]` + `/api/admin/**`):**
   - Autorização estrita em todos os casos de uso (`assertPermission`): `EDITOR` acessa Blog, Área Gratuita, Biblioteca de Mídia e Moderação de Comentários; somente `ADMIN` com 2FA acessa Dashboard financeiro, Cursos/Turmas, Comercial, Cupons, Matrículas Manuais, Configurações, Segredos de Mídia e Auditoria (`audit_logs`).
   - Toggle `indexInTutor` sincroniza artigos do blog e notas de aula diretamente com `rag_documents` (`PENDING`).
5. **UI do Estúdio Administrativo — Opção 4 (*Caderno Modular*) com Identidade Própria, Barra Lateral Colapsável & Hub Modular (`PT-BR` / `IT`, zero jargão técnico):**
   - Dependência estável adicionada: `lucide-react` (`0` conflitos de `peerDependencies`, `0` vulnerabilidades no `npm audit --omit=dev`).
   - Tokens visuais próprios escopados em `.jp-admin-studio` (`#F1F0EC`, cartões brancos `16px`, navy italiano `#213A57`, alerta terracota `#A63D26`, positivo verde-oliva `#265D43`) com variantes completas para `Claro`, `Sépia` e `Escuro` sem alterar o site público nem a área do aluno.
   - `src/components/admin/ui/*`: `AdminStudioFrame` (rail lateral flutuante arredondado colapsável `240px ↔ 76px` com preferência lida em `useEffect` para zero hydration mismatch + drawer `<dialog>` nativo no mobile), `HelpTooltip` (`?` acessível WCAG 1.4.13), `ModuleSwitch` (`role="switch"` >= 44px), `SideDrawer` (`<dialog>` nativo ancorado à direita), `EmptyStateCard`, `AdminToast`, `SegmentedControl`, `ConfirmInlineAction` e `AdminBreadcrumb`.
   - `/admin` (`AdminDashboardClient.tsx`): **Painel do Dia** em Bento Grid com 3 cards (`Agenda de Hoje` com próximas aulas reais e `Abrir sala ↗`, `Fila de Atenção` clicável e `Resumo do Mês` com tooltip `?`) + seção inferior `Módulos e Integrações` com filtros rápidos levando direto ao drawer de cada módulo.
   - `/admin/integracoes` (`IntegrationsClient.tsx`): **Hub Modular em 6 cards** (`Tutor de Idiomas`, `Bancos de Imagens`, `Salas Zoom`, `Google Agenda`, `Pagamentos Asaas`, `Envio de E-mails`) com filtro por categoria, interruptor `ModuleSwitch` (liga/desliga direto quando configurado ou abre o drawer quando pendente) e `SideDrawer` lateral preservando a UX aprovada de provedores de IA (dropdown + chave + lista configurada).
   - `/admin/conteudo`, `/admin/cursos`, `/admin/comercial`, `/admin/agenda` e `/admin/configuracoes`: harmonizados em `.jp-bento-card` (`16px`) com ícones `lucide-react`, `HelpTooltip` `?` nos campos sensíveis e `EmptyStateCard` acolhedores.
   - Corrigidos também dois erros de console em `next dev`: `key` distintas nas abas de `MediaLibraryModal.tsx` (troca input controlado ↔ não-controlado) e `popover="manual"` consistente entre SSR/cliente em `AdminToast.tsx`.
6. **Pirâmide Completa de Testes (4 Camadas Verdes — Marco 9D):**
   - **Lint & Types:** `eslint .` (`0` erros/warnings) e `tsc --noEmit` (`0` erros).
   - **Unitários + Contrato (`npm run test`):** **27/27 arquivos, 90/90 testes** (incl. `moderation.test.ts`, `admin-studio.test.ts`, `admin-contracts.test.ts`, `rich-doc.test.ts`, `media-audio.test.ts`, `taxonomy-contracts.test.ts`, `assessment-engine.test.ts`, `assessment-contracts.test.ts`, `safetySettings` em `ai-tutor.test.ts` e `i18n-parity.test.ts` com 100% de paridade PT/IT e zero jargão técnico).
   - **Integração Real PostgreSQL 16 (`npm run test:integration`):** **8/8 arquivos, 10/10 testes** (executados no fechamento da Fase 9 base; migração `0008` aplicada e validada no PostgreSQL local).
   - **Build, Auditoria & Docs:** `next build` (`89` páginas estáticas + todas as rotas dinâmicas/APIs), `npm audit --omit=dev` (`0` vulnerabilidades) e `npm run docs:api` (`typedoc`).
   - **E2E Playwright + `axe-core` (`admin-studio.spec.ts`):** **1/1 passando (`9.0s` / `12.6s` total)** cobrindo `/admin`, `/admin/conteudo` (listagem, editor em Modo Estúdio Expandido com PT/IT/slug automático/métricas, Materiais de Apoio sem enums crus, Biblioteca de Mídia e Taxonomia), `/admin/exercicios` (Banco de Perguntas e Listas & Quizzes), `/admin/cursos` (listagem, Construtor de Cursos e Fila de Correções), `/admin/comercial`, `/admin/agenda`, `/admin/integracoes` (+ `SideDrawer`), `/admin/configuracoes` e `/pt/gratis` unificado — com `0` violações WCAG críticas/sérias, `0` overflow horizontal e `0` erros de console/página.
7. **Evolução Estrutural CMS & LMS (Marcos 9A–9D — Migração `0008`):**
   - **Marco 9A (Fundação):**
     - Instalados `@tiptap/extension-highlight@3.35.3` e `@tiptap/extension-text-align@3.35.3` (`0` conflitos de `peerDependencies`, `0` vulnerabilidades no `npm audit --omit=dev`).
     - Migração `drizzle/0008_cms_taxonomy_question_bank_lms.sql` (registrada no `_journal.json`) e espelhada em `src/infrastructure/db/schema.ts`: `disciplines` (semeada com *Italiano* e *Português* independentes), `categories`, `tags`, `support_materials`/`support_material_translations`, `question_bank_items`, `assessments`, `module_items` e flags `is_free_area`/`free_access_gate` + `rich_content_json`.
     - Upload/segurança de áudio (`MP3`/`OGG`/`WAV`/`M4A`, limite `15 MB`, `AUDIO_CLIP`) e streaming com suporte a HTTP `Range` (`206 Partial Content`, `Accept-Ranges: bytes`) em `/api/media/[assetId]`.
     - `src/domain/content/rich-doc.ts` (allowlist Zod AST bloqueando `javascript:`/`data:`/`//`, `computeEditorialMetrics` a `200 wpm`, `richTextDocToRagMarkdown`, `resolveRichTextDoc`).
     - Camadas de Taxonomia e Materiais de Apoio (`domain/taxonomy`, `infrastructure/taxonomy/pg-taxonomy.repository.ts`, `application/taxonomy`) + 9 rotas REST (`/api/admin/taxonomy/**`, `/api/admin/materials`).
   - **Marco 9B (Editor Imersivo, Taxonomia UI & Materiais):**
     - `AdminStudioFocusContext` (`focusMode` oculta `<header>` e recolhe a barra lateral para `76px` ao abrir o editor).
     - `EditorialTiptapEditor` evoluído com barra completa (H2–H4, negrito, itálico, sublinhado, tachado, marca-texto, código/IPA, link inline seguro, alinhamento, listas, citação, dica gramatical, tabela com +linha/+coluna/remover, separador, inserção de imagem/áudio/vídeo, desfazer/refazer), abas **PT-BR / IT** acima do canvas, slug discreto com **`Gerar automático`** e rodapé fixo (palavras, caracteres e leitura estimada).
     - `RichContentRenderer.tsx` integrado ao `/blog/[slug]`; `MediaLibraryModal.tsx` com suporte/preview `<audio controls>`.
     - `/admin/conteudo` reorganizado em 4 abas: **Artigos do Blog · Materiais de Apoio · Biblioteca de Mídia · Taxonomia** (`TaxonomyInlinePicker` + `TaxonomyPanel` + switch `Disponível na Área Gratuita`).
   - **Marco 9C (Banco de Perguntas, Listas/Quizzes & `/gratis` Unificado):**
     - Camadas de avaliações (`domain/assessments/{types,contracts,engine}.ts`, `pg-assessments.repository.ts`, `assessments.service.ts`) + 9 rotas REST (`/api/admin/questions/**`, `/api/admin/assessments/**`, `/api/admin/essays/**`, `/api/assessments/[assessmentId]/start|submit`).
     - Nova seção na sidebar: **Exercícios** (`/admin/exercicios`) com abas **Banco de Perguntas** (`MULTIPLE_CHOICE`, `TRUE_FALSE`, `FILL_BLANK`, `ESSAY`, CEFR `A1`–`C2`, dificuldade, áudio/imagem/vídeo) e **Listas & Quizzes** (`MANUAL`, `RANDOM_FIXED` revisável, `RANDOM_PER_ATTEMPT`).
     - `AssessmentRunner.tsx` reutilizável + rota `/gratis/exercicios/[slug]` + agregador unificado `src/infrastructure/content/free-area-aggregator.ts` em `/gratis` com filtros por Tipo, Disciplina e CEFR.
   - **Marco 9D (Construtor de Cursos, `module_items` Misto & Fila Dissertativa):**
     - `src/infrastructure/lms/module-items.repository.ts` e `/api/admin/courses/[courseId]/items` (`GET`/`POST`/`PATCH`/`DELETE`), com auto-registro de novas aulas em `module_items` no `pg-admin.repository.ts`.
     - `CourseBuilderPanel.tsx` em **Modo Estúdio Expandido** (árvore ordenada à esquerda com `LESSON`, `QUIZ`, `EXERCISE_LIST`, `MATERIAL`; editor contextual à direita com `EditorialTiptapEditor`, taxonomia, flag gratuita e turmas).
     - `/admin/cursos` atualizado com **Respostas Dissertativas de Exercícios** dentro da aba **Fila de Correções** (`POST /api/admin/essays/[answerId]/grade`).
     - Área do aluno (`/aluno/cursos/[courseId]` + `CourseWorkspaceClient.tsx`) listando `module_items` mistos: `QUIZ`/`EXERCISE_LIST` abrem `<AssessmentRunner />` inline e `MATERIAL` exibe link de download.
   - **Marco 9E (Refinamentos de Materiais de Apoio, Mídia & Padronização Global do Admin — Migração `0009`):**
     - Migração `drizzle/0009_support_materials_links_and_embeds.sql` (`EXTERNAL_LINK` no enum `free_resource_type` + coluna `external_url` em `support_materials`).
     - `src/domain/media/media-embed.ts` + `tests/unit/media-embed.test.ts`: extração de URL completa do YouTube (também em `AdminExercisesClient` e `CourseBuilderPanel`), embed seguro allowlisted para **Spotify**, **SoundCloud** e **Deezer** (CSP `frame-src` atualizado em `next.config.ts` + fachada LGPD click-to-load `ExternalAudioEmbedFrame.tsx`), e validação anti-SSRF/XSS para links externos HTTPS.
     - Cadastro de **Materiais de Apoio** reorganizado em 3 seções claras com 4 tipos (`Arquivo`, `Vídeo`, `Áudio`, `Link externo`), abas bilíngues **PT / IT**, `Níveis CEFR` multiselect, capa para vídeo/link e chips `Vinculado em:` por curso/módulo.
     - `MediaLibraryModal.tsx` + `/api/admin/media`: consulta `configuredProviders` e exibe **somente bancos de imagem configurados** (ou estado vazio direcionando para `/admin/integracoes`).
     - Primitivos compartilhados (`AdminActionButton` / `AdminActionLink`, `AdminListToolbar`, `AdminPagination`, `ConfirmInlineAction` com ícone+texto+tooltip, `SegmentedControl` e `AdminStudioFrame` com tooltips) aplicados em `/admin/conteudo`, `/admin/exercicios`, `/admin/cursos`, `/admin/comercial`, `/admin/agenda` e `/admin/configuracoes` (**28/28 arquivos, 93/93 testes**).
8. **ADR-0010 — Condições Comerciais Reutilizáveis, Campanhas de Oferta, CEFR Multiselect e Soft Delete Global (`drizzle/0010_commercial_rules_campaigns_levels_and_soft_delete.sql`):**
   - **Decisão registrada:** [`docs/adr/0010-condicoes-comerciais-campanhas-niveis-e-soft-delete.md`](../adr/0010-condicoes-comerciais-campanhas-niveis-e-soft-delete.md) (indexada no [`docs/README.md`](../README.md)).
   - **Migração `0010`** (registrada em `drizzle/meta/_journal.json` e espelhada em `src/infrastructure/db/schema.ts`): tabelas `commercial_rules` (meios de pagamento, parcelamento máx. `1–12`, parcela mínima em centavos, desconto Pix `0–50%`, índice parcial único de regra padrão ativa) e `offer_campaigns` (vigência `starts_at`/`ends_at`, escopo por produtos, desconto `PERCENTAGE`/`FIXED_CENTS`, sobreposição opcional de regra comercial); coluna `products.commercial_rule_id` (`NULL` continua significando "usa a Regra Padrão global", preservando `orders` com snapshot imutável); coluna `products.cefr_levels_json` (multiselect `A1`–`C2` ou `[]` = "Todos os níveis", com `products.level` sincronizado para retrocompatibilidade); coluna `deleted_at` em todas as entidades de negócio/conteúdo/ensino/comercial/agenda para **soft delete + Lixeira/Restauração** (slugs e códigos de cupom tombstonados na exclusão e restaurados com segurança), seed idempotente da **Condição Padrão da Escola** e precedência determinística de preço no servidor (regra da campanha → regra do produto → regra padrão; campanha vs. cupom conforme `stackable_with_campaign`; Pix à vista; parcelamento efetivo).
   - **Superfícies:** `/admin/comercial` (abas Condições Comerciais · Campanhas · Cupons · Alunos · Pedidos · Mensagens), `CefrMultiSelect` compartilhado entre Cursos e Materiais de Apoio, `AdminTrashToggle`/`AdminRestoreButton` + `/api/admin/trash/restore`, `calculateOrderPricing` em centavos inteiros no checkout/catálogo e testes de contrato/unitários/integração correspondentes.
9. **Ajustes da Validação Manual do PO (Homologação — itens 1–11 do feedback de 26/12/2026):**
   - **1.** Nome do curso vira link para abrir a edição — `AdminTitleEditButton` (`AdminCoursesClient.tsx`).
   - **2.** Condição comercial: removida a opção "Herdar condição padrão da escola" dos selects de produto e pacote de aulas (`CommercialRuleSelectField`), com a condição padrão pré-selecionada ao criar/editar (`resolveInitialCommercialRuleId`) e estado desabilitado + aviso + link para `/admin/comercial` quando não há regra cadastrada; chaves órfãs `inheritDefaultOption`/`inheritDefaultGeneric` removidas de `messages/pt.json` e `messages/it.json` (paridade PT/IT preservada).
   - **3.** Campos numéricos bloqueiam letras e símbolos — `ui/numeric-input.ts` (`sanitizeIntegerInput`, `sanitizeBrlDecimalInput`, `handleIntegerKeyDown`, `handleBrlDecimalKeyDown`).
   - **4.** Módulos do Construtor de Cursos em accordion — `CourseBuilderPanel.tsx` (`<details>` + `aria-expanded` + expandir/recolher todos).
   - **5.** Vínculo de Quiz/Lista de Exercícios com busca robusta — `AdminSearchableEntityPicker` (`CourseBuilderPanel.tsx`).
   - **6.** Vínculo de Materiais de Apoio com busca robusta — mesmo `AdminSearchableEntityPicker` (`CourseBuilderPanel.tsx`).
   - **7.** Todo item de lista de cadastro com nome/título como link de edição — Cursos, Blog, Materiais, Comercial, Exercícios e Taxonomia (`AdminTitleEditButton`).
   - **8.** Perguntas, Listas e Quizzes exibem seus vínculos — chips "Vinculado em" (`AdminExercisesClient.tsx` + repositórios/serviços de avaliações).
   - **9.** Múltipla escolha com quantas opções o professor quiser — adicionar/remover livremente no criador de perguntas (`AdminExercisesClient.tsx`, teto 26 = A–Z).
   - **10.** Adicionar pergunta do banco com busca robusta — `AdminSearchableEntityPicker` no criador de listas (`AdminExercisesClient.tsx`).
   - **11.** A **Condição Padrão da Escola não pode ser deletada** (regra do PO, 26/12/2026): ao editar a condição que hoje é padrão, o checkbox `#rule-is-default` fica marcado e `disabled`, com texto de apoio (`adminStudio.commercialRules.isDefaultLockedHint`, PT/IT); `adminService.upsertCommercialRule` lê as regras vigentes (`listCommercialRules(false)`) e recusa com `409 VALIDATION_ERROR` (`adminStudio.errors.cannotUnsetDefaultRule`) quando o payload tenta desmarcar (`isDefault: false`) ou desativar (`isActive: false`) a condição padrão, sem chamar o repositório. A troca de padrão (outra regra com `isDefault: true`) continua permitida e o bloqueio de exclusão (`deleteCommercialRule`, `409 cannotDeleteDefaultRule`) permanece inalterado.
   - **12.** Chaves i18n faltantes repostas (achado no E2E do item 11): 18 chaves usadas pelos componentes da homologação + `adminStudio.editCouponTitle`, adicionadas em `messages/pt.json` e `messages/it.json` — `adminStudio.courseBuilder.*` (`alreadyInModuleBadge`, `collapseAllModules`, `expandAllModules`, `searchAssessmentsPlaceholder`, `searchMaterialsPlaceholder`, `emptyAssessmentsPicker`, `emptyMaterialsPicker`) e `adminStudio.exercises.*` (`addOptionCta`, `removeOptionCta`, `optionPlaceholder`, `markCorrectOptionTooltip`, `openBankSearchCta`, `hideBankSearchCta`, `searchBankPickerPlaceholder`, `includeQuestionCta`, `alreadyInListBadge`, `emptyBankPicker`, `linkedQuestionEmpty`), além de `adminStudio.editCouponTitle` (`AdminCommercialClient.tsx`) — com guarda de regressão em `tests/unit/admin-studio.test.ts` que varre `src/components/admin/**/*.tsx` contra os dois idiomas.
   - **Regressão automatizada:** novos testes unitários em `tests/unit/admin-studio.test.ts` (padrão pré-selecionada, ausência de "Herdar…", select desabilitado + link `/admin/comercial`, bloqueio de `isDefault: false`/`isActive: false` no upsert da condição padrão, manutenção da troca de padrão e chaves PT/IT) e asserções no E2E `tests/e2e/admin-studio.spec.ts` (linha da "Condição Padrão da Escola" sem "Excluir"; ao abrir "Editar", `#rule-is-default` marcado e desabilitado com o texto de apoio visível).

---

## 2. O que deu errado e como foi corrigido

1. **Bloco `catch` ausente após inclusão de `deleteObject` em `r2-storage.adapter.ts`:** detectado imediatamente pelo ESLint; restaurado antes dos demais checks.
2. **Tipos implícitos `any` em `tiptap-converter.ts` (`TS7006`):** tipagem explícita `TiptapJsonNode` e `string` aplicada aos callbacks `.map`/`.filter`.
3. **Asserção não idempotente em `tests/integration/ai-tutor.integration.test.ts`:** esperava `indexed >= 4` mesmo quando os 4 documentos seeded já estavam `READY` de uma execução anterior; ajustado para verificar `failed === 0` e `readyDocuments >= 4`.
4. **Violação `axe-core` `aria-input-field-name` no editor Tiptap (`serious`):** o `<div contenteditable="true" role="textbox">` do `ProseMirror` não tinha nome acessível; corrigido adicionando `editorProps: { attributes: { "aria-label": t("editorLabel"), "aria-multiline": "true" } }`.
5. **Erro de hidratação SSR `React #418 (args[]=HTML)` no Estúdio Administrativo (capturado pelo E2E):** `<EditorialTiptapEditor>` era renderizado dentro do `<form>` de criação de artigos e continha `<MediaLibraryModal>` internamente (que possui seu próprio `<form>` de upload). O aninhamento ilegal `<form>` dentro de `<form>` era desfeito pelo parser HTML5; corrigido elevando um único `<MediaLibraryModal>` para fora de qualquer `<form>` em `AdminContentClient.tsx` e passando o callback `onRequestMedia`.
6. **Datas com `toLocaleString`/`toLocaleDateString` sem fuso fixo:** padronizadas com `Intl.DateTimeFormat(..., { timeZone: "America/Sao_Paulo" })` em `AdminSettingsClient.tsx`, `AdminCommercialClient.tsx` e `AdminDashboardClient.tsx`.
7. **Violação `axe-core` `select-name` (`critical`) na aba `Taxonomia` e selects auxiliares sem rótulo acessível:** adicionados `aria-label` traduzidos em `TaxonomyPanel.tsx` (1 `<select>` + 6 `<input>`), `AdminExercisesClient.tsx` (5 `<select>`), `CourseBuilderPanel.tsx` (3 `<select>`) e `AdminContentClient.tsx` (1 `<select>`). Também ajustada a espera de assentamento de transição (`300–350ms`) antes do `AxeBuilder` em `tests/e2e/admin-studio.spec.ts` para evitar falsos positivos mid-fade no `SegmentedControl` e no `SideDrawer`.
8. **Editor Tiptap truncado (`76ch × 380px`) com borda interna de foco e toast de validação sem destaque de campos:** a regra `.jp-admin-studio :focus-visible` desenhava contorno escuro sobre `.ProseMirror` limitado a `76ch`, e `.jp-admin-studio .jp-input` sobrescrevia `[aria-invalid="true"]` por especificidade/ordem no CSS. Corrigido em `globals.css` e `EditorialTiptapEditor.tsx` (canvas 100% largura/altura, foco limpo no container externo via `focus-within` e suporte a `invalid`), e em `AdminContentClient.tsx` com validação campo a campo, banner de resumo clicável, foco automático (abrindo o inspetor se fechado), botão **Preencher do texto** no resumo curto e destaque também no formulário de Materiais de Apoio.

---

## 3. Lições Aprendidas e Pontos de Atenção para a Fase 10 (`#11` — Hardening Tier 3 & Go-Live)

1. **Nunca renderizar `<dialog>` com `<form>` interno dentro de outro `<form>`:** sempre elevar modais de seleção/upload para a raiz do componente pai e conectar via callback.
2. **Revisão de Dívidas Técnicas (`docs/planning/dividas-tecnicas.md`):**
   - `DT-01` (YouTube não-listado → Bunny/Cloudflare Stream): `aberta` (gatilho não atingido).
   - `DT-02` (BRL/Asaas exclusivo na v1): `aberta` (gatilho não atingido).
   - **`DT-03` (Moderação anti-ilícitos/ódio + fila `FLAGGED`): `quitada` na Fase 9 (Issue `#26`).**
   - **Nenhuma nova dívida técnica aberta na Fase 9.**
3. **Antes do Go-Live (Fase 10):** configurar chaves reais de produção no Coolify/UI (`RESEND_API_KEY`, `R2_*`, `ASAAS_*`, `UNSPLASH_ACCESS_KEY`/`PEXELS_API_KEY`/`PIXABAY_API_KEY`, provedor de IA e Google Calendar/Zoom), isolar banco de testes de integração (`juliapontes_test`), rodar DAST (OWASP ZAP), Lighthouse CI, deploy `linux/arm64` + Cloudflare Tunnel/WAF + UptimeRobot + drill de backup/restore no R2.

---

## 4. Como verificar

Pré-requisitos: `docker compose up -d`, `npm run db:migrate` e `npm run db:seed` para os itens 2–5 (ver [`README.md`](../../README.md#como-rodar-localmente)).

1. **Domínio, contratos e i18n do Admin:** `npx vitest run tests/unit/moderation.test.ts tests/unit/admin-studio.test.ts tests/unit/rich-doc.test.ts tests/unit/media-audio.test.ts tests/unit/assessment-engine.test.ts tests/contract/admin-contracts.test.ts tests/contract/assessment-contracts.test.ts tests/contract/taxonomy-contracts.test.ts tests/contract/i18n-parity.test.ts` → 9 arquivos / 33 testes verdes (3 + 14 + 3 + 2 + 2 + 3 + 2 + 2 + 2).
2. **Migrações `0007`–`0010` e total de tabelas:** `for f in 0007 0008 0009 0010; do echo "$f $(grep -c 'CREATE TABLE' drizzle/${f}_*.sql)"; done` → `0007: 1`, `0008: 15`, `0009: 0`, `0010: 2`; `grep -c 'pgTable(' src/infrastructure/db/schema.ts` → `67` tabelas no schema atual (migrações `0000`–`0012`; ver [`modelo-dados-der.md`](../architecture/modelo-dados-der.md) §1).
3. **Integração PostgreSQL real:** `DATABASE_URL=$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-) npm run test:integration -- tests/integration/admin.integration.test.ts tests/integration/assessments-entitlement.integration.test.ts tests/integration/audit-logs.integration.test.ts tests/integration/admin-listing-pagination.integration.test.ts tests/integration/media-public.integration.test.ts` → 5 arquivos / 12 testes verdes (1 + 4 + 4 + 1 + 2).
4. **E2E + `axe-core`:** `npm run test:e2e -- tests/e2e/admin-studio.spec.ts` → 1 cenário verde (percorre `/admin` e os módulos do Estúdio com 2FA, sem violações WCAG críticas/sérias, overflow horizontal ou erros de console).
5. **Status da entrega:** Issues [#10](https://github.com/opedropontes/juliapontes/issues/10) e [#26](https://github.com/opedropontes/juliapontes/issues/26) fechadas; `git merge-base --is-ancestor 3986e7e HEAD && echo ok` → `ok`.
6. **Condição Padrão protegida:** `PUT /api/admin/commercial-rules/[ruleId]` tentando `isDefault: false` ou `isActive: false` na condição padrão → `409 VALIDATION_ERROR` (`adminStudio.errors.cannotUnsetDefaultRule`), sem chamar o repositório (coberto em `tests/unit/admin-studio.test.ts` e no E2E).

---

## 5. Pendências e Dívidas Técnicas

Revisão de 2026-12-27 ([`dividas-tecnicas.md`](../planning/dividas-tecnicas.md)):

- `DT-01` (`lms` / `VideoProviderPort` — YouTube não-listado → Bunny/Cloudflare Stream): `aberta`; gatilho não atingido.
- `DT-02` (`billing` / `PaymentGatewayPort` — BRL/Asaas exclusivo na v1): `aberta`; gatilho não atingido.
- `DT-03` (`ai-tutor` / `lms` — moderação determinística e fila `FLAGGED`): `quitada` na Fase 9 (Issues `#10` e `#26`).
- `DT-04` (`ci` / `infra` — repositório privado sem required checks): `aberta`, registrada depois da Fase 9 (Etapa 1, Issue `#33`).
- **Pendências para a Fase 10 (`#11`, aberta):** chaves reais de produção no Coolify/UI, banco de testes de integração isolado (`juliapontes_test`), DAST (OWASP ZAP), Lighthouse CI, deploy `linux/arm64` + Cloudflare Tunnel/WAF, UptimeRobot e drill de backup/restore no R2 (ver §3.3).
