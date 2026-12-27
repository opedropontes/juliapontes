# Handoff — Fase 07: Módulo `ai-tutor` (Tutor de Idiomas RAG Bilíngue Multi-Provedor + `pgvector` HNSW + Menu Admin "Integrações")

- **Data:** 2026-12-26
- **Issue Relacionada:** [#8 — [Fase 7] Tutor de Idiomas com IA (RAG Bilíngue via Gemini API + pgvector)](https://github.com/opedropontes/juliapontes/issues/8)
- **Status:** Concluída e aprovada (commit na `main` e Issue `#8` fechada)

---

## 1. O que foi feito (Entregas e Validações)

1. **Arquitetura Multi-Provedor e Cofre Criptografado via UI (`ADR-0009` + `drizzle/0005_ai_tutor_and_integrations.sql`):**
   - Documentado o [ADR-0009](../adr/0009-cofre-integracoes-gerenciaveis-ui.md) e atualizados `modelo-dados-der.md` e `contratos-schema-first.md` no mesmo diff.
   - Adicionadas **6 novas tabelas** (total de **45 tabelas** no PostgreSQL 16): `integration_secrets`, `rag_documents`, `rag_chunks` (`vector(768)` + índice **HNSW** `vector_cosine_ops` + índice B-Tree ACL `(scope_type, product_id, discipline)`), `ai_conversations`, `ai_messages` e `ai_usage_quotas` (PK composta `(user_id, usage_date_utc)` + check não negativo).
   - **Zero novas dependências de produção:** todos os 5 provedores suportados (`Google Gemini`, `OpenAI`, `OpenRouter`, `Anthropic Claude` e `Provedor Compatível com OpenAI`) usam `fetch` nativo do Node 24 com `AbortSignal.timeout`, mantendo `0` vulnerabilidades no `npm audit --omit=dev` e 100% de compatibilidade `linux/arm64` / Coolify.
   - **Desacoplamento Chat × Busca (Embeddings 768d):** trocar o provedor/modelo de respostas tem efeito imediato sem reindexação; trocar o provedor de busca (assinatura `embedding_signature`) marca automaticamente documentos divergentes como `PENDING` para reindexação, impedindo mistura de espaços vetoriais incompatíveis.
2. **Domínio Puro & Defesa em Profundidade (`src/domain/ai-tutor/`):**
   - `types.ts`: catálogo de provedores e modelos estáveis, máscara `maskApiKey` (*write-only*), assinaturas vetoriais;
   - `ssrf-guard.ts`: bloqueio estrito anti-SSRF para URLs de provedores customizados (`https://` obrigatório, rejeição de loopback, RFC1918, `169.254.169.254`, IPv6 privado/link-local e verificação DNS em runtime);
   - `embedding-math.ts`: normalização L2 obrigatória para MRL `768d`, cálculo de cosseno e embedding determinístico local (restrito exclusivamente a desenvolvimento/testes locais);
   - `chunking.ts`: fragmentação editorial preservando títulos de seção (`##`) para citações verificáveis + hash SHA-256;
   - `prompt-guard.ts` (**STRIDE §1.3**): sanitização de entrada, detecção multicamada de *prompt injection* / *jailbreak* em PT/IT/EN, system prompt estritamente isolado com delimitadores explícitos e filtro de saída impedindo vazamento de chaves ou variáveis de ambiente.
3. **Repositório `pgvector`, Adaptador Multi-Provedor, Seed & Worker (`src/infrastructure/ai-tutor/`, `src/application/ai-tutor/`, `src/worker/index.ts`):**
   - `PgAiTutorRepository`: busca vetorial **ACL-first no SQL** filtrando `entitlements` ativos, `discipline` (mantendo Italiano e Português independentes) e `embedding_signature` **antes** do ranking HNSW; reserva atômica de cota individual e global diária sob `pg_advisory_xact_lock` + estorno automático (`refundDailyQuota`) se o provedor externo falhar;
   - `MultiProviderAiAdapter`: envio de chaves somente em cabeçalhos HTTP (`x-goog-api-key`, `Authorization: Bearer`, `x-api-key` — nunca em querystring!), teste real de conectividade e modo demonstração local desabilitado em produção real (*fail-closed*);
   - `seed-ai-tutor.ts`: 4 documentos didáticos iniciais curados pela professora (Italiano geral, Italiano Essencial A1–A2 exclusivo, Português Editorial exclusivo e Turma B1 exclusiva para validação de isolamento);
   - `src/worker/index.ts`: ciclo periódico `WORKER_RAG_INDEX_INTERVAL_MS` (`30s`) para ingestão e vetorização assíncrona em lotes controlados.
4. **Endpoints HTTP (`src/app/api/ai-tutor/**`, `src/app/api/admin/integrations/ai/**`, `src/app/api/admin/ai-tutor/**`):**
   - Aluno: `GET /api/ai-tutor/conversations`, `GET /api/ai-tutor/conversations/[conversationId]` (anti-IDOR), `POST /api/ai-tutor/chat` (CSRF + Zod `.strict()`);
   - Admin (`ADMIN` + 2FA obrigatório via permissões `integrations:manage_secrets` e `ai_tutor:manage_knowledge` + `audit_logs` sem segredos): `GET /api/admin/integrations/ai`, `PUT /api/admin/integrations/ai/settings`, `PUT`/`DELETE /api/admin/integrations/ai/providers/[provider]`, `POST /api/admin/integrations/ai/providers/[provider]/test`, `GET`/`POST /api/admin/ai-tutor/documents` e `POST /api/admin/ai-tutor/reindex`.
5. **UI Editorial Bilíngue (`PT-BR` / `IT`, zero jargão técnico):**
   - Estúdio Administrativo (`AdminStudioShell.tsx`): menu **Visão geral | Integrações** em `/admin` e `/admin/integracoes` (`IntegrationsClient.tsx`) com seleção multi-provedor (Chat e Busca separados), cotas diárias, cartões *write-only* por provedor com Mostrar/Ocultar, **"Testar conexão"**, confirmação de remoção em `<dialog>` nativo, notificações acessíveis e gestão/atualização da base de estudos;
   - Área do Aluno (`/aluno/tutor` — `StudentTutorClient.tsx` + atalhos em `/aluno` e na sala de aula `/aluno/cursos/[courseId]`): filtro por curso ativo, indicador `tabular-nums` de perguntas restantes hoje, histórico de conversas, sugestões adaptadas à disciplina, skeleton loading, cartões de citações verificáveis das fontes e aviso cordial para temas fora da base.
6. **Pirâmide Completa de Testes (4 Camadas Verdes):**
   - **Lint & Types:** `eslint .` (`0` erros/warnings) e `tsc --noEmit` (`0` erros);
   - **Unitários + Contrato (`npm run test`):** 17 arquivos / **65 testes passando** (incl. paridade PT/IT + zero jargão técnico, adversarial prompt injection PT/IT/EN, anti-SSRF, cabeçalhos multi-provedor, contratos `.strict()` e RBAC com 2FA);
   - **Integração Real PostgreSQL 16 + `pgvector` HNSW (`npm run test:integration`):** 6 arquivos / **8 testes passando** (ACL SQL sem vazamento A1 vs B1 vs Português, 5 chamadas concorrentes sob cota = 2 com exatamente 2 aprovadas e 3 `429`, cofre AES-256-GCM verificado em banco + RBAC/2FA + `audit_logs` sem vazamento);
   - **E2E Playwright + `axe-core` (`npm run test:e2e`):** **8/8 passando** com `0` violações WCAG críticas/sérias, `0` erros de console e `0` usuários sintéticos residuais no banco;
   - **Build, Auditoria & Docs:** `next build` (55 rotas), `npm audit --omit=dev` (`0` vulnerabilidades) e `npm run docs:api` (`typedoc`).

---

## 2. O que deu errado e como foi corrigido

1. **Regra `react-hooks/purity` do ESLint em `IntegrationsClient.tsx`:** `Date.now()` dentro de `notify` acusou impureza pelo plugin do React 19; substituído por contador incremental funcional `setNotification((prev) => ({ id: (prev?.id ?? 0) + 1, ... }))`.
2. **Alinhamento de variantes de `Button`:** ajustado `variant="ghost"`/`"secondary"` para `"quiet"` e `"outline"` seguindo o contrato real de `src/components/ui/Button.tsx`.
3. **Strict-mode de locators no E2E:** o Tutor citou duas seções do mesmo material e `getByRole("alert")` colidiu com `__next-route-announcer__`; ajustados os seletores em `tests/e2e/ai-tutor-and-integrations.spec.ts` com filtros exatos.
4. **Higiene Gitleaks nos fixtures de teste:** chaves sintéticas de teste em `tests/unit/ai-tutor.test.ts` e `tests/integration/ai-tutor.integration.test.ts` construídas com placeholders `dev_only_` / concatenação para evitar falsos positivos no scanner de segredos do CI.
5. **Ruído de segunda seção, falso positivo por preposição curta (`al`), itálico/negrito e polimentos da validação manual:**
   - Vetorização ajustada para `${sectionLabel}\n${content}`, assinatura local promovida para `LOCAL_DEV:deterministic-v2:768`, adição de `computeLexicalOverlapRatio` + corte relativo (`0.72` do melhor resultado) em `src/application/ai-tutor/ai-tutor.service.ts`;
   - Renderização segura de `**negrito**` e `*itálico*` via React puro em `StudentTutorClient.tsx` (`renderSafeEditorialText`, sem `dangerouslySetInnerHTML`);
   - Reformulação da seção de provedores em `IntegrationsClient.tsx` para barra superior (dropdown de provedor + campo de chave + inserir) acima da lista de provedores configurados;
   - Aumento do teto de resposta para `1600` tokens em `multi-provider-ai.adapter.ts` (evitando cortes em modelos com raciocínio interno), log diagnóstico seguro sem chaves e criação de conversa somente após sucesso do provedor externo (evitando conversas vazias em erro `502`).

---

## 3. Lições Aprendidas e Pontos de Atenção para a Fase 8 (`#9` — Módulos `booking` + `notifications`)

1. **Menu `Integrações` pronto como hub único:** na Fase 8 (Google Calendar, Google Meet, Zoom, Resend) e na Fase 9 (Asaas, Unsplash, Pexels, Pixabay), novas credenciais podem reutilizar diretamente a tabela `integration_secrets` (AES-256-GCM + RBAC `integrations:manage_secrets` + `audit_logs`) e a tela `/admin/integracoes`.
2. **Restrição física de concorrência (`btree_gist`):** a extensão `btree_gist` já está ativa na migração `0000`, pronta para a constraint `EXCLUDE USING gist (slot_range WITH &&) WHERE (status IN ('HOLD', 'CONFIRMED'))` na Fase 8.
3. **Revisão de Dívidas Técnicas (`docs/planning/dividas-tecnicas.md`):** `DT-01` e `DT-02` revisadas e permanecem `aberta`; aberta **`DT-03`** (Issue [#26](https://github.com/opedropontes/juliapontes/issues/26)) para moderação de conteúdo sensível/ilícito no Tutor IA (`safetySettings` + pré-filtro PT/IT) e fila `FLAGGED` de comentários, agendada para a Fase 9 (antes do Go-Live).

---

## 4. Como verificar

Pré-requisitos: `docker compose up -d`, `npm run db:migrate` e `npm run db:seed` para os itens 3 e 4 (ver [`README.md`](../../README.md#como-rodar-localmente)).

1. **Domínio, anti-SSRF e contratos:** `npx vitest run tests/unit/ai-tutor.test.ts tests/contract/ai-tutor-contracts.test.ts` → 2 arquivos / 10 testes verdes (chunking, embeddings 768d, *prompt injection* PT/IT/EN, sanitização de saída, anti-SSRF, cabeçalhos por provedor).
2. **Migração `0005`:** `grep -c 'CREATE TABLE' drizzle/0005_ai_tutor_and_integrations.sql` → `6` tabelas (`integration_secrets`, `rag_documents`, `rag_chunks`, `ai_conversations`, `ai_messages`, `ai_usage_quotas`).
3. **Integração PostgreSQL real + `pgvector`:** `DATABASE_URL=$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-) npm run test:integration -- tests/integration/ai-tutor.integration.test.ts` → 1 teste verde (ACL-first no SQL, cota atômica paralela, cofre cifrado com RBAC + 2FA).
4. **E2E + `axe-core`:** `npm run test:e2e -- tests/e2e/ai-tutor-and-integrations.spec.ts` → 1 cenário verde (citações verificáveis, bloqueio de *prompt injection*, isolamento de materiais não contratados).
5. **Cofre write-only:** com `npm run dev`, `/pt/admin/integracoes` (login `ADMIN` com 2FA) lista os provedores com apenas `keyHint` mascarado; `GET /api/admin/integrations/ai` nunca devolve a chave completa.

---

## 5. Pendências e Dívidas Técnicas

Revisão de 2026-12-27 ([`dividas-tecnicas.md`](../planning/dividas-tecnicas.md)):

- `DT-01` e `DT-02`: `aberta`, sem gatilho atingido.
- `DT-03` (`ai-tutor` / `lms` — moderação de conteúdo e fila `FLAGGED` de comentários): aberta nesta fase (Issue `#26`) e paga na Fase 9.
- **Pendências:** nenhuma aberta nesta fase; em produção, o Tutor exige um provedor configurado em `/admin/integracoes` ou por variável de ambiente (fallback) e falha fechado sem nenhum.
- **Próxima fase:** Fase 8 (`#9` — Módulos `booking` + `notifications`).
