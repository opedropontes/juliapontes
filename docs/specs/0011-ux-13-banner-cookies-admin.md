---
feature: "UX-13: Banner de cookies suprimido no Estúdio Administrativo"
issue: "#150"
status: implemented
risco: baixo
---

# UX-13 — Banner de consentimento de cookies suprimido no Estúdio Administrativo

## Contexto e intenção
A auditoria UI/UX v3 (`docs/design/admin-uiux-audit-v3.md`, §3, UX-13) encontrou o banner de
consentimento de cookies (`complementary "Aviso de privacidade…"`) em **34/34** telas do Estúdio
Administrativo, sobrepondo a última linha das tabelas (e "quebrando" em Leads por causa do estouro
horizontal de UX-01). O Estúdio é uma **ferramenta interna autenticada** que só usa cookies
essenciais (sessão e a própria preferência `jp_consent`): não há mídia externa, analytics nem
marketing em `/admin/**`. A decisão é **não renderizar o banner no Estúdio**, mantendo-o inalterado
no site público e na Área do Aluno (que continuam com o consentimento ANPD/GDPR e a reserva de
espaço `--jp-cookie-banner-h`).

## User Scenarios & Testing

### User Story 1 — Estúdio sem banner sobrepondo tabelas (Priority: P2)
Como admin, quero usar o Estúdio sem o banner de cookies cobrindo a última linha das tabelas, porque
o Estúdio é uma ferramenta interna que só usa cookies essenciais — sem perder o consentimento
ANPD/GDPR no site público e na Área do Aluno.

**Acceptance Scenarios**:
1. **Given** um admin autenticado sem o cookie `jp_consent`, **When** abre `/pt/admin` (ou qualquer
   subrota `/pt/admin/**`), **Then** não existe landmark `complementary` com o rótulo do banner de
   cookies e a variável `--jp-cookie-banner-h` não é publicada (o documento não reserva espaço).
2. **Given** um visitante sem o cookie `jp_consent`, **When** abre uma rota pública (`/pt`,
   `/pt/gratis`, `/pt/newsletter`), **Then** o banner continua visível com as 3 ações simétricas
   (Aceitar todos · Recusar não essenciais · Gerenciar preferências) e a reserva de espaço
   `--jp-cookie-banner-h` inalterada.
3. **Given** um visitante navega de uma rota pública para `/admin` e depois volta ao site, **When** a
   rota muda no cliente, **Then** o banner some ao entrar no Estúdio e reaparece ao voltar ao site
   (enquanto não houver decisão).
4. **Given** os caminhos `/administracao`, `/admin-x`, `/aluno/admin` e `/`, **When** a regra de
   escopo é avaliada, **Then** eles NÃO são tratados como Estúdio (o prefixo exige `/admin` exato ou
   `/admin/…`).
5. **Given** `UIUX_SHOTS=1 npx playwright test tests/e2e/admin-uiux-screens.spec.ts --project=chromium`,
   **When** a auditoria mede as 34 rotas em 1600 e 1280, **Then** `metrics.json` tem
   `cookieBannerLandmarks: 0` em todas as medições (antes: banner em 34/34 telas).

## Requirements
- **FR-001**: `src/components/privacy/CookieConsentProvider.tsx` MUST NOT renderizar o banner de
  consentimento (`<aside>` com `aria-label` de cookies → `complementary`) em nenhuma rota do Estúdio
  — caminho `/admin` ou `/admin/…` (sem prefixo de idioma, como devolvido pelo `usePathname` de
  `@/i18n/navigation`) — mesmo sem o cookie `jp_consent`; o site público e a Área do Aluno MUST manter
  o comportamento atual (banner sem decisão válida, expiração de 180 dias, desaparece após decidir,
  reserva `--jp-cookie-banner-h` e `<dialog>` de preferências com as 3 ações simétricas).
