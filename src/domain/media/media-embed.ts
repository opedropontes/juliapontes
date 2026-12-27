/**
 * Validadores e normalizadores seguros de URLs de vídeo, áudio incorporado e links externos.
 * Zero HTML/iframe cru do usuário — apenas allowlist estrita de domínios HTTPS oficiais.
 */

/**
 * Formato canônico de ID de vídeo do YouTube (11 caracteres base64url).
 * Fonte única da regra: consumida pelo parser de entrada e pelo `YouTubeVideoAdapter`.
 */
export const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/u;

const PRIVATE_OR_LOCAL_HOST_REGEX =
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|\[::1\]|172\.(1[6-9]|2\d|3[01])\.)/iu;

/** Provedor de áudio incorporado reconhecido pelo `parseAudioEmbedUrl`. */
export type AudioEmbedProvider = "SPOTIFY" | "SOUNDCLOUD" | "DEEZER";

/** Resultado canônico do parse de uma URL de áudio incorporado. */
export interface ParsedAudioEmbed {
  /** Provedor identificado pelo host da URL. */
  readonly provider: AudioEmbedProvider;
  /** URL pública canônica da faixa/playlist no provedor. */
  readonly canonicalUrl: string;
  /** URL oficial de player incorporado (iframe) do provedor. */
  readonly embedUrl: string;
}

/**
 * Valida URL externa HTTPS para materiais do tipo "Link externo".
 * Bloqueia `javascript:`, `data:`, credenciais em URL e hosts locais/privados (anti-SSRF/XSS).
 */
export function isSafeExternalResourceUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 600) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes(".")) return false;
  if (PRIVATE_OR_LOCAL_HOST_REGEX.test(host) || host.endsWith(".local") || host.endsWith(".internal")) {
    return false;
  }
  return true;
}

/**
 * Extrai o ID seguro (11 caracteres) a partir de uma URL completa do YouTube
 * (`youtube.com/watch?v=`, `youtu.be/`, `youtube.com/shorts/`, `youtube.com/embed/`,
 * `youtube-nocookie.com/embed/`) ou aceita um ID legado de 11 caracteres.
 */
export function parseYouTubeVideoInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (YOUTUBE_ID_REGEX.test(trimmed)) return trimmed;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  const host = parsed.hostname.toLowerCase().replace(/^www\./u, "");

  if (host === "youtu.be") {
    const id = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
    return YOUTUBE_ID_REGEX.test(id) ? id : null;
  }

  if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
    const queryId = parsed.searchParams.get("v");
    if (queryId && YOUTUBE_ID_REGEX.test(queryId)) return queryId;

    const segments = parsed.pathname.split("/").filter(Boolean);
    if (
      (segments[0] === "embed" || segments[0] === "shorts" || segments[0] === "live") &&
      segments[1] &&
      YOUTUBE_ID_REGEX.test(segments[1])
    ) {
      return segments[1];
    }
  }

  return null;
}

/**
 * Formata um ID do YouTube como URL completa amigável para exibição/edição na UI.
 */
export function formatYouTubeWatchUrl(videoIdOrUrl: string | null | undefined): string {
  if (!videoIdOrUrl) return "";
  const id = parseYouTubeVideoInput(videoIdOrUrl);
  return id ? `https://www.youtube.com/watch?v=${id}` : videoIdOrUrl;
}

/**
 * Valida e gera URL oficial de player incorporado para links de áudio do
 * Spotify, SoundCloud ou Deezer (apenas HTTPS e caminhos válidos).
 */
export function parseAudioEmbedUrl(raw: string): ParsedAudioEmbed | null {
  if (!isSafeExternalResourceUrl(raw)) return null;
  const parsed = new URL(raw.trim());
  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split("/").filter(Boolean);

  // Spotify: https://open.spotify.com/[intl-pt/]{track|episode|playlist|album|show}/{id}
  if (host === "open.spotify.com") {
    const filtered = segments[0]?.startsWith("intl-") ? segments.slice(1) : segments;
    const type = filtered[0] === "embed" ? filtered[1] : filtered[0];
    const id = filtered[0] === "embed" ? filtered[2] : filtered[1];
    const allowedTypes = new Set(["track", "episode", "playlist", "album", "show"]);
    if (type && id && allowedTypes.has(type) && /^[A-Za-z0-9]{10,40}$/u.test(id)) {
      return {
        provider: "SPOTIFY",
        canonicalUrl: `https://open.spotify.com/${type}/${id}`,
        embedUrl: `https://open.spotify.com/embed/${type}/${id}?utm_source=generator`,
      };
    }
    return null;
  }

  // SoundCloud: https://soundcloud.com/{artist}/{track-or-set}
  if (host === "soundcloud.com" || host === "m.soundcloud.com") {
    if (segments.length >= 2) {
      const canonical = `https://soundcloud.com/${segments.join("/")}`;
      return {
        provider: "SOUNDCLOUD",
        canonicalUrl: canonical,
        embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(canonical)}&color=%23213A57&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false`,
      };
    }
    return null;
  }

  // Deezer: https://www.deezer.com/[br/]{track|episode|playlist|album|podcast}/{id}
  if (host === "deezer.com" || host === "www.deezer.com") {
    const allowedTypes = new Set(["track", "episode", "playlist", "album", "podcast"]);
    let typeIdx = 0;
    if (segments[0] && /^[a-z]{2}$/iu.test(segments[0])) typeIdx = 1;
    const type = segments[typeIdx];
    const id = segments[typeIdx + 1];
    if (type && id && allowedTypes.has(type) && /^\d{3,20}$/u.test(id)) {
      return {
        provider: "DEEZER",
        canonicalUrl: `https://www.deezer.com/${type}/${id}`,
        embedUrl: `https://widget.deezer.com/widget/light/${type}/${id}`,
      };
    }
    return null;
  }

  return null;
}

/**
 * Rótulo amigável do provedor de áudio incorporado.
 */
export function audioEmbedProviderLabel(provider: AudioEmbedProvider): string {
  switch (provider) {
    case "SPOTIFY":
      return "Spotify";
    case "SOUNDCLOUD":
      return "SoundCloud";
    case "DEEZER":
      return "Deezer";
  }
}
