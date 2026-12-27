"use client";

import { Headphones, Play } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useCookieConsent } from "@/components/privacy/CookieConsentProvider";
import { Button } from "@/components/ui/Button";
import { audioEmbedProviderLabel, parseAudioEmbedUrl } from "@/domain/media/media-embed";

export interface ExternalAudioEmbedFrameProps {
  readonly externalUrl: string;
  readonly title: string;
  readonly durationLabel?: string | null;
}

/**
 * Fachada de privacidade Click-to-Load para players incorporados de áudio
 * (Spotify, SoundCloud e Deezer). Respeita a LGPD: zero requisições externas
 * até o visitante clicar explicitamente para carregar o áudio.
 */
export function ExternalAudioEmbedFrame({
  externalUrl,
  title,
  durationLabel,
}: ExternalAudioEmbedFrameProps) {
  const t = useTranslations("videoPlayer");
  const { hasExternalMediaConsent, acceptExternalMedia } = useCookieConsent();
  const [loadedOnce, setLoadedOnce] = useState(false);

  const parsed = parseAudioEmbedUrl(externalUrl);
  if (!parsed) return null;

  const providerName = audioEmbedProviderLabel(parsed.provider);

  if (loadedOnce) {
    return (
      <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)]">
        <iframe
          src={parsed.embedUrl}
          title={`${title} — ${providerName}`}
          className="h-[166px] w-full border-0"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-[166px] flex-col items-center justify-center gap-3 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-subtle)] p-5 text-center">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-brand-accent)]">
        <Headphones className="h-4 w-4" aria-hidden="true" />
        <span>{providerName}</span>
        {durationLabel ? <span>· {durationLabel}</span> : null}
      </div>
      <p className="max-w-[44ch] font-[family-name:var(--font-serif)] text-base font-medium text-[var(--color-primary)]">
        {title}
      </p>
      {!hasExternalMediaConsent ? (
        <p className="max-w-[46ch] text-xs leading-5 text-[var(--color-secondary)]">
          {t("privacyNotice")}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={() => setLoadedOnce(true)}
          title={hasExternalMediaConsent ? t("watchVideo") : t("loadOnce")}
        >
          <Play className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          {hasExternalMediaConsent ? providerName : t("loadOnce")}
        </Button>
        {!hasExternalMediaConsent ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setLoadedOnce(true);
              void acceptExternalMedia();
            }}
            title={t("allowAlways")}
          >
            {t("allowAlways")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
