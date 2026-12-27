import { beforeEach, describe, expect, it, vi } from "vitest";
import { createNextStreamRequest, createTrackedBody } from "./helpers/body-stream";

const mocks = vi.hoisted(() => ({
  submitContactMessage: vi.fn(),
  handleAsaasWebhook: vi.fn(),
}));

vi.mock("@/infrastructure/bootstrap/content.container", () => ({
  createContentContainer: () => ({
    ok: true,
    data: { contentService: { submitContactMessage: mocks.submitContactMessage } },
  }),
}));

vi.mock("@/infrastructure/bootstrap/billing.container", () => ({
  createCatalogBillingContainer: () => ({
    ok: true,
    data: { catalogBillingService: { handleAsaasWebhook: mocks.handleAsaasWebhook } },
  }),
}));

import { POST as contactPost } from "@/app/api/contact/route";
import { POST as asaasWebhookPost } from "@/app/api/webhooks/asaas/route";

const MAX_JSON_BYTES = 1_048_576;

beforeEach(() => {
  mocks.submitContactMessage.mockReset();
  mocks.handleAsaasWebhook.mockReset();
});

describe("Rotas anônimas rejeitam corpo JSON acima de 1 MB com 413 sem parse (issue #28)", () => {
  it("POST /api/contact responde 413 sem consumir o corpo", async () => {
    const body = createTrackedBody(new TextEncoder().encode(JSON.stringify({ name: "x" })));
    const request = createNextStreamRequest("/api/contact", body, {
      "content-type": "application/json",
      "content-length": String(MAX_JSON_BYTES + 1),
      origin: "http://localhost",
    });

    const response = await contactPost(request);

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({
      error: {
        code: "PAYLOAD_TOO_LARGE",
        messageKey: "auth.errors.payloadTooLarge",
        details: { limitBytes: MAX_JSON_BYTES },
      },
    });
    expect(body.pulled).toBe(0);
    expect(mocks.submitContactMessage).not.toHaveBeenCalled();
  });

  it("POST /api/webhooks/asaas responde 413 sem consumir o corpo", async () => {
    const body = createTrackedBody(
      new TextEncoder().encode(JSON.stringify({ event: "PAYMENT_RECEIVED" })),
    );
    const request = createNextStreamRequest("/api/webhooks/asaas", body, {
      "content-type": "application/json",
      "content-length": String(MAX_JSON_BYTES + 1),
    });

    const response = await asaasWebhookPost(request);

    expect(response.status).toBe(413);
    expect(body.pulled).toBe(0);
    expect(mocks.handleAsaasWebhook).not.toHaveBeenCalled();
  });
});
