import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { parseEnv } from "@/application/env";
import { assertPermission } from "@/domain/identity/rbac";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  getServerSessionActor,
  parseJsonBody,
} from "@/infrastructure/http/auth-http";
import {
  attachModuleItem,
  listCourseModuleItems,
  removeModuleItem,
  reorderModuleItem,
  updateCourseProductTaxonomyAndFree,
} from "@/infrastructure/lms/module-items.repository";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const postBodySchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("attach"),
      moduleId: z.string().uuid(),
      itemType: z.enum(["LESSON", "QUIZ", "EXERCISE_LIST", "MATERIAL"]),
      lessonId: z.string().uuid().optional().nullable(),
      assessmentId: z.string().uuid().optional().nullable(),
      materialId: z.string().uuid().optional().nullable(),
    })
    .strict(),
  z
    .object({
      action: z.literal("update_course_meta"),
      productId: z.string().uuid(),
      disciplineId: z.string().uuid().optional().nullable(),
      isFreeArea: z.boolean(),
      freeAccessGate: z.enum(["PUBLIC", "FREE_ACCOUNT"]).default("PUBLIC"),
      categoryIds: z.array(z.string().uuid()).max(20).default([]),
      tagIds: z.array(z.string().uuid()).max(30).default([]),
    })
    .strict(),
]);

const reorderBodySchema = z
  .object({
    moduleId: z.string().uuid(),
    itemId: z.string().uuid(),
    direction: z.enum(["UP", "DOWN"]),
  })
  .strict();

function getDatabaseUrl(): string | null {
  const envRes = parseEnv(process.env);
  if (!envRes.ok || !envRes.data.DATABASE_URL) return null;
  return envRes.data.DATABASE_URL;
}

export const GET = withRouteHandler(async (
  _request: NextRequest,
  context: { readonly params: Promise<{ courseId: string }> },
) => {
  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "lms:manage_courses");
  if (!auth.ok) return errorToJsonResponse(auth.error);

  const dbUrl = getDatabaseUrl();
  if (!dbUrl) return errorToJsonResponse(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv"));

  const { courseId } = await context.params;
  const itemsByModule = await listCourseModuleItems(dbUrl, courseId);
  return NextResponse.json({ itemsByModule }, { headers: { "Cache-Control": "no-store" } });
});

export const POST = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ courseId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "lms:manage_courses");
  if (!auth.ok) return errorToJsonResponse(auth.error);

  const parsed = await parseJsonBody(request, postBodySchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const dbUrl = getDatabaseUrl();
  if (!dbUrl) return errorToJsonResponse(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv"));

  const { courseId } = await context.params;

  if (parsed.data.action === "update_course_meta") {
    await updateCourseProductTaxonomyAndFree(dbUrl, {
      productId: parsed.data.productId,
      disciplineId: parsed.data.disciplineId ?? null,
      isFreeArea: parsed.data.isFreeArea,
      freeAccessGate: parsed.data.freeAccessGate,
      categoryIds: parsed.data.categoryIds,
      tagIds: parsed.data.tagIds,
      actorUserId: auth.data.user.id,
    });
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  }

  await attachModuleItem(dbUrl, {
    moduleId: parsed.data.moduleId,
    itemType: parsed.data.itemType,
    lessonId: parsed.data.lessonId,
    assessmentId: parsed.data.assessmentId,
    materialId: parsed.data.materialId,
    actorUserId: auth.data.user.id,
  });

  const itemsByModule = await listCourseModuleItems(dbUrl, courseId);
  return NextResponse.json(
    { itemsByModule },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
});

export const PATCH = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ courseId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "lms:manage_courses");
  if (!auth.ok) return errorToJsonResponse(auth.error);

  const parsed = await parseJsonBody(request, reorderBodySchema);
  if (!parsed.ok) return errorToJsonResponse(parsed.error);

  const dbUrl = getDatabaseUrl();
  if (!dbUrl) return errorToJsonResponse(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv"));

  const { courseId } = await context.params;
  await reorderModuleItem(dbUrl, { ...parsed.data, actorUserId: auth.data.user.id });
  const itemsByModule = await listCourseModuleItems(dbUrl, courseId);
  return NextResponse.json({ itemsByModule }, { headers: { "Cache-Control": "no-store" } });
});

export const DELETE = withRouteHandler(async (
  request: NextRequest,
  context: { readonly params: Promise<{ courseId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { actor } = await getServerSessionActor();
  const auth = assertPermission(actor, "lms:manage_courses");
  if (!auth.ok) return errorToJsonResponse(auth.error);

  const itemId = request.nextUrl.searchParams.get("itemId");
  if (!itemId) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const dbUrl = getDatabaseUrl();
  if (!dbUrl) return errorToJsonResponse(createAppError("INTERNAL_ERROR", 500, "errors.invalidEnv"));

  const { courseId } = await context.params;
  await removeModuleItem(dbUrl, itemId, auth.data.user.id);
  const itemsByModule = await listCourseModuleItems(dbUrl, courseId);
  return NextResponse.json({ itemsByModule }, { headers: { "Cache-Control": "no-store" } });
});
