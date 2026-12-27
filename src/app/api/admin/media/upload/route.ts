import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/application/admin/container";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
} from "@/infrastructure/http/auth-http";

export async function POST(request: NextRequest) {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const file = formData.get("file");
  const altPt = String(formData.get("altPt") ?? "").trim();
  const altIt = String(formData.get("altIt") ?? "").trim();

  if (!(file instanceof File) || !altPt) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "adminStudio.errors.emptyMediaFile"),
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const res = await container.data.adminService.uploadMediaAsset(
    actor,
    {
      bytes,
      altPt,
      altIt: altIt || null,
      originalName: file.name,
    },
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { asset: res.data },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
