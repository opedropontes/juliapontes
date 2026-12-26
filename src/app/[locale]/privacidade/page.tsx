import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { Link } from "@/i18n/navigation";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  const t = await getTranslations({ locale: resolvedLocale, namespace: "legal" });

  return {
    title: `${t("privacyTitle")} — Júlia Pontes`,
    description: t("privacyIntro"),
    alternates: {
      languages: {
        "pt-BR": "/pt/privacidade",
        it: "/it/privacidade",
        "x-default": "/pt/privacidade",
      },
    },
  };
}

export default async function PrivacyPolicyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);
  const t = await getTranslations("legal");
  const isIt = resolvedLocale === "it";

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/privacidade" />

      <main className="mx-auto flex w-full max-w-[820px] flex-1 flex-col gap-6 px-6 py-12">
        <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
          {t("eyebrow")}
        </p>
        <h1 className="font-[family-name:var(--font-serif)] text-4xl font-medium text-[var(--color-primary)]">
          {t("privacyTitle")}
        </h1>
        <p className="text-xs text-[var(--color-secondary)]">{t("privacyUpdated")}</p>
        <p className="jp-reading-prose text-[var(--color-primary)]">{t("privacyIntro")}</p>

        <section className="space-y-4 border-t border-[var(--color-hairline)] pt-6 text-sm leading-7 text-[var(--color-secondary)]">
          <h2 className="font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
            {isIt ? "1. Quali dati raccogliamo e perché" : "1. Quais dados coletamos e para quê"}
          </h2>
          <p>
            {isIt
              ? "Raccogliamo solo i dati strettamente necessari per creare il tuo account, confermare il tuo indirizzo e-mail, rispondere alle tue richieste di contatto, erogare corsi e lezioni e adempiere agli obblighi fiscali in caso di acquisto."
              : "Coletamos apenas os dados estritamente necessários para criar sua conta, confirmar seu e-mail, responder às suas mensagens de contato, liberar cursos e aulas e cumprir obrigações fiscais em caso de compra."}
          </p>

          <h2 className="pt-2 font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
            {isIt ? "2. I tuoi diritti (LGPD e GDPR)" : "2. Seus direitos (LGPD e GDPR)"}
          </h2>
          <p>
            {isIt
              ? "In qualsiasi momento puoi scaricare una copia completa dei tuoi dati personali, revocare il consenso ai cookie non essenziali oppure richiedere la chiusura definitiva con anonimizzazione del tuo account direttamente dalla tua area personale."
              : "A qualquer momento você pode baixar uma cópia estruturada dos seus dados pessoais, revogar consentimentos de cookies não essenciais ou solicitar o encerramento definitivo com anonimização da conta diretamente na sua área pessoal."}
          </p>
          <p>
            <Link
              href="/conta"
              className="font-medium text-[var(--color-brand-accent)] underline underline-offset-4"
            >
              {isIt ? "Accedi alla gestione del mio account" : "Acessar gestão da minha conta"} →
            </Link>
          </p>
        </section>
      </main>

      <SiteFooter locale={resolvedLocale} />
    </div>
  );
}
