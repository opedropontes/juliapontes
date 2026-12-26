# ADR-0005 — Agenda de Aulas Particulares 1-a-1 (Google Calendar + Zoom & Google Meet)

- **Status:** Aceita
- **Data:** 2026-12-25

## Contexto

A Júlia leciona no **Circolo Italiano San Paolo** e oferece aulas particulares 1-a-1 e turmas online. Hoje ela e seus alunos já utilizam **Zoom**, mas também há interesse em suportar **Google Meet**. A venda e o agendamento de aulas particulares 1-a-1 ocorrerão diretamente na plataforma, tanto como **aula avulsa** quanto em **pacotes de créditos** (ex.: 4, 8 ou 12 aulas).

Os principais riscos técnicos são:
1. **Concorrência / *Double-booking*:** dois alunos reservarem o mesmo horário simultaneamente ou reservarem um horário em que a Júlia esteja em aula no Circolo Italiano;
2. **Desencontro de fuso horário** (alunos no Brasil e eventualmente na Itália/exterior);
3. **Falha na criação da sala de vídeo** (Zoom ou Meet) após débito do crédito.

## Decisão

1. **Fonte de Verdade de Disponibilidade Híbrida:**
   - A Júlia define no painel admin sua grade semanal recorrente, duração da aula, intervalo (*buffer*) entre aulas, antecedência mínima de reserva e bloqueios manuais;
   - Ao listar horários livres e antes de confirmar a reserva, o serviço consulta a API **FreeBusy do Google Calendar** da Júlia (com cache curto de segurança e revalidação no momento da reserva), bloqueando qualquer compromisso pessoal ou aula do Circolo Italiano.
2. **Proteção Atômica contra *Double-booking* no PostgreSQL:**
   - Armazenar todos os horários em **UTC (`timestamptz`)** (convertidos na UI para o fuso do aluno com indicação explícita do fuso);
   - Utilizar **constraint de exclusão temporal (`EXCLUDE USING gist` com `tstzrange`)** (ou trava única de slot + transação `SERIALIZABLE` / `SELECT FOR UPDATE`) na tabela `private_lesson_bookings` para horários com status `PENDING_PAYMENT` (TTL curto de 15 min) ou `CONFIRMED`, garantindo **impossibilidade física no banco** de duas reservas sobrepostas.
3. **Suporte Dual a Videoconferência (`VideoMeetingPort`):**
   - **Zoom (padrão configurável):** integração via Zoom Server-to-Server OAuth API para gerar reunião exclusiva por aula/turma (com fallback seguro para link configurado pela Júlia);
   - **Google Meet:** geração automática de `conferenceData` ao criar o evento no Google Calendar;
   - A Júlia escolhe o provedor padrão no Admin e pode sobrescrever por turma ou reserva.
4. **Créditos & Política de Reagendamento:**
   - Compras de pacotes geram registros imutáveis no ledger `lesson_credit_ledger` (`CREDIT_PURCHASE`, `BOOKING_DEBIT`, `RESCHEDULE_REFUND`, `ADMIN_ADJUSTMENT`), evitando saldo inconsistente;
   - Política configurável pela Júlia (padrão: cancelamento/reagendamento gratuito até **24h antes** do horário da aula devolvendo o crédito automaticamente).

## Alternativas Consideradas

| Alternativa | Curto Prazo | Médio / Longo Prazo | Por que não escolhida |
| :--- | :--- | :--- | :--- |
| **Cal.com incorporado** | Acelera tela de agenda. | Fragmenta experiência de créditos, checkout Asaas e painel admin da Júlia em dois sistemas. | Stakeholder optou por agenda e venda 100% integradas na plataforma. |
| **Agenda interna sem Google Calendar** | Dispensa OAuth Google. | Alto risco de choque com aulas presenciais/online no Circolo Italiano. | Inaceitável operacionalmente para a rotina real da professora. |

## Consequências

- **Positivas:** Zero choque de horários entre Circolo Italiano e alunos particulares, experiência fluida no Zoom (que alunos já dominam) ou Meet, rastreabilidade contábil exata de créditos.
- **Atenções:** Caso a API do Zoom/Calendar falhe temporariamente após o lock da reserva no banco, o job em fila (`outbox_jobs`) retenta a criação do link e notifica a Júlia no Admin se esgotar as tentativas (nunca perde a reserva paga).
