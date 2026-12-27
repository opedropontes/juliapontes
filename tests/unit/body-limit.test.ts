import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { errorToJsonResponse, parseJsonBody } from "@/infrastructure/http/auth-http";
import {
  checkContentLength,
  readBodyBytesWithLimit,
  readMultipartFormDataWithLimit,
} from "@/infrastructure/http/body-limit";
import { createNextStreamRequest, createTrackedBody } from "./helpers/body-stream";

/**
 * Regressão de segurança (issue #28): nenhum handler pode ler corpo acima do teto.
 * Teto JSON = 1 MB. O 413 deve sair ANTES de consumir o stream da requisição.
 */
const MAX_JSON_BYTES = 1_048_576;

const nameSchema = z.object({ name: z.string().min(1) });

describe("Limite de corpo JSON antes do parse (issue #28)", () => {
  it("retorna 413 com envelope padrão sem consumir o corpo quando Content-Length excede 1 MB", async () => {
    const body = createTrackedBody(new TextEncoder().encode(JSON.stringify({ name: "x" })));
    const request = createNextStreamRequest("/api/contact", body, {
      "content-type": "application/json",
      "content-length": String(MAX_JSON_BYTES + 1),
    });

    const result = await parseJsonBody(request, nameSchema);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("PAYLOAD_TOO_LARGE");
    expect(result.error.httpStatus).toBe(413);
    expect(result.error.messageKey).toBe("auth.errors.payloadTooLarge");
    expect(result.error.details).toEqual({ limitBytes: MAX_JSON_BYTES });
    expect(body.pulled).toBe(0);

    const response = errorToJsonResponse(result.error);
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({
      error: {
        code: "PAYLOAD_TOO_LARGE",
        messageKey: "auth.errors.payloadTooLarge",
        details: { limitBytes: MAX_JSON_BYTES },
      },
    });
  });

  it("corta leitura chunked sem Content-Length ao ultrapassar o teto e cancela o stream", async () => {
    const chunk = 262_144; // 256 KB
    const body = createTrackedBody(2 * MAX_JSON_BYTES, chunk);
    const request = createNextStreamRequest("/api/contact", body, {
      "content-type": "application/json",
    });

    const result = await parseJsonBody(request, nameSchema);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("PAYLOAD_TOO_LARGE");
    expect(result.error.httpStatus).toBe(413);
    expect(body.cancelled).toBe(true);
    expect(body.emitted).toBeLessThanOrEqual(MAX_JSON_BYTES + chunk);
  });

  it("aceita JSON válido abaixo do teto", async () => {
    const request = new NextRequest("http://localhost/api/contact", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Júlia" }),
    });

    const result = await parseJsonBody(request, nameSchema);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toEqual({ name: "Júlia" });
  });

  it("mantém 400 VALIDATION_ERROR para JSON malformado abaixo do teto", async () => {
    const request = new NextRequest("http://localhost/api/contact", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{invalido",
    });

    const result = await parseJsonBody(request, nameSchema);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("VALIDATION_ERROR");
    expect(result.error.httpStatus).toBe(400);
    expect(result.error.messageKey).toBe("auth.errors.invalidRequest");
  });
});

describe("Helpers de teto de corpo (issue #28)", () => {
  it("checkContentLength aceita o limite exato, rejeita 1 byte acima e ignora cabeçalho malformado", () => {
    const atLimit = new NextRequest("http://localhost/x", {
      method: "POST",
      headers: { "content-length": "100" },
    });
    expect(checkContentLength(atLimit, 100).ok).toBe(true);

    const above = new NextRequest("http://localhost/x", {
      method: "POST",
      headers: { "content-length": "101" },
    });
    const rejected = checkContentLength(above, 100);
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.error.code).toBe("PAYLOAD_TOO_LARGE");
      expect(rejected.error.details).toEqual({ limitBytes: 100 });
    }

    const noHeader = new NextRequest("http://localhost/x", { method: "POST" });
    expect(checkContentLength(noHeader, 100).ok).toBe(true);

    const malformed = new NextRequest("http://localhost/x", {
      method: "POST",
      headers: { "content-length": "abc" },
    });
    expect(checkContentLength(malformed, 100).ok).toBe(true);
  });

  it("readBodyBytesWithLimit devolve os bytes exatos abaixo do teto (chunked)", async () => {
    const payload = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const body = createTrackedBody(payload, 3);
    const request = createNextStreamRequest("/x", body, {});

    const result = await readBodyBytesWithLimit(request, 100);

    expect(result.ok).toBe(true);
    if (result.ok) expect(Array.from(result.data)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("readBodyBytesWithLimit corta o stream ao ultrapassar o teto (sem Content-Length)", async () => {
    const body = createTrackedBody(300, 100);
    const request = createNextStreamRequest("/x", body, {});

    const result = await readBodyBytesWithLimit(request, 150);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("PAYLOAD_TOO_LARGE");
    expect(result.error.details).toEqual({ limitBytes: 150 });
    expect(body.cancelled).toBe(true);
    expect(body.emitted).toBeLessThanOrEqual(200);
  });

  it("readMultipartFormDataWithLimit rejeita Content-Length acima do teto sem consumir o corpo", async () => {
    const body = createTrackedBody(new TextEncoder().encode("--x\r\n--x--\r\n"));
    const request = createNextStreamRequest("/x", body, {
      "content-type": "multipart/form-data; boundary=x",
      "content-length": "2048",
    });

    const result = await readMultipartFormDataWithLimit(request, 1024);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("PAYLOAD_TOO_LARGE");
    expect(body.pulled).toBe(0);
  });

  it("readMultipartFormDataWithLimit devolve FormData com arquivo e texto abaixo do teto", async () => {
    const form = new FormData();
    form.append("submissionText", "texto");
    form.append("file", new File([new Uint8Array([1, 2, 3])], "anexo.bin"));
    const request = new NextRequest("http://localhost/x", { method: "POST", body: form });

    const result = await readMultipartFormDataWithLimit(request, 1_048_576);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.get("submissionText")).toBe("texto");
    const file = result.data.get("file");
    expect(file instanceof File).toBe(true);
    if (file instanceof File) {
      expect(file.name).toBe("anexo.bin");
      expect(file.size).toBe(3);
    }
  });

  it("readMultipartFormDataWithLimit responde 400 para multipart inválido abaixo do teto", async () => {
    const request = new NextRequest("http://localhost/x", {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=xyz" },
      body: "isto nao e multipart",
    });

    const result = await readMultipartFormDataWithLimit(request, 1_048_576);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("VALIDATION_ERROR");
    expect(result.error.httpStatus).toBe(400);
    expect(result.error.messageKey).toBe("auth.errors.invalidRequest");
  });
});

describe("Teto global de corpo no next.config.ts (issue #28)", () => {
  it("declara experimental.proxyClientMaxBodySize de 1mb", () => {
    const source = readFileSync(resolve(process.cwd(), "next.config.ts"), "utf8");
    expect(source).toMatch(/proxyClientMaxBodySize:\s*["']1mb["']/);
  });
});
