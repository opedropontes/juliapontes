import { lookup } from "node:dns/promises";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { isPrivateOrReservedIp } from "@/domain/ai-tutor/ssrf-guard";
import type { StockMediaProvider, StockMediaSearchResult } from "@/domain/admin/types";
import { MAX_IMAGE_UPLOAD_BYTES, MAX_VIDEO_CLIP_BYTES, validateStockMediaUrl } from "@/domain/media/media-security";
import type { StockMediaProviderPort } from "@/domain/ports/admin.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

const SEARCH_TIMEOUT_MS = 12_000;
const DOWNLOAD_TIMEOUT_MS = 25_000;

const LOCAL_DEMO_CATALOG: readonly StockMediaSearchResult[] = [
  {
    provider: "UNSPLASH",
    externalId: "demo-editorial-reading",
    kind: "IMAGE",
    previewUrl: "/images/reading-corner.png",
    downloadUrl: "/images/reading-corner.png",
    width: 1200,
    height: 800,
    altSuggestion: "Cantinho de leitura com livros de italiano e português à luz natural",
    authorName: "Acervo Editorial Júlia Pontes",
    authorUrl: null,
    licenseLabel: "Uso editorial interno (modo demonstração local)",
  },
  {
    provider: "PEXELS",
    externalId: "demo-study-desk",
    kind: "IMAGE",
    previewUrl: "/images/study-desk.png",
    downloadUrl: "/images/study-desk.png",
    width: 1200,
    height: 800,
    altSuggestion: "Mesa de estudo organizada com cadernos, caneta e café",
    authorName: "Acervo Editorial Júlia Pontes",
    authorUrl: null,
    licenseLabel: "Uso editorial interno (modo demonstração local)",
  },
  {
    provider: "PIXABAY",
    externalId: "demo-italy-street",
    kind: "IMAGE",
    previewUrl: "/images/hero-italy.png",
    downloadUrl: "/images/hero-italy.png",
    width: 1200,
    height: 800,
    altSuggestion: "Arquitetura italiana ao entardecer com varandas e luz quente",
    authorName: "Acervo Editorial Júlia Pontes",
    authorUrl: null,
    licenseLabel: "Uso editorial interno (modo demonstração local)",
  },
];

async function assertSafeStockDownloadUrl(rawUrl: string): Promise<Result<URL, AppError>> {
  const checked = validateStockMediaUrl(rawUrl);
  if (!checked.ok) return checked;

  try {
    const resolved = await lookup(checked.data.hostname, { all: true });
    if (resolved.length === 0) {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "adminStudio.errors.mediaDownloadFailed"));
    }
    for (const entry of resolved) {
      if (isPrivateOrReservedIp(entry.address)) {
        return err(createAppError("VALIDATION_ERROR", 400, "adminStudio.errors.mediaHostBlocked"));
      }
    }
  } catch {
    return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "adminStudio.errors.mediaDownloadFailed"));
  }

  return checked;
}

/**
 * Adaptador server-side para busca e ingestão segura em **Unsplash**, **Pexels** e **Pixabay**
 * (ADR-0008 — chaves mantidas exclusivamente no servidor, zero hotlink nas páginas públicas).
 */
export class StockMediaHttpAdapter implements StockMediaProviderPort {
  constructor(private readonly isProductionHttps: boolean) {}

