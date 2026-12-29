import type { AbstractIntlMessages } from "next-intl";

/**
 * Namespaces do dicionário lidos por componentes `"use client"` em rotas públicas.
 *
 * O `NextIntlClientProvider` serializa `messages` no payload RSC de toda página. Passar
 * o dicionário completo (`messages/pt.json`: 30 namespaces / ~86 KB, dos quais
 * `adminStudio` sozinho tem ~37 KB) inflava o HTML de `/pt` em ~55 KB sem uso: os
 * server components já resolvem texto com `getTranslations` (dicionário completo) e o
 * cliente só precisa do que os componentes `"use client"` leem.
 *
 * Fonte de verdade: a varredura de `useTranslations("<ns>")` e chaves `"<ns>.…"` nos
 * arquivos `"use client"` (`tests/unit/client-messages-guard.test.ts` falha se um
 * componente público usar namespace fora desta lista). Mantenha em ordem alfabética.
 *
 * @example
 * import { PUBLIC_CLIENT_NAMESPACES, pickMessages } from "@/i18n/client-messages";
 * const messages = pickMessages(await getMessages(), PUBLIC_CLIENT_NAMESPACES);
 * // => { aiTutor: {...}, auth: {...}, cookiesBanner: {...}, ... } — sem adminStudio
 */
export const PUBLIC_CLIENT_NAMESPACES = [
  "aiTutor",
  "assessmentRunner",
  "auth",
  "billing",
  "booking",
  "catalog",
  "contact",
  "cookiesBanner",
  "errorPage",
  "errors",
  "forms",
  "lms",
  "newsletter",
  "readingComfort",
  "theme",
  "videoPlayer",
] as const;

/**
 * Namespaces adicionais lidos por componentes `"use client"` exclusivos do Estúdio
 * Administrativo (`src/components/admin/**`): `adminStudio` (~37 KB), `integrations` e
 * `teaching` (mensagens de erro do Ensino devolvidas pela API, ex.: `teaching.errors.formationMinCourses`).
 *
 * Ficam fora de `PUBLIC_CLIENT_NAMESPACES` para não voltarem ao payload das páginas
 * públicas; chegam ao cliente pelo layout de `src/app/[locale]/admin/layout.tsx`.
 *
 * @example
 * import { ADMIN_ONLY_CLIENT_NAMESPACES } from "@/i18n/client-messages";
 * // => ["adminStudio", "integrations", "teaching"]
 */
export const ADMIN_ONLY_CLIENT_NAMESPACES = ["adminStudio", "integrations", "teaching"] as const;

/**
 * Conjunto completo aceito pelos componentes `"use client"` (público + Estúdio).
 *
 * É o que o layout admin entrega ao `NextIntlClientProvider` — o provedor interno
 * sobrescreve o do layout `[locale]` apenas no subtree de `/admin`.
 *
 * @example
 * import { ADMIN_CLIENT_NAMESPACES, pickMessages } from "@/i18n/client-messages";
 * const messages = pickMessages(await getMessages(), ADMIN_CLIENT_NAMESPACES);
 * // => inclui adminStudio, integrations e todos os namespaces públicos
 */
export const ADMIN_CLIENT_NAMESPACES = [
  ...PUBLIC_CLIENT_NAMESPACES,
  ...ADMIN_ONLY_CLIENT_NAMESPACES,
] as const;

/**
 * Seleciona do dicionário completo apenas os namespaces informados.
 *
 * As subárvores são copiadas por referência (sem clone profundo) — o objeto devolvido
 * é um dicionário novo, mas o conteúdo de cada namespace é o mesmo objeto de entrada.
 *
 * @param messages Dicionário completo (ex.: resultado de `getMessages()`).
 * @param namespaces Allowlist de namespaces de primeiro nível a manter.
 * @returns Novo objeto contendo somente os namespaces presentes em `messages`; `{}` se nenhum existir.
 * @throws Nunca lança.
 * @example
 * import { pickMessages } from "@/i18n/client-messages";
 * pickMessages({ auth: { title: "Entrar" }, legal: { privacy: "…" } }, ["auth"]);
 * // => { auth: { title: "Entrar" } }
 */
export function pickMessages(
  messages: AbstractIntlMessages,
  namespaces: readonly string[],
): AbstractIntlMessages {
  const picked: AbstractIntlMessages = {};
  for (const namespace of namespaces) {
    const value = messages[namespace];
    if (value !== undefined) {
      picked[namespace] = value;
    }
  }
  return picked;
}
