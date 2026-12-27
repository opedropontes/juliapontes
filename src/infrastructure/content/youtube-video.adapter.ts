import type { VideoProvider } from "@/domain/content/types";
import { YOUTUBE_ID_REGEX } from "@/domain/media/media-embed";
import type { VideoProviderPort } from "@/domain/ports/content.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

/**
 * Adaptador de vídeo v1 (`ADR-0003` / `DT-01`).
 * Valida estritamente o ID do vídeo e sempre constrói URL sobre `youtube-nocookie.com`.
 * Nunca injeta iframe sem consentimento explícito ou clique na fachada Click-to-Load.
 */
export class YouTubeVideoAdapter implements VideoProviderPort {
  buildPrivacyEmbedUrl(provider: VideoProvider, externalId: string): Result<string, AppError> {
    if (provider !== "YOUTUBE") {
      return err(createAppError("VALIDATION_ERROR", 400, "errors.unavailable"));
    }

    const cleanId = externalId.trim();
    if (!YOUTUBE_ID_REGEX.test(cleanId)) {
      return err(createAppError("VALIDATION_ERROR", 400, "errors.generic"));
    }

    return ok(
      `https://www.youtube-nocookie.com/embed/${cleanId}?rel=0&modestbranding=1&autoplay=1`,
    );
  }
}
