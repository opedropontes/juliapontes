import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { MAX_STUDENT_SUBMISSION_BYTES } from "@/domain/lms/file-validation";
import { createNextStreamRequest, createTrackedBody } from "./helpers/body-stream";

const mocks = vi.hoisted(() => ({
  cookieGet: vi.fn(),
  resolveSession: vi.fn(),
  createLmsContainer: vi.fn(),
  submitAssignment: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => mocks.cookieGet(name),
  })),
}));

vi.mock("@/infrastructure/bootstrap/identity.container", () => ({
  createIdentityContainer: () => ({
    ok: true,
    data: {
      isProductionHttps: false,
      identityService: { resolveSession: mocks.resolveSession },
    },
  }),
}));

vi.mock("@/infrastructure/bootstrap/lms.container", () => ({
  createLmsContainer: mocks.createLmsContainer,
}));

import { POST } from "@/app/api/lms/assignments/[assignmentId]/submissions/route";

const SESSION_TOKEN = "s".repeat(32);
const ASSIGNMENT_ID = "123e4567-e89b-42d3-a456-426614174000";
const MAX_JSON_BYTES = 1_048_576;

const ACTOR = {
  sessionId: "sess-1",
  user: { id: "user-1", role: "STUDENT", anonymizedAt: null, preferredLocale: "pt" },
  twoFactorEnabled: false,
  twoFactorVerifiedAt: null,
} as unknown as AuthenticatedActor;

const routeContext = { params: Promise.resolve({ assignmentId: ASSIGNMENT_ID }) };

function authenticate(): void {
  mocks.cookieGet.mockReturnValue({ value: SESSION_TOKEN });
  mocks.resolveSession.mockResolvedValue(ACTOR);
}

beforeEach(() => {
  mocks.cookieGet.mockReset().mockReturnValue(undefined);
  mocks.resolveSession.mockReset().mockResolvedValue(null);
  mocks.submitAssignment.mockReset().mockResolvedValue({ ok: true, data: { id: "sub-1" } });
  mocks.createLmsContainer.mockReset().mockReturnValue({
    ok: true,
    data: { lmsService: { submitAssignment: mocks.submitAssignment } },
  });
});

describe("Envios de tarefa LMS: auth antes do parse + teto de corpo (issue #28)", () => {
  it("rejeita sem sessão com 401 ANTES de chamar formData/parse do multipart", async () => {
    const body = createTrackedBody(new TextEncoder().encode("--x\r\n--x--\r\n"));
    const request = createNextStreamRequest(
      `/api/lms/assignments/${ASSIGNMENT_ID}/submissions`,
      body,
      {
        "content-type": "multipart/form-data; boundary=x",
        origin: "http://localhost",
      },
    );

    const response = await POST(request, routeContext);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: { code: "UNAUTHORIZED", messageKey: "auth.errors.unauthenticated" },
    });
    expect(body.pulled).toBe(0);
    expect(mocks.createLmsContainer).not.toHaveBeenCalled();
    expect(mocks.submitAssignment).not.toHaveBeenCalled();
  });

  it("JSON acima de 1 MB responde 413 sem consumir o corpo e sem chamar o serviço", async () => {
    authenticate();
    const body = createTrackedBody(
      new TextEncoder().encode(JSON.stringify({ submissionText: "Meu texto" })),
    );
    const request = createNextStreamRequest(
      `/api/lms/assignments/${ASSIGNMENT_ID}/submissions`,
      body,
      {
        "content-type": "application/json",
        "content-length": String(MAX_JSON_BYTES + 1),
        origin: "http://localhost",
      },
    );

    const response = await POST(request, routeContext);

    expect(response.status).toBe(413);
    const payload = (await response.json()) as {
      error: { code: string; messageKey: string; details?: { limitBytes?: number } };
    };
    expect(payload.error.code).toBe("PAYLOAD_TOO_LARGE");
    expect(payload.error.messageKey).toBe("auth.errors.payloadTooLarge");
    expect(payload.error.details?.limitBytes).toBe(MAX_JSON_BYTES);
    expect(body.pulled).toBe(0);
    expect(mocks.submitAssignment).not.toHaveBeenCalled();
  });

  it("multipart acima do teto de 15 MB + folga responde 413 sem consumir o corpo", async () => {
    authenticate();
    const body = createTrackedBody(1024);
    const request = createNextStreamRequest(
      `/api/lms/assignments/${ASSIGNMENT_ID}/submissions`,
      body,
      {
        "content-type": "multipart/form-data; boundary=x",
        "content-length": String(MAX_STUDENT_SUBMISSION_BYTES + 1024 * 1024),
        origin: "http://localhost",
      },
    );

    const response = await POST(request, routeContext);

    expect(response.status).toBe(413);
    const payload = (await response.json()) as {
      error: { code: string; details?: { limitBytes?: number } };
    };
    expect(payload.error.code).toBe("PAYLOAD_TOO_LARGE");
    expect(payload.error.details?.limitBytes).toBeGreaterThanOrEqual(MAX_STUDENT_SUBMISSION_BYTES);
    expect(body.pulled).toBe(0);
    expect(mocks.submitAssignment).not.toHaveBeenCalled();
  });

  it("JSON válido abaixo do teto segue para o lmsService", async () => {
    authenticate();
    const request = new NextRequest(
      `http://localhost/api/lms/assignments/${ASSIGNMENT_ID}/submissions`,
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: JSON.stringify({ submissionText: "Meu texto" }),
      },
    );

    const response = await POST(request, routeContext);

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ submission: { id: "sub-1" } });
    expect(mocks.submitAssignment).toHaveBeenCalledTimes(1);
    const call = mocks.submitAssignment.mock.calls[0];
    expect(call).toBeDefined();
    if (!call) return;
    expect(call[0]).toBe(ACTOR);
    expect(call[1]).toBe(ASSIGNMENT_ID);
    expect(call[2]).toEqual({
      submissionText: "Meu texto",
      fileBytes: null,
      originalFileName: null,
    });
  });

  it("multipart válido com anexo abaixo do teto segue para o lmsService", async () => {
    authenticate();
    const fileBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const form = new FormData();
    form.append("submissionText", "Segue redação");
    form.append("file", new File([fileBytes], "redacao.pdf", { type: "application/pdf" }));
    const request = new NextRequest(
      `http://localhost/api/lms/assignments/${ASSIGNMENT_ID}/submissions`,
      {
        method: "POST",
        headers: { origin: "http://localhost" },
        body: form,
      },
    );

    const response = await POST(request, routeContext);

    expect(response.status).toBe(201);
    expect(mocks.submitAssignment).toHaveBeenCalledTimes(1);
    const call = mocks.submitAssignment.mock.calls[0];
    expect(call).toBeDefined();
    if (!call) return;
    const input = call[2] as {
      submissionText: string | null;
      fileBytes: Uint8Array | null;
      originalFileName: string | null;
    };
    expect(input.submissionText).toBe("Segue redação");
    expect(input.originalFileName).toBe("redacao.pdf");
    expect(Array.from(input.fileBytes ?? [])).toEqual(Array.from(fileBytes));
  });

  it("JSON malformado abaixo do teto mantém 400 VALIDATION_ERROR", async () => {
    authenticate();
    const request = new NextRequest(
      `http://localhost/api/lms/assignments/${ASSIGNMENT_ID}/submissions`,
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost" },
        body: "{invalido",
      },
    );

    const response = await POST(request, routeContext);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: "VALIDATION_ERROR", messageKey: "auth.errors.invalidRequest" },
    });
    expect(mocks.submitAssignment).not.toHaveBeenCalled();
  });
});
