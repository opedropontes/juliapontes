# Roadmap de Fases Internas — Plataforma Júlia Pontes

O lançamento ao público será **único e completo** (decisão de produto), porém a construção ocorre em **11 fases internas incrementais (Fase 0 a Fase 10)** sob o **Tier 3 do Blueprint de Engenharia** — cada fase possui Issue dedicada no GitHub, critérios objetivos de conclusão, testes automatizados e **handoff obrigatório** em `docs/handoffs/fase-NN-<slug>.md`.

---

## Mapa de Fases e Rastreabilidade no GitHub

| Fase | Issue | Objetivo Principal | Modelo Recomendado | Status |
| :---: | :---: | :--- | :--- | :---: |
| **Fase 0** | [#1](https://github.com/opedropontes/juliapontes/issues/1) | Desenho, ADRs, Visão Hexagonal, DER, Contratos Schema-First, STRIDE/LGPD, Design Spec, Runbook Dia 2 e Governança | Gemini 4 Neon | Concluída |
| **Fase 1** | [#2](https://github.com/opedropontes/juliapontes/issues/2) | Design System + Mockups de UI no **FigCraft** (`docs/design/juliapontes.figcraft`, 6 páginas, Light/Dark, `design.audit`/`design.assert`, aprovação visual) | Gemini 4 Neon *(ajustes pontuais: Hydrogen)* | Concluída |
| **Fase 2** | [#3](https://github.com/opedropontes/juliapontes/issues/3) | Scaffold Técnico (Next.js LTS, TypeScript, Tailwind, Drizzle, PostgreSQL LTS + `pgvector` + `btree_gist`, `next-intl` PT/IT), Docker non-root `linux/arm64` para Coolify, `/api/health` e CI no GitHub Actions (`.github/workflows/ci.yml`, incluindo o job agregador `gate`; required checks e deploy previstos — Fase 10 #11 / issue #33) | Gemini 4 Neon | Concluída |
| **Fase 3** | [#4](https://github.com/opedropontes/juliapontes/issues/4) | Módulo `identity`: Cadastro/Login Argon2id, Verificação de E-mail, OAuth Google, Sessões DB (`HttpOnly`), 2FA TOTP obrigatório no Admin, RBAC na aplicação, Turnstile, `audit_logs` e LGPD | Gemini 4 Neon *(revisão crítica: Carbon se necessário)* | Concluída |
| **Fase 4** | [#5](https://github.com/opedropontes/juliapontes/issues/5) | Módulo `content`: Páginas institucionais (Home, Sobre USP/Circolo), Blog bilíngue `PT/IT` com fallback, SEO (`hreflang`/sitemap/JSON-LD), Contato + WhatsApp configurável e Área Gratuita com `access_gate` | Gemini 4 Neon *(páginas/copy: Hydrogen)* | Concluída |
| **Fase 5** | [#6](https://github.com/opedropontes/juliapontes/issues/6) | Módulos `catalog` + `billing`: Catálogo unificado (5 formatos), Cupons, Vagas de Turmas, Checkout Asaas (SAQ-A), Webhooks idempotentes (`timingSafeEqual`), Assinaturas, `Entitlements` e Reconciliação diária | Gemini 4 Neon *(concorrência/webhook: Carbon se necessário)* | Concluída |
| **Fase 6** | [#7](https://github.com/opedropontes/juliapontes/issues/7) | Módulo `lms`: Área do Aluno, `VideoProviderPort` (YouTube/`DT-01`), Progresso, Anexos R2 + Marca d'Água dinâmica PDF (`pdf-lib`), Certificado verificável, Dúvidas, Quizzes e Entrega/Correção de Tarefas | Gemini 4 Neon | Concluída |
| **Fase 7** | [#8](https://github.com/opedropontes/juliapontes/issues/8) | Módulo `ai-tutor`: Worker de ingestão/embeddings no `pgvector`, busca filtrada em SQL por `Entitlements`, Gemini API (`AiTutorPort`), cotas diárias atômicas, citações das fontes e defesa anti-*prompt injection* | Gemini 4 Neon | Concluída |
| **Fase 8** | [#9](https://github.com/opedropontes/juliapontes/issues/9) | Módulos `booking` + `notifications`: Agenda 1-a-1 com `EXCLUDE USING gist`, Ledger de créditos, Google Calendar FreeBusy, `VideoMeetingPort` (**Zoom** e **Google Meet**), reagendamento 24h e lembretes via Resend | Gemini 4 Neon | Concluída |
| **Fase 9** | [#10](https://github.com/opedropontes/juliapontes/issues/10) · [#26](https://github.com/opedropontes/juliapontes/issues/26) | Painel Admin da Júlia (RBAC + 2FA): Editor visual Tiptap bilíngue + toggle RAG, Gestão de site/blog/cursos/turmas/cupons/agenda/configurações, Matrícula Manual, Fila de Correções e Dashboard; Moderação de conteúdo no Tutor IA e nos comentários de aula (fila `FLAGGED`) | Gemini 4 Neon *(telas individuais: Hydrogen)* | Concluída |
| **Fase 10** | [#11](https://github.com/opedropontes/juliapontes/issues/11) | Hardening Tier 3 & Go-Live: Staging DAST (OWASP ZAP), Performance Budget (Lighthouse CI) + `axe` A11y, Deploy Coolify `arm64` + Cloudflare Tunnel/WAF, **UptimeRobot**, Grafana/Loki/Prometheus + Drill de Backup/Restore R2; checklist de lançamento em [`operations/go-live.md`](../operations/go-live.md) | Gemini 4 Neon | **Em andamento** — Etapa 4 (issues `#63`–`#78`) entregue; fechamento com a `#11` |

---

## Critérios Transversais de Conclusão de Cada Fase (Definition of Done)

Nenhuma fase é considerada encerrada sem:
1. **Testes da Pirâmide** adequados à fase passando (Unitários TDD no `domain/`, Integração em container PostgreSQL real, Contrato Zod/API e Smoke E2E nos fluxos críticos);
2. **Quality Gates verdes:** `npm run lint`, `typecheck`, `test` (unitários + contrato; a paridade i18n é `tests/contract/i18n-parity.test.ts`, executada por `npm run test` — não existe script `i18n-check`), `Semgrep`, `Trivy`, `Gitleaks` e `npm audit --audit-level=high` (jobs de `.github/workflows/ci.yml`);
3. **Docs-in-Same-Diff:** qualquer ajuste em schema, contrato ou arquitetura refletido em `docs/`;
4. **Revisão de Dívidas Técnicas:** atualização de [`dividas-tecnicas.md`](./dividas-tecnicas.md);
5. **Handoff obrigatório:** criação de `docs/handoffs/fase-NN-<slug>.md` com as seções `4. Como verificar` (roteiro de validação manual para o mantenedor: comando/ação → resultado esperado) e `5. Pendências e Dívidas Técnicas`, antes do commit/fechamento da Issue.
