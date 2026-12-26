import { NextResponse, type NextRequest } from "next/server";
import { createIdentityContainer } from "@/application/identity/container";
import { createLmsContainer } from "@/application/lms/container";
import { MAX_STUDENT_SUBMISSION_BYTES } from "@/domain/lms/file-validation";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `POST /api/lms/assignments/[assignmentId]/submissions`
 * Aceita `multipart/form-data` (texto + anexo PDF/áudio validado por magic bytes <= 15 MB)
 * ou JSON somente texto.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ assignmentId: string }> },
) {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { assignmentId } = await context.params;
  if (!UUID_RE.test(assignmentId)) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const idRes = createIdentityContainer();
  if (!idRes.ok) return errorToJsonResponse(idRes.error);
  const { actor } = await resolveAuthenticatedActorFromCookies(idRes.data);

  const lmsRes = createLmsContainer();
  if (!lmsRes.ok) return errorToJsonResponse(lmsRes.error);

  const contentType = request.headers.get("content-type") ?? "";
  let submissionText: string | null = null;
  let fileBytes: Uint8Array | null = null;
  let originalFileName: string | null = null;

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const rawText = formData.get("submissionText");
      if (typeof rawText === "string") {
        submissionText = rawText;
      }

      const rawFile = formData.get("file");
      if (rawFile instanceof File && rawFile.size > 0) {
        if (rawFile.size > MAX_STUDENT_SUBMISSION_BYTES) {
          return errorToJsonResponse(
            createAppError("VALIDATION_ERROR", 400, "lms.errors.attachmentTooLarge"),
          );
        }
        fileBytes = new Uint8Array(await rawFile.arrayBuffer());
        originalFileName = rawFile.name;
      }
    } else {
      const body = (await request.json()) as { readonly submissionText?: unknown };
      if (typeof body.submissionText === "string") {
        submissionText = body.submissionText;
      }
    }
  } catch {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const result = await lmsRes.data.lmsService.submitAssignment(actor, assignmentId, {
    submissionText,
    fileBytes,
    originalFileName,
  });
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(
    { submission: result.data },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
