import { describe, expect, it } from "vitest";
import {
  formatYouTubeWatchUrl,
  isSafeExternalResourceUrl,
  parseAudioEmbedUrl,
  parseYouTubeVideoInput,
} from "@/domain/media/media-embed";

describe("media-embed URL & embed parsers", () => {
  it("extrai IDs de URLs completas do YouTube e rejeita URLs inválidas", () => {
    expect(parseYouTubeVideoInput("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseYouTubeVideoInput("https://youtu.be/dQw4w9WgXcQ?t=42")).toBe("dQw4w9WgXcQ");
    expect(parseYouTubeVideoInput("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseYouTubeVideoInput("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")).toBe(
      "dQw4w9WgXcQ",
    );
    expect(parseYouTubeVideoInput("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseYouTubeVideoInput("https://evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parseYouTubeVideoInput("javascript:alert(1)")).toBeNull();
    expect(formatYouTubeWatchUrl("dQw4w9WgXcQ")).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  });

  it("gera embeds oficiais para Spotify, SoundCloud e Deezer e bloqueia outros hosts", () => {
    const sp = parseAudioEmbedUrl("https://open.spotify.com/intl-pt/episode/4rOoJ6Egrf8K2IrywzwOMk");
    expect(sp?.provider).toBe("SPOTIFY");
    expect(sp?.embedUrl).toContain("https://open.spotify.com/embed/episode/4rOoJ6Egrf8K2IrywzwOMk");

    const sc = parseAudioEmbedUrl("https://soundcloud.com/italian-podcast/lezione-01");
    expect(sc?.provider).toBe("SOUNDCLOUD");
    expect(sc?.embedUrl).toContain("https://w.soundcloud.com/player/?url=");

    const dz = parseAudioEmbedUrl("https://www.deezer.com/br/track/3135556");
    expect(dz?.provider).toBe("DEEZER");
    expect(dz?.embedUrl).toBe("https://widget.deezer.com/widget/light/track/3135556");

    expect(parseAudioEmbedUrl("http://open.spotify.com/track/4rOoJ6Egrf8K2IrywzwOMk")).toBeNull();
    expect(parseAudioEmbedUrl("https://evil.com/track/1234567890")).toBeNull();
  });

  it("valida links externos HTTPS bloqueando XSS e SSRF privado", () => {
    expect(isSafeExternalResourceUrl("https://www.treccani.it/vocabolario/")).toBe(true);
    expect(isSafeExternalResourceUrl("http://example.com")).toBe(false);
    expect(isSafeExternalResourceUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeExternalResourceUrl("https://127.0.0.1/admin")).toBe(false);
    expect(isSafeExternalResourceUrl("https://192.168.0.1/router")).toBe(false);
    expect(isSafeExternalResourceUrl("https://user:pass@example.com")).toBe(false);
  });
});
