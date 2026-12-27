import { NextResponse, type NextRequest } from "next/server";
import { createAdminContainer } from "@/infrastructure/bootstrap/admin.container";
import { createAssessmentsContainer } from "@/infrastructure/bootstrap/assessments.container";
import { createBookingContainer } from "@/infrastructure/bootstrap/booking.container";
import { restoreTrashEntityContractSchema } from "@/application/contracts/admin.contracts";
import { createTaxonomyContainer } from "@/infrastructure/bootstrap/taxonomy.container";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  extractRequestContext,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

/**
 * Endpoint unificado de restauração da Lixeira (soft delete global — ADR-0010).
 * Cada tipo delega para seu respectivo serviço de aplicação, mantendo RBAC, 2FA e auditoria.
 */
export const POST = withRouteHandler(async (request: NextRequest) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const parsed = await parseJsonBody(request, restoreTrashEntityContractSchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const { actor } = await getServerSessionActor();
  const reqCtx = extractRequestContext(request);
  const { entityType, id } = parsed.data;

  if (
    entityType === "PRODUCT" ||
    entityType === "COMMERCIAL_RULE" ||
    entityType === "OFFER_CAMPAIGN" ||
    entityType === "COUPON" ||
    entityType === "BLOG_POST" ||
    entityType === "FREE_RESOURCE" ||
    entityType === "MEDIA_ASSET"
  ) {
    const container = createAdminContainer();
    if (!container.ok) return errorToJsonResponse(container.error);
    const svc = container.data.adminService;

    const res =
      entityType === "PRODUCT"
        ? await svc.restoreProductAndCourse(actor, id, reqCtx)
        : entityType === "COMMERCIAL_RULE"
          ? await svc.restoreCommercialRule(actor, id, reqCtx)
          : entityType === "OFFER_CAMPAIGN"
            ? await svc.restoreOfferCampaign(actor, id, reqCtx)
            : entityType === "COUPON"
              ? await svc.restoreCoupon(actor, id, reqCtx)
              : entityType === "BLOG_POST"
                ? await svc.restoreBlogPost(actor, id, reqCtx)
                : entityType === "FREE_RESOURCE"
                  ? await svc.restoreFreeResource(actor, id, reqCtx)
                  : await svc.restoreMediaAsset(actor, id, reqCtx);

    if (!res.ok) return errorToJsonResponse(res.error);
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  }

  if (
    entityType === "SUPPORT_MATERIAL" ||
    entityType === "DISCIPLINE" ||
    entityType === "CATEGORY" ||
    entityType === "TAG"
  ) {
    const container = createTaxonomyContainer();
    if (!container.ok) return errorToJsonResponse(container.error);
    const svc = container.data.taxonomyService;

    const res =
      entityType === "SUPPORT_MATERIAL"
        ? await svc.restoreSupportMaterial(actor, id)
        : entityType === "DISCIPLINE"
          ? await svc.restoreDiscipline(actor, id)
          : entityType === "CATEGORY"
            ? await svc.restoreCategory(actor, id)
            : await svc.restoreTag(actor, id);

    if (!res.ok) return errorToJsonResponse(res.error);
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  }

  if (entityType === "QUESTION" || entityType === "ASSESSMENT") {
    const container = createAssessmentsContainer();
    if (!container.ok) return errorToJsonResponse(container.error);
    const res =
      entityType === "QUESTION"
        ? await container.data.assessmentsService.restoreQuestion(actor, id)
        : await container.data.assessmentsService.restoreAssessment(actor, id);

    if (!res.ok) return errorToJsonResponse(res.error);
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  }

  const bookingContainer = createBookingContainer(process.env, {
    requestOrigin: request.nextUrl.origin,
  });
  if (!bookingContainer.ok) return errorToJsonResponse(bookingContainer.error);
  const res =
    entityType === "AVAILABILITY_RULE"
      ? await bookingContainer.data.bookingService.restoreAvailabilityRule(actor, id, reqCtx)
      : await bookingContainer.data.bookingService.restoreAvailabilityBlock(actor, id, reqCtx);

  if (!res.ok) return errorToJsonResponse(res.error);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
