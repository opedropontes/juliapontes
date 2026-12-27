import sharp from "sharp";
import type { ImageOptimizerPort } from "@/domain/ports/admin.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

/**
 * Adaptador `sharp` para redimensionamento, conversão WebP e remoção automática de metadados EXIF
 * (100% compatível com binários pré-compilados `linux/arm64` no Coolify).
 */
export class SharpImageOptimizerAdapter implements ImageOptimizerPort {
  async optimizeToWebp(input: {
    readonly bytes: Uint8Array;
    readonly maxWidth?: number;
    readonly quality?: number;
  }): Promise<
    Result<
      {
        readonly bytes: Uint8Array;
        readonly width: number;
        readonly height: number;
        readonly mimeType: "image/webp";
        readonly extension: "webp";
      },
      AppError
    >
  > {
    try {
      const pipeline = sharp(Buffer.from(input.bytes), {
        limitInputPixels: 40_000_000,
      })
        .rotate()
        .resize({
          width: input.maxWidth ?? 1600,
          withoutEnlargement: true,
        })
        .webp({
          quality: input.quality ?? 82,
          effort: 4,
        });

      const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });

      return ok({
        bytes: new Uint8Array(data),
        width: info.width,
        height: info.height,
        mimeType: "image/webp",
        extension: "webp",
      });
    } catch {
      return err(createAppError("VALIDATION_ERROR", 400, "adminStudio.errors.unsupportedMediaFormat"));
    }
  }
}
