# Handoff — Fase 03: Módulo `identity` (Auth Argon2id, Sessões DB, Google OAuth, 2FA Admin, RBAC e LGPD)

- **Data:** 2026-12-26
- **Issue Relacionada:** [#4 — [Fase 3] Identidade, Sessões DB, OAuth Google, 2FA Admin (TOTP), RBAC e LGPD](https://github.com/opedropontes/juliapontes/issues/4)
- **Status:** Concluída e aprovada (commit na `main` e Issue `#4` fechada)

---

## 1. O que foi feito (Entregas e Validações)

1. **Esquema PostgreSQL & Migração Oficial (`drizzle/0001_identity_module.sql`):**
   - Enums `user_role` (`ADMIN`, `EDITOR`, `STUDENT`) e `locale` (`pt`, `it`);
   - Tabelas `users`, `sessions` (ID = SHA-256 hex do token opaco), `oauth_accounts`, `email_verification_tokens`, `password_reset_tokens`, `totp_credentials` (segredo AES-256-GCM + códigos de recuperação com HMAC), `audit_logs` (append-only sem PII), `consent_records` (append-only ANPD/Garante) e `auth_rate_limits` (anti-força-bruta persistido no PostgreSQL sem exigir Redis na OCI).
2. **Núcleo de Domínio Puro & Portas Hexagonais (`src/domain/`):**
   - `src/domain/shared/uuid.ts`: gerador **UUIDv7** (RFC 9562) sem dependências externas;
   - `src/domain/identity/password-policy.ts`: normalização de e-mail e política de senhas Unicode (`12–128` caracteres, maiúscula, minúscula e número);
   - `src/domain/identity/rbac.ts`: matriz explícita `(ADMIN, EDITOR, STUDENT) × PermissionAction` e `assertPermission()` exigindo **2FA ativo na sessão (`twoFactorVerifiedAt !== null`)** para qualquer ação administrativa de `ADMIN` (`403 TWO_FACTOR_REQUIRED`);
   - `src/domain/ports/identity-repository.port.ts` e `src/domain/ports/security.ports.ts`: portas puras para persistência, hashing, cifra, TOTP, OAuth, anti-bot, e-mail e rate limiting.
3. **Criptografia Nativa ARM64 & Adaptadores (`src/infrastructure/`):**
   - **`Argon2idPasswordHasher`:** usa `node:crypto` `argon2("argon2id", ...)` nativo do Node 24.7+/OpenSSL 3.5 (formato PHC `$argon2id$v=19$m=19456,t=2,p=1$...`, `timingSafeEqual`, **zero `node-gyp`/compilação C++ em `linux/arm64`**);
   - **`AesSecretCipherAdapter`:** AES-256-GCM versionado (`v1:<iv>:<tag>:<ct>`) e HMAC-SHA256 com chaves derivadas via HKDF;
   - **`Rfc6238TotpAdapter`:** TOTP RFC 6238 (6 dígitos, ±30s, Base32, `otpauth://`), 10 códigos de recuperação sem caracteres ambíguos e QR SVG gerado 100% localmente (`qrcode@1.5.4`);
   - **`GoogleOAuthAdapter` (PKCE S256 + `state` criptografado em cookie `HttpOnly`)**, **`CloudflareTurnstileAdapter`**, **`ResendEmailAdapter` bilíngue (`PT-BR`/`IT`)**, **`PgIdentityRepository`** e **`PgRateLimiterAdapter`**.
4. **Contratos Zod, Casos de Uso & APIs HTTP (`src/application/` + `src/app/api/`):**
   - Contratos `.strict()` em `src/application/contracts/identity.contracts.ts` e casos de uso em `src/application/identity/identity.service.ts` (rotação obrigatória do ID de sessão no login e na elevação 2FA, resposta uniforme em recuperação de senha contra enumeração, trilha em `audit_logs`);
   - 14 endpoints REST sob `/api/auth/**`, `/api/account/lgpd/{export,delete}` e `/api/admin/audit-logs`, protegidos por cookie `HttpOnly; SameSite=Lax; Path=/` (prefixo `__Host-` + `Secure` em HTTPS produção), guarda **Fetch Metadata (`Sec-Fetch-Site`) + `Origin`** contra CSRF, `Clear-Site-Data` em logout/exclusão e cabeçalhos `COOP`/`CORP`/`object-src 'none'` em `next.config.ts`.
5. **Telas Bilíngues (`PT-BR`/`IT`) Acessíveis & Zero Jargão Técnico (`src/app/[locale]/` + `src/components/`):**
   - Primitivos reutilizáveis (`Button`, `EditorialCallout`, `PasswordInput`, `TurnstileField`, `AuthPageShell`);
   - Páginas `/entrar`, `/cadastro`, `/verificar-email`, `/redefinir-senha`, `/2fa` (QR via `data:image/svg+xml` sem `dangerouslySetInnerHTML`), `/conta` (download LGPD JSON + exclusão/anonimização inline com reautenticação) e `/admin` (bloqueio RBAC + 2FA direto no Server Component);
   - Aderência ao **Modern Web Guidance**: `autocomplete` semântico, regras acima dos campos, `:user-invalid`, alternância de senha sem bloquear colagem e `inputMode="numeric"`.
6. **Pirâmide Completa de Testes (Todas as 4 Camadas Verdes):**
   - **Unitários + Contrato (`npm run test`):** 8 arquivos / **28 testes passando** (UUIDv7, Argon2id, AES-256-GCM, TOTP RFC 6238, matriz RBAC completa, todos os casos de uso de `IdentityService`, contratos Zod `.strict()` e paridade PT/IT + bloqueio de jargões técnicos);
   - **Integração Real PostgreSQL (`npm run test:integration`):** 2 arquivos / **3 testes passando** (cadastro → verificação de e-mail → bypass RBAC rejeitado → 2FA `ADMIN` com rotação de sessão → `audit_logs` → exportação e anonimização LGPD no Postgres 16 real);
   - **E2E + Acessibilidade (`npm run test:e2e`):** 3/3 testes passando em Chromium (`smoke.spec.ts` + `auth.spec.ts` completo cobrindo cadastro, cookie `HttpOnly`, bloqueio `/admin`, download LGPD, logout, login, exclusão LGPD, `/it/entrar` e auditoria `axe-core` WCAG AA com 0 violações críticas/sérias e 0 erros de console);
   - **Qualidade & Segurança:** `npm run lint` (`0` erros/avisos), `npm run typecheck` (`0` erros), `npm run build`, `npm run docs:api` (TypeDoc) e `npm audit --omit=dev` (**0 vulnerabilidades em produção**).

---

## 2. O que deu errado e como foi corrigido

1. **Dependência nativa `argon2` vs. Node 24 LTS ARM64:** em vez de instalar o addon C++ `argon2` (`node-gyp`), adotamos `crypto.argon2('argon2id')` nativo do **Node 24.7+/OpenSSL 3.5** (em formato PHC padrão), eliminando compilação nativa no Docker `linux/arm64` e atualizando `engines.node` para `>=24.7.0` e `@types/node` para `24.19.5`.
2. **React 19 `react-hooks/refs` em `TurnstileField.tsx`:** atualizar `onTokenRef.current` durante render disparou erro de lint; movido para `useEffect`.
3. **Semgrep SAST em QR SVG (`TwoFactorClient.tsx`):** substituído `dangerouslySetInnerHTML` por `<img src="data:image/svg+xml;charset=utf-8,...">`, zerando superfície de XSS.
4. **Falha no E2E local com `resolveCryptoSecrets`:** em `next start` local (`NODE_ENV=production` + `APP_URL=http://127.0.0.1:3100`), o fallback falhava antes de o `.env.local` ser recopiado. Ajustado para falhar fechado em qualquer produção real fora de loopback HTTP local (coberto por teste unitário em `tests/unit/env.test.ts`), mantendo produção HTTPS 100% fail-closed.
5. **Teste de integração de saúde afetado por heartbeat antigo de worker parado:** `tests/integration/health-db.integration.test.ts` foi tornado hermético para validar a tabela `system_heartbeats` e `checkDatabase()` independentemente do estado residual do worker local.

---

## 3. Lições Aprendidas e Pontos de Atenção para a Fase 4 (`#5` — Conteúdo Público, Blog Bilíngue, Área Gratuita e Consentimento de Cookies)

1. **A tabela `consent_records` já está criada e migrada** (`0001_identity_module.sql`): na Fase 4, basta implementar `POST /api/privacy/consent`, o cookie técnico `jp_consent` (6 meses / 180 dias), o banner simétrico ANPD/Garante e o componente `VideoPlayerFrame` (Click-to-Load YouTube) + teste E2E comprovando 0 rastreadores antes do aceite.
2. **Reutilizar os primitivos de `src/components/ui/`** (`Button`, `EditorialCallout`, `ReadingThemeControl`) e criar os blocos editoriais em `src/components/editorial/` alinhados ao FigCraft (`docs/design/juliapontes.figcraft` Página 03).
3. **Dívidas Técnicas revisadas (`docs/planning/dividas-tecnicas.md`):** `DT-01` e `DT-02` seguem `aberta`, sem novas dívidas abertas na Fase 3.

---

## 4. Como verificar

Pré-requisitos: `docker compose up -d`, `npm run db:migrate` e `npm run db:seed` para os itens 3 e 4 (ver [`README.md`](../../README.md#como-rodar-localmente)).

1. **Domínio, criptografia e contratos:** `npx vitest run tests/unit/security-primitives.test.ts tests/unit/rbac.test.ts tests/unit/identity-service.test.ts tests/contract/identity-contracts.test.ts tests/contract/i18n-parity.test.ts` → 5 arquivos / 26 testes verdes (UUIDv7, Argon2id, AES-256-GCM, TOTP RFC 6238, matriz RBAC com 2FA, casos de uso, contratos e i18n).
2. **Migração `0001`:** `grep -c 'CREATE TABLE' drizzle/0001_identity_module.sql` → `9` tabelas (`users`, `sessions`, `oauth_accounts`, `email_verification_tokens`, `password_reset_tokens`, `totp_credentials`, `audit_logs`, `consent_records`, `auth_rate_limits`).
3. **Integração PostgreSQL real:** `DATABASE_URL=$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-) npm run test:integration -- tests/integration/identity.integration.test.ts` → 1 teste verde (cadastro, verificação, RBAC direto, 2FA `ADMIN` com rotação de sessão, `audit_logs` e LGPD).
4. **E2E + `axe-core`:** `npm run test:e2e -- tests/e2e/auth.spec.ts` → 1 cenário verde (cadastro → conta → bloqueio `/admin` → exportação LGPD → logout → login → exclusão LGPD → `/it/entrar`).
5. **Telas:** com `npm run dev`, abrir `/pt/entrar`, `/pt/cadastro`, `/pt/redefinir-senha`, `/pt/verificar-email`, `/pt/2fa` e `/pt/conta` → páginas renderizam nos dois idiomas, sem erros de console.

---

## 5. Pendências e Dívidas Técnicas

Revisão de 2026-12-27 ([`dividas-tecnicas.md`](../planning/dividas-tecnicas.md)):

- `DT-01` e `DT-02`: `aberta`, sem gatilho atingido; nenhuma dívida nova aberta na Fase 3.
- **Pendências:** nenhuma aberta nesta fase; `/api/auth/**` e a matriz RBAC são reutilizados por `billing`, `lms` e `admin` nas fases seguintes.
- **Próxima fase:** Fase 4 (`#5` — Conteúdo Público, Blog Bilíngue, Área Gratuita e Consentimento de Cookies).
