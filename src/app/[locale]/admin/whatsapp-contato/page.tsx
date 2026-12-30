import { redirect } from "next/navigation";

/**
 * `/admin/whatsapp-contato` — rota da árvore v3 já presente na navegação da Fase B1.
 * A página própria (seção `channels` de `AdminSettingsClient`) é entregue na Fase B3;
 * até lá redireciona para Configurações, onde a seção WhatsApp e Contato já existe.
 */
export default async function AdminWhatsappContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/configuracoes`);
}
