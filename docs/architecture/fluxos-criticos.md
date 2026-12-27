# Fluxos Críticos — Diagramas Mermaid (Cirúrgicos)

Este documento mantém apenas diagramas de alto sinal (Pilar 1) para estados críticos, webhooks, concorrência de agenda, RAG e entrega segura de PDFs.

---

## 1. Máquina de Estados — Pedidos e Assinaturas (`billing`)

```mermaid
stateDiagram-v2
    [*] --> PENDING : Checkout criado no Asaas
    PENDING --> PAID : Webhook PAYMENT_CONFIRMED / RECEIVED
    PENDING --> FAILED : Cartão recusado / Boleto ou Pix expirado
    PENDING --> CANCELED : Cancelado antes do pagamento
    PAID --> REFUNDED : Estorno (revoga Entitlement)
    PAID --> CHARGEBACK : Contestação (revoga Entitlement + alerta Admin)
    REFUNDED --> [*]
    CHARGEBACK --> [*]
    FAILED --> [*]
    CANCELED --> [*]
```

```mermaid
stateDiagram-v2
    [*] --> ACTIVE : 1ª cobrança paga (concede Entitlement)
    ACTIVE --> PAST_DUE : Renovação vencida / cartão falhou (período de carência)
    PAST_DUE --> ACTIVE : Pagamento regularizado (mantém Entitlement)
    PAST_DUE --> EXPIRED : Fim da carência sem pagamento (revoga Entitlement)
    ACTIVE --> CANCELED : Aluno cancelou (mantém acesso até current_period_end)
    CANCELED --> EXPIRED : Data current_period_end atingida (revoga Entitlement)
    EXPIRED --> ACTIVE : Nova assinatura contratada
```

---

## 2. Sequência — Checkout Asaas, Webhook Idempotente e Reconciliação

```mermaid
sequenceDiagram
    actor Aluno
    participant App as Next.js App (Application)
    participant DB as PostgreSQL
    participant Asaas as Asaas API
    participant Worker as Worker (Outbox / Cron)
    participant Resend as Resend E-mail

    Aluno->>App: POST /api/checkout/session (productId, cupom, idempotencyKey)
    App->>DB: Valida sessão, preço real, cupom e vagas da turma
    App->>Asaas: Cria cobrança/assinatura (SAQ-A, sem PAN/CVV)
    Asaas-->>App: provider_payment_id + checkoutUrl / Pix QR
    App->>DB: Grava order (PENDING) com idempotency_key
    App-->>Aluno: Redireciona para checkout seguro / exibe QR Pix

    Note over Asaas,App: Pagamento confirmado pelo banco/operadora
    Asaas->>App: POST /api/webhooks/asaas (asaas-access-token)
    App->>App: Valida token (timingSafeEqual) + Schema Zod
    App->>DB: INSERT payment_webhook_events ON CONFLICT DO NOTHING
    alt Evento já processado
        App-->>Asaas: 200 OK (idempotente, sem efeitos colaterais)
    else Evento novo
        App->>DB: Transação: Order->PAID + Cria Entitlement + Credita aulas (se pacote) + Enfileira e-mail
        App-->>Asaas: 200 OK
        Worker->>Resend: Envia e-mail bilíngue de boas-vindas e acesso
    end

    Note over Worker,Asaas: Salvaguarda Dia 2 (Reconciliação diária)
    Worker->>DB: Busca orders PENDING antigas (> 15 min)
    Worker->>Asaas: Consulta status real na API
    Worker->>DB: Aplica transição pendente caso webhook tenha se perdido
```

---

## 3. Sequência — Reserva de Aula Particular 1-a-1 (Anti-Double-Booking + Zoom/Meet)

