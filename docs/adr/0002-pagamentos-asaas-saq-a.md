# ADR-0002 — Pagamentos via Asaas (BRL, Escopo SAQ-A)

- **Status:** Aceita
- **Data:** 2026-12-25

## Contexto

A plataforma precisa comercializar 5 formatos de produto no lançamento:
1. Cursos gravados (compra avulsa);
2. Materiais digitais avulsos (PDFs, e-books, apostilas, áudios);
3. Turmas online ao vivo (com limite de vagas);
4. Assinaturas recorrentes / Clube de estudos (mensal/anual);
5. Aulas particulares 1-a-1 (avulsa ou pacotes de créditos).

O foco comercial inicial é o mercado brasileiro (**BRL**), exigindo **Pix**, **Cartão de crédito parcelado**, **Boleto** e **cobrança recorrente**, com máxima segurança (evitando escopo PCI-DSS pesado) e possibilidade futura de expandir para pagamentos internacionais (EUR/USD).

## Decisão

1. Adotar **Asaas** como gateway principal de pagamentos em `BRL` na v1.
2. Utilizar exclusivamente **fluxo seguro de checkout hospedado ou tokenização direta no provedor (escopo mínimo PCI-DSS SAQ-A)** — o servidor da plataforma **jamais** recebe, trafega, processa ou armazena PAN/CVV de cartão de crédito.
3. Isolar toda comunicação financeira atrás da porta hexagonal `PaymentGatewayPort`, permitindo adicionar um segundo adaptador (ex.: **Stripe** para `EUR`/`USD`) sem alterar regras de pedido, cupom ou concessão de acesso (`Entitlement`).
4. Tratar webhooks do Asaas com **verificação de token/assinatura dedicada**, **persistência do evento bruto (`payment_webhook_events`)** e **idempotência estrita** por `providerEventId`.
5. Executar **job diário de reconciliação** consultando status de cobranças/assinaturas pendentes no Asaas para eliminar risco de webhook perdido silenciosamente.

## Alternativas Consideradas

| Alternativa | Curto Prazo | Médio / Longo Prazo | Por que não escolhida |
| :--- | :--- | :--- | :--- |
| **Stripe Brasil (único gateway)** | Melhor DX e API para assinaturas e moedas estrangeiras. | Menor flexibilidade nativa no Brasil para parcelamento recorrente e Pix/Boleto comparado a gateways locais. | Foco comercial inicial é BRL (Pix + parcelamento BR); Stripe fica preparado como segundo adaptador futuro. |
| **Mercado Pago** | Alta familiaridade do consumidor brasileiro. | API de assinaturas recorrentes e webhooks historicamente menos previsíveis que Asaas. | Asaas oferece API mais limpa para recorrência, sem mensalidade fixa e opção futura de emissão automática de NFS-e. |
| **Hotmart / Kiwify (Checkout externo)** | Menor esforço inicial de integração. | Taxas de 6%–10% por venda, marca diluída e bloqueio para agenda 1-a-1 e RAG integrados. | Contraria a decisão de plataforma 100% própria com controle total de marca e dados. |

## Consequências

- **Positivas:** Taxas competitivas no Brasil, suporte nativo a Pix/Boleto/Parcelado/Assinaturas, zero armazenamento de dados sensíveis de cartão e desacoplamento total do domínio financeiro.
- **Atenções:** Coleta de CPF/CNPJ e dados mínimos de faturamento exigidos pelo Asaas deve seguir estritamente a política LGPD (criptografia em trânsito, minimização em logs e retenção fiscal de 5 anos).
