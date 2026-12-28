# Triagem dos achados do OWASP ZAP Baseline (juliapontes#75)

Triagem dos achados **MÉDIO** e **BAIXO** do scan DAST de runtime do card #75 (workflow
`.github/workflows/dast.yml`, imagem ZAP fixada por digest) — issue
[#75](https://github.com/opedropontes/juliapontes/issues/75), follow-up no card `t_32334f7d`.
Os alertas **INFO** só são anotados (não bloqueiam e não têm ação).

- **Scan de referência:** OWASP ZAP `2.16.1` (`ghcr.io/zaproxy/zaproxy@sha256:7840969c7c9fead565bf9734b12f49f6886db90b1d35b1f74d79710bbd081dab`), `zap-baseline.py -m 2 -I -s`, alvo local `http://host.docker.internal:3300` (app Next 16.5.3 standalone + PostgreSQL 16/pgvector com seed). Relatório real: `dast-reports/report_json.json` (gitignored; artifact `dast-zap-report`).
- **Placar do relatório:** 1 site, 14 alertas distintos (12 regras; a regra 10049 aparece em 3 variantes), **129 instâncias**: ALTO **0**, MÉDIO **2**, BAIXO **3**, INFO **9**; 55 regras PASS. Gate `scripts/ops/dast-gate.mjs` → exit 0 (hoje só ALTO reprova).
- **Data da triagem:** 2026-12-28 (UTC).
- **Perfil:** `sec` (AppSec/QA). Nenhum arquivo de `src/` ou `tests/` foi alterado.

## Resumo das decisões

| Risco | Regra | Alerta | Instâncias | Decisão | Registro |
| :--- | :---: | :--- | :---: | :--- | :--- |
| MÉDIO | 10038 | Content Security Policy (CSP) Header Not Set | 17 | **Risco aceito** — o diagnóstico do card está incorreto: as respostas do `/_next/image` **têm** CSP; os 17 casos são **404 HTML** fora do matcher do proxy | [DT-06](../planning/dividas-tecnicas.md) |
| MÉDIO | 10055 | CSP: style-src unsafe-inline | 14 | **Risco aceito** — `script-src` com nonce + `'strict-dynamic'`; zero `<style>` nas 14 rotas públicas varridas (única exceção: `<style>` injetado em runtime pelo Tiptap no editor admin); os `style=` são só os fixos do `next/image fill` | [DT-07](../planning/dividas-tecnicas.md) |
| BAIXO | 10010 | Cookie No HttpOnly Flag | 11 | **Risco aceito (sem ação)** — `NEXT_LOCALE=pt/it` é preferência de idioma, não credencial; nenhum JS lê o cookie | este documento |
| BAIXO | 90004 | Insufficient Site Isolation Against Spectre | 12 | **Risco aceito (sem ação)** — COEP `require-corp` quebraria os embeds permitidos (YouTube/Spotify/SoundCloud/Deezer/Turnstile); COOP já é `same-origin-allow-popups` por causa de popups de checkout | este documento |
| BAIXO | 10116 | ZAP is Out of Date | 1 | **Risco aceito (sem ação)** — imagem pinada por digest (determinismo); alerta é sobre o scanner, não sobre o app | este documento |

---

## 10038 — Content Security Policy (CSP) Header Not Set (MÉDIO, 17 instâncias)

### O que o relatório mostra

As 17 instâncias são:

| Grupo | URLs no relatório | Qtde |
| :--- | :--- | :---: |
| Raiz, caminho mutilado | `GET /%2Fimages%2Feditorial%2Fjulia-portrait.jpg&w={640,750,828,1080}&q=75` | 4 |
| `/pt`, caminho mutilado (florence) | `GET /pt/%2Fimages%2Feditorial%2Fflorence-blog.jpg&w={640,750,828,1080,1920}&q=75` | 5 |
| `/pt`, caminho mutilado (julia) | `GET /pt/%2Fimages%2Feditorial%2Fjulia-portrait.jpg&w={640,750,828,1080,1200,2048,3840}&q=75` | 7 |
| API | `GET /api` | 1 |

> ⚠️ **O diagnóstico do card ("respostas do otimizador `/_next/image` sem CSP") não se
> confirma.** Nenhuma URL `/_next/image` aparece no relatório, e a resposta real do
> otimizador tem CSP. A conclusão abaixo corrige o diagnóstico e decide sobre a causa real.

### Verificação 1 — o otimizador de imagem TEM CSP

Requisição real contra o build standalone (`next 16.5.3`):

```http
GET /_next/image?url=%2Fimages%2Feditorial%2Fjulia-portrait.jpg&w=640&q=75 HTTP/1.1
Accept: image/avif,image/webp,image/*,*/*;q=0.8

HTTP/1.1 200 OK
Content-Type: image/webp
Content-Security-Policy: script-src 'none'; frame-src 'none'; sandbox;
Cache-Control: public, max-age=14400, must-revalidate
```

> Nota (follow-up do gate Lighthouse, `/pt` TBT 850 ms): o otimizador passou a servir
> **somente WebP** (`next.config.ts` → `images.formats: ["image/webp"]`); o mesmo teste
> com `Accept` incluindo `image/avif` agora recebe `Content-Type: image/webp`.

E a regra 10038 só olha respostas **HTML** (e não-redirecionamentos). Evidência no bytecode da
regra instalada na imagem (`pscanrules-release-69.zap`,
`ContentSecurityPolicyMissingScanRule.scanHttpResponseReceive`):

```text
0: getResponseHeader()
9: invokevirtual HttpResponseHeader.isHtml()Z
12: ifeq 28
19: getStatusCode()
22: invokestatic HttpStatusCode.isRedirection(I)Z
12/25: if não-for-HTML ou for redirect → só alerta se getAlertThreshold() == LOW
```

Ou seja: uma resposta `image/webp` (ou `image/avif`) **nunca** dispara 10038 (a documentação do ZAP diz o
mesmo: "Redirects and non-HTML responses are ignored except at the Low threshold").

### Verificação 2 — de onde vieram as 17 URLs mutiladas

O `srcset` do `next/image` é `/_next/image?url=%2Fimages%2Feditorial%2F…jpg&w=640&q=75 640w, …`.
O spider do ZAP (classe `SpiderHtmlParser`, `SRCSET_PATTERN = "[^\"'=\\s,]+\\.[^\\s,]+"`)
extrai o trecho **depois do `=` de `url=`** — a classe de caracteres exclui `=` — e resolve
como URL relativa à página:

```text
/_next/image?url=%2Fimages%2Feditorial%2Fjulia-portrait.jpg&w=1080&q=75
                 └─ match do SRCSET_PATTERN ───────────────────────────────┘
→ http://host.docker.internal:3300/pt/%2Fimages%2Feditorial%2Fjulia-portrait.jpg&w=1080&q=75
```

É um artefato de parsing do spider (o scanner nunca pediu o otimizador de imagem de fato). As
URLs mutiladas, por conterem `.jpg` no caminho, caem na página **404 HTML** — e é essa
resposta que aparece sem CSP.

### Verificação 3 — onde falta CSP de verdade (causa raiz)

`src/proxy.ts:43-45` usa o matcher padrão do Next para middleware:

```ts
export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
```

Path com ponto (`.*\..*`) ou sob `/api` **não passa** pelo `proxy`, logo não recebe a CSP
por requisição com nonce de `src/infrastructure/security/csp.ts`. O `next.config.ts:70-77`
aplica os demais headers a `/(.*)`, mas deliberadamente não define CSP estática (a política é
por requisição no proxy; `tests/unit/next-config-security.test.ts:25-31` garante isso).

Reprodução (build real, `APP_URL=http://127.0.0.1:3311`):

| Requisição | Status | Content-Type | CSP? |
| :--- | :---: | :--- | :--- |
| `GET /pt` | 200 | `text/html` | ✅ CSP completa com `'nonce-…'` |
| `GET /pt/nao-existe` (404 que passa pelo proxy) | 404 | `text/html` | ✅ CSP + nonce aplicado (13 ocorrências de `nonce=` no HTML) |
| `GET /pt/x.jpg` (404 com ponto no caminho) | 404 | `text/html` | ❌ sem CSP |
| `GET /api` e `GET /api/inexistente` | 404 | `text/html` | ❌ sem CSP |
| `GET /_next/image?url=…&w=640&q=75` | 200 | `image/webp` | ✅ `script-src 'none'; frame-src 'none'; sandbox;` |
| `GET /sitemap.xml`, `/robots.txt` | 200 | `application/xml` / `text/plain` | — (não-HTML; a regra 10038 ignora) |

Os demais headers de segurança **estão** nessas 404 (`Strict-Transport-Security`,
`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`,
`Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`) — falta
somente a CSP.

### Verificação 4 — há vetor de injeção nessas 404?

Não foi encontrado. A página é o 404 estático `src/app/global-not-found.tsx` (React puro;
sem `dangerouslySetInnerHTML`). O caminho/query aparece apenas dentro do payload RSC
(`<script>self.__next_f.push([1,"…"])</script>`), serializado. Sondas contra o servidor local:

- caminho `…/a.jpg%22%3B…` e `…/b.jpg%3Cscript%3E…%3C%2Fscript%3E` → payload mantém
  `%22`/`%3C…%3E` percent-encoded; nenhum `"`, `<` ou `</script>` cru no HTML;
- `GET /pt/cursos?idioma=" autofocus onfocus="alert(1)` → 200, nenhum dos valores crus em
  atributo (o `idioma` é validado por enum; ver INFO 10031).

Sem vetor de injeção demonstrado, a ausência de CSP nessas respostas é **defesa em
profundidade em página de erro**, não uma vulnerabilidade explorável — mas continua sendo um
resíduo real (os `<script>` inline do 404 não têm nonce e, sem CSP, qualquer injeção futura
executaria).

### Decisão

**Risco aceito** → `DT-06` em [`docs/planning/dividas-tecnicas.md`](../planning/dividas-tecnicas.md).

- **Por que não corrigir agora:** o fix exige mexer no matcher do `proxy` (não pode incluir
  `/api` — o `next-intl` redirecionaria para `/pt/api/...`) ou criar CSP estática para
  caminhos com ponto/`/api` em `next.config.ts` sem colidir com a CSP por requisição (duas
  CSPs são interceptadas pelo browser e a estática quebraria os scripts com nonce). É mudança
  de runtime fora do escopo deste card e com risco de regressão em `/api/**` e em rotas de
  página; o retorno de segurança é defesa em profundidade sem vetor demonstrado.
- **Gatilho objetivo (DT-06):** cobrir antes de baixar o nível de bloqueio do DAST de ALTO
  para MÉDIO (`BLOCKING_RISK_CODE` em `scripts/ops/dast-gate.mjs`, decisão do dono), ou se
  surgir rota de página com ponto no slug, ou se a página 404 passar a renderizar entrada do
  usuário.
- **Fora do escopo (não tocado):** `.github/workflows/dast.yml` e `scripts/ops/dast-gate.mjs`.

---

## 10055 — CSP: style-src unsafe-inline (MÉDIO, 14 instâncias)

### O que o relatório mostra

14 páginas HTML (`/`, `/it/{2fa,admin,aluno,conta}`, `/pt`, `/pt/{2fa,admin,aluno,conta,cookies,privacidade,termos}`, `/pt/entrar?next=%2Faluno`) com:

```text
style-src 'self' 'unsafe-inline'; script-src 'self' 'nonce-…' 'strict-dynamic' https://challenges.cloudflare.com
```

### O que o app realmente emite

Varredura das 14 rotas principais no build de produção (`/pt`, `/it`, `/pt/entrar`,
`/pt/cadastro`, `/pt/cookies`, `/pt/privacidade`, `/pt/termos`, `/pt/cursos`, `/pt/blog`,
`/pt/aluno`, `/pt/admin`, `/pt/conta`, `/pt/2fa`, `/pt/redefinir-senha`):

| Medida | Resultado |
| :--- | :--- |
| Elementos `<style>` inline | **0** em todas as rotas |
| Atributos `style="…"` | 2 na home (`/pt` e `/it`), 6 em `/pt/cursos`, 3 em `/pt/blog`; 0 nas demais |
| Conteúdo dos `style=` | sempre a mesma string fixa do `next/image fill`: `position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;color:transparent` |
| `style={{ … }}` em `src/` | **0** ocorrências |
| HTML do usuário (`dangerouslySetInnerHTML`) | só `ThemeInitScript` (constante) e JSON-LD via `serializeJsonLd`, que escapa todo `<` para `\u003c` (`src/domain/shared/json-ld.ts:17-23`) |

> **Exceção que só aparece autenticado:** no painel admin, o Tiptap (`@tiptap/core` `Editor` →
> `createStyleTag`, `injectCSS` ligado por padrão) injeta um `<style>` no `<head>` em runtime.
> Essas rotas exigem login e não entraram no crawl do baseline; o componente
> `src/components/admin/EditorialTiptapEditor.tsx:89` não configura `injectNonce`, então esse
> `<style>` hoje depende do `'unsafe-inline'` de `style-src`. O conteúdo é CSS fixo da
> biblioteca (não é dado do usuário). Qualquer endurecimento para `style-src 'self'` precisa
> ligar `injectNonce` (o Tiptap aceita) ou validar o editor.

### Análise de risco

- `script-src` **não** tem `'unsafe-inline'` (nonce por requisição + `'strict-dynamic'`;
  coberto por `tests/unit/csp.test.ts:75-94` e conferido no header real). É a diretiva que
  mitiga execução de XSS; `style-src` não executa JavaScript.
- `'unsafe-inline'` em `style-src` permitiria, no máximo, injeção de CSS **se** existisse um
  sink de HTML. Não existe: o conteúdo editorial é renderizado por React puro
  (`src/components/editorial/RichContentRenderer.tsx:276` — "zero `dangerouslySetInnerHTML`").
- Exfiltração via CSS (`url(https://atacante/…)`, `@import`, `@font-face`) é barrada por
  `img-src 'self' data: blob:` e `font-src 'self'`; `default-src 'self'` fecha o resto.
- `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'` e `form-action 'self'`
  estão na mesma CSP.

### Por que não dá para simplesmente tirar o `'unsafe-inline'`

- Nonce **não** se aplica a atributos `style="…"` — remover `'unsafe-inline'` de `style-src`
  quebra o posicionamento do `next/image fill` (os `style` do React/imagens ficam bloqueados).
- Hash de estilo só funciona para `<style>` inline (não há nenhum) e, para atributos, exigiria
  `'unsafe-hashes'` + um hash por valor — o que trocaria o alerta 10055-6 por 10055-8
  (`style-src unsafe-hashes`).

### Caminho de endurecimento recomendado (DT-07)

Separar as diretivas CSP3:

```text
style-src 'self'; style-src-attr 'unsafe-inline'
```

- Mantém os `style="…"` (atributos) do `next/image fill`, mas **bloqueia** elementos `<style>`
  inline e CSS inline em `<link>`/elementos — reduz a superfície de injeção de CSS.
- Evidência de que o ZAP para de acusar (bytecode do add-on instalado): a regra 10055 usa
  `PolicyInOrigin.allowsUnsafeInlineStyle()` → `Policy$InlineType.Style` mapeia para
  `FetchDirectiveKind.StyleSrcElem` → `Policy.getGoverningDirectiveForEffectiveDirective`
  cai no `style-src` quando não há `style-src-elem`, e `style-src-attr` não é consultado.
- Requer alteração em `src/infrastructure/security/csp.ts:65`, atualização de
  `tests/unit/csp.test.ts:96-99`, ligar `injectNonce` no Tiptap do painel admin
  (`src/components/admin/EditorialTiptapEditor.tsx:89`) e verificação do layout em Playwright
  (Chromium/WebKit/Firefox — `style-src-attr` é suportado desde Chrome 75, Firefox 108 e
  Safari 15.4).

### Decisão

**Risco aceito** → `DT-07` em [`docs/planning/dividas-tecnicas.md`](../planning/dividas-tecnicas.md).

- **Justificativa:** sem sink de HTML/CSS controlado pelo usuário; `script-src` já é
  nonce+`'strict-dynamic'`; os únicos estilos inline são atributos fixos do framework; a
  exfiltração externa via CSS é bloqueada por `img-src`/`font-src 'self'`.
- **Gatilho objetivo (DT-07):** adotar `style-src 'self'; style-src-attr 'unsafe-inline'`
  antes de baixar o gate do DAST para MÉDIO, ou se alguma página passar a emitir `<style>`
  inline/estilo controlado por conteúdo.

---

## 10010 — Cookie No HttpOnly Flag (BAIXO, 11 instâncias)

- **Observado:** `Set-Cookie: NEXT_LOCALE=pt|it; Path=/; SameSite=lax` (cookie de sessão, sem
  `HttpOnly`, `Secure` nem `Max-Age`), emitido pelo middleware do `next-intl` 4.17.5
  (`syncCookie`) nas navegações de página.
- **Por que é aceitável:** o valor é apenas o idioma preferido (`"pt"`/`"it"`), não é
  credencial nem identificador de sessão. Os cookies de autenticação do projeto são
  `HttpOnly`, `SameSite=Lax`, `Path=/` e `__Host-`+`Secure` em HTTPS de produção (ver
  `docs/handoffs/fase-03-identidade-auth-2fa-lgpd.md`). Nenhum código cliente lê
  `NEXT_LOCALE` (`document.cookie` só é usado para o cookie de consentimento em
  `src/components/privacy/CookieConsentProvider.tsx:43-46`).
- **Nota de implementação:** o `next-intl` 4.17.5 espalha as opções de `localeCookie` em
  `cookies.set(...)`; `httpOnly: true`/`secure: true` seriam possíveis via
  `src/i18n/routing.ts` se necessário no futuro. Não feito: BAIXO, sem ação (card).

**Decisão:** risco aceito, sem ação.

## 90004 — Insufficient Site Isolation Against Spectre (BAIXO, 12 instâncias)

- **Observado (6 URLs × 2 headers):** `Cross-Origin-Opener-Policy: same-origin-allow-popups`
  é sinalizado porque o ZAP só aceita `same-origin`; `Cross-Origin-Embedder-Policy` não é
  enviado (6 ocorrências, incluindo `/sitemap.xml`).
- **Por que não adotar COEP `require-corp`:** bloquearia os iframes permitidos na CSP
  (`frame-src` YouTube no-cookie, Spotify, SoundCloud, Deezer e o widget do Cloudflare
  Turnstile) e seus subrecursos, porque os provedores externos não enviam `CORP`/`COEP`. A
  variante `credentialless` tem suporte desigual (Safari) e risco sobre Turnstile/pagamento
  (Asaas). O app não usa `SharedArrayBuffer` nem timers de alta resolução — os únicos recursos
  que exigem cross-origin isolation; a Site Isolation padrão dos navegadores não depende de
  COEP.
- **Por que manter COOP `same-origin-allow-popups`:** há popups/janelas (`target="_blank"`)
  no checkout, agendamento, contato, área gratuita e painel admin
  (`CheckoutForm.tsx`, `StudentBookingClient.tsx`, `SiteFooter.tsx`, `contato/page.tsx`,
  `gratis/page.tsx`, `AdminStudioFrame.tsx`, `AdminDashboardClient.tsx`); `COOP: same-origin`
  romperia os fluxos de pagamento/login em nova aba. `same-origin-allow-popups` ainda isola o
  documento contra abridores remotos.
- **Gatilho:** só reavaliar se o app passar a usar cross-origin isolation (WASM threads /
  `SharedArrayBuffer`), decidindo com a matriz de embeds.

**Decisão:** risco aceito, sem ação.

## 10116 — ZAP is Out of Date (BAIXO, 1 instância)

- **Observado:** o ZAP 2.16.1 avisa que a própria versão está desatualizada.
- **Por que é esperado:** a imagem é fixada por **digest multi-arch**
  (`ghcr.io/zaproxy/zaproxy@sha256:7840969c…`) no `.github/workflows/dast.yml` para
  determinismo/reprodutibilidade; `:stable` é móvel e quebraria a comparação entre execuções.
- **Nota:** o alerta é sobre o scanner, não sobre o app. Se o gate algum dia descer o nível de
  bloqueio até BAIXO (hoje `BLOCKING_RISK_CODE = 3`, só ALTO), esta regra (e as demais BAIXO)
  passariam a reprovar e precisariam de allowlist/atualização do digest na mesma mudança.
  Atualizar o digest é PR próprio (não este card).

**Decisão:** risco aceito, sem ação.

---

## INFO — anotações (não bloqueiam, sem ação)

| Regra | Inst. | Observação |
| :--- | :---: | :--- |
| 10019 Content-Type missing | 10 | Respostas 307/308 de redirect do `next-intl` (`/2fa` → `/pt/2fa`) e `/api/` → `/api` não têm `Content-Type`; redirects não exigem. Benigno. |
| 10024 Sensitive info in URL / 10111 Auth request | 13 / 7 | Foram submissões do **próprio spider do ZAP** com credenciais sintéticas (`email=zaproxy%40example.com&password=ZAP`) via GET: os `<form>` dos componentes client de login/cadastro/reset não têm `method` (ex.: `src/components/auth/LoginForm.tsx:127-132`), então o default HTML é GET. O usuário real envia por `fetch` POST (`/api/auth/login`), com JS. Observação para o dev: um `method="post"` evitaria credenciais na URL se o JS falhar (não é achado do card). |
| 10027 Suspicious comments | 16 | Falsos positivos em chunks/HTML (`Admin`, `query`, `from`, `debug`). |
| 10031 User-controllable attribute | 4 | `?idioma=ITALIAN` aparece em `href` do filtro de catálogo (valor validado por enum). Sonda com payload não refletiu valor cru em atributo. |
| 10049 cache | 12 | Cache headers esperados: estáticos `max-age=31536000`; páginas `no-store`; redirects. Compatível com `Cache-Control` da aplicação. |
| 10109 Modern Web Application | 12 | Informativo. |

---

## Roteiro de validação manual

Pré-requisitos: build standalone e Postgres com seed (mesmo job do `.github/workflows/dast.yml`).
Para subir localmente (o build pode vir da árvore `feat/etapa4-infra-go-live`, com seed aplicado):

```bash
npm run build
APP_URL=http://127.0.0.1:3311 PORT=3311 HOSTNAME=127.0.0.1 \
  ASAAS_API_BASE_URL=https://api-sandbox.asaas.com/v3 node scripts/serve-standalone.mjs &
```

| # | Comando | Resultado esperado |
| :-: | :--- | :--- |
| 1 | `curl -sS -D - -o /dev/null http://127.0.0.1:3311/pt` | 200 + `content-security-policy` com `style-src 'self' 'unsafe-inline'`, `script-src 'self' 'nonce-…' 'strict-dynamic'`; `set-cookie: NEXT_LOCALE=pt; Path=/; SameSite=lax` |
| 2 | `curl -sS -D - -o /dev/null -H 'Accept: image/avif,image/webp,image/*,*/*;q=0.8' 'http://127.0.0.1:3311/_next/image?url=%2Fimages%2Feditorial%2Fjulia-portrait.jpg&w=640&q=75'` | 200 + `content-type: image/webp` + `content-security-policy: script-src 'none'; frame-src 'none'; sandbox;` |
| 3 | `curl -sS -D - -o /dev/null http://127.0.0.1:3311/pt/nao-existe` | 404 + CSP completa com nonce (404 que passa pelo proxy) |
| 4 | `curl -sS -D - -o /dev/null http://127.0.0.1:3311/pt/x.jpg` | 404 HTML **sem** CSP (resíduo DT-06, causado pelo matcher) |
| 5 | `curl -sS -D - -o /dev/null http://127.0.0.1:3311/api/inexistente` | 404 HTML **sem** CSP (resíduo DT-06) |
| 6 | `node scripts/ops/dast-gate.mjs dast-reports/report_json.json` | `ALTO: 0 · MÉDIO: 2 · BAIXO: 3 · INFO: 9 · instâncias: 129` e exit 0 |

Para reproduzir o relatório completo do ZAP, seguir o card `t_32334f7d` / workflow
`.github/workflows/dast.yml` (disparo manual). O relatório fica em `dast-reports/`
(gitignored) e é publicado como artifact `dast-zap-report`.

## Gates verificados (branch deste card)

Executados na árvore do card (`site-j-lia-pontes/t_32334f7d-…`, base `9ceef11`, `node_modules`
por junction da árvore principal — mesmos `package.json`/lock do Next 16.5.3):

| Gate | Resultado |
| :--- | :--- |
| `npx tsc --noEmit` | exit 0 |
| `npx eslint .` | exit 0 |
| `npx vitest run` | 66 arquivos / 381 testes passando |
