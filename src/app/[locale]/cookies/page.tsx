import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteFooter } from "@/components/editorial/SiteFooter";
import { SiteHeader } from "@/components/editorial/SiteHeader";
import { CookiePreferencesTrigger } from "@/components/privacy/CookiePreferencesTrigger";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  const t = await getTranslations({ locale: resolvedLocale, namespace: "legal" });

  return {
    title: `${t("cookiesTitle")} — Júlia Pontes`,
    description: t("cookiesIntro"),
    alternates: {
      languages: {
        "pt-BR": "/pt/cookies",
        it: "/it/cookies",
        "x-default": "/pt/cookies",
      },
    },
  };
}

export default async function CookiePolicyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const resolvedLocale = locale === "it" ? "it" : "pt";
  setRequestLocale(resolvedLocale);
  const t = await getTranslations("legal");
  const isIt = resolvedLocale === "it";

  const rows = isIt
    ? [
        {
          name: "Sessione protetta",
          purpose: "Mantiene l'accesso autenticato nell'Area Studenti e nello Studio Docente.",
          category: "Strettamente necessario",
          duration: "14 giorni (o fino al logout)",
        },
        {
          name: "Preferenza lingua",
          purpose: "Ricorda la scelta tra Italiano e Portoghese.",
          category: "Strettamente necessario",
          duration: "1 anno",
        },
        {
          name: "Preferenza cookie",
          purpose: "Registra la tua scelta di consenso o rifiuto per evitare richieste ripetute.",
          category: "Strettamente necessario",
          duration: "6 mesi (180 giorni)",
        },
        {
          name: "Media esterni (YouTube)",
          purpose: "Carica video-lezioni incorporate solo dopo il tuo consenso esplicito.",
          category: "Facoltativo (bloccato di default)",
          duration: "Secondo la tua scelta",
        },
      ]
    : [
        {
          name: "Sessão protegida",
          purpose: "Mantém seu acesso autenticado na Área do Aluno e no Estúdio da Professora.",
          category: "Estritamente necessário",
          duration: "14 dias (ou até sair da conta)",
        },
        {
          name: "Preferência de idioma",
          purpose: "Lembra sua escolha entre Português e Italiano.",
          category: "Estritamente necessário",
          duration: "1 ano",
        },
        {
          name: "Preferência de cookies",
          purpose: "Registra sua escolha de aceite ou recusa para não repetir o aviso sem necessidade.",
          category: "Estritamente necessário",
          duration: "6 meses (180 dias)",
        },
        {
          name: "Mídia externa (YouTube)",
          purpose: "Carrega vídeo-aulas incorporadas somente após sua autorização explícita.",
          category: "Opcional (bloqueado por padrão)",
          duration: "Conforme sua escolha",
        },
      ];

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader locale={resolvedLocale} currentPath="/cookies" />

      <main className="mx-auto flex w-full max-w-[880px] flex-1 flex-col gap-6 px-6 py-12">
        <p className="text-meta font-semibold uppercase tracking-[0.1em] text-[var(--color-brand-primary)]">
          {t("eyebrow")}
        </p>
        <h1 className="font-serif text-display font-medium text-[var(--color-primary)]">
          {t("cookiesTitle")}
        </h1>
        <p className="text-meta text-[var(--color-secondary)]">{t("privacyUpdated")}</p>
        <p className="jp-reading-prose text-[var(--color-primary)]">{t("cookiesIntro")}</p>

        <div
          tabIndex={0}
          role="region"
          aria-label={t("cookieTableCaption")}
          className="overflow-x-auto rounded-sm border border-[var(--color-hairline)] bg-[var(--color-surface)]"
        >
          <table className="w-full border-collapse text-left text-body">
            <caption className="visually-hidden">{t("cookieTableCaption")}</caption>
            <thead className="border-b border-[var(--color-hairline)] bg-[var(--color-subtle)] text-meta uppercase tracking-wide text-[var(--color-secondary)]">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">{t("cookieTableName")}</th>
                <th scope="col" className="px-4 py-3 font-semibold">{t("cookieTablePurpose")}</th>
                <th scope="col" className="px-4 py-3 font-semibold">{t("cookieTableCategory")}</th>
                <th scope="col" className="px-4 py-3 font-semibold">{t("cookieTableDuration")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-hairline)]">
              {rows.map((row) => (
                <tr key={row.name}>
                  <td className="px-4 py-3 font-medium text-[var(--color-primary)]">{row.name}</td>
                  <td className="px-4 py-3 text-[var(--color-secondary)]">{row.purpose}</td>
                  <td className="px-4 py-3 text-[var(--color-primary)]">{row.category}</td>
                  <td className="px-4 py-3 text-[var(--color-secondary)]">{row.duration}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div>
          <CookiePreferencesTrigger
            label={t("reopenCookiesCta")}
            className="inline-flex cursor-pointer rounded-sm bg-[var(--color-brand-primary)] px-4 py-2.5 text-body font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
          />
        </div>
      </main>

      <SiteFooter locale={resolvedLocale} />
    </div>
  );
}