```mermaid
sequenceDiagram
    actor Aluno
    participant App as Next.js App
    participant GCal as Google Calendar API
    participant DB as PostgreSQL (btree_gist)
    participant Worker as Background Worker
    participant Video as Zoom API / Google Meet
    participant Resend as Resend E-mail

    Aluno->>App: GET /api/booking/slots (intervalo + fuso)
    App->>GCal: Consulta FreeBusy da agenda da Júlia (inclui Circolo Italiano)
    App->>DB: Lê grade semanal, bloqueios e reservas HOLD/CONFIRMED
    App-->>Aluno: Lista apenas horários realmente livres

    Aluno->>App: POST /api/booking/reserve (slot UTC + idempotencyKey)
    App->>GCal: Revalida FreeBusy em tempo real
    App->>DB: BEGIN TRANSACTION
    App->>DB: Verifica saldo no lesson_credit_ledger e debita 1 crédito
    App->>DB: INSERT private_lesson_bookings (constraint EXCLUDE USING gist)
    alt Conflito simultâneo de horário
        DB-->>App: Erro 23P01 (exclusion_violation)
        App->>DB: ROLLBACK
        App-->>Aluno: 409 CONFLICT_SLOT_UNAVAILABLE
    else Reserva confirmada atomicamente
        App->>DB: INSERT outbox_jobs (CREATE_MEETING_LINK + SEND_EMAIL)
        App->>DB: COMMIT
        App-->>Aluno: 201 Reserva confirmada (link chegando em instantes)
        Worker->>Video: Cria sala Zoom (ou gera Google Meet no evento)
        Worker->>GCal: Cria evento na agenda da Júlia com link da sala
        Worker->>DB: Atualiza booking com meeting_join_url e event_id
        Worker->>Resend: Envia confirmação + agenda lembretes (24h e 1h antes)
    end
```

---

## 4. Sequência — Tutor com IA (RAG Bilíngue com ACL SQL e Cota)

```mermaid
sequenceDiagram
    actor Aluno
    participant App as Next.js App
    participant DB as PostgreSQL + pgvector
    participant Gemini as Google Gemini API

    Aluno->>App: POST /api/ai-tutor/chat (mensagem, locale, productId?)
    App->>DB: Verifica sessão + Entitlement ativo com includes_ai_tutor=true
    App->>DB: Incrementa ai_usage_quotas atomicamente (checa limite diário)
    alt Cota excedida
        App-->>Aluno: 429 AI_QUOTA_EXCEEDED
    else Dentro da cota
        App->>App: Sanitiza entrada (tamanho + defesa anti-prompt-injection)
        App->>Gemini: Gera embedding da pergunta
        Gemini-->>App: Vetor queryEmbedding
        App->>DB: Busca Top-K em rag_chunks FILTRADO em SQL pelos Entitlements do aluno
        alt Nenhum trecho acima do limiar de similaridade
            App-->>Aluno: Resposta transparente fora da base + link para Dúvidas da Júlia
        else Trechos relevantes encontrados
            App->>Gemini: Prompt de sistema isolado + trechos recuperados + pergunta
            Gemini-->>App: Resposta fundamentada no idioma do aluno (PT/IT)
            App->>DB: Salva ai_messages com citations_json e tokens consumidos
            App-->>Aluno: Resposta + citações exatas das apostilas/aulas da Júlia + saldo diário
        end
    end
```

---

## 5. Sequência — Download de PDF Pago com Marca d'Água Dinâmica

```mermaid
sequenceDiagram
    actor Aluno
    participant App as Next.js App
    participant DB as PostgreSQL
    participant R2 as Cloudflare R2 (Privado)
    participant PDF as PdfLibAdapter

    Aluno->>App: GET /api/lms/attachments/[attachmentId]/download
    App->>DB: Verifica sessão + Entitlement ativo no curso/material
    alt Sem acesso
        App-->>Aluno: 403 FORBIDDEN
    else Acesso válido
        alt PDF pago com apply_watermark=true e <= 25 MB
            App->>R2: Lê stream/buffer privado do PDF original
            App->>PDF: Estampa rodapé (Nome, E-mail, Data/ID) com limite de memória
            App-->>Aluno: 200 application/pdf (private, no-store)
        else Áudio / arquivo grande / recurso sem marca d'água
            App->>R2: Gera Signed URL válida por 60 segundos
            App-->>Aluno: 302 Redirect para Signed URL
        end
    end
```
