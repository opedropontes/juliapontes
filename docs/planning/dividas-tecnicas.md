# Registro Vivo de Dívidas Técnicas

Toda decisão consciente de adiamento, limitação temporária ou atalho controlado é registrada aqui e revisada obrigatoriamente no encerramento de cada fase junto ao respectivo `docs/handoffs/fase-NN-<slug>.md`.

**Legenda de Status:** `aberta` · `em_pagamento` · `quitada`

---

| ID | Módulo | Status | Descrição & Justificativa | Risco Aceito | Gatilho Objetivo para Pagamento | Referência |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- |
| **DT-01** | `lms` / `VideoProviderPort` | `aberta` | **Vídeos pagos hospedados inicialmente no YouTube (não-listado):** adotado para manter custo zero de streaming na v1 enquanto o catálogo pago é validado. A arquitetura já isola o player e o schema atrás de `VideoProviderPort` (`video_provider`, `video_external_id`). | Alunos mal-intencionados podem copiar e compartilhar a URL de vídeo não-listado fora da plataforma (proteção de PDFs pagos permanece forte via R2 privado + marca d'água). | Ativar adaptador **Bunny Stream** (ou Cloudflare Stream) quando: (a) faturamento recorrente de cursos gravados justificar o custo mínimo (~US\$ 1–5/mês) **ou** (b) houver qualquer evidência de compartilhamento indevido de links de aula. | [ADR-0003](../adr/0003-hospedagem-videos-youtube-para-stream.md) |
| **DT-02** | `billing` / `PaymentGatewayPort` | `aberta` | **Suporte exclusivo a `BRL` (Asaas) na v1:** embora o site seja 100% bilíngue (`PT-BR` e `IT`) para atender também falantes de italiano no Brasil, vendas diretas em `EUR`/`USD` com cartão internacional ficam para expansão futura via `PaymentGatewayPort`. | Alunos residentes na Europa sem cartão habilitado para cobrança em BRL/Asaas não conseguem finalizar checkout automático em EUR. | Implementar `StripePaymentAdapter` (multi-moeda EUR/USD) quando houver demanda recorrente de alunos residentes fora do Brasil (> 3 solicitações/mês). | [ADR-0002](../adr/0002-pagamentos-asaas-saq-a.md) |
| **DT-03** | `ai-tutor` / `lms` | `quitada` | **Moderação determinística de conteúdo sensível/ilícito e fila `FLAGGED` de comentários:** quitada na **Fase 9** (Issues [#10](https://github.com/opedropontes/juliapontes/issues/10) e [#26](https://github.com/opedropontes/juliapontes/issues/26)) via `src/domain/moderation/content-moderator.ts` (correspondência por palavra/frase inteira anti-falso-positivo PT/IT/EN), bloqueio pré-chamada externa no Tutor IA, `safetySettings` explícitos na API do Gemini, `FLAGGED` automático em `lesson_comments` e fila visual de moderação em `/admin/cursos`. | Risco mitigado antes do Go-Live (Fase 10). | **Quitada** em 2026-12-26 (Fase 9). | [Issue #26](https://github.com/opedropontes/juliapontes/issues/26) |

---

## Política de Revisão

- Ao fechar cada Fase, conferir se alguma dívida atingiu o gatilho objetivo ou se nova dívida precisa ser aberta.
- Nenhuma dívida técnica crítica de segurança (ex.: autenticação, PCI-DSS, exposição de banco, XSS/SQLi) é aceita como dívida — deve ser resolvida antes do merge.
