import { formatBookingDateTime } from "@/domain/booking/timezone";
import type {
  BookingDiscipline,
  BookingEmailKind,
  MeetingProvider,
} from "@/domain/booking/types";
import { formatBrlCents } from "@/domain/billing/pricing";
import type { PaymentMethod } from "@/domain/catalog/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { BookingNotificationEmailPort } from "@/domain/ports/booking.ports";
import type { BillingNotificationEmailPort } from "@/domain/ports/billing.ports";
import type { NewsletterEmailPort } from "@/domain/ports/newsletter.ports";
import type { EmailProviderPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { logger } from "@/infrastructure/logging/logger";

const RESEND_API_URL = "https://api.resend.com/emails";

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildEditorialEmailHtml(params: {
  readonly heading: string;
  readonly greeting: string;
  readonly body: string;
  readonly ctaLabel: string;
  readonly ctaUrl: string;
  readonly footerNote: string;
}): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<body style="margin:0;padding:32px 16px;background:#F6F2EA;font-family:'IBM Plex Sans',Arial,sans-serif;color:#1C1917;">
  <div style="max-width:560px;margin:0 auto;background:#FCFBF7;border:1px solid #D9D0C1;border-radius:8px;padding:32px;">
    <p style="margin:0 0 12px;font-size:12px;letter-spacing:0.1em;text-transform:uppercase;color:#8E3524;font-weight:600;">Júlia Pontes · Italiano &amp; Português</p>
    <h1 style="margin:0 0 16px;font-family:Georgia,serif;font-size:24px;line-height:1.25;font-weight:500;color:#1C1917;">${escapeHtml(params.heading)}</h1>
    <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">${escapeHtml(params.greeting)}</p>
    <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#595147;">${escapeHtml(params.body)}</p>
    <p style="margin:0 0 24px;">
      <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;background:#8E3524;color:#FCFBF7;text-decoration:none;font-size:14px;font-weight:500;padding:12px 20px;border-radius:4px;">${escapeHtml(params.ctaLabel)}</a>
    </p>
    <p style="margin:0;font-size:12px;line-height:1.5;color:#595147;border-top:1px solid #D9D0C1;padding-top:16px;">${escapeHtml(params.footerNote)}</p>
  </div>
</body>
</html>`;
}

/**
 * Adaptador bilíngue (`PT-BR` / `IT`) de envio transacional via Resend API.
 * Em ambiente local sem `RESEND_API_KEY`, registra apenas um aviso de desenvolvimento
 * para inspeção do fluxo de verificação/redefinição sem depender de SMTP externo.
 */
export class ResendEmailAdapter
  implements
    EmailProviderPort,
    BookingNotificationEmailPort,
    BillingNotificationEmailPort,
    NewsletterEmailPort
{
  constructor(
    private readonly config: {
      readonly apiKey: string | undefined;
      readonly fromAddress: string;
      readonly isProductionHttps: boolean;
    },
  ) {}

  private async dispatch(input: {
    readonly toEmail: string;
    readonly subject: string;
    readonly html: string;
    readonly text: string;
    readonly devActionUrl: string;
    readonly kind: "verification" | "password-reset" | "booking" | "billing" | "newsletter";
  }): Promise<Result<void, AppError>> {
    if (!this.config.apiKey) {
      if (this.config.isProductionHttps) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable"));
      }
      // Apenas em dev local sem Resend configurado (nunca exposto em produção HTTPS).
      // O link carrega token de uso único: `logger.info` de dev é o único ponto que o imprime.
      logger.info("email.dev_link", { kind: input.kind, url: input.devActionUrl });
      return ok(undefined);
    }

    try {
      const response = await fetch(RESEND_API_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: this.config.fromAddress,
          to: [input.toEmail],
          subject: input.subject,
          html: input.html,
          text: input.text,
        }),
        signal: AbortSignal.timeout(8_000),
      });

      if (!response.ok) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable"));
      }

      return ok(undefined);
    } catch {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable"));
    }
  }

  async sendVerificationEmail(input: {
    readonly toEmail: string;
    readonly recipientName: string;
    readonly verificationUrl: string;
    readonly locale: SupportedLocale;
  }): Promise<Result<void, AppError>> {
    const isIt = input.locale === "it";
    const subject = isIt
      ? "Conferma il tuo indirizzo e-mail — Júlia Pontes"
      : "Confirme seu endereço de e-mail — Júlia Pontes";
    const heading = isIt ? "Conferma la tua iscrizione" : "Confirme seu cadastro";
    const greeting = isIt ? `Ciao ${input.recipientName},` : `Olá, ${input.recipientName},`;
    const body = isIt
      ? "Per completare l'attivazione del tuo account e accedere ai tuoi studi, conferma il tuo indirizzo e-mail usando il pulsante qui sotto. Il link scade tra 24 ore."
      : "Para concluir a ativação da sua conta e acompanhar seus estudos, confirme seu endereço de e-mail usando o botão abaixo. O link expira em 24 horas.";
    const ctaLabel = isIt ? "Conferma e-mail" : "Confirmar e-mail";
    const footerNote = isIt
      ? "Se non hai richiesto questa iscrizione, puoi ignorare questo messaggio in tutta sicurezza."
      : "Se você não solicitou este cadastro, pode ignorar esta mensagem com segurança.";

    return this.dispatch({
      toEmail: input.toEmail,
      subject,
      html: buildEditorialEmailHtml({
        heading,
        greeting,
        body,
        ctaLabel,
        ctaUrl: input.verificationUrl,
        footerNote,
      }),
      text: `${greeting}\n\n${body}\n\n${ctaLabel}: ${input.verificationUrl}\n\n${footerNote}`,
      devActionUrl: input.verificationUrl,
      kind: "verification",
    });
  }

  async sendPasswordResetEmail(input: {
    readonly toEmail: string;
    readonly recipientName: string;
    readonly resetUrl: string;
    readonly locale: SupportedLocale;
  }): Promise<Result<void, AppError>> {
    const isIt = input.locale === "it";
    const subject = isIt
      ? "Reimposta la tua password — Júlia Pontes"
      : "Redefina sua senha — Júlia Pontes";
    const heading = isIt ? "Recupero della password" : "Recuperação de senha";
    const greeting = isIt ? `Ciao ${input.recipientName},` : `Olá, ${input.recipientName},`;
    const body = isIt
      ? "Abbiamo ricevuto una richiesta per creare una nuova password per il tuo account. Usa il pulsante qui sotto entro 1 ora."
      : "Recebemos uma solicitação para criar uma nova senha para a sua conta. Use o botão abaixo em até 1 hora.";
    const ctaLabel = isIt ? "Crea nuova password" : "Criar nova senha";
    const footerNote = isIt
      ? "Se non sei stato tu a richiedere il cambio password, ignora questo messaggio: la tua password attuale resterà invariata."
      : "Se não foi você quem solicitou a troca, ignore esta mensagem: sua senha atual permanece inalterada.";

    return this.dispatch({
      toEmail: input.toEmail,
      subject,
      html: buildEditorialEmailHtml({
        heading,
        greeting,
        body,
        ctaLabel,
        ctaUrl: input.resetUrl,
        footerNote,
      }),
      text: `${greeting}\n\n${body}\n\n${ctaLabel}: ${input.resetUrl}\n\n${footerNote}`,
      devActionUrl: input.resetUrl,
      kind: "password-reset",
    });
  }

  async sendBookingEmail(input: {
    readonly kind: BookingEmailKind;
    readonly toEmail: string;
    readonly recipientName: string;
    readonly locale: SupportedLocale;
    readonly discipline: BookingDiscipline;
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly timezone: string;
    readonly meetingJoinUrl: string | null;
    readonly meetingProvider: MeetingProvider;
    readonly manageUrl: string;
    readonly reason?: string | null;
  }): Promise<Result<void, AppError>> {
    const isIt = input.locale === "it";
    const disciplineLabel =
      input.discipline === "PORTUGUESE"
        ? isIt
          ? "Portoghese"
          : "Português"
        : "Italiano";
    const formatted = formatBookingDateTime(
      input.startsAt,
      input.endsAt,
      input.timezone,
      input.locale,
    );
    const providerLabel = input.meetingProvider === "GOOGLE_MEET" ? "Google Meet" : "Zoom";

    const copyByKind: Readonly<
      Record<BookingEmailKind, { readonly subject: string; readonly heading: string; readonly body: string }>
    > = {
      CONFIRMED: {
        subject: isIt
          ? `Lezione privata confermata (${disciplineLabel}) — Júlia Pontes`
          : `Aula particular confirmada (${disciplineLabel}) — Júlia Pontes`,
        heading: isIt ? "La tua lezione è confermata!" : "Sua aula está confirmada!",
        body: isIt
          ? `La tua lezione individuale di ${disciplineLabel} è fissata per ${formatted.fullLabel}. Piattaforma: ${providerLabel}.`
          : `Sua aula particular de ${disciplineLabel} está confirmada para ${formatted.fullLabel}. Sala via ${providerLabel}.`,
      },
      RESCHEDULED: {
        subject: isIt
          ? `Lezione spostata (${disciplineLabel}) — Júlia Pontes`
          : `Aula reagendada (${disciplineLabel}) — Júlia Pontes`,
        heading: isIt ? "Nuovo orario confermato" : "Novo horário confirmado",
        body: isIt
          ? `La tua lezione individuale di ${disciplineLabel} è stata spostata a ${formatted.fullLabel}. Piattaforma: ${providerLabel}.`
          : `Sua aula particular de ${disciplineLabel} foi reagendada para ${formatted.fullLabel}. Sala via ${providerLabel}.`,
      },
      CANCELED: {
        subject: isIt
          ? `Lezione annullata (${disciplineLabel}) — Júlia Pontes`
          : `Aula cancelada (${disciplineLabel}) — Júlia Pontes`,
        heading: isIt ? "Lezione annullata" : "Aula cancelada",
        body: isIt
          ? `La lezione di ${disciplineLabel} prevista per ${formatted.fullLabel} è stata annullata.${input.reason ? ` Motivo: ${input.reason}` : ""}`
          : `A aula de ${disciplineLabel} prevista para ${formatted.fullLabel} foi cancelada.${input.reason ? ` Motivo: ${input.reason}` : ""}`,
      },
      REMINDER_24H: {
        subject: isIt
          ? `Promemoria: lezione domani (${disciplineLabel}) — Júlia Pontes`
          : `Lembrete: sua aula é amanhã (${disciplineLabel}) — Júlia Pontes`,
        heading: isIt ? "A domani per la lezione!" : "Até amanhã na aula!",
        body: isIt
          ? `Ti ricordiamo la lezione individuale di ${disciplineLabel} prevista per ${formatted.fullLabel} su ${providerLabel}.`
          : `Lembramos sua aula particular de ${disciplineLabel} marcada para ${formatted.fullLabel} via ${providerLabel}.`,
      },
      REMINDER_1H: {
        subject: isIt
          ? `La tua lezione inizia tra 1 ora (${disciplineLabel}) — Júlia Pontes`
          : `Sua aula começa em 1 hora (${disciplineLabel}) — Júlia Pontes`,
        heading: isIt ? "Tra poco si comincia!" : "Começamos em breve!",
        body: isIt
          ? `La tua lezione individuale di ${disciplineLabel} inizia tra circa 1 ora (${formatted.fullLabel}) su ${providerLabel}.`
          : `Sua aula particular de ${disciplineLabel} começa em cerca de 1 hora (${formatted.fullLabel}) via ${providerLabel}.`,
      },
    };

    const chosen = copyByKind[input.kind];
    const greeting = isIt ? `Ciao ${input.recipientName},` : `Olá, ${input.recipientName},`;
    const ctaUrl =
      input.kind !== "CANCELED" && input.meetingJoinUrl ? input.meetingJoinUrl : input.manageUrl;
    const ctaLabel =
      input.kind !== "CANCELED" && input.meetingJoinUrl
        ? isIt
          ? `Entra su ${providerLabel}`
          : `Abrir sala no ${providerLabel}`
        : isIt
          ? "Gestisci le mie lezioni"
          : "Gerenciar minhas aulas";
    const footerNote = isIt
      ? `Puoi gestire o riprogrammare le tue lezioni dalla tua Area Studenti: ${input.manageUrl}`
      : `Você pode consultar ou reagendar suas aulas na sua Área do Aluno: ${input.manageUrl}`;

    return this.dispatch({
      toEmail: input.toEmail,
      subject: chosen.subject,
      html: buildEditorialEmailHtml({
        heading: chosen.heading,
        greeting,
        body: chosen.body,
        ctaLabel,
        ctaUrl,
        footerNote,
      }),
      text: `${greeting}\n\n${chosen.body}\n\n${ctaLabel}: ${ctaUrl}\n\n${footerNote}`,
      devActionUrl: ctaUrl,
      kind: "booking",
    });
  }

  /**
   * Envia o e-mail bilíngue (`PT-BR` / `IT`) de pagamento confirmado com o link de acesso
   * à Área do Aluno (Contrato §2.3 / fluxo crítico §2).
   *
   * @param input - Destinatário, locale, produto, valor em centavos, método/parcelas e URL de acesso.
   * @returns `ok(undefined)` quando aceito pelo provedor; `err(EXTERNAL_PROVIDER_ERROR)` em falha
   *          (o processador do outbox mantém o job para retry com backoff).
   * @example
   * const res = await adapter.sendOrderPaidEmail({
   *   toEmail: "aluno@exemplo.com",
   *   recipientName: "Aluno",
   *   locale: "pt",
   *   productTitle: "Pacote 4 Aulas Particulares 1-a-1 (Online)",
   *   totalCents: 56_000,
   *   paymentMethod: "PIX",
   *   installments: 1,
   *   accessUrl: "https://app.juliapontes.com.br/pt/conta",
   * });
   */
  async sendOrderPaidEmail(input: {
    readonly toEmail: string;
    readonly recipientName: string;
    readonly locale: SupportedLocale;
    readonly productTitle: string;
    readonly totalCents: number;
    readonly paymentMethod: PaymentMethod;
    readonly installments: number;
    readonly accessUrl: string;
  }): Promise<Result<void, AppError>> {
    const isIt = input.locale === "it";
    const methodLabel: Record<PaymentMethod, string> = isIt
      ? { PIX: "Pix", CREDIT_CARD: "carta di credito", BOLETO: "bollettino" }
      : { PIX: "Pix", CREDIT_CARD: "cartão de crédito", BOLETO: "boleto" };
    const installments =
      input.installments > 1
        ? isIt
          ? ` in ${input.installments} rate`
          : ` em ${input.installments}x`
        : "";
    const amountLabel = formatBrlCents(input.totalCents, input.locale);

    const subject = isIt
      ? `Pagamento confermato — ${input.productTitle} · Júlia Pontes`
      : `Pagamento confirmado — ${input.productTitle} · Júlia Pontes`;
    const heading = isIt ? "Pagamento confermato" : "Pagamento confirmado";
    const greeting = isIt ? `Ciao ${input.recipientName},` : `Olá, ${input.recipientName},`;
    const body = isIt
      ? `Abbiamo ricevuto il tuo pagamento di ${amountLabel} per "${input.productTitle}" (${methodLabel[input.paymentMethod]}${installments}). Il tuo accesso è già attivo nell'Area Studente.`
      : `Recebemos o seu pagamento de ${amountLabel} referente a "${input.productTitle}" (${methodLabel[input.paymentMethod]}${installments}). O seu acesso já está liberado na Área do Aluno.`;
    const ctaLabel = isIt ? "Vai all'Area Studente" : "Acessar Área do Aluno";
    const footerNote = isIt
      ? `Puoi accedere ai tuoi corsi, lezioni e crediti in qualsiasi momento su ${input.accessUrl}`
      : `Você pode acessar seus cursos, aulas e créditos a qualquer momento em ${input.accessUrl}`;

    return this.dispatch({
      toEmail: input.toEmail,
      subject,
      html: buildEditorialEmailHtml({
        heading,
        greeting,
        body,
        ctaLabel,
        ctaUrl: input.accessUrl,
        footerNote,
      }),
      text: `${greeting}\n\n${body}\n\n${ctaLabel}: ${input.accessUrl}\n\n${footerNote}`,
      devActionUrl: input.accessUrl,
      kind: "billing",
    });
  }

  /**
   * Envia o e-mail transacional de confirmação da newsletter (double opt-in, bilíngue PT/IT)
   * com o botão para o link assinado de confirmação (validade de 24h).
   *
   * @param input Destinatário, idioma e URL de confirmação (`/<locale>/newsletter/confirmar?token=…`).
   * @returns `ok(undefined)` quando aceito pelo provedor (ou logado em dev sem chave); `502 EXTERNAL_PROVIDER_ERROR` em falha.
   * @throws Nunca lança — falhas de rede viram `err`.
   * @example
   * await emailAdapter.sendNewsletterConfirmationEmail({
   *   toEmail: "leitora@exemplo.com",
   *   locale: "pt",
   *   confirmUrl: "https://app.juliapontes.com.br/pt/newsletter/confirmar?token=…",
   * });
   */
  async sendNewsletterConfirmationEmail(input: {
    readonly toEmail: string;
    readonly locale: SupportedLocale;
    readonly confirmUrl: string;
  }): Promise<Result<void, AppError>> {
    const isIt = input.locale === "it";
    const subject = isIt
      ? "Conferma la tua iscrizione alla newsletter — Júlia Pontes"
      : "Confirme sua inscrição na newsletter — Júlia Pontes";
    const heading = isIt ? "Conferma la tua iscrizione" : "Confirme sua inscrição";
    const greeting = isIt ? "Ciao," : "Olá,";
    const body = isIt
      ? "Ricevi questa e-mail perché hai chiesto di iscriverti alla newsletter di Júlia Pontes. Conferma il tuo indirizzo usando il pulsante qui sotto: il link scade tra 24 ore."
      : "Você recebeu este e-mail porque pediu para se inscrever na newsletter de Júlia Pontes. Confirme seu endereço usando o botão abaixo: o link expira em 24 horas.";
    const ctaLabel = isIt ? "Conferma iscrizione" : "Confirmar inscrição";
    const footerNote = isIt
      ? "Se non hai richiesto l'iscrizione, puoi ignorare questo messaggio: non riceverai altre e-mail senza conferma."
      : "Se você não pediu a inscrição, ignore esta mensagem: você não receberá outros e-mails sem confirmar.";

    return this.dispatch({
      toEmail: input.toEmail,
      subject,
      html: buildEditorialEmailHtml({
        heading,
        greeting,
        body,
        ctaLabel,
        ctaUrl: input.confirmUrl,
        footerNote,
      }),
      text: `${greeting}\n\n${body}\n\n${ctaLabel}: ${input.confirmUrl}\n\n${footerNote}`,
      devActionUrl: input.confirmUrl,
      kind: "newsletter",
    });
  }
}
