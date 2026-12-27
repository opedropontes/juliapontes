import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  const t = await getTranslations({ locale: resolvedLocale, namespace: "legal" });

  return {
    title: `${t("termsTitle")} — Júlia Pontes`,
    description: t("termsIntro"),
    alternates: {
      languages: {
        "pt-BR": "/pt/termos",
        it: "/it/termos",
        "x-default": "/pt/termos",
      },
    },
  };
}

export default async function TermsOfUsePage({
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
      <SiteHeader locale={resolvedLocale} currentPath="/termos" />

      <main className="mx-auto flex w-full max-w-[820px] flex-1 flex-col gap-6 px-6 py-12">
        <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
          {t("eyebrow")}
        </p>
        <h1 className="font-[family-name:var(--font-serif)] text-4xl font-medium text-[var(--color-primary)]">
          {t("termsTitle")}
        </h1>
        <p className="text-xs text-[var(--color-secondary)]">{t("privacyUpdated")}</p>
        <p className="jp-reading-prose text-[var(--color-primary)]">{t("termsIntro")}</p>

        <section className="space-y-4 border-t border-[var(--color-hairline)] pt-6 text-sm leading-7 text-[var(--color-secondary)]">
          <h2 className="font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
            {isIt ? "1. Proprietà intellettuale" : "1. Propriedade intelectual"}
          </h2>
          <p>
            {isIt
              ? "Tutti i testi, le dispense, gli esercizi e le lezioni pubblicati sulla piattaforma sono materiale didattico autoriale destinato allo studio personale. La riproduzione commerciale non autorizzata è vietata."
              : "Todos os textos, apostilas, exercícios e aulas publicados na plataforma constituem material didático autoral destinado ao estudo pessoal. É proibida a redistribuição comercial sem autorização."}
          </p>

          <h2 className="pt-2 font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
            {isIt ? "2. Uso responsabile dell'account" : "2. Uso responsável da conta"}
          </h2>
          <p>
            {isIt
              ? "L'accesso è personale e non trasferibile. Mantieni riservata la tua password e utilizza la verifica in due passaggi per maggiore protezione."
              : "O acesso é pessoal e intransferível. Mantenha sua senha protegida e utilize a verificação em duas etapas sempre que desejar proteção adicional."}
          </p>

          <h2 className="pt-2 font-[family-name:var(--font-serif)] text-xl font-medium text-[var(--color-primary)]">
            {isIt
              ? "3. Età minima e consenso del responsabile legale"
              : "3. Idade mínima e consentimento de responsável legal"}
          </h2>
          <p>
            {isIt
              ? "La piattaforma è destinata a persone di almeno 13 anni. La registrazione di chi non ha ancora compiuto 18 anni richiede il consenso specifico ed evidenziato di un responsabile legale, che dichiara nome ed e-mail nel modulo di registrazione (LGPD, art. 14; GDPR, art. 8). I minori di 13 anni non possono creare un account."
              : "A plataforma destina-se a pessoas com 13 anos ou mais. O cadastro de quem ainda não completou 18 anos exige o consentimento específico e em destaque de um responsável legal, que declara nome e e-mail no formulário de cadastro (LGPD, art. 14; GDPR, art. 8). Menores de 13 anos não podem criar conta."}
          </p>
        </section>
      </main>

      <SiteFooter locale={resolvedLocale} />
    </div>
  );
}
