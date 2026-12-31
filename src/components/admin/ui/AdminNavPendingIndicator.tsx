"use client";

import { useLinkStatus } from "next/link";
import { useTranslations } from "next-intl";

/**
 * Indicador de navegação pendente do Estúdio (issue #148 · UX-07): fica dentro de cada
 * `<Link>` da navegação (`prefetch={false}`) e usa `useLinkStatus` do Next 16 para mostrar
 * a barra ultrafina de 2px no topo e anunciar "carregando" em `role="status"` enquanto a
 * rota destino renderiza no servidor.
 *
 * @returns `role="status"` oculto (texto só quando pendente) + barra `jp-route-progress`
 *   sempre montada (`data-pending` alterna a animação com atraso de 150ms).
 * @throws Nunca lança em render normal (precisa estar dentro de um `<Link>` do `next/link`).
 *
 * @example
 * <Link href="/admin/site/newsletter" prefetch={false}>
 *   <span>Newsletter</span>
 *   <AdminNavPendingIndicator />
 * </Link>
 */
export function AdminNavPendingIndicator() {
  const { pending } = useLinkStatus();
  const t = useTranslations("adminStudio");

  return (
    <>
      <span role="status" aria-live="polite" className="sr-only">
        {pending ? t("navigationLoading") : ""}
      </span>
      <span
        aria-hidden="true"
        data-pending={pending ? "true" : "false"}
        className="jp-route-progress fixed inset-x-0 top-0 z-50 h-0.5 bg-[var(--admin-accent)]"
      />
    </>
  );
}
