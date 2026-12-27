import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/application/admin/container";
import { createCouponContractSchema } from "@/application/contracts/admin.contracts";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";

export async function GET(request: NextRequest) {
  const { actor } = await getServerSessionActor();
  const locale = request.nextUrl.searchParams.get("locale") === "it" ? "it" : "pt";
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.getCommercialOverview(actor, locale);
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json({ coupons: res.data.coupons }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, createCouponContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const container = createAdminContainer();
  if (!container.ok) return errorToJsonResponse(container.error);

  const res = await container.data.adminService.createCoupon(
    actor,
    parsed.data,
    extractRequestContext(request),
  );
  if (!res.ok) return errorToJsonResponse(res.error);

  return NextResponse.json(
    { coupon: res.data },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
