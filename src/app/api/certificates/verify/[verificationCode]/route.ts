import { NextResponse, type NextRequest } from "next/server";
import { createLmsContainer } from "@/application/lms/container";
import { errorToJsonResponse } from "@/infrastructure/http/auth-http";

/**
 * `GET /api/certificates/verify/[verificationCode]` — Verificação pública de autenticidade.
 * Retorna apenas nome do aluno, curso, carga horária, data de emissão e emissor (zero PII extra).
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ verificationCode: string }> },
) {
  const { verificationCode } = await context.params;
  const lmsRes = createLmsContainer();
  if (!lmsRes.ok) return errorToJsonResponse(lmsRes.error);

  const result = await lmsRes.data.lmsService.verifyPublicCertificate(verificationCode);
  if (!result.ok) return errorToJsonResponse(result.error);

  return NextResponse.json(result.data, {
    status: 200,
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
