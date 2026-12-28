import type { Metadata } from "next";
import { IBM_Plex_Sans, Source_Serif_4 } from "next/font/google";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { routing } from "@/i18n/routing";
import { pickMessages, PUBLIC_CLIENT_NAMESPACES } from "@/i18n/client-messages";
import { CookieConsentProvider } from "@/components/privacy/CookieConsentProvider";
import { ThemeInitScript } from "@/components/ui/ThemeInitScript";
import "../globals.css";

const sourceSerif4 = Source_Serif_4({
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-source-serif-4",
});

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-ibm-plex-sans",
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return {};
  }

  const t = await getTranslations({ locale, namespace: "meta" });
  return {
    title: t("title"),
    description: t("description"),
    alternates: {
      languages: {
        "pt-BR": "/pt",
        it: "/it",
        "x-default": "/pt",
      },
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  setRequestLocale(locale);
  // O dicionário completo fica no servidor (getTranslations); o cliente recebe só os
  // namespaces lidos por componentes "use client" (allowlist em src/i18n/client-messages.ts).
  // Rotas admin recebem adminStudio/integrations pelo layout de src/app/[locale]/admin.
  const messages = pickMessages(await getMessages(), PUBLIC_CLIENT_NAMESPACES);
  // Ler headers() torna o layout dinâmico por requisição e entrega o nonce da CSP
  // gerada no proxy (`src/proxy.ts`) ao único script inline do layout.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const htmlLang = locale === "it" ? "it" : "pt-BR";

  return (
    <html
      lang={htmlLang}
      className={`${sourceSerif4.variable} ${ibmPlexSans.variable}`}
      suppressHydrationWarning
    >
      <head>
        <meta name="color-scheme" content="light dark" />
        <ThemeInitScript nonce={nonce} />
      </head>
      <body className="min-h-screen antialiased">
        <NextIntlClientProvider messages={messages}>
          <CookieConsentProvider locale={locale === "it" ? "it" : "pt"}>
            {children}
          </CookieConsentProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
