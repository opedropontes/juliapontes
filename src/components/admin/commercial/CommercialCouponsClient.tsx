"use client";

import { CommercialCouponsPanel } from "./CommercialCouponsPanel";
import type { AdminCouponRecord } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { useState } from "react";

export interface CommercialCouponsClientProps {
  readonly locale: SupportedLocale;
  readonly initialCoupons: readonly AdminCouponRecord[];
}

/**
 * Cliente de `/admin/comercial/cupons`: mantém a lista de cupons e a lixeira (recarrega
 * `/api/admin/coupons` com `includeDeleted`) ao redor do `CommercialCouponsPanel`.
 *
 * @param props Cupons pré-carregados no servidor e locale.
 * @returns `CommercialCouponsPanel` com estado local.
 * @throws Nunca lança — erros de API viram toasts no painel filho.
 * @example
 * <CommercialCouponsClient locale="pt" initialCoupons={coupons} />
 */
export function CommercialCouponsClient({
  locale,
  initialCoupons,
}: CommercialCouponsClientProps) {
  const [coupons, setCoupons] = useState<readonly AdminCouponRecord[]>(initialCoupons);
  const [showTrashCoupons, setShowTrashCoupons] = useState(false);

  async function refreshCommercial(includeDeletedCoupons = showTrashCoupons) {
    const res = await fetch(
      `/api/admin/coupons?includeDeleted=${includeDeletedCoupons ? "1" : "0"}`,
      { cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { readonly coupons?: readonly AdminCouponRecord[] };
      setCoupons(data.coupons ?? []);
    }
  }

  return (
    <CommercialCouponsPanel
      coupons={coupons}
      showTrashCoupons={showTrashCoupons}
      setShowTrashCoupons={setShowTrashCoupons}
      locale={locale}
      refreshCommercial={refreshCommercial}
    />
  );
}
