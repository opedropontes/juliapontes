# Handoff — Fase 08: Módulos `booking` + `notifications` (Agenda de Aulas Particulares 1-a-1, Créditos, Google Calendar, Zoom/Meet e Outbox)

- **Data:** 2026-12-26
- **Issue Relacionada:** [#9 — [Fase 8] Agenda de Aulas Particulares 1-a-1 (Google Calendar + Zoom/Meet + Créditos)](https://github.com/opedropontes/juliapontes/issues/9)
- **Status:** Concluída e aprovada (commit na `main` e Issue `#9` fechada)

---

## 1. O que foi feito (Entregas e Validações)

1. **Schema PostgreSQL (`drizzle/0006_booking_and_notifications.sql`) & Restrição Física Anti-Double-Booking:**
   - Atualizados `docs/planning/roadmap-fases.md`, `docs/architecture/modelo-dados-der.md` (§3.5, §3.7) e `docs/architecture/contratos-schema-first.md` (§2.6) no mesmo diff.
   - Adicionadas **4 novas tabelas** (total de **49 tabelas** no PostgreSQL 16): `availability_rules`, `availability_blocks`, `private_lesson_bookings` (com `tstzrange` customizado) e `outbox_jobs`, além dos enums `booking_status`, `outbox_job_type` e `outbox_job_status`.
   - Aplicada manualmente e verificada em `pg_constraint` (`contype: 'x'`) a constraint física:
     `EXCLUDE USING gist ("slot_range" WITH &&) WHERE ("status" IN ('HOLD', 'CONFIRMED'))`.
   - Adicionada permissão `"booking:manage_schedule"` (`ADMIN` + 2FA obrigatório) em `src/domain/identity/rbac.ts`.
   - **Zero novas dependências de produção:** `fetch` nativo do Node 24 para Google Calendar v3, Zoom Server-to-Server OAuth e Resend; `Intl.DateTimeFormat` nativo para conversão DST-safe de fusos IANA.
2. **Domínio Puro & Portas Hexagonais (`src/domain/booking/`, `src/domain/ports/booking.ports.ts`, `src/application/contracts/booking.contracts.ts`):**
   - `types.ts`: tipos puros (`MeetingProvider`, `BookingDiscipline`, `BookingStatus`, registros de regras, bloqueios, reservas e outbox).
   - `timezone.ts`: validação IANA, `getZonedDateParts`, `zonedWallTimeToUtc` com 2 iterações para precisão em DST e `formatBookingDateTime` (`PT-BR`/`IT`).
   - `slot-calculator.ts`: cálculo de horários livres subtraindo antecedência mínima, bloqueios, reservas ativas + buffer e ocupações FreeBusy do Google Calendar.
   - `reschedule-policy.ts`: janela mínima de 24h (`assertWithinModificationWindow`), agendamento de lembretes `-24h` / `-1h` e backoff exponencial do outbox (`1m / 5m / 15m / 60m`).
   - Contratos Zod `.strict()` para consulta de slots, reserva, reagendamento, cancelamento, regras semanais, bloqueios e política.
3. **Adaptadores Externos, Repositório Transacional, Seed & Worker (`src/infrastructure/booking/`, `src/infrastructure/email/`, `src/application/notifications/`, `src/worker/index.ts`):**
   - `GoogleCalendarAdapter`: integração `fetch`-native Google Calendar v3 (FreeBusy, criação/atualização/exclusão de eventos e Google Meet) com fallback seguro de demonstração local fora de produção.
   - `CompositeVideoMeetingAdapter`: Zoom Server-to-Server OAuth + delegação Google Meet + URL de contingência / modo local.
   - `ResendEmailAdapter`: estendido com `sendBookingEmail` bilíngue (`PT-BR`/`IT`) para `CONFIRMED`, `RESCHEDULED`, `CANCELED`, `REMINDER_24H` e `REMINDER_1H`.
   - `PgBookingRepository`: travas consultivas em ordem canônica (`pg_advisory_xact_lock(hashtext('booking_slot_gate'))` → `credit_ledger_<userId>`), débito/estorno/reagendamento atômicos, tratamento de `23P01`/`40P01` como conflito de horário e consumo de outbox com `FOR UPDATE SKIP LOCKED`.
   - `seed-booking.ts`: 5 regras semanais iniciais em `America/Sao_Paulo` e política padrão `booking_policy` (integrado a `seed-content.ts`).
   - `OutboxProcessorService` integrado ao ciclo periódico de `src/worker/index.ts` (`WORKER_OUTBOX_INTERVAL_MS`).
4. **Endpoints HTTP (11 novas rotas):**
   - Aluno: `GET /api/booking/slots`, `GET /api/booking/my-bookings`, `POST /api/booking/reserve`, `POST /api/booking/[bookingId]/reschedule` e `POST /api/booking/[bookingId]/cancel`.
   - Admin (`ADMIN` + 2FA obrigatório): `GET /api/admin/booking/schedule`, `POST /api/admin/booking/rules`, `DELETE /api/admin/booking/rules/[ruleId]`, `POST /api/admin/booking/blocks`, `DELETE /api/admin/booking/blocks/[blockId]` e `PUT /api/admin/booking/policy`.
5. **UI Editorial Bilíngue (`PT-BR` / `IT`, zero jargão técnico):**
   - Área do Aluno (`/aluno/agenda` — `StudentBookingClient.tsx`): seleção de disciplina independente (`Italiano` ou `Português`), seletor de fuso horário IANA, grade de horários livres em **colunas de calendário responsivas** (CSS Grid + `subgrid`, cabeçalhos compactos `dia da semana` + `DD mês` via `formatCalendarDayHeader`, até 14 dias), saldo de créditos `tabular-nums`, feedback `aria-live="polite"`, e modais nativos `<dialog>` para reagendamento (também em colunas compactas) e cancelamento.
   - Estúdio Administrativo (`/admin/agenda` — `AdminScheduleClient.tsx` + aba **Agenda 1-a-1** em `AdminStudioShell.tsx`): gestão da política, grade semanal recorrente, bloqueios manuais, lista de reservas e fila de avisos/convites.
   - Atalhos integrados em `/aluno`, `/admin` e `AccountPanelClient.tsx`.
6. **Pirâmide Completa de Testes (4 Camadas Verdes):**
   - **Lint & Types:** `eslint .` (`0` erros/warnings) e `tsc --noEmit` (`0` erros).
   - **Unitários + Contrato (`npm run test`):** 19 arquivos / **70 testes passando** (incl. `tests/unit/booking.test.ts`, `tests/contract/booking-contracts.test.ts`, `i18n-parity.test.ts` e `rbac.test.ts`).
   - **Integração Real PostgreSQL 16 + `btree_gist` (`npm run test:integration`):** 7 arquivos / **9 testes passando** (incl. `tests/integration/booking.integration.test.ts`: bloqueio paralelo de double-booking, corrida paralela com 1 crédito, anti-IDOR, regra de 24h, reagendamento, cancelamento com estorno, outbox e RBAC+2FA+auditoria).
   - **E2E Playwright + `axe-core` (`npm run test:e2e`):** **9/9 passando** (`booking.spec.ts` em `3.8s`, `0` violações WCAG críticas/sérias, `0` erros de console/página e `0` usuários sintéticos residuais no banco).
   - **Build, Auditoria & Docs:** `next build` (52 páginas estáticas + 66 rotas dinâmicas), `npm audit --omit=dev` (`0` vulnerabilidades) e `npm run docs:api` (`typedoc`).

---

## 2. O que deu errado e como foi corrigido

1. **Regra `react-hooks/set-state-in-effect` no `StudentBookingClient.tsx`:** `setTimezone`/`setLoadingSlots` síncronos dentro de `useEffect` foram sinalizados pelo ESLint do React 19. Corrigido resolvendo o fuso detectado e buscando os slots de forma assíncrona dentro do efeito com flag de cancelamento, e acionando `fetchSlots` diretamente no `onChange` do seletor de fuso.
2. **Import incorreto de `MeetingProvider` (`TS2305`):** o tipo não era exportado por `src/domain/catalog/types.ts`. Corrigido declarando e exportando `MeetingProvider = "ZOOM" | "GOOGLE_MEET"` em `src/domain/booking/types.ts` e atualizando os imports dependentes.
3. **Deadlock PostgreSQL `40P01` em reservas simultâneas (`EXCLUDE USING gist`):** duas transações paralelas segurando locks consultivos distintos por usuário (`credit_ledger_<userA>` vs `credit_ledger_<userB>`) e colidindo no índice GiST acionavam `deadlock detected`. Corrigido adquirindo o lock canônico global `pg_advisory_xact_lock(hashtext('booking_slot_gate'))` **antes** de `credit_ledger_<userId>` em `pg-booking.repository.ts` e tratando tanto `23P01` quanto `40P01` como `CONFLICT_SLOT_UNAVAILABLE`.
4. **Seletor E2E em `tests/e2e/booking.spec.ts` colidindo com `ReadingThemeControl`:** `page.locator('button[aria-pressed]')` capturava os botões de tema no `<header>` enquanto os slots carregavam. Corrigido escopando para `page.locator("main button[aria-pressed]")`, verificando `aria-pressed="true"` após o clique e aguardando visibilidade do seletor no modal `<dialog>` de reagendamento.
5. **Race condition de estado/feedback em `StudentBookingClient.tsx` (capturada pelo E2E):** `handleConfirmReschedule` (e também `handleConfirmReserve` / `handleConfirmCancel`) exibia o feedback de sucesso **antes** de `await refreshBookingsAndSlots()` finalizar, permitindo clique em `Cancelar aula` no registro antigo já marcado como `RESCHEDULED` no banco (`"Esta aula já foi cancelada ou concluída."`). Corrigido executando `await refreshBookingsAndSlots()` (com `cache: "no-store"`) **antes** de fechar o `<dialog>` e atualizar o banner de feedback.
6. **Interpolação de `booking.errors.windowClosed`:** em `StudentBookingClient.tsx`, `translateKey` não repassava `{ minHours: policy.rescheduleMinHours }`, o que cairia no fallback `errors.generic`. Corrigido repassando o parâmetro quando a chave for `booking.errors.windowClosed`.

---

## 3. Lições Aprendidas e Pontos de Atenção para a Fase 9 (`#10` Estúdio Administrativo + `#26` / `DT-03` Moderação)

1. **Ordem de estado em mutações assíncronas com listas:** sempre aguardar a sincronização (`refresh*` com `cache: "no-store"`) **antes** de sinalizar sucesso na UI ou reabilitar ações em linhas que mudam de status — especialmente útil nas ações de aprovação/moderação e publicação do Estúdio Administrativo (Fase 9).
2. **Ordem canônica de locks sob `EXCLUDE USING gist`:** qualquer futura operação transacional concorrente que combine trava por usuário e exclusão física global deve adquirir o lock de escopo mais amplo antes do lock individual.
3. **Revisão de Dívidas Técnicas (`docs/planning/dividas-tecnicas.md`):**
   - `DT-01` (YouTube não-listado → Bunny/Cloudflare Stream): `aberta` (gatilho não atingido).
   - `DT-02` (BRL/Asaas exclusivo na v1): `aberta` (gatilho não atingido).
   - `DT-03` (Moderação de conteúdo sensível/ilícito no Tutor IA + fila `FLAGGED` de comentários — Issue [#26](https://github.com/opedropontes/juliapontes/issues/26)): `aberta` e **programada para pagamento na Fase 9**.
   - **Nenhuma nova dívida técnica aberta na Fase 8.**

---

## 4. Como verificar

Pré-requisitos: `docker compose up -d`, `npm run db:migrate` e `npm run db:seed` para os itens 2–4 (ver [`README.md`](../../README.md#como-rodar-localmente)).

1. **Domínio e contratos:** `npx vitest run tests/unit/booking.test.ts tests/contract/booking-contracts.test.ts` → 2 arquivos / 5 testes verdes (fuso IANA/DST, cálculo de slots, janela de 24h, lembretes/backoff, payloads `.strict()`).
2. **Migração `0006` e constraint física:** `grep -c 'CREATE TABLE' drizzle/0006_booking_and_notifications.sql` → `4` tabelas; após migrar, `docker compose exec -T postgres psql -U juliapontes -d juliapontes -tAc "SELECT conname FROM pg_constraint WHERE contype = 'x' AND conrelid = 'private_lesson_bookings'::regclass;"` → `private_lesson_bookings_no_overlap_active` (`EXCLUDE USING gist ("slot_range" WITH &&) WHERE ("status" IN ('HOLD', 'CONFIRMED'))`).
3. **Integração PostgreSQL real:** `DATABASE_URL=$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-) npm run test:integration -- tests/integration/booking.integration.test.ts` → 1 teste verde (double-booking `23P01`, crédito único, anti-IDOR, regra de 24h e outbox).
4. **E2E + `axe-core`:** `npm run test:e2e -- tests/e2e/booking.spec.ts` → 1 cenário verde (compra de pacote de 4 aulas → agenda → reagendamento → cancelamento com estorno de crédito).
5. **Telas:** com `npm run dev`, `/pt/aluno/agenda` lista horários por disciplina e fuso para aluno com créditos; `/pt/admin/agenda` exige `ADMIN`.

---

## 5. Pendências e Dívidas Técnicas

Revisão de 2026-12-27 ([`dividas-tecnicas.md`](../planning/dividas-tecnicas.md)):

- `DT-01` e `DT-02`: `aberta`, sem gatilho atingido.
- `DT-03` (`ai-tutor` / `lms` — moderação e fila `FLAGGED`, Issue `#26`): `aberta`, programada para pagamento na Fase 9.
- **Pendências:** nenhuma aberta nesta fase; chaves reais de Google Calendar, Zoom e Resend em produção entram no Go-Live (Fase 10).
- **Próxima fase:** Fase 9 (`#10` + `#26` — Estúdio Administrativo e Moderação).
