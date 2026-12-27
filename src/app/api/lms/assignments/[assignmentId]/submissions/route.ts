import { NextResponse, type NextRequest } from "next/server";
import { createIdentityContainer } from "@/infrastructure/bootstrap/identity.container";
import { createLmsContainer } from "@/infrastructure/bootstrap/lms.container";
import { MAX_STUDENT_SUBMISSION_BYTES } from "@/domain/lms/file-validation";
import { createAppError } from "@/domain/shared/result";
import {
  enforceSameOriginMutation,
  errorToJsonResponse,
  resolveAuthenticatedActorFromCookies,
} from "@/infrastructure/http/auth-http";
import {
  MAX_JSON_BODY_BYTES,
  MAX_MULTIPART_OVERHEAD_BYTES,
  checkContentLength,
  readJsonWithLimit,
  readMultipartFormDataWithLimit,
} from "@/infrastructure/http/body-limit";
import { withRouteHandler } from "@/infrastructure/http/route-handler";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `POST /api/lms/assignments/[assignmentId]/submissions`
 * Aceita `multipart/form-data` (texto + anexo PDF/áudio validado por magic bytes <= 15 MB)
 * ou JSON somente texto.
 * Ordem defensiva: CSRF → UUID → autenticação → `Content-Length` → leitura com teto → parse.
 */
export const POST = withRouteHandler(async (
  request: NextRequest,
  context: { params: Promise<{ assignmentId: string }> },
) => {
  const csrf = enforceSameOriginMutation(request);
  if (!csrf.ok) return errorToJsonResponse(csrf.error);

  const { assignmentId } = await context.params;
  if (!UUID_RE.test(assignmentId)) {
    return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }

  const idRes = createIdentityContainer();
  if (!idRes.ok) return errorToJsonResponse(idRes.error);
  const { actor } = await resolveAuthenticatedActorFromCookies(idRes.data);
  // Autenticação ANTES de ler o corpo: POST anônimo gigante é recusado sem parse do multipart/JSON.
  if (!actor) {
    return errorToJsonResponse(createAppError("UNAUTHORIZED", 401, "auth.errors.unauthenticated"));
  }

  const contentType = request.headers.get("content-type") ?? "";
  const isMultipart = contentType.toLowerCase().includes("multipart/form-data");
  const bodyLimitBytes = isMultipart
    ? MAX_STUDENT_SUBMISSION_BYTES + MAX_MULTIPART_OVERHEAD_BYTES
    : MAX_JSON_BODY_BYTES;

  const lengthCheck = checkContentLength(request, bodyLimitBytes);
  if (!lengthCheck.ok) return errorToJsonResponse(lengthCheck.error);

  const lmsRes = createLmsContainer();
  if (!lmsRes.ok) return errorToJsonResponse(lmsRes.error);

  let submissionText: string | null = null;
  let fileBytes: Uint8Array | null = null;
  let originalFileName: string | null = null;

  if (isMultipart) {
    const formRes = await readMultipartFormDataWithLimit(request, bodyLimitBytes);
    if (!formRes.ok) return errorToJsonResponse(formRes.error);
    const formData = formRes.data;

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
    const bodyRes = await readJsonWithLimit(request, bodyLimitBytes);
    if (!bodyRes.ok) return errorToJsonResponse(bodyRes.error);
    const body = bodyRes.data;
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
      return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
    }
    const rawText = (body as { readonly submissionText?: unknown }).submissionText;
    if (typeof rawText === "string") {
      submissionText = rawText;
    }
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
});
