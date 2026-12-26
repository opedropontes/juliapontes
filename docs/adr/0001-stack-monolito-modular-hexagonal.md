# ADR-0001 — Stack Tecnológica e Monólito Modular Hexagonal

- **Status:** Aceita
- **Data:** 2026-12-25
- **Tier de Rigor:** Tier 3 (Multi-usuário, pagamentos recorrentes, PII/LGPD, IA e agendamento)

## Contexto

A plataforma da professora Júlia Pontes reúne em um mesmo domínio:
1. Páginas institucionais e blog editorial bilíngue (`PT-BR` / `IT`) com exigência alta de SEO, carregamento leve e Core Web Vitals;
2. Área gratuita de materiais e aulas (configurável como aberta ou com cadastro gratuito);
3. Área autenticada de alunos (EAD completo, progresso, quizzes, tarefas, certificados PDF, marca d'água em PDFs, Tutor com IA);
4. Checkout integrado (5 modelos de produto), agendamento 1-a-1 e painel administrativo rico (Tiptap + RBAC).

O projeto será mantido inicialmente por um único desenvolvedor na VPS OCI Always Free gerenciada via Coolify, exigindo versões **LTS/estáveis**, zero conflitos de `peerDependencies`, alta testabilidade e baixo custo operacional.

## Decisão

Adotar **Monólito Modular Full-Stack em TypeScript** com:
- **Runtime & Framework:** Node.js LTS + **Next.js (versão estável LTS, App Router com React Server Components)**;
- **Banco de Dados & Acesso:** **PostgreSQL LTS** com extensão **`pgvector`** + **Drizzle ORM** (SQL explícito, tipagem forte, zero runtime pesado);
- **Contratos & Validação:** **Zod** (Schema-First compartilhado entre fronteiras HTTP, Server Actions, webhooks e domínio);
- **Estilização & UI:** **Tailwind CSS** + componentes acessíveis reutilizáveis (base Radix/shadcn customizada para o Design System Editorial Contemporâneo Italiano);
- **Estilo Arquitetural:** **Arquitetura Hexagonal Pragmática (*Ports & Adapters*)** dentro do monólito modular:
  - `src/domain/`: entidades, regras puras, máquinas de estado, erros tipados (`Result<T, AppError>`) e interfaces de portas — **zero dependência de Next.js, Drizzle ou SDKs externos**;
  - `src/application/`: casos de uso orquestrando portas e políticas de autorização (RBAC/entitlements sempre validados aqui, **nunca apenas em middleware**);
  - `src/infrastructure/`: adaptadores concretos (Drizzle/PostgreSQL, Asaas, Cloudflare R2, Gemini, Google Calendar, Zoom/Meet, Resend, Argon2id, `pdf-lib`);
  - `src/app/`: camada de entrega HTTP/UI (Server Components por padrão para páginas públicas ultraleves; Client Components apenas onde há interatividade real).

## Alternativas Consideradas

| Alternativa | Curto Prazo | Médio / Longo Prazo | Por que não escolhida |
| :--- | :--- | :--- | :--- |
| **Astro (Público) + API Fastify + React SPA (EAD/Admin)** | Mais boilerplate de monorepo, CORS/cookies cross-app e 2–3 builds no Coolify. | Páginas públicas com JS quase zero e backend isolado. | Sobrecarga operacional desnecessária para manutenção solo; RSC do Next.js + cache Cloudflare já entregam LCP excelente com um único deploy. |
| **SvelteKit + PostgreSQL** | Bundle menor e excelente DX. | Ecossistema de editores ricos (Tiptap/tabelas), componentes acessíveis e integrações menos amplo que React. | Maior esforço para construir o painel admin editorial e componentes complexos. |
| **Laravel (PHP) + Inertia/Filament** | Produtividade excelente no painel admin. | Exige manter duas linguagens (PHP + TypeScript) e contratos menos unificados no frontend. | Preferência e consistência por TypeScript ponta a ponta com contratos Zod únicos. |
| **Microsserviços separados** | Alto custo de coordenação, rede, transações distribuídas e deploys. | Desnecessário para a escala inicial/média de uma escola autoral. | Overengineering grave; o monólito modular já garante isolamento por domínio e permite extração futura se algum módulo demandar escala independente. |

## Consequências

- **Positivas:** 1 repositório, 1 build Docker `linux/arm64` no Coolify, contratos Zod únicos, 100% da lógica crítica testável unitariamente via TDD sem rede/banco, e mitigação estrutural contra bypass de middleware (AuthN/AuthZ na camada de aplicação).
- **Atenções:** Disciplina estrita para não importar módulos de `infrastructure/` ou Next.js dentro de `domain/`, e controle rigoroso de Client Components (`'use client'`) para preservar o *performance budget* do bundle público.
