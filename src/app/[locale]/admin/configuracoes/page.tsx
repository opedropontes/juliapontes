import { redirect } from "next/navigation";

/**
 * `/admin/configuracoes` (legado) → `/admin/gerais` (navegação v3 do Estúdio, Fase B3).
 * As seções antigas viraram páginas próprias: `/admin/whatsapp-contato`, `/admin/registro-atividades`
 * e os bancos de imagens em `/admin/integracoes`.
 *
 * @param props `params` com o locale da rota.
 * @returns Nunca retorna — dispara redirect server-side.
 * @throws Sempre lança o redirect do Next.js (`NEXT_REDIRECT`).
 * @example
 * // GET /pt/admin/configuracoes → 307 /pt/admin/gerais
 */
export default async function LegacyAdminSettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/gerais`);
}