- **FR-002**: A decisão de visibilidade MUST viver em funções puras
  (`isAdminStudioPath` e `shouldRenderCookieBanner` em
  `src/components/privacy/cookie-banner-visibility.ts`) que: tratam `/admin` e `/admin/…` como
  Estúdio e `/administracao`, `/admin-x`, `/aluno/admin`, `/` e caminho vazio/nulo como público; nunca
  renderizam com `hydrated=false` (SSR/primeira pintura); suprimem com decisão válida em qualquer
  rota; voltam a mostrar no site público quando a decisão expira (> 180 dias) ou muda a versão da
  política.
- **FR-003**: E2E: `tests/e2e/admin-studio.spec.ts` MUST provar que, num fluxo autenticado sem
  `jp_consent`, `/pt/admin` e uma subrota do Estúdio (ex.: `/pt/admin/site/artigos`) não têm
  `complementary` de cookies nem `--jp-cookie-banner-h`, enquanto uma rota pública do mesmo fluxo
  (`/pt/gratis`) continua com o banner visível; `tests/e2e/admin-uiux-screens.spec.ts` MUST coletar
  `cookieBannerLandmarks` em `metrics.json` (0 em 34 rotas × 2 viewports).
- **FR-004**: `docs/design/design-system.md` §6 MUST registrar a decisão — no Estúdio (`/admin/**`,
  ferramenta interna com apenas cookies essenciais) o banner de consentimento não é renderizado em
  `/admin/**`, com guarda `tests/unit/cookie-banner-admin-guard.test.ts` + e2e `admin-studio`; a guarda
  MUST reprovar: (a) o provider sem `usePathname` de `@/i18n/navigation` ou sem chamar a função pura;
  (b) a regra de prefixo aceitando caminhos vizinhos (`/administracao`, `/admin-x`); (c) o DS ou o
  e2e sem a regra.

## Success Criteria
- **SC-001**: `tests/unit/cookie-banner-admin-guard.test.ts` verde; `tests/contract/spec-traceability.test.ts`
  verde para a spec `ux-13-banner-cookies-admin`; `npx vitest run`, `npm run lint`,
  `npm run typecheck`, `npm run build`, a integração e os e2e `admin-studio` (+ axe nos 3 temas),
  `content-and-privacy` e os demais specs de admin verdes.
- **SC-002**: `UIUX_SHOTS=1` (`tests/e2e/admin-uiux-screens.spec.ts`) regenera `metrics.json` com
  `cookieBannerLandmarks: 0` nas 34 rotas × 2 viewports (68 medições; antes o banner aparecia em
  34/34 telas), `smallTargets` vazio, `hasPageOverflowX` 0, `h1Count` 1 em 34/34 e os 102 scans axe
  em 0 violações moderate+.

## Edge Cases & Errors
- `/admin` (raiz) e `/admin/` (barra final) contam como Estúdio; `/administracao`, `/admin-x`,
  `/aluno/admin` e `/` não.
- O `usePathname` de `@/i18n/navigation` devolve o caminho **sem locale** (`/pt/admin/site/artigos` →
  `/admin/site/artigos`); `/pt/admin` nunca chega à função pura (o hook remove o prefixo).
- `pathname` nulo ou vazio (fora do contexto do App Router) → tratado como público (o banner segue a
  regra normal, sem crash).
- SSR / primeira pintura (`hydrated=false`): o HTML não contém o banner em rota alguma (comportamento
  atual preservado — o banner só aparece depois de hidratar).
- Decisão válida (`jp_consent` na versão vigente e com menos de 180 dias) → banner suprimido em
  qualquer rota.
- Decisão expirada (> 180 dias) ou versão de política diferente → banner volta no site público; no
  Estúdio continua suprimido.
- Caminho não-admin que só começa com `/admin` por prefixo de string (`/administracao`) → não é
  Estúdio.
