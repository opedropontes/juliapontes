# ADR-0011 — Conteúdo e Aparência Editáveis no Admin (Páginas, Textos, Menus e Tema)

- **Status:** Aceita (pré-go-live — itens 2, 3 e 4 do PO)
- **Data:** 2026-12-28

## Contexto

As páginas institucionais (`/sobre`, `/privacidade`, `/termos`) são JSX estático com textos do next-intl, o cabeçalho/rodapé têm links fixos em JSX e as cores/fontes vivem em `docs/design/tokens.css`. Qualquer ajuste de texto, menu ou identidade visual exige deploy. O PO pediu que **nada na UI seja texto fixo** e que páginas, textos, menus, cores, fontes, logo e favicon sejam administráveis no Estúdio.

## Decisão

### 1. Páginas institucionais (`institutional_pages` + `institutional_page_translations`)

- `institutional_pages`: `id`, `slug` (único), `status` (`content_status`: `DRAFT`/`PUBLISHED`/`ARCHIVED`), `created_at`, `updated_at`, `deleted_at` (soft delete).
- `institutional_page_translations`: `page_id`, `locale`, `title`, `summary`, `rich_content_json` (`RichTextDoc` — mesmo renderer do blog/Tiptap), `seo_title`, `seo_description`; único `(page_id, locale)`.
- Rota pública `/[locale]/paginas/[slug]` renderiza páginas `PUBLISHED` não excluídas (404 caso contrário, com `generateMetadata` de SEO). As rotas legadas `/sobre`, `/privacidade` e `/termos` passam a renderizar a página do banco quando existir, **mantendo o JSX atual como fallback** quando não houver registro.
- Admin: `/admin/paginas` (permissão `content:manage_pages`, ADMIN e EDITOR), CRUD com editor rico, status, slug e SEO; exclusão lógica com restauração.

### 2. Textos da UI (`site_texts`)

- `site_texts` (`key`, `locale`, `value`, `updated_by_user_id`, `updated_at`; PK composta `(key, locale)`). `key` é o caminho pontuado da folha do dicionário next-intl (ex.: `nav.catalog`).
- Override aplicado em `src/i18n/request.ts` com `applyMessageOverrides(base, overrides)`: **só substitui folhas string existentes** no `messages/<locale>.json`; valor vazio ou chave desconhecida é ignorado; falha de banco devolve `{}` (o render nunca cai). Defaults continuam nos JSON versionados.
- Admin: `/admin/textos` (permissão `content:manage_site_ui`, ADMIN com 2FA) lista as folhas PT/IT, salva overrides em lote e permite "restaurar default" (`value = null` remove o override).

### 3. Menus (`navigation_items`)

- `navigation_items`: `id`, `area` (`navigation_item_area`: `HEADER` | `FOOTER`), `href`, `label_pt`, `label_it`, `position`, `is_visible`, `created_at`, `updated_at`.
- `SiteHeader`/`SiteFooter` leem os itens visíveis ordenados por `position`; tabela vazia = fallback para a lista atual de links.
- Admin: aba "Menu do cabeçalho"/"Menu do rodapé" em `/admin/textos`.

### 4. Tema e marca (`site_settings` chave `ui_theme`)

- JSON validado por Zod (`uiThemeSchema`): paletas do site público `light`/`sepia`/`dark` (tokens `canvas`, `surface`, `subtle`, `hairline`, `primary`, `secondary`, `onbrand`, `brandPrimary`, `brandPrimaryHover`, `brandSecondary`, `brandAccent`), paleta do admin (`.jp-admin-studio`: `bg`, `surface`, `surfaceMuted`, `border`, `text`, `textMuted`, `accent`, `accentHover`, `onAccent`), fontes (`serif`/`sans` ∈ `source-serif-4` | `ibm-plex-sans` | `system`) e marca (`logoLightAssetId`, `logoDarkAssetId`, `logoAltPt`, `logoAltIt`, `faviconAssetId`).
- Default = `DEFAULT_UI_THEME`, que espelha `docs/design/tokens.css` (o arquivo continua sendo o fallback estático; nenhum token é duplicado/renomeado lá).
- Entrega: `buildThemeCss(theme)` monta CSS vars com seletor `:root:root` (dobra a especificidade para vencer `@theme static` e `:root[data-theme=...]` sem `!important`), injetado em `<style nonce>` no `<head>` de `src/app/[locale]/layout.tsx` (a CSP já permite `style-src 'self' 'unsafe-inline'`). O bloco `.jp-admin-studio.jp-admin-studio` (0,2,0) recebe só as vars `--admin-*`: vence o bloco claro de `tokens.css` e preserva os blocos Sépia/Escuro do design system (a paleta configurável do admin é uma só; os temas de leitura do Estúdio seguem com os tokens AA estáticos). Rota `GET`/`PUT /api/admin/theme` (`content:manage_site_ui`).
- Save valida contraste (`findContrastViolations`: ≥ 4.5 texto, ≥ 3.0 UI não-textual) e recusa com 422 listando os pares violados.
- Favicon: `generateMetadata` emite `icons.icon = /api/media/<faviconAssetId>` quando configurado (senão mantém `src/app/icon.svg`). Logo: `<img>` com `/api/media/<assetId>` (claro/escuro conforme `data-theme`).
- Uploads reutilizam a biblioteca de mídia existente (`POST /api/admin/media/upload`); formatos: PNG, WEBP e **SVG ≤ 1 MB**, com SVG **sanitizado no servidor** (whitelist de elementos/atributos; remove script/foreignObject/on*/href externo) antes de persistir.

### 5. Permissões

- `content:manage_pages` (ADMIN, EDITOR) e `content:manage_site_ui` (ADMIN) — ambas com exigência de 2FA para ADMIN.

## Consequências

- +1–3 queries leves por request (textos/tema/menus) com índices primários/`(area, position)`; respostas seguem dinâmicas (`headers()` já torna o layout dinâmico).
- Textos/tema/menus continuam versionados no Git como default; o banco guarda apenas overrides.
- Nenhuma URL pública muda; fallback garante que um banco sem seed se comporte exatamente como hoje.

## Alternativas Consideradas

- **CMS headless externo** — overhead e acoplamento para 4 telas; rejeitado (mesma conclusão da ADR-0001).
- **Editar JSON/CSS e redeployar** — não atende "configurável no admin"; rejeitado.
- **CSS vars com `!important`** — funcionaria, mas polui o cascade; preterido pelo seletor `:root:root`.
