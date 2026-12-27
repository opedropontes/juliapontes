# ADR-0004 — Tutor de Idiomas com IA (RAG via Gemini API + `pgvector`)

- **Status:** Aceita (provedor de LLM/embeddings ampliado para multi-provedor pelo [ADR-0009](./0009-cofre-integracoes-gerenciaveis-ui.md))
- **Data:** 2026-12-25

## Contexto

A Área do Aluno contará com um **chat com IA** para tirar dúvidas de Italiano e Português **a partir de uma base de conhecimento definida e curada pela Júlia** (apostilas, glossários, notas de aula e documentos marcados por ela no painel administrativo).

Como a Júlia possui forte credibilidade acadêmica (Mestrado USP / Circolo Italiano), alucinações gramaticais ou respostas fora da metodologia dela prejudicam o produto. Além disso, é indispensável controlar custos de API e impedir vazamento de conteúdo de cursos que o aluno não comprou.

## Decisão

1. **Armazenamento Vetorial:** utilizar a extensão **`pgvector`** no próprio **PostgreSQL LTS** da aplicação (mesma transação, mesmo backup off-site no R2, zero serviço externo extra).
2. **Provedor LLM & Embeddings:** adotar **Google Gemini API** (modelos Flash para resposta bilíngue `PT-BR`/`IT` de baixa latência e baixo custo + modelo de embedding compatível), isolado atrás de `AiTutorPort`. O provedor deixou de ser exclusivo com o [ADR-0009](./0009-cofre-integracoes-gerenciaveis-ui.md) (cofre criptografado multi-provedor gerenciável via UI); `pgvector`, ACL-first no SQL, cotas e grounding estrito permanecem definidos aqui.
3. **Controle de Acesso na Query SQL (ACL-first):** toda busca vetorial (`ORDER BY embedding <=> $queryEmbedding`) **DEVE** filtrar previamente no SQL pelos `entitlements` ativos do aluno autenticado (materiais da base geral do curso/plano em que ele tem acesso ativo). Um aluno nunca recupera chunks de produtos que não adquiriu.
4. **Política de Acesso e Cotas:**
   - Restrito a **alunos pagantes / assinantes ativos** (configurável por produto/curso no Admin);
   - **Cota diária configurável por aluno** + **limite global diário de segurança** persistidos em banco e verificados atomicamente antes de chamar a API do Gemini.
5. **Grounding Estrito e Defesa contra *Prompt Injection*:**
   - Prompt de sistema isolado instruindo o modelo a responder **exclusivamente** com base nos trechos recuperados, **citando explicitamente a fonte (curso/aula/material)**;
   - Quando a similaridade ficar abaixo do limiar configurado ou a informação não existir nos trechos, responder de forma transparente que o tema não está coberto na base e direcionar o aluno para a área de dúvidas da Júlia;
   - Sanitização de entrada, limite rígido de tamanho de mensagem, rejeição de tentativas de sobrescrever instruções e proibição de expor prompts internos ou dados de terceiros.
6. **Indexação Assíncrona:** extração de texto, *chunking* com metadados (idioma, produto, módulo, página/seção) e geração de embeddings rodam em **worker assíncrono** com controle de memória/taxa.

## Alternativas Consideradas

| Alternativa | Curto Prazo | Médio / Longo Prazo | Por que não escolhida |
| :--- | :--- | :--- | :--- |
| **Banco vetorial dedicado (Pinecone / Qdrant Cloud)** | Novo fornecedor, nova credencial e sincronização eventual de ACLs. | Custo adicional mensal e risco de divergência entre matrículas SQL e índice vetorial. | `pgvector` no PostgreSQL atende com sobra milhares de documentos didáticos na OCI (24 GB RAM) com consistência transacional de permissões. |
| **LLM Local na VPS (Ollama)** | Custo zero de API. | Sem GPU dedicada na OCI Always Free (Ampere CPU), latência inaceitável e saturação dos 4 núcleos degradando o site. | Inviável para experiência rápida de chat simultâneo em VPS sem GPU. |
| **OpenAI API** | Alternativa madura. | Custo por token geralmente maior que Gemini Flash para o mesmo volume. | Abstraído por `AiTutorPort`, facilitando troca ou fallback se necessário. |

## Consequências

- **Positivas:** Excelente custo-benefício, fluência natural em Português e Italiano, zero vazamento entre cursos, citações verificáveis e proteção rígida de orçamento.
- **Atenções:** Ao atualizar ou excluir um documento da base RAG no Admin, o sistema deve reindexar/remover seus chunks de forma transacional para evitar citações obsoletas.
