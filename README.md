# Júlia Pontes — Plataforma Profissional, Blog Bilíngue & EAD

Website profissional, blog editorial bilíngue (**Português/Italiano**), área gratuita de materiais/aulas e plataforma própria de ensino à distância (**EAD**), checkout integrado (**Asaas**), agendamento de aulas particulares 1-a-1 (**Google Calendar + Zoom/Meet**), **Tutor de Idiomas com IA (RAG)** e painel administrativo completo para a professora **Júlia Pontes** (Bacharelado, Licenciatura e Mestrado em Letras — Português/Italiano pela USP; docente no Circolo Italiano San Paolo).

## Visão Rápida da Stack & Infraestrutura

- **Aplicação:** Next.js (estável LTS, App Router / Server Components) + TypeScript + Tailwind CSS + `next-intl` (`PT-BR` / `IT`)
- **Arquitetura:** Monólito Modular com Arquitetura Hexagonal pragmática (*Ports & Adapters*), validação Schema-First (**Zod**) e erros explícitos (*Result pattern*)
- **Banco de Dados & Vetorização:** PostgreSQL LTS + extensão `pgvector` + Drizzle ORM
- **Pagamentos:** Asaas (`BRL` — Pix, Cartão parcelado, Boleto e Assinatura recorrente, escopo SAQ-A)
- **IA (Tutor RAG):** Google Gemini API + `pgvector` (ancorado estritamente na base didática da Júlia)
- **Videoconferência & Agenda:** Google Calendar + Zoom e Google Meet
- **E-mail Transacional:** Resend (fila assíncrona com retentativa)
- **Hospedagem & Dia 2:** Oracle Cloud Always Free (4 vCPUs Ampere ARM64, 24 GB RAM, 200 GB HD) gerenciada via **Coolify**, com **Cloudflare** (DNS, CDN, WAF, Tunnel, Turnstile, R2 para arquivos privados e backups criptografados off-site), **UptimeRobot** (monitoramento externo) e **OpenTelemetry + Grafana/Loki/Prometheus**.

## Documentação Viva

Toda a arquitetura, decisões técnicas (ADRs), modelagem de ameaças (STRIDE), DER, contratos, Design System, plano de fases, dívidas técnicas, operação Dia 2 e handoffs residem em [`docs/`](./docs/README.md).

- [Índice da Documentação (`docs/README.md`)](./docs/README.md)
- [Roadmap de Fases](./docs/planning/roadmap-fases.md)
- [Registro de Dívidas Técnicas](./docs/planning/dividas-tecnicas.md)
- [Design System (Especificação)](./docs/design/design-system.md)
- [Runbook de Operação Dia 2](./docs/operations/dia-2-runbook.md)
