import { redirect } from "next/navigation";

/**
 * `/admin/gerais` — rota da árvore v3 já presente na navegação da Fase B1.
 * A página "Gerais" (shell + campo de prazo de correção da Fase D) é entregue na Fase B3;
 * até lá redireciona para Configurações, onde ficam as configurações gerais atuais.
 */
export default async function AdminGeneralSettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/configuracoes`);
}
