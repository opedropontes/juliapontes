# ADR-0012 — Gestão de Clientes e de Usuários do Admin

- **Status:** Aceita (pré-go-live — itens 5, 6 e 7 do PO)
- **Data:** 2026-12-28

## Contexto

- O Estúdio só listava "alunos" dentro da aba da Comercial (`listStudents`), não criava clientes e não distinguia **aluno** (com acesso) de **usuário gratuito**.
- Só existia troca de papel para usuários (`PATCH /api/admin/users/[userId]/role`); não havia convite, alteração de nome nem desativação de ADMIN/EDITOR.
- O `/conta` só oferecia logout e LGPD; não havia edição de perfil, nem campo de e-mail de contato (`users.phone` já existia).

## Decisão

### 1. Modelo de pessoas

- `users` ganha `contact_email text` e `disabled_at timestamptz`.
- **Cliente** = usuário com `role = STUDENT` e `anonymized_at IS NULL`.
- **Aluno** = cliente com ao menos um `entitlements.status = 'ACTIVE'`; **gratuito** = cliente sem entitlement ativo (calculado por `EXISTS` no SQL, sem coluna redundante).
- **Usuário do admin** = `role IN ('ADMIN', 'EDITOR')` não anonimizado.

### 2. Menu Clientes (`/admin/clientes`)

- Lista paginada com busca (`ILIKE` em nome/e-mail/telefone) e filtro `type = ALL | STUDENT | FREE`; detalhe com entitlements e pedidos resumidos.
- **Criar cliente manualmente**: contrato `createClientContractSchema` exige `name`, `email`, `cpf` (validado por `isValidCpfOrCnpj`, gravado criptografado em `users.cpfCnpjEncrypted`) e opcionais `phone`, `locale`. Cria `users` (role `STUDENT`, `password_hash NULL`) + token de reset de 24 h + e-mail de convite (mesmo provedor Resend do módulo identity) para o usuário definir a senha em `/{locale}/redefinir-senha?token=...`. E-mail duplicado → `409 CONFLICT`.
- **Liberar acesso à Área do Aluno** = matrícula manual num produto existente via `POST /api/admin/enrollments/manual` (`grantManualEnrollment`, já existente); revogar via `PATCH /api/admin/enrollments/[entitlementId]` (`ACTIVE`/`REVOKED`). Não há produto genérico "Área do Aluno" (decisão do PO em 28/12/2026).
- Permissão: `clients:manage` (ADMIN com 2FA).

### 3. Menu Usuários do admin (`/admin/usuarios`)

- `listAdminUsers`, `createAdminUser` (convite idem acima: token + e-mail), `updateAdminUser` (`name`, `role`, `disabled`).
- **Guardas:** ninguém pode desativar a si mesmo (`422 CANNOT_DISABLE_SELF`); não é possível desativar nem rebaixar o **último ADMIN ativo** (`409 LAST_ADMIN`).
- Desativar (`disabled_at = now`) revoga todas as sessões (`revokeAllUserSessions`) e o login/resolução de sessão passam a rejeitar `disabledAt !== null` (mesma checagem de `anonymizedAt !== null`).
- Permissão: `users:manage_team` (ADMIN com 2FA).

### 4. Perfil do usuário final (`/conta`)

- `PATCH /api/account/profile` para qualquer sessão autenticada: `name` (obrigatório), `contactEmail` (opcional, e-mail válido), `phone` (opcional, regex `^\+?[0-9 ()-]{8,20}$`) e `cpf` (obrigatório apenas se o usuário ainda não tem CPF — legados/OAuth; validado e gravado criptografado).
- `users.contact_email` é o **e-mail de contato** exibido no perfil; `users.email` continua sendo o e-mail de login.

## Consequências

- E-mails de convite reutilizam o template de redefinição de senha (MVP); nenhum e-mail novo de template é obrigatório agora.
- `disabled_at` afeta login por senha e sessões (defesa em profundidade), mas não apaga dados.
- O `CommercialStudentsPanel` (aba Alunos da Comercial) permanece; `/admin/clientes` é a visão completa de clientes.

## Alternativas Consideradas

- **Usar `role = STUDENT` como "cliente" numa tabela própria** — duplicaria identidade e quebraria LGPD/anonimização; rejeitado.
- **Senha temporária gerada pelo admin** — pior segurança e mais suporte; preterido pelo convite via token de reset.
- **Flag "Acesso Aluno" sem produto** — exigiria produto fictício e casos especiais de entitlement; rejeitado pelo PO.
