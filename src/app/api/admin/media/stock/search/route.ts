import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { stockMediaSearchQuerySchema } from "@/application/contracts/admin.contracts";
import { createAppError } from "@/domain/shared/result";
import { errorToJsonResponse, getServerSessionActor } from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

export const GET = withRouteHandler(async (request: NextRequest) => {
  const { actor } = await getServerSessionActor();
  const sp = request.nextUrl.searchParams;
  const parsed = stockMediaSearchQuerySchema.safeParse({
    q: sp.get("q") ?? "",
    provider: sp.get("provider") ?? "ALL",
    kind: sp.get("kind") ?? "photo",
    orientation: sp.get("orientation") ?? "all",
    page: sp.get("page") ?? "1",
  });
  if (!parsed.success) {
    return errorToJsonResponse(
      createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"),
    );
  }

  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.searchStockMedia(actor, parsed.data);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(res.data, { headers: { "Cache-Control": "no-store" } });
});
