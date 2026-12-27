import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

/** Teto padrão de corpo JSON (1 MB) para todas as rotas de API. */
export const MAX_JSON_BODY_BYTES = 1_048_576;

/** Folga para fronteiras e campos de texto em `multipart/form-data` (64 KB). */
export const MAX_MULTIPART_OVERHEAD_BYTES = 65_536;

/**
 * Cria o erro canônico `413 PAYLOAD_TOO_LARGE` com o teto aplicado em `details`.
 *
 * @param limitBytes Teto máximo permitido em bytes.
 * @returns `AppError` com código `PAYLOAD_TOO_LARGE`, HTTP 413 e `details.limitBytes`.
 * @example
 * const error = createPayloadTooLargeError(MAX_JSON_BODY_BYTES);
 * // error.httpStatus === 413
 */
export function createPayloadTooLargeError(limitBytes: number): AppError {
  return createAppError("PAYLOAD_TOO_LARGE", 413, "auth.errors.payloadTooLarge", { limitBytes });
}

/**
 * Verifica o cabeçalho `Content-Length` ANTES de qualquer leitura do corpo.
 *
 * @param request Requisição HTTP de entrada.
 * @param limitBytes Teto permitido em bytes.
 * @returns `ok` quando ausente ou dentro do teto; `413 PAYLOAD_TOO_LARGE` quando excede.
 * @example
 * const check = checkContentLength(request, MAX_JSON_BODY_BYTES);
 * if (!check.ok) return errorToJsonResponse(check.error);
 */
export function checkContentLength(request: Request, limitBytes: number): Result<void, AppError> {
  const declaredRaw = request.headers.get("content-length");
  if (declaredRaw === null) {
    return ok(undefined);
  }
  const declared = Number(declaredRaw.trim());
  if (Number.isFinite(declared) && declared > limitBytes) {
    return err(createPayloadTooLargeError(limitBytes));
  }
  return ok(undefined);
}

/**
 * Lê o corpo como bytes respeitando teto rígido — protege contra `Content-Length`
 * ausente/mentiroso e contra `Transfer-Encoding: chunked` acima do limite.
 *
 * @param request Requisição HTTP de entrada.
 * @param limitBytes Teto máximo de bytes lidos.
 * @returns Bytes do corpo; `413 PAYLOAD_TOO_LARGE` (com cancelamento imediato do stream) acima do teto;
 * `400 VALIDATION_ERROR` se a leitura do stream falhar.
 * @example
 * const bytes = await readBodyBytesWithLimit(request, MAX_JSON_BODY_BYTES);
 * if (!bytes.ok) return errorToJsonResponse(bytes.error);
 */
export async function readBodyBytesWithLimit(
  request: Request,
  limitBytes: number,
): Promise<Result<Uint8Array<ArrayBuffer>, AppError>> {
  const precheck = checkContentLength(request, limitBytes);
  if (!precheck.ok) {
    return precheck;
  }

  const body = request.body;
  if (!body) {
    return ok(new Uint8Array(0));
  }

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > limitBytes) {
        await reader.cancel().catch(() => undefined);
        return err(createPayloadTooLargeError(limitBytes));
      }
      chunks.push(value);
    }
  } catch {
    return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return ok(bytes);
}

/**
 * Lê e faz `JSON.parse` do corpo com teto de bytes antes do parse.
 *
 * @param request Requisição HTTP de entrada.
 * @param limitBytes Teto máximo de bytes (padrão `MAX_JSON_BODY_BYTES`).
 * @returns Valor JSON desserializado; `413 PAYLOAD_TOO_LARGE` acima do teto; `400 VALIDATION_ERROR` se malformado.
 * @example
 * const raw = await readJsonWithLimit(request, MAX_JSON_BODY_BYTES);
 * if (!raw.ok) return errorToJsonResponse(raw.error);
 */
export async function readJsonWithLimit(
  request: Request,
  limitBytes: number = MAX_JSON_BODY_BYTES,
): Promise<Result<unknown, AppError>> {
  const bytesRes = await readBodyBytesWithLimit(request, limitBytes);
  if (!bytesRes.ok) {
    return bytesRes;
  }
  try {
    return ok(JSON.parse(new TextDecoder().decode(bytesRes.data)) as unknown);
  } catch {
    return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }
}

/**
 * Lê um corpo `multipart/form-data` com teto rígido de bytes antes de qualquer parse.
 *
 * @param request Requisição com `Content-Type: multipart/form-data`.
 * @param limitBytes Teto máximo de bytes do corpo completo (arquivo + campos + fronteiras).
 * @returns `FormData` parseado; `413 PAYLOAD_TOO_LARGE` acima do teto; `400 VALIDATION_ERROR` se o multipart for inválido.
 * @example
 * const formRes = await readMultipartFormDataWithLimit(
 *   request,
 *   MAX_VIDEO_CLIP_BYTES + MAX_MULTIPART_OVERHEAD_BYTES,
 * );
 * if (!formRes.ok) return errorToJsonResponse(formRes.error);
 * const file = formRes.data.get("file");
 */
export async function readMultipartFormDataWithLimit(
  request: Request,
  limitBytes: number,
): Promise<Result<FormData, AppError>> {
  const bytesRes = await readBodyBytesWithLimit(request, limitBytes);
  if (!bytesRes.ok) {
    return bytesRes;
  }
  const contentType = request.headers.get("content-type") ?? "";
  try {
    const formData = await new Response(bytesRes.data, {
      headers: { "content-type": contentType },
    }).formData();
    return ok(formData);
  } catch {
    return err(createAppError("VALIDATION_ERROR", 400, "auth.errors.invalidRequest"));
  }
}
