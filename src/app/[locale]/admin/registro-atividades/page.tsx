import { redirect } from "next/navigation";

/**
 * `/admin/registro-atividades` — rota da árvore v3 já presente na navegação da Fase B1.
 * A página própria (seção `audit` de `AdminSettingsClient`) é entregue na Fase B3;
 * até lá redireciona para Configurações, onde o Registro de Atividades já existe.
 */
export default async function AdminActivityLogPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/configuracoes`);
}
