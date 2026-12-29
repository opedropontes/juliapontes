import { redirect } from "next/navigation";

/** `/admin/clientes` (legado) → `/admin/comercial/clientes` (navegação v2). */
export default async function LegacyAdminClientsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale === "it" ? "it" : "pt"}/admin/comercial/clientes`);
}
