import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type { ReactNode } from "react";
import { ADMIN_CLIENT_NAMESPACES, pickMessages } from "@/i18n/client-messages";

/**
 * Layout do Estúdio Administrativo: devolve ao cliente os namespaces exclusivos do
 * admin (`adminStudio`, `integrations`) que o layout `[locale]` deixa de fora das
 * rotas públicas.
 *
 * O provedor interno sobrescreve o dicionário do subtree `/admin`, então os
 * componentes `"use client"` do Estúdio leem tudo pelo `useTranslations` sem
 * `MISSING_MESSAGE` — e as páginas públicas continuam recebendo só o conjunto público.
 *
 * @param props.children Conteúdo das páginas de `src/app/[locale]/admin/**`.
 * @returns Árvore envolvida em `NextIntlClientProvider` com o dicionário admin filtrado.
 * @throws Propaga erro de `getMessages()` se a configuração de i18n da requisição falhar.
 * @example
 * // App Router envolve automaticamente /pt/admin/** com este layout;
 * // o payload RSC passa a conter adminStudio + namespaces públicos (sem legal/about/home…).
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const messages = pickMessages(await getMessages(), ADMIN_CLIENT_NAMESPACES);
  return <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>;
}
