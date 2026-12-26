import type { ProductDiscipline } from "@/domain/catalog/types";
import type { SupportedLocale } from "@/domain/identity/types";

/**
 * Provedores de IA suportados pela porta hexagonal `AiTutorPort` (ADR-0009).
 */
export const AI_PROVIDER_IDS = [
  "GEMINI",
  "OPENAI",
  "OPENROUTER",
  "ANTHROPIC",
  "OPENAI_COMPATIBLE",
] as const;

export type AiProviderId = (typeof AI_PROVIDER_IDS)[number];

/**
 * Provedores que suportam geração de embeddings 768d para busca semântica no `pgvector`.
 */
export const AI_EMBEDDING_PROVIDER_IDS = [
  "GEMINI",
  "OPENAI",
  "OPENROUTER",
  "OPENAI_COMPATIBLE",
] as const;

export type AiEmbeddingProviderId = (typeof AI_EMBEDDING_PROVIDER_IDS)[number];

export interface AiModelOption {
  readonly id: string;
  readonly label: string;
  readonly recommended?: boolean;
}

export interface AiProviderCatalogEntry {
  readonly id: AiProviderId;
  readonly displayName: string;
  readonly defaultBaseUrl: string;
  readonly allowsCustomBaseUrl: boolean;
  readonly allowsCustomModelId: boolean;
  readonly supportsEmbeddings: boolean;
  readonly defaultChatModel: string;
  readonly chatModels: readonly AiModelOption[];
  readonly defaultEmbeddingModel: string | null;
  readonly embeddingModels: readonly AiModelOption[];
  readonly envVarName: string | null;
}

/**
 * Catálogo imutável de provedores e modelos estáveis suportados no menu Integrações.
 * Nenhuma versão alpha/beta/preview é listada como padrão.
 */