- Transição client-side público ↔ Estúdio: `showBanner` recalcula e o efeito de
  `--jp-cookie-banner-h` limpa a reserva ao entrar no Estúdio e a republica ao voltar ao site.
- Redirecionamento de não autenticado `/pt/admin` → `/pt/entrar?next=admin`: a página de login é
  pública e mantém o banner (não é uma tela do Estúdio).
- O `<dialog>` de preferências continua no DOM (fechado, inerte e fora da árvore de acessibilidade);
  nenhum gatilho o abre em `/admin/**`.

## Constraints
- Sem dependências novas, tokens novos ou texto de UI novo (i18n inalterado); sem mudança de
  API/contrato HTTP; só um hook novo (`usePathname` de `@/i18n/navigation`) no provider.
- Não alterar o site público nem a Área do Aluno; guardas existentes (design tokens, i18n, a11y
  residual, `cookie-banner-space-guard`) continuam verdes.

## Out of Scope
- Demais achados da auditoria UX v3 (UX-15, UX-16, UX-19, UX-21, UX-23 — cards T-H3..T-H7) e a dívida
  `DT-11`.
- Mudar o banner no site público/Área do Aluno (layout, copy, paridade visual, prazos, modal) ou
  remover o `<dialog>`/`POST /api/privacy/consent`.
- Criar gatilho de "preferências de cookies" dentro do Estúdio (o rodapé com
  `CookiePreferencesTrigger` é do site público).

## Test Plan (derivado da spec → TDD)

| FR | Tipo | Arquivo de teste (previsto) |
|---|---|---|
| FR-001 | unit | `tests/unit/cookie-banner-admin-guard.test.ts` |
| FR-001 | e2e | `tests/e2e/admin-studio.spec.ts` |
| FR-002 | unit | `tests/unit/cookie-banner-admin-guard.test.ts` |
| FR-003 | e2e | `tests/e2e/admin-studio.spec.ts` |
| FR-003 | e2e | `tests/e2e/admin-uiux-screens.spec.ts` |
| FR-004 | unit | `tests/unit/cookie-banner-admin-guard.test.ts` |

> Cada arquivo de teste começa com `// Spec: docs/specs/0011-ux-13-banner-cookies-admin.md`; cada teste
> cita `// FR-###` e descreve comportamento. A prova de runtime é o e2e `admin-studio` (sem
> `jp_consent`, `/pt/admin` sem `complementary` de cookies × `/pt/gratis` com banner) e a auditoria
> opt-in `tests/e2e/admin-uiux-screens.spec.ts` (`UIUX_SHOTS=1` → `metrics.json`
> `cookieBannerLandmarks`).

## Clarifications (Gate 1)
- [x] NEEDS CLARIFICATION: suprimir o banner em `/admin/**` ou ancorá-lo sem sobrepor conteúdo? →
  resolvida: **suprimir** no Estúdio — ferramenta interna autenticada com apenas cookies essenciais
  (sessão + `jp_consent`; nenhuma mídia externa/analytics/marketing em `/admin/**`), que é o critério
  de aceite da auditoria §3 UX-13 ("nenhum `complementary` de cookies em `/admin/**`"); o site
  público e a Área do Aluno seguem com o banner e a reserva `--jp-cookie-banner-h`.
- [x] NEEDS CLARIFICATION: o `<dialog>` de preferências continua renderizado em `/admin/**`? →
  resolvida: sim (fechado, inerte, fora da árvore de acessibilidade; nenhum gatilho o abre no
  Estúdio). Só o banner (1ª camada, `complementary`) é suprimido — mudança mínima.
- [x] NEEDS CLARIFICATION: como detectar a rota do Estúdio no cliente? → resolvida: `usePathname` de
  `@/i18n/navigation` (devolve o caminho sem prefixo de locale) + funções puras
  `isAdminStudioPath`/`shouldRenderCookieBanner`; o banner já só renderiza após hidratar
  (`hydrated`), então o SSR não muda.
