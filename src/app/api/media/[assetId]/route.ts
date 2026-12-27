import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/application/admin/container";
import { errorToJsonResponse } from "@/infrastructure/http/auth-http";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export async function GET(
  request: NextRequest,
  context: { readonly params: Promise<{ assetId: string }> },
) {
  const { assetId } = await context.params;
  if (!UUID_REGEX.test(assetId)) {
    return NextResponse.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
  }

  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.getPublicMediaAssetBytes(assetId);
  if (!res.ok) return errorToJsonResponse(res.error);

  const totalLength = res.data.bytes.byteLength;
  const safeFileName = res.data.fileName.replace(/["\\\r\n]/gu, "");
  const baseHeaders: Record<string, string> = {
    "Content-Type": res.data.mimeType,
    "Content-Disposition": `inline; filename="${safeFileName}"`,
    "Cache-Control": "public, max-age=31536000, immutable",
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
  };

  // Suporte a HTTP Range (206 Partial Content) para seeking suave em <audio> e <video>
  const rangeHeader = request.headers.get("range");
  if (rangeHeader && totalLength > 0) {
    const match = /^bytes=(\d*)-(\d*)$/u.exec(rangeHeader.trim());
    if (match) {
      const startStr = match[1] ?? "";
      const endStr = match[2] ?? "";
      let start = startStr ? Number.parseInt(startStr, 10) : 0;
      let end = endStr ? Number.parseInt(endStr, 10) : totalLength - 1;

      if (!startStr && endStr) {
        const suffixLength = Number.parseInt(endStr, 10);
        start = Math.max(0, totalLength - suffixLength);
        end = totalLength - 1;
      }

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        start >= totalLength ||
        end < start
      ) {
        return new NextResponse(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${totalLength}` },
        });
      }

      end = Math.min(end, totalLength - 1);
      const slice = res.data.bytes.subarray(start, end + 1);
      return new NextResponse(Buffer.from(slice), {
        status: 206,
        headers: {
          ...baseHeaders,
          "Content-Range": `bytes ${start}-${end}/${totalLength}`,
          "Content-Length": String(slice.byteLength),
        },
      });
    }
  }

  return new NextResponse(Buffer.from(res.data.bytes), {
    status: 200,
    headers: {
      ...baseHeaders,
      "Content-Length": String(totalLength),
    },
  });
}