  async search(input: {
    readonly query: string;
    readonly provider: "ALL" | StockMediaProvider;
    readonly kind: "photo" | "video" | "illustration";
    readonly orientation: "all" | "landscape" | "portrait";
    readonly page: number;
    readonly apiKeys: Readonly<Partial<Record<StockMediaProvider, string>>>;
  }): Promise<Result<{ readonly items: readonly StockMediaSearchResult[]; readonly demoMode: boolean }, AppError>> {
    const targets: StockMediaProvider[] =
      input.provider === "ALL" ? ["UNSPLASH", "PEXELS", "PIXABAY"] : [input.provider];

    const configuredTargets = targets.filter((p) => Boolean(input.apiKeys[p]?.trim()));

    if (configuredTargets.length === 0) {
      if (this.isProductionHttps) {
        return ok({ items: [], demoMode: false });
      }
      const q = input.query.toLowerCase();
      const filtered = LOCAL_DEMO_CATALOG.filter((item) => {
        if (input.provider !== "ALL" && item.provider !== input.provider) return false;
        if (input.kind === "video") return false;
        return item.altSuggestion.toLowerCase().includes(q) || q.length <= 20;
      });
      return ok({
        items: filtered.length > 0 ? filtered : input.kind === "video" ? [] : LOCAL_DEMO_CATALOG,
        demoMode: true,
      });
    }

    const perPage = 9;
    const batches = await Promise.all(
      configuredTargets.map(async (provider): Promise<readonly StockMediaSearchResult[]> => {
        const key = input.apiKeys[provider]?.trim();
        if (!key) return [];
        try {
          if (provider === "UNSPLASH") {
            if (input.kind === "video") return [];
            const params = new URLSearchParams({
              query: input.query,
              page: String(input.page),
              per_page: String(perPage),
            });
            if (input.orientation !== "all") {
              params.set("orientation", input.orientation);
            }
            const res = await fetch(`https://api.unsplash.com/search/photos?${params.toString()}`, {
              headers: { Authorization: `Client-ID ${key}` },
              signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
            });
            if (!res.ok) return [];
            const payload = (await res.json()) as {
              readonly results?: readonly {
                readonly id: string;
                readonly width: number;
                readonly height: number;
                readonly alt_description?: string | null;
                readonly urls?: { readonly small?: string; readonly regular?: string };
                readonly links?: { readonly download_location?: string };
                readonly user?: {
                  readonly name?: string;
                  readonly links?: { readonly html?: string };
                };
              }[];
            };
            return (payload.results ?? [])
              .filter((r) => Boolean(r.urls?.regular && r.urls?.small))
              .map((r) => ({
                provider: "UNSPLASH" as const,
                externalId: r.id,
                kind: "IMAGE" as const,
                previewUrl: r.urls!.small!,
                downloadUrl: r.urls!.regular!,
                width: r.width || 1200,
                height: r.height || 800,
                altSuggestion: r.alt_description ?? input.query,
                authorName: r.user?.name ?? "Unsplash Contributor",
                authorUrl: r.user?.links?.html ?? null,
                licenseLabel: "Unsplash License",
                unsplashDownloadLocation: r.links?.download_location ?? null,
              }));
          }

          if (provider === "PEXELS") {
            if (input.kind === "illustration") return [];
            const params = new URLSearchParams({
              query: input.query,
              page: String(input.page),
              per_page: String(perPage),
            });
            if (input.orientation !== "all") {
              params.set("orientation", input.orientation);
            }
            const endpoint =
              input.kind === "video"
                ? `https://api.pexels.com/videos/search?${params.toString()}`
                : `https://api.pexels.com/v1/search?${params.toString()}`;
            const res = await fetch(endpoint, {
              headers: { Authorization: key },
              signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
            });
            if (!res.ok) return [];

            if (input.kind === "video") {
              const payload = (await res.json()) as {
                readonly videos?: readonly {
                  readonly id: number;
                  readonly width: number;
                  readonly height: number;
                  readonly image?: string;
                  readonly url?: string;
                  readonly user?: { readonly name?: string; readonly url?: string };
                  readonly video_files?: readonly {
                    readonly file_type?: string;
                    readonly quality?: string;
                    readonly link?: string;
                  }[];
                }[];
              };
              return (payload.videos ?? [])
                .map((v) => {
                  const mp4 =
                    v.video_files?.find((f) => f.file_type === "video/mp4" && f.quality === "sd") ??
                    v.video_files?.find((f) => f.file_type === "video/mp4");
                  if (!mp4?.link || !v.image) return null;
                  return {
                    provider: "PEXELS" as const,
                    externalId: String(v.id),
                    kind: "VIDEO_CLIP" as const,
                    previewUrl: v.image,
                    downloadUrl: mp4.link,
                    width: v.width || 1280,
                    height: v.height || 720,
                    altSuggestion: input.query,
                    authorName: v.user?.name ?? "Pexels Creator",
                    authorUrl: v.user?.url ?? v.url ?? null,
                    licenseLabel: "Pexels License",
                  };
                })
                .filter((x): x is NonNullable<typeof x> => x !== null);
            }

            const payload = (await res.json()) as {
              readonly photos?: readonly {
                readonly id: number;
                readonly width: number;
                readonly height: number;
                readonly alt?: string;
                readonly photographer?: string;
                readonly photographer_url?: string;
                readonly src?: { readonly medium?: string; readonly large?: string };
              }[];
            };
            return (payload.photos ?? [])
              .filter((p) => Boolean(p.src?.medium && p.src?.large))
              .map((p) => ({
                provider: "PEXELS" as const,
                externalId: String(p.id),
                kind: "IMAGE" as const,
                previewUrl: p.src!.medium!,
                downloadUrl: p.src!.large!,
                width: p.width || 1200,
                height: p.height || 800,
                altSuggestion: p.alt || input.query,
                authorName: p.photographer ?? "Pexels Photographer",
                authorUrl: p.photographer_url ?? null,
                licenseLabel: "Pexels License",
              }));
          }

          // PIXABAY
          const params = new URLSearchParams({
            key,
            q: input.query,
            page: String(input.page),
            per_page: String(perPage),
            safesearch: "true",
          });
          if (input.orientation === "landscape") params.set("orientation", "horizontal");
          if (input.orientation === "portrait") params.set("orientation", "vertical");

          if (input.kind === "video") {
            const res = await fetch(`https://pixabay.com/api/videos/?${params.toString()}`, {
              signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
            });
            if (!res.ok) return [];
            const payload = (await res.json()) as {
              readonly hits?: readonly {
                readonly id: number;
                readonly user?: string;
                readonly pageURL?: string;
                readonly tags?: string;
                readonly videos?: {
                  readonly small?: { readonly url?: string; readonly width?: number; readonly height?: number; readonly thumbnail?: string };
                };
              }[];
            };
            return (payload.hits ?? [])
              .filter((h) => Boolean(h.videos?.small?.url))
              .map((h) => ({
                provider: "PIXABAY" as const,
                externalId: String(h.id),
                kind: "VIDEO_CLIP" as const,
                previewUrl: h.videos!.small!.thumbnail || "/images/study-desk.png",
                downloadUrl: h.videos!.small!.url!,
                width: h.videos!.small!.width || 1280,
                height: h.videos!.small!.height || 720,
                altSuggestion: h.tags || input.query,
                authorName: h.user ?? "Pixabay Creator",
                authorUrl: h.pageURL ?? null,
                licenseLabel: "Pixabay Content License",
              }));
          }

          params.set("image_type", input.kind === "illustration" ? "illustration" : "photo");
          const res = await fetch(`https://pixabay.com/api/?${params.toString()}`, {
            signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
          });
          if (!res.ok) return [];
          const payload = (await res.json()) as {
            readonly hits?: readonly {
              readonly id: number;
              readonly webformatURL?: string;
              readonly largeImageURL?: string;
              readonly imageWidth?: number;
              readonly imageHeight?: number;
              readonly tags?: string;
              readonly user?: string;
              readonly pageURL?: string;
            }[];
          };
          return (payload.hits ?? [])
            .filter((h) => Boolean(h.webformatURL && h.largeImageURL))
            .map((h) => ({
              provider: "PIXABAY" as const,
              externalId: String(h.id),
              kind: "IMAGE" as const,
              previewUrl: h.webformatURL!,
              downloadUrl: h.largeImageURL!,
              width: h.imageWidth || 1200,
              height: h.imageHeight || 800,
              altSuggestion: h.tags || input.query,
              authorName: h.user ?? "Pixabay Contributor",
              authorUrl: h.pageURL ?? null,
              licenseLabel: "Pixabay Content License",
            }));
        } catch {
          return [];
        }
      }),
    );

    return ok({
      items: batches.flat(),
      demoMode: false,
    });
  }

