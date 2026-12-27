# Handoff — Fase 06: Módulo `lms` (Área do Aluno EAD, PDF com Marca d'Água, Certificados Verificáveis, Quizzes, Dúvidas e Tarefas)

- **Data:** 2026-12-26
- **Issue Relacionada:** [#7 — [Fase 6] Área do Aluno (EAD), PDF com Marca d'Água, Certificados, Quizzes e Tarefas](https://github.com/opedropontes/juliapontes/issues/7)
- **Status:** Concluída e aprovada (commit na `main` e Issue `#7` fechada)

---

## 1. O que foi feito (Entregas e Validações)

1. **Dependência Auditada & Esquema PostgreSQL (`drizzle/0004_lms_module.sql`):**
   - Instalado `pdf-lib` (puro TypeScript/JS, 100% compatível com `linux/arm64` / Coolify e `0` vulnerabilidades no `npm audit --omit=dev`).
   - Adicionados enums (`comment_status`, `quiz_question_type`, `assignment_submission_status`) e **13 novas tabelas** (total de **39 tabelas** no projeto): `courses`, `modules`, `lessons`, `lesson_translations`, `lesson_attachments`, `lesson_progress`, `certificates`, `lesson_comments`, `quizzes`, `quiz_questions`, `quiz_attempts`, `assignments` e `assignment_submissions`.
   - Seed idempotente (`src/infrastructure/db/seed-lms.ts`) populando dois cursos EAD **independentes** (alinhados à regra de negócio de separar Italiano e Português): **Italiano Essencial (A1–A2)** (2 módulos, 3 aulas, apostila PDF com marca d'água, quiz interativo e tarefa prática) e **Português: Gramática, Leitura e Escrita Clara** (1 módulo, 2 aulas, caderno PDF, quiz e tarefa).
2. **Domínio Puro & Segurança (`src/domain/lms/`):**
   - `quiz-grading.ts`: correção determinística no servidor para múltipla escolha e preencher lacunas (normalização de acentos, caixa e espaços);
   - `file-validation.ts` (**STRIDE §1.5**): validação de assinatura binária real (**magic bytes**) para PDF, MP3, M4A, OGG, WebM e imagens + limite rígido de `15 MB` para envios de alunos e `25 MB` para marca d'água em PDF (rejeita scripts/ZIP/executáveis disfarçados);
   - `certificate-code.ts`: gerador legível e sem caracteres ambíguos (`JP-YYYY-XXXXXX`).
3. **Adaptadores & Casos de Uso (`src/infrastructure/pdf/`, `src/infrastructure/lms/`, `src/application/lms/`):**
   - `PdfLibAdapter` (`PdfProcessorPort`): aplica rodapé nominal discreto em todas as páginas de apostilas PDF (`<= 25 MB`) e gera certificado A4 paisagem editorial com código público e URL de verificação;
   - `CloudflareR2StorageAdapter`: estendido com `readObjectBytes` e `putObjectBytes` (AWS SigV4 nativo em produção e armazenamento seguro em desenvolvimento local);
   - `PgLmsRepository` & `LmsService`: verificação obrigatória de `Entitlement` ativo (`status = 'ACTIVE'` e não expirado) em todas as consultas e ações do aluno, limite de 1 nível de resposta em comentários, correção de tarefas restrita a `ADMIN` com 2FA verificado + trilha `audit_logs`, e emissão automática/idempotente de certificado ao atingir 100% do curso.
4. **Endpoints HTTP (`src/app/api/lms/**` & `/api/certificates/verify/[code]`):**
   - `POST /api/lms/lessons/[lessonId]/progress`, `GET /api/lms/attachments/[attachmentId]/download` (`Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`), `POST /api/lms/lessons/[lessonId]/comments`, `POST /api/lms/quizzes/[quizId]/attempts`, `POST /api/lms/assignments/[assignmentId]/submissions` (`multipart/form-data` + magic bytes), `POST /api/lms/submissions/[submissionId]/grade` (RBAC + 2FA), `POST /api/lms/courses/[courseId]/certificate`, `GET /api/lms/certificates/[certificateId]/pdf` e `GET /api/certificates/verify/[verificationCode]` (público sem PII extra).
5. **UI Editorial Bilíngue (`PT-BR` / `IT`, zero jargão técnico):**
   - `/aluno`: Painel EAD do aluno com cursos matriculados, barra `<progress>`, selo de disciplina (`Italiano` / `Português`), certificados e saldo de créditos 1-a-1;
   - `/aluno/cursos/[courseId]`: Sala de aula com player Click-to-Load (Opção B), notas de estudo, conclusão de aulas, download de apostilas PDF personalizadas, quiz interativo com explicações, envio de tarefa (redação/PDF/áudio), dúvidas em texto plano (XSS-safe) e banner automático de certificado ao concluir 100%;
   - `/certificados/[code]`: Página pública editorial de validação de autenticidade (sem expor e-mail ou CPF do aluno).
6. **Pirâmide Completa de Testes (4 Camadas Verdes):**
   - **Unitários + Contrato (`npm run test`):** 15 arquivos / **55 testes passando** (incl. `pdf-lib` watermark + certificado + rejeição > 25 MB, magic bytes anti-disfarce, quizzes e contratos `.strict()` anti-injeção de nota);
   - **Integração Real PostgreSQL 16 (`npm run test:integration`):** 5 arquivos / **7 testes passando** (bloqueio `403` para não matriculados, download PDF com marca d'água, quiz, profundidade máxima de comentário, bloqueio de ZIP disfarçado de PDF, RBAC + 2FA na correção + `audit_logs`, emissão e verificação pública sem PII);
   - **E2E + `axe-core` (`npm run test:e2e`):** 7/7 cenários passando, percorrendo compra → `/pt/aluno` → sala de aula → download de apostila PDF personalizada → neutralização de `<script>` em dúvida → quiz 100% → envio de tarefa → conclusão 100% → download do certificado PDF → verificação pública `/pt/certificados/JP-...` com 0 violações WCAG críticas/sérias e 0 erros de console.

---

## 2. O que deu errado e como foi corrigido

1. **Contrato `ObjectStoragePort` atualizado com `readObjectBytes` e `putObjectBytes`:** o mock unitário antigo em `tests/unit/content.test.ts` acusou ausência dos novos métodos no `tsc --noEmit`; atualizado imediatamente para refletir a interface completa.
2. **Campo de dúvida ficava em `:user-invalid` após publicar e resíduos de E2E no banco local:** ao limpar um `<textarea required>` sem resetar o formulário, o navegador mantinha `:user-invalid` ativo. Corrigido chamando `form.reset()` + troca de `key` + callout verde `"Dúvida publicada com sucesso!"` e mensagem específica `forms.validation.commentInvalid` (`>= 2` caracteres). Adicionado `tests/e2e/db-cleanup.ts` para limpar automaticamente usuários e mensagens sintéticas `@juliapontes.test` ao final de cada teste E2E.

---

## 3. Lições Aprendidas e Pontos de Atenção para a Fase 7 (`#8` — Módulo `ai-tutor`: Tutor de Idiomas RAG com Gemini + `pgvector`)

1. **Isolamento absoluto por `Entitlement` na query SQL (`STRIDE §1.3`):** toda busca vetorial em `rag_chunks` deve filtrar obrigatoriamente `scope_type = 'GLOBAL_PAID'` ou `product_id IN (entitlements ativos do usuário)` **dentro do SQL**, nunca pós-filtrando resultados em memória.
2. **Separação de disciplinas (Italiano vs Português):** respeitar `discipline` também nos documentos RAG para que alunos de Português ou Italiano recebam contexto focado no idioma em estudo.
3. **Revisão de Dívidas Técnicas (`docs/planning/dividas-tecnicas.md`):** `DT-01` (YouTube → Bunny/Cloudflare Stream via `VideoProviderPort`) e `DT-02` (Asaas BRL → Stripe EUR/USD) revisadas e permanecem `aberta`; nenhuma dívida nova aberta na Fase 6.

---

## 4. Como verificar

Pré-requisitos: `docker compose up -d`, `npm run db:migrate` e `npm run db:seed` para os itens 3–5 (ver [`README.md`](../../README.md#como-rodar-localmente)).

1. **Domínio e contratos:** `npx vitest run tests/unit/lms.test.ts tests/contract/lms-contracts.test.ts` → 2 arquivos / 6 testes verdes (correção de quiz, magic bytes, código de certificado, marca d'água `pdf-lib`, rejeição de injeção de nota).
2. **Migração `0004`:** `grep -c 'CREATE TABLE' drizzle/0004_lms_module.sql` → `13` tabelas (total de 39 ao fim da Fase 6).
3. **Integração PostgreSQL real:** `DATABASE_URL=$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-) npm run test:integration -- tests/integration/lms.integration.test.ts` → 1 teste verde (bloqueio `403` sem matrícula, PDF com marca d'água, quiz, tarefa, correção com 2FA e certificado verificável).
4. **E2E + `axe-core`:** `npm run test:e2e -- tests/e2e/lms.spec.ts` → 1 cenário verde (matrícula → sala de aula → PDF personalizado → quiz → dúvida/tarefa → certificado público).
5. **Verificação pública sem PII:** `GET /api/certificates/verify/<codigo>` → `200` com nome do aluno, curso, carga horária, data e emissor (sem e-mail/CPF); código inexistente → `404` (`NOT_FOUND`); a página pública fica em `/pt/certificados/<codigo>`.

---

## 5. Pendências e Dívidas Técnicas

Revisão de 2026-12-27 ([`dividas-tecnicas.md`](../planning/dividas-tecnicas.md)):

- `DT-01` (YouTube não-listado via `VideoProviderPort`) e `DT-02` (BRL/Asaas): `aberta`, sem gatilho atingido; nenhuma dívida nova aberta na Fase 6.
- **Pendências:** nenhuma aberta nesta fase.
- **Próxima fase:** Fase 7 (`#8` — Módulo `ai-tutor`: Tutor de Idiomas RAG com Gemini + `pgvector`).
