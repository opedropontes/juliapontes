"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useCookieConsent } from "@/components/privacy/CookieConsentProvider";
import { Button } from "@/components/ui/Button";

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/u;

export interface VideoPlayerFrameProps {
  readonly videoExternalId: string;
  readonly title: string;
  readonly coverImagePath: string;
  readonly durationLabel?: string | null;
}

/**
 * Fachada de privacidade Click-to-Load para vídeos (ADR-0003 + ANPD/Garante).
 * Não dispara nenhuma requisição ao YouTube/Google antes do consentimento de
 * Mídia Externa ou de clique explícito do visitante.
 */
export function VideoPlayerFrame({
  videoExternalId,
  title,
  coverImagePath,
  durationLabel,
}: VideoPlayerFrameProps) {
  const t = useTranslations("videoPlayer");
  const { hasExternalMediaConsent, acceptExternalMedia } = useCookieConsent();
  const [loadedOnce, setLoadedOnce] = useState(false);

  const safeId = YOUTUBE_ID_REGEX.test(videoExternalId) ? videoExternalId : null;
  // Opção B: o iframe do YouTube só é montado após clique explícito no player,
  // mantendo 0 requisições externas ao abrir a página mesmo com mídia externa autorizada.
  const shouldShowEmbed = Boolean(safeId && loadedOnce);

  if (shouldShowEmbed && safeId) {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-black">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${safeId}?rel=0&modestbranding=1&autoplay=1`}
          title={title}
          className="h-full w-full border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-subtle)]">
      <Image
        src={coverImagePath}
        alt={title}
        fill
        sizes="(max-width: 768px) 100vw, 640px"
        className="object-cover brightness-[0.42]"
      />
      <div className="relative z-10 flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-[#FCFBF7]">
        {durationLabel ? (
          <span className="rounded-full bg-black/55 px-3 py-1 text-xs font-medium tracking-wide">
            {durationLabel}
          </span>
        ) : null}
        <p className="max-w-[44ch] font-[family-name:var(--font-serif)] text-lg font-medium leading-snug">
          {title}
        </p>
        {!hasExternalMediaConsent ? (
          <p className="max-w-[48ch] text-xs leading-5 text-[#EAE3D7]">{t("privacyNotice")}</p>
        ) : null}
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => setLoadedOnce(true)}
          >
            {hasExternalMediaConsent ? t("watchVideo") : t("loadOnce")}
          </Button>
          {!hasExternalMediaConsent ? (
            <Button
              type="button"
              variant="overlay"
              size="sm"
              onClick={() => {
                setLoadedOnce(true);
                void acceptExternalMedia();
              }}
            >
              {t("allowAlways")}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
