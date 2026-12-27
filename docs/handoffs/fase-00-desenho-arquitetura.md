# Handoff — Fase 00: Desenho, Arquitetura, Segurança e Governança

- **Data:** 2026-12-25
- **Issue Relacionada:** [#1 — [Fase 0] Desenho, Arquitetura, Segurança STRIDE, Contratos e Governança](https://github.com/opedropontes/juliapontes/issues/1)
- **Status:** Concluída e aprovada (commit inicial na `main`, Issue `#1` fechada)

---

## 1. O que foi feito (Entregas e Validações)

1. **Governança e Repositório:**
   - Inicializado repositório Git local (`main`), `.gitignore`, `.gitattributes` e [README.md](../../README.md).
   - Criado repositório privado `opedropontes/juliapontes` no GitHub, labels estruturais e 11 Issues mapeando todas as fases internas (`#1` a `#11`).
   - Persistida no escopo global (`~/.gemini/GEMINI.md`) a regra de infraestrutura padrão **OCI Always Free (4 núcleos Ampere ARM64, 24 GB RAM, 200 GB HD) + Coolify**.
2. **Documentação Viva Organizada em `docs/`:**
   - Índice mestre: [`docs/README.md`](../README.md).
   - **7 ADRs fundacionais (`docs/adr/`):**
     - `0001`: Next.js LTS + TypeScript + PostgreSQL LTS (`pgvector`) + Drizzle + Zod + Tailwind em Monólito Modular Hexagonal;
     - `0002`: Pagamentos `BRL` via Asaas (SAQ-A, `PaymentGatewayPort`, reconciliação diária);
     - `0003`: Vídeos iniciais no YouTube atrás de `VideoProviderPort` (`DT-01`);
     - `0004`: Tutor de Idiomas com IA (RAG bilíngue Gemini API + `pgvector` com ACL SQL e cotas);
     - `0005`: Agenda 1-a-1 com `EXCLUDE USING gist`, Google Calendar FreeBusy e `VideoMeetingPort` (**Zoom** e **Google Meet**);
     - `0006`: Plataforma 100% bilíngue (`PT-BR` e `IT`) com `next-intl`, `hreflang` e fallback editorial;
     - `0007`: Infraestrutura OCI Always Free ARM64 + Coolify + Cloudflare (WAF/Tunnel/Turnstile/R2) + **UptimeRobot** + OTel/Grafana/Loki/Prometheus.
   - **Arquitetura (`docs/architecture/`):**
     - [`visao-geral.md`](../architecture/visao-geral.md): diagrama de fronteiras de confiança, módulos, portas hexagonais e árvore `src/`;
     - [`modelo-dados-der.md`](../architecture/modelo-dados-der.md): DER completo em Mermaid, constraints de integridade/concorrência (`btree_gist`) e índice HNSW `pgvector`;
     - [`contratos-schema-first.md`](../architecture/contratos-schema-first.md): padrão `Result<T, AppError>`, códigos canônicos de erro e contratos Zod de fronteira;
     - [`fluxos-criticos.md`](../architecture/fluxos-criticos.md): diagramas Mermaid de estados (Pedidos/Assinaturas) e sequências (Checkout/Webhook Asaas, Agenda 1-a-1, Tutor IA RAG e PDF com marca d'água).
   - **Segurança & LGPD (`docs/security/`):** [`threat-model-stride.md`](../security/threat-model-stride.md) com matriz STRIDE → requisito → caso de teste obrigatório, tabela de retenção LGPD e cabeçalhos HTTP.
   - **Design System (`docs/design/`):** [`design-system.md`](../design/design-system.md) com manifesto Anti-AI-Slop, tipografia `Newsreader` + `IBM Plex Sans/Mono`, 3 paletas (`Carta`, `Pergamena`, `Inchiostro`), sistema completo de feedback visual (**Skeleton Loading geométrico**, **tokens de Motion**, **Toasts acessíveis** e progresso de streaming/upload), inventário de componentes e plano das 6 páginas para o FigCraft.
   - **Operação Dia 2 (`docs/operations/`):** [`dia-2-runbook.md`](../operations/dia-2-runbook.md) calibrado para OCI ARM64 + Coolify + UptimeRobot + backups criptografados no R2 + rollback em 3 min.
   - **Planejamento (`docs/planning/`):** [`roadmap-fases.md`](../planning/roadmap-fases.md) e [`dividas-tecnicas.md`](../planning/dividas-tecnicas.md) com `DT-01` e `DT-02` abertas.

---

## 2. O que deu errado e como foi corrigido

- **Premissa inicial de VPS paga com pouca RAM:** inicialmente foram consideradas estimativas de VPS paga com RAM limitada; corrigido via `/learn` e refinamento direto para a infraestrutura real **OCI Always Free (4 núcleos Ampere ARM64, 24 GB RAM, 200 GB HD) gerenciada via Coolify**, ajustando arquitetura Docker (`linux/arm64`), alocação de containers, observabilidade interna e proteção contra reclamação de tier gratuito.
- **Requisito de Zoom na agenda 1-a-1:** durante o levantamento, identificou-se que a Júlia e seus alunos já utilizam **Zoom**; a porta `VideoMeetingPort` foi desenhada desde o início para suportar **Zoom** e **Google Meet** com sincronização unificada no Google Calendar.
- **Lacuna de Banner de Cookies e Bloqueio Prévio (ANPD/LGPD & Garante/GDPR):** durante a revisão manual da Fase 0, notou-se ausência de especificação para banner de aceite/recusa de cookies e bloqueio prévio de scripts de rastreio (incluindo embeds do YouTube). Corrigido antes do commit inicial com pesquisa nas diretrizes da ANPD e do Garante italiano, atualizando `threat-model-stride.md`, `design-system.md`, `contratos-schema-first.md` e `modelo-dados-der.md` (Consent Manager próprio com simetria visual, bloqueio prévio, facade click-to-load para YouTube e teste E2E obrigatório).
- **Refinamento Anti-AI-Slop & Ergonomia de Estudo no Design System:** a primeira versão de `design-system.md` trazia fontes e padrões visuais muito comuns em templates genéricos de IA (`Inter`/`Plus Jakarta`/`Cormorant`, `#FFFFFF` puro, grade homogênea de cards). Reescrito integralmente com manifesto explícito Anti-AI-Slop, tipografia editorial autoral (`Newsreader` com eixo óptico + `IBM Plex Sans` com `tabular-nums` + `IBM Plex Mono`), 3 paletas de baixo ofuscamento (`Carta`, `Pergamena` sépia e `Inchiostro` noturno), notas marginais no blog, Modo Foco, painel lateral acoplável para o Tutor IA (sem balão flutuante) e estúdio dividido de correção.

---

## 3. Lições Aprendidas e Pontos de Atenção para a Próxima Fase (Fase 1 — FigCraft)

1. **Ler antes de iniciar a Fase 1:** [`docs/design/design-system.md`](../design/design-system.md) e este handoff são entrada obrigatória para construir `docs/design/juliapontes.figcraft`.
2. **Rigidez de componentes no FigCraft:** construir todos os elementos repetidos como componentes reais com **Variants** e **Properties** (e instâncias nas telas) para habilitar `component_mappings` direto com os componentes React da Fase 2+.
3. **Validação visual + automática:** rodar `design.audit` / `design.assert` (contraste WCAG AA, grid 8px, raios e tipografia) e inspecionar via `screenshot` antes de submeter para aprovação sua e da Júlia.
4. **Dívidas Técnicas revisadas neste fechamento:** `DT-01` (YouTube → Bunny/Cloudflare Stream) e `DT-02` (BRL Asaas → Stripe EUR/USD) permanecem `aberta`, sem gatilho atingido.

---

## 4. Como verificar

Pré-requisitos: comandos a partir da raiz do repositório; o item 4 exige `gh` autenticado.

1. **Documentos fundacionais:** `ls docs/adr/000[1-7]-*.md docs/architecture/visao-geral.md docs/architecture/modelo-dados-der.md docs/architecture/contratos-schema-first.md docs/architecture/fluxos-criticos.md docs/security/threat-model-stride.md docs/design/design-system.md docs/operations/dia-2-runbook.md docs/planning/roadmap-fases.md docs/planning/dividas-tecnicas.md` → 7 ADRs fundacionais (`0001`–`0007`) e os documentos listados no índice [`docs/README.md`](../README.md).
2. **Links relativos:** todos os links relativos de `docs/**/*.md` e `README.md` resolvem (0 quebrados na verificação de 2026-12-27).
3. **Diagramas Mermaid:** os blocos ` ```mermaid ` de `docs/architecture/visao-geral.md`, `docs/architecture/modelo-dados-der.md` e `docs/architecture/fluxos-criticos.md` renderizam na visualização Markdown do GitHub.
4. **Rastreabilidade:** `gh issue list -R opedropontes/juliapontes --state all --limit 100` → Issues `#1`–`#10` fechadas e `#11` (Fase 10) aberta.
5. **Registro de dívidas:** `docs/planning/dividas-tecnicas.md` → `DT-01` e `DT-02` `aberta` (demais DTs no §5).

---

## 5. Pendências e Dívidas Técnicas

Revisão de 2026-12-27 ([`dividas-tecnicas.md`](../planning/dividas-tecnicas.md)):

- `DT-01` (`lms` / `VideoProviderPort` — vídeos pagos no YouTube não-listado → Bunny/Cloudflare Stream): `aberta`; gatilho não atingido (faturamento recorrente de cursos gravados ou evidência de compartilhamento de links).
- `DT-02` (`billing` / `PaymentGatewayPort` — BRL/Asaas exclusivo na v1): `aberta`; gatilho não atingido (> 3 solicitações/mês de pagamento em EUR/USD).
- `DT-03` (`ai-tutor` / `lms` — moderação determinística e fila `FLAGGED`) e `DT-04` (`ci` / `infra` — repositório privado sem required checks) foram registradas depois: `DT-03` quitada na Fase 9; `DT-04` aberta (Etapa 1).
- **Próxima fase:** Fase 1 (`#2` — Design System & FigCraft), sobre os ADRs `0001`–`0007` e `docs/design/design-system.md`.
