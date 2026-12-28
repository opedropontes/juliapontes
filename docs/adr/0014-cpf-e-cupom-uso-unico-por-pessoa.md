# ADR-0014 — CPF Obrigatório no Cadastro, CPF no Certificado e Cupom de Uso Único por Pessoa

- **Status:** Aceita (pré-go-live — itens 8 e 12 do PO)
- **Data:** 2026-12-28

## Contexto

- **Cursos livres** (educação não formal) não têm regulação nem atos autorizativos do MEC (LDB — Lei 9.394/1996, arts. 59 e 80; Decreto 5.154/2004; posição do MEC em 2026). Não existe lista legal obrigatória de campos de certificado; a boa prática aceita em processos seletivos inclui **nome completo + CPF**, curso, carga horária/período, conteúdo, instituição, local/data/assinatura e **código de verificação**.
- O CPF já era coletado no checkout (`users.cpfCnpjEncrypted`), mas não no cadastro e não existia no certificado.
- O PO pediu cupom com opção "uso único por pessoa".
- **Decisão do PO (28/12/2026):** exigir CPF **já no cadastro** de todo usuário (não apenas na emissão do certificado).

## Decisão

### 1. CPF obrigatório no cadastro

- `registerUserSchema` (`POST /api/auth/register`) recebe `cpf` obrigatório, validado por `isValidCpfOrCnpj` (`src/domain/billing/cpf-cnpj.ts`), e o `IdentityService.register` grava **apenas criptografado**: `users.cpfCnpjEncrypted = cipher.encrypt(stripDocumentDigits(cpf))`.
- `RegisterForm.tsx` ganha campo CPF com validação no blur (mesmo padrão do checkout) e erro `forms.validation.cpfCnpjInvalid`.
- **Exceções:** usuários criados por OAuth (Google) e legados podem ter `cpfCnpjEncrypted IS NULL`. Nesses casos: `/conta` mostra o campo CPF como obrigatório; `POST /api/checkout` responde `422 CPF_REQUIRED` e a emissão de certificado responde `lms.errors.cpfRequired` até o CPF ser preenchido via `PATCH /api/account/profile`.
- **Cliente criado pelo admin** (`POST /api/admin/clients`) exige CPF (validado e criptografado).
- LGPD: CPF nunca é logado, nem retornado em claro em APIs públicas; export LGPD segue o módulo identity.

### 2. Certificado

- `certificates.student_cpf_snapshot text` (dígitos, nullable para certificados antigos) é gravado na emissão; o PDF (`pdf-lib.adapter.ts`) imprime `CPF: 123.456.789-01` abaixo do nome.
- A **verificação pública** (`/api/certificates/verify/[verificationCode]`) expõe apenas a máscara `***.***.***-NN` (`maskCpf`), nunca o CPF completo.

### 3. Cupom de uso único por pessoa

- `coupons.single_use_per_person boolean NOT NULL DEFAULT false`.
- Nova tabela `coupon_redemptions` (`coupon_id`, `user_id`, `order_id`, `cpf_hash`, `created_at`):
  - unique `(coupon_id, user_id)` → impede reuso pelo mesmo usuário;
  - unique parcial `(coupon_id, cpf_hash) WHERE cpf_hash IS NOT NULL` → impede reuso pelo mesmo CPF (multi-conta);
  - `cpf_hash = sha256(cpf dígitos)` calculado no serviço de billing (`cipher.sha256Hex`), sem armazenar o CPF.
- **Fluxo:** na transação de criação do pedido (`pg-catalog-billing.repository.ts`, onde o cupom já é travado com `FOR UPDATE`), se `singleUsePerPerson`: consulta `coupon_redemptions` por `(coupon_id, user_id)` ou `(coupon_id, cpf_hash)` → `422 COUPON_INVALID` (`billing.errors.couponAlreadyUsedByCustomer`) se houver resgate; senão insere o resgate na mesma transação. Quando o pedido vai para `FAILED`/`CANCELED`/`REFUNDED`/`CHARGEBACK`, o resgate é removido (`DELETE ... WHERE order_id = $1`). O unique index impede corrida concorrente.
- Cupom com `single_use_per_person = false` mantém o comportamento atual (`maxUses` global).
- Admin: checkbox "Uso único por pessoa" no formulário de cupom e badge na lista.

## Consequências

- `coupon_redemptions` cresce conforme os usos de cupons *single-use*; pode ser purgada por retenção futura (não é dado pessoal em claro — só `cpf_hash`).
- Usuários OAuth sem CPF ficam bloqueados de checkout/certificado até completar o perfil (mensagem acionável).
- Certificados antigos permanecem válidos com `student_cpf_snapshot = NULL` (sem CPF no PDF).

## Alternativas Consideradas

- **CPF só na emissão do certificado** — decisão original do plano; alterada pelo PO em 28/12/2026 para CPF obrigatório no cadastro.
- **Resgate apenas por `user_id`** — burlável com contas-clone; o hash de CPF cobre esse caso sem guardar CPF na tabela de resgates.
- **Resgate criado só no webhook `PAID`** — abriria corrida entre dois pedidos pendentes do mesmo usuário; reservar na criação (e liberar em falha) é mais seguro.
