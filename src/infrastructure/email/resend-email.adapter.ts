import type { SupportedLocale } from "@/domain/identity/types";
import type { EmailProviderPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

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
export class ResendEmailAdapter implements EmailProviderPort {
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
    readonly kind: "verification" | "password-reset";
  }): Promise<Result<void, AppError>> {
    if (!this.config.apiKey) {
      if (this.config.isProductionHttps) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "errors.unavailable"));
      }
      // Apenas em dev local sem Resend configurado (nunca exposto em produção HTTPS)
      console.info(`[email:dev:${input.kind}] Link gerado: ${input.devActionUrl}`);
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
}
