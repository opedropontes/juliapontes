import { z } from "zod";
import { AI_EMBEDDING_PROVIDER_IDS, AI_PROVIDER_IDS } from "@/domain/ai-tutor/types";

/**
 * Contrato Schema-First da conversa com o Tutor de Idiomas (`POST /api/ai-tutor/chat`).
 * `.strict()` impede injeção de campos extras (ex.: `userId`, `bypassQuota`, `authorizedProductIds`).
 */
export const aiTutorChatRequestSchema = z
  .object({
    conversationId: z.string().uuid().optional(),
    productId: z.string().uuid().optional(),
    message: z.string().trim().min(2).max(1_500),
    locale: z.enum(["pt", "it"]).default("pt"),
  })
  .strict();

export type AiTutorChatRequest = z.infer<typeof aiTutorChatRequestSchema>;

/**
 * Contrato Schema-First de roteamento ativo e cotas do Tutor (`PUT /api/admin/integrations/ai/settings`).
 */
export const updateAiRoutingSettingsSchema = z
  .object({
    enabled: z.boolean(),
    chatProvider: z.enum(AI_PROVIDER_IDS),
    chatModel: z.string().trim().min(2).max(120),
    embeddingProvider: z.enum(AI_EMBEDDING_PROVIDER_IDS),
    embeddingModel: z.string().trim().min(2).max(120),
    dailyQuotaPerStudent: z.coerce.number().int().min(1).max(200),
    globalDailyQuota: z.coerce.number().int().min(10).max(50_000),
  })
  .strict();

export type UpdateAiRoutingSettingsInput = z.infer<typeof updateAiRoutingSettingsSchema>;

/**
 * Contrato Schema-First para salvar/atualizar credencial de um provedor específico
 * (`PUT /api/admin/integrations/ai/providers/[provider]`).
 */
export const upsertAiProviderCredentialSchema = z
  .object({
    apiKey: z.string().trim().min(8).max(300).optional(),
    baseUrl: z.string().trim().max(300).optional(),
  })
  .strict();

export type UpsertAiProviderCredentialInput = z.infer<typeof upsertAiProviderCredentialSchema>;

/**
 * Contrato Schema-First para testar conexão de um provedor (`POST /api/admin/integrations/ai/providers/[provider]/test`).
 * Permite testar a chave já salva ou validar uma chave/modelo antes ou depois de gravar.
 */
export const testAiProviderConnectionSchema = z
  .object({
    apiKey: z.string().trim().min(8).max(300).optional(),
    baseUrl: z.string().trim().max(300).optional(),
    model: z.string().trim().min(2).max(120).optional(),
  })
  .strict();

export type TestAiProviderConnectionInput = z.infer<typeof testAiProviderConnectionSchema>;

/**
 * Contrato Schema-First para cadastrar material didático na base do Tutor (`POST /api/admin/ai-tutor/documents`).
 */
export const createRagDocumentSchema = z
  .object({
    title: z.string().trim().min(3).max(160),
    discipline: z.enum(["ITALIAN", "PORTUGUESE", "BOTH"]),
    locale: z.enum(["pt", "it"]).default("pt"),
    scopeType: z.enum(["GLOBAL_PAID", "PRODUCT_SPECIFIC"]),
    productId: z.string().uuid().nullable().optional(),
    rawContent: z.string().trim().min(30).max(40_000),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.scopeType === "PRODUCT_SPECIFIC" && !val.productId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["productId"],
        message: "productId obrigatório quando escopo for específico de curso/produto.",
      });
    }
  });

export type CreateRagDocumentContractInput = z.infer<typeof createRagDocumentSchema>;
