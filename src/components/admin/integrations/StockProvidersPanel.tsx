"use client";

import { useTranslations } from "next-intl";
import { MediaProvidersManager } from "@/components/admin/media/MediaProvidersManager";
import type { MediaProviderKeysState } from "@/components/admin/media/useMediaProviderKeys";

export interface StockProvidersPanelProps {
  /** Controlador `useMediaProviderKeys` compartilhado com o drawer "Bancos de Imagens". */
  readonly mediaKeys: MediaProviderKeysState;
}

/**
 * Seção "Bancos de imagens" do hub de Integrações (movida de Configurações na Fase B3, #122):
 * renderiza o painel de chaves de Unsplash/Pexels/Pixabay com o mesmo estado do drawer de mídia,
 * delegando ao `MediaProvidersManager` compartilhado (DT-07).
 *
 * @param props `mediaKeys` — estado/actions das chaves dos bancos de imagens.
 * @returns Seção acessível (`region` "Bancos de imagens") com o formulário e a lista de provedores.
 * @throws Nunca lança — erros de API viram toast no hook.
 * @example
 * <StockProvidersPanel mediaKeys={mediaKeys} />
 */
export function StockProvidersPanel({ mediaKeys }: StockProvidersPanelProps) {
  const t = useTranslations();

  return (
    <section
      aria-label={t("adminStudio.settingsNavStock")}
      className="jp-bento-card overflow-hidden"
    >
      <MediaProvidersManager variant="settings" {...mediaKeys} />
    </section>
  );
}
