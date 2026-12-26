import { describe, expect, it } from "vitest";
import {
  aiTutorChatRequestSchema,
  createRagDocumentSchema,
  updateAiRoutingSettingsSchema,
  upsertAiProviderCredentialSchema,
} from "@/application/contracts/ai-tutor.contracts";

describe("Contratos Schema-First — Tutor IA & Integrações Multi-Provedor (Fase 7)", () => {
  it("rejeita campos injetados extras no payload de chat (strict)", () => {
    const malicious = aiTutorChatRequestSchema.safeParse({
      message: "Qual a diferença entre tu e Lei?",
      locale: "pt",
      authorizedProductIds: ["01950300-0000-7000-8000-000000000003"],
      bypassQuota: true,
    });
    expect(malicious.success).toBe(false);

    const valid = aiTutorChatRequestSchema.safeParse({
      message: "Qual a diferença entre tu e Lei?",
      locale: "pt",
    });
    expect(valid.success).toBe(true);
  });

  it("rejeita provedor sem embeddings (ANTHROPIC) como embeddingProvider e aceita no chatProvider", () => {
    const valid = updateAiRoutingSettingsSchema.safeParse({
      enabled: true,
      chatProvider: "ANTHROPIC",
      chatModel: "claude-sonnet-4-20250514",
      embeddingProvider: "OPENROUTER",
      embeddingModel: "openai/text-embedding-3-small",
      dailyQuotaPerStudent: 25,
      globalDailyQuota: 2000,
    });
    expect(valid.success).toBe(true);

    const invalidEmb = updateAiRoutingSettingsSchema.safeParse({
      enabled: true,
      chatProvider: "ANTHROPIC",
      chatModel: "claude-sonnet-4-20250514",
      embeddingProvider: "ANTHROPIC",
      embeddingModel: "none",
      dailyQuotaPerStudent: 25,
      globalDailyQuota: 2000,
    });
    expect(invalidEmb.success).toBe(false);
  });

  it("valida chave mínima em credenciais de provedor e productId obrigatório em escopo específico", () => {
    expect(upsertAiProviderCredentialSchema.safeParse({ apiKey: "123" }).success).toBe(false);
    expect(
      upsertAiProviderCredentialSchema.safeParse({
        apiKey: "valid-provider-key-123456",
        baseUrl: "https://api.groq.com/openai/v1",
      }).success,
    ).toBe(true);

    expect(
      createRagDocumentSchema.safeParse({
        title: "Nota exclusiva",
        discipline: "ITALIAN",
        locale: "pt",
        scopeType: "PRODUCT_SPECIFIC",
        productId: null,
        rawContent: "Conteúdo didático com mais de trinta caracteres para validação.",
      }).success,
    ).toBe(false);
  });
});