  async downloadVerifiedAsset(input: {
    readonly downloadUrl: string;
    readonly provider: StockMediaProvider;
    readonly unsplashDownloadLocation?: string | null;
    readonly unsplashApiKey?: string;
  }): Promise<Result<Uint8Array, AppError>> {
    // Suporte aos itens locais de demonstração apenas em ambiente dev/local
    if (!this.isProductionHttps && input.downloadUrl.startsWith("/images/")) {
      const publicRoot = path.resolve(process.cwd(), "public", "images");
      const fileName = path.basename(input.downloadUrl);
      const localPath = path.resolve(publicRoot, fileName);
      if (!localPath.startsWith(`${publicRoot}${path.sep}`)) {
        return err(createAppError("VALIDATION_ERROR", 400, "adminStudio.errors.invalidMediaUrl"));
      }
      try {
        const bytes = await readFile(localPath);
        return ok(new Uint8Array(bytes));
      } catch {
        return err(createAppError("NOT_FOUND", 404, "adminStudio.errors.mediaDownloadFailed"));
      }
    }

    const safeUrl = await assertSafeStockDownloadUrl(input.downloadUrl);
    if (!safeUrl.ok) return safeUrl;

    try {
      const response = await fetch(safeUrl.data.toString(), {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });
      if (!response.ok) {
        return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "adminStudio.errors.mediaDownloadFailed"));
      }

      const contentLength = Number(response.headers.get("content-length") ?? "0");
      if (contentLength > MAX_VIDEO_CLIP_BYTES) {
        return err(createAppError("VALIDATION_ERROR", 413, "adminStudio.errors.mediaTooLarge"));
      }

      const arrayBuffer = await response.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      const mime = response.headers.get("content-type") ?? "";
      const limit = mime.startsWith("video/") ? MAX_VIDEO_CLIP_BYTES : MAX_IMAGE_UPLOAD_BYTES;
      if (bytes.byteLength > limit) {
        return err(createAppError("VALIDATION_ERROR", 413, "adminStudio.errors.mediaTooLarge"));
      }

      // Cumprimento obrigatório das diretrizes da API Unsplash (`download_location`)
      if (
        input.provider === "UNSPLASH" &&
        input.unsplashDownloadLocation &&
        input.unsplashApiKey
      ) {
        const pingUrl = await assertSafeStockDownloadUrl(input.unsplashDownloadLocation);
        if (pingUrl.ok) {
          void fetch(pingUrl.data.toString(), {
            headers: { Authorization: `Client-ID ${input.unsplashApiKey}` },
            signal: AbortSignal.timeout(5_000),
          }).catch(() => {});
        }
      }

      return ok(bytes);
    } catch {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 502, "adminStudio.errors.mediaDownloadFailed"));
    }
  }
}
