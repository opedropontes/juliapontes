# ADR-0009 — Cofre Criptografado Multi-Provedor de IA e Integrações Gerenciáveis via UI (`/admin/integracoes`)

- **Status:** Aceita
- **Data:** 2026-12-26

## Contexto

A plataforma integra provedores externos de Inteligência Artificial para o Tutor de Idiomas (Fase 7) e outros serviços nas fases seguintes (Asaas, Google Calendar/Meet, Zoom, bancos de mídia royalty-free). Exigir edição de variáveis de ambiente no Coolify e redeploy a cada troca de chave ou provedor introduz atrito operacional desnecessário, além de prender a plataforma a um único fornecedor de LLM.

Ao mesmo tempo, armazenar chaves de API em texto plano no banco ou expô-las no navegador viola requisitos de segurança Tier 3 (STRIDE — *Information Disclosure* e *Elevation of Privilege*). Além disso, alternar entre provedores exige tratar corretamente a diferença entre **modelo de respostas (chat)** e **espaço vetorial de embeddings (`pgvector`)**.

Esta ADR complementa a [ADR-0004](./0004-tutor-ia-rag-gemini-pgvector.md): o armazenamento em `pgvector`, o filtro ACL-first na query SQL, as cotas diárias e o grounding estrito continuam conforme a ADR-0004; aqui o provedor de LLM/embeddings deixa de ser exclusivamente Gemini e passa a ser multi-provedor, gerenciável via UI.

## Decisão

1. **Cofre Criptografado em Repouso (`integration_secrets`):**
   - Criar a tabela `integration_secrets` no PostgreSQL com chave primária `provider`, armazenando:
     - Credenciais independentes por provedor: `'GEMINI'`, `'OPENAI'`, `'OPENROUTER'`, `'ANTHROPIC'` e `'OPENAI_COMPATIBLE'` (ex.: Groq, DeepSeek, Mistral ou gateway HTTPS compatível);
     - Registro de roteamento ativo `'AI_TUTOR_SETTINGS'` (`enabled`, `chatProvider`, `chatModel`, `embeddingProvider`, `embeddingModel`, `dailyQuotaPerStudent`, `globalDailyQuota`).
   - Cada `api_key_encrypted` é cifrada em repouso com **AES-256-GCM + derivação HKDF** via `AesSecretCipherAdapter`, usando `ENCRYPTION_KEY` mantida exclusivamente fora do banco (Coolify/env). Apenas `key_hint` mascarado (ex.: `AIza••••1234` ou `sk-o••••9a2f`) é persistido para exibição.
2. **Desacoplamento entre Provedor de Chat e Provedor de Busca (Embeddings 768d):**
   - **Chat (respostas):** qualquer provedor conectado (`GEMINI`, `OPENAI`, `OPENROUTER`, `ANTHROPIC`, `OPENAI_COMPATIBLE`) pode ser selecionado e alternado em tempo real **sem precisar reindexar a base**.
   - **Embeddings (indexação `vector(768)`):** suportado por `GEMINI` (`gemini-embedding-001` com `outputDimensionality: 768` + normalização L2), `OPENAI` (`text-embedding-3-small`, `dimensions: 768`), `OPENROUTER` (`/api/v1/embeddings` com `openai/text-embedding-3-small`, `dimensions: 768`) e `OPENAI_COMPATIBLE` (quando configurado). Provedores sem endpoint nativo de embeddings (como `ANTHROPIC`) operam normalmente no Chat combinados com qualquer provedor de busca conectado.
   - Cada documento em `rag_documents` armazena `embedding_signature` (ex.: `GEMINI:gemini-embedding-001:768` ou `OPENAI:text-embedding-3-small:768`). A busca vetorial no SQL exige correspondência de `embedding_signature`, impedindo mistura de espaços vetoriais incompatíveis; ao trocar o provedor de busca na UI, documentos divergentes são automaticamente enfileirados (`PENDING`) para reindexação.
3. **Política *Write-Only*, Anti-SSRF, RBAC + 2FA e Auditoria:**
   - Endpoints `GET /api/admin/integrations/**` **jamais** retornam chaves em texto plano — apenas `keyHint`, origem (`DATABASE` / `ENV` / `NONE`) e status sanitizado.
   - Nova permissão `"integrations:manage_secrets"` na matriz RBAC restrita exclusivamente a **`ADMIN` com 2FA verificado na sessão**.
   - Para `OPENAI_COMPATIBLE`, a `baseUrl` exige `https://` estrito e passa por validação **anti-SSRF** bloqueando IPs privados, loopback (`127.0.0.1`, `::1`), link-local (`169.254.169.254`), hosts `.local`/`.internal` e endereços resolvidos via DNS para faixas privadas.
   - Chaves são enviadas somente via cabeçalhos HTTP (`x-goog-api-key`, `Authorization: Bearer`, `x-api-key`), nunca em querystrings, e todas as mutações/testes gravam `audit_logs` sem expor segredos.
4. **Zero Dependências SDK Pesadas (`fetch` Nativo Node 24):**
   - Todos os provedores são implementados atrás de `AiTutorPort` com `fetch` nativo e `AbortSignal.timeout`, mantendo zero novas dependências de produção, `0` vulnerabilidades no `npm audit` e total compatibilidade `linux/arm64`.
5. **Segurança em Produção vs Desenvolvimento Local:**
   - Em **produção real**, sem provedor configurado o Tutor falha fechado (*fail-closed*). Em **desenvolvimento/testes locais** (loopback HTTP), permite modo demonstração determinístico local até que qualquer provedor real seja conectado via menu **Integrações**.

## Alternativas Consideradas

| Alternativa | Curto Prazo | Médio / Longo Prazo | Por que não escolhida |
| :--- | :--- | :--- | :--- |
| **Acoplar apenas ao Gemini via variável de ambiente** | Menos código inicial. | Lock-in de provedor e redeploy no Coolify a cada troca de chave/modelo. | O usuário solicitou gestão via UI em **Integrações** e escolha livre entre Gemini, OpenAI, OpenRouter e similares. |
| **Instalar SDKs oficiais de cada provedor (`@google/genai`, `openai`, `@anthropic-ai/sdk`)** | Tipagem pronta de terceiros. | Inchaço de bundle, risco de vulnerabilidades transitórias e manutenção de 3+ SDKs. | Os endpoints REST oficiais (`generateContent`, `/chat/completions`, `/embeddings`, `/v1/messages`) são estáveis e enxutos via `fetch` nativo + contratos Zod. |
| **Misturar vetores de modelos diferentes na mesma coluna `vector(768)`** | Evitaria reindexação ao trocar embeddings. | Degradação silenciosa e respostas irrelevantes por incompatibilidade geométrica. | `embedding_signature` + filtro SQL + fila automática de reindexação garantem precisão semântica. |

## Consequências

- **Positivas:** Liberdade total para a Júlia comparar custos e qualidade entre Gemini, OpenAI, OpenRouter, Claude e compatíveis direto no menu **Integrações**, sem vendor lock-in, sem expor chaves e com consistência vetorial garantida.
- **Atenções:** A rotação futura de `ENCRYPTION_KEY` requer script de recriptografia das colunas cifradas (documentado no Runbook de Dia 2).