export const AI_PROVIDER_CATALOG: Readonly<Record<AiProviderId, AiProviderCatalogEntry>> =
  Object.freeze({
    GEMINI: Object.freeze({
      id: "GEMINI",
      displayName: "Google Gemini",
      defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
      allowsCustomBaseUrl: false,
      allowsCustomModelId: false,
      supportsEmbeddings: true,
      defaultChatModel: "gemini-2.5-flash",
      chatModels: Object.freeze([
        { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash (equilíbrio velocidade × qualidade)", recommended: true },
        { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite (menor custo)" },
        { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro (explicações avançadas)" },
      ]),
      defaultEmbeddingModel: "gemini-embedding-001",
      embeddingModels: Object.freeze([
        { id: "gemini-embedding-001", label: "Gemini Embedding 001 (768d)", recommended: true },
      ]),
      envVarName: "GEMINI_API_KEY",
    }),
    OPENAI: Object.freeze({
      id: "OPENAI",
      displayName: "OpenAI",
      defaultBaseUrl: "https://api.openai.com/v1",
      allowsCustomBaseUrl: false,
      allowsCustomModelId: false,
      supportsEmbeddings: true,
      defaultChatModel: "gpt-4.1-mini",
      chatModels: Object.freeze([
        { id: "gpt-4.1-mini", label: "GPT-4.1 mini (equilíbrio velocidade × custo)", recommended: true },
        { id: "gpt-4.1-nano", label: "GPT-4.1 nano (menor custo)" },
        { id: "gpt-4.1", label: "GPT-4.1 (explicações aprofundadas)" },
        { id: "gpt-4o-mini", label: "GPT-4o mini" },
      ]),
      defaultEmbeddingModel: "text-embedding-3-small",
      embeddingModels: Object.freeze([
        { id: "text-embedding-3-small", label: "text-embedding-3-small (768d)", recommended: true },
        { id: "text-embedding-3-large", label: "text-embedding-3-large (768d)" },
      ]),
      envVarName: "OPENAI_API_KEY",
    }),
    OPENROUTER: Object.freeze({
      id: "OPENROUTER",
      displayName: "OpenRouter",
      defaultBaseUrl: "https://openrouter.ai/api/v1",
      allowsCustomBaseUrl: false,
      allowsCustomModelId: true,
      supportsEmbeddings: true,
      defaultChatModel: "google/gemini-2.5-flash",
      chatModels: Object.freeze([
        { id: "google/gemini-2.5-flash", label: "Google: Gemini 2.5 Flash (via OpenRouter)", recommended: true },
        { id: "openai/gpt-4.1-mini", label: "OpenAI: GPT-4.1 mini (via OpenRouter)" },
        { id: "anthropic/claude-sonnet-4", label: "Anthropic: Claude Sonnet 4 (via OpenRouter)" },
        { id: "mistralai/mistral-medium-3", label: "Mistral: Medium 3 (via OpenRouter)" },
      ]),
      defaultEmbeddingModel: "openai/text-embedding-3-small",
      embeddingModels: Object.freeze([
        { id: "openai/text-embedding-3-small", label: "OpenAI text-embedding-3-small (768d)", recommended: true },
        { id: "google/gemini-embedding-001", label: "Google gemini-embedding-001 (768d)" },
      ]),
      envVarName: "OPENROUTER_API_KEY",
    }),
    ANTHROPIC: Object.freeze({
      id: "ANTHROPIC",
      displayName: "Anthropic (Claude)",
      defaultBaseUrl: "https://api.anthropic.com/v1",
      allowsCustomBaseUrl: false,
      allowsCustomModelId: false,
      supportsEmbeddings: false,
      defaultChatModel: "claude-sonnet-4-20250514",
      chatModels: Object.freeze([
        { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4 (redação e nuance)", recommended: true },
        { id: "claude-3-5-haiku-20241022", label: "Claude 3.5 Haiku (respostas rápidas)" },
      ]),
      defaultEmbeddingModel: null,
      embeddingModels: Object.freeze([]),
      envVarName: "ANTHROPIC_API_KEY",
    }),
    OPENAI_COMPATIBLE: Object.freeze({
      id: "OPENAI_COMPATIBLE",
      displayName: "Provedor Compatível (Groq, DeepSeek, Mistral, etc.)",
      defaultBaseUrl: "",
      allowsCustomBaseUrl: true,
      allowsCustomModelId: true,
      supportsEmbeddings: true,
      defaultChatModel: "llama-3.3-70b-versatile",
      chatModels: Object.freeze([
        { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B Versatile (ex. Groq)", recommended: true },
        { id: "deepseek-chat", label: "DeepSeek Chat" },
        { id: "mistral-small-latest", label: "Mistral Small" },
      ]),
      defaultEmbeddingModel: "text-embedding-3-small",
      embeddingModels: Object.freeze([
        { id: "text-embedding-3-small", label: "text-embedding-3-small (768d)", recommended: true },
      ]),
      envVarName: null,
    }),
  });

export function isEmbeddingCapableProvider(provider: AiProviderId): provider is AiEmbeddingProviderId {
  return AI_PROVIDER_CATALOG[provider].supportsEmbeddings;
}

export const DEFAULT_AI_DAILY_QUOTA_PER_STUDENT = 20;
export const DEFAULT_AI_GLOBAL_DAILY_QUOTA = 1_500;
export const LOCAL_DEV_EMBEDDING_SIGNATURE = "LOCAL_DEV:deterministic-v2:768";

export function buildEmbeddingSignature(
  provider: AiEmbeddingProviderId | "LOCAL_DEV",
  model: string,
): string {
  if (provider === "LOCAL_DEV") {
    return LOCAL_DEV_EMBEDDING_SIGNATURE;
  }
  return `${provider}:${model.trim()}:768`;
}

/**
 * Gera máscara segura para identificação visual de uma chave salva (política write-only).
 */
export function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length <= 8) {
    return "••••••••";
  }
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export type CredentialSource = "DATABASE" | "ENV" | "NONE";
export type IntegrationTestStatus = "OK" | "FAILED" | null;

export interface AiTutorRoutingSettings {
  readonly enabled: boolean;
  readonly chatProvider: AiProviderId;
  readonly chatModel: string;
  readonly embeddingProvider: AiEmbeddingProviderId;
  readonly embeddingModel: string;
  readonly dailyQuotaPerStudent: number;
  readonly globalDailyQuota: number;
}

export interface StoredIntegrationSecret {
  readonly provider: string;
  readonly apiKeyEncrypted: string | null;
  readonly keyHint: string | null;
  readonly configJson: Readonly<Record<string, unknown>>;
  readonly lastTestedAt: Date | null;
  readonly lastTestStatus: IntegrationTestStatus;
  readonly lastTestMessage: string | null;
  readonly updatedByUserId: string | null;
  readonly updatedAt: Date;
}

export interface IntegrationProviderPublicStatus {
  readonly provider: AiProviderId;
  readonly displayName: string;
  readonly configured: boolean;
  readonly source: CredentialSource;
  readonly keyHint: string | null;
  readonly baseUrl: string;
  readonly allowsCustomBaseUrl: boolean;
  readonly allowsCustomModelId: boolean;
  readonly supportsEmbeddings: boolean;
  readonly defaultChatModel: string;
  readonly chatModels: readonly AiModelOption[];
  readonly defaultEmbeddingModel: string | null;
  readonly embeddingModels: readonly AiModelOption[];
  readonly lastTestedAt: string | null;
  readonly lastTestStatus: IntegrationTestStatus;
  readonly lastTestMessage: string | null;
}

export interface AiIntegrationsOverview {
  readonly settings: AiTutorRoutingSettings;
  readonly activeEmbeddingSignature: string;
  readonly localDemoModeActive: boolean;
  readonly providers: readonly IntegrationProviderPublicStatus[];
  readonly knowledgeStats: {
    readonly totalDocuments: number;
    readonly readyDocuments: number;
    readonly pendingDocuments: number;
    readonly failedDocuments: number;
    readonly outdatedSignatureDocuments: number;
  };
}

export interface ResolvedProviderCredentials {
  readonly provider: AiProviderId;
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly model: string;
}

export interface ResolvedAiRuntimeConfig {
  readonly enabled: boolean;
  readonly localDemoFallback: boolean;
  readonly chat: ResolvedProviderCredentials | null;
  readonly embedding:
    | {
        readonly mode: "REMOTE";
        readonly provider: AiEmbeddingProviderId;
        readonly apiKey: string;
        readonly baseUrl: string;
        readonly model: string;
        readonly signature: string;
      }
    | {
        readonly mode: "LOCAL_DEV";
        readonly signature: string;
      }
    | null;
  readonly dailyQuotaPerStudent: number;
  readonly globalDailyQuota: number;
}

export type RagScopeType = "GLOBAL_PAID" | "PRODUCT_SPECIFIC";
export type RagSourceType = "LESSON_CONTENT" | "PDF_UPLOAD" | "MANUAL_NOTE";
export type RagIndexStatus = "PENDING" | "INDEXING" | "READY" | "FAILED";
export type AiMessageRole = "USER" | "ASSISTANT";

export interface RagDocumentRecord {
  readonly id: string;
  readonly title: string;
  readonly discipline: ProductDiscipline;
  readonly locale: SupportedLocale;
  readonly scopeType: RagScopeType;
  readonly productId: string | null;
  readonly productTitle?: string | null;
  readonly sourceType: RagSourceType;
  readonly sourceRefId: string | null;
  readonly rawContent: string;
  readonly r2ObjectKey: string | null;
  readonly indexStatus: RagIndexStatus;
  readonly embeddingSignature: string;
  readonly contentHash: string;
  readonly isEnabled: boolean;
  readonly lastIndexedAt: Date | null;
  readonly lastError: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface RagChunkMatch {
  readonly chunkId: string;
  readonly documentId: string;
  readonly documentTitle: string;
  readonly productId: string | null;
  readonly discipline: ProductDiscipline;
  readonly scopeType: RagScopeType;
  readonly sectionLabel: string;
  readonly content: string;
  readonly similarity: number;
}

export interface AiCitation {
  readonly documentId: string;
  readonly documentTitle: string;
  readonly sectionLabel: string;
  readonly productId: string | null;
}

export interface AiConversationSummary {
  readonly id: string;
  readonly productId: string | null;
  readonly discipline: ProductDiscipline;
  readonly locale: SupportedLocale;
  readonly title: string;
  readonly updatedAt: string;
}

export interface AiMessageRecord {
  readonly id: string;
  readonly conversationId: string;
  readonly role: AiMessageRole;
  readonly content: string;
  readonly citations: readonly AiCitation[];
  readonly grounded: boolean;
  readonly tokensIn: number;
  readonly tokensOut: number;
  readonly createdAt: string;
}

export interface EligibleAiProduct {
  readonly productId: string;
  readonly courseId: string | null;
  readonly title: string;
  readonly discipline: ProductDiscipline;
  readonly aiDailyQuotaOverride: number | null;
}

export interface StudentTutorOverview {
  readonly eligible: boolean;
  readonly tutorAvailable: boolean;
  readonly localDemoMode: boolean;
  readonly dailyLimit: number;
  readonly usedToday: number;
  readonly remainingToday: number;
  readonly eligibleProducts: readonly EligibleAiProduct[];
  readonly conversations: readonly AiConversationSummary[];
}

export interface ChatTurnResult {
  readonly conversationId: string;
  readonly conversationTitle: string;
  readonly userMessage: AiMessageRecord;
  readonly assistantMessage: AiMessageRecord;
  readonly citations: readonly AiCitation[];
  readonly grounded: boolean;
  readonly remainingQuotaToday: number;
  readonly dailyLimit: number;
  readonly localDemoMode: boolean;
}
