import type {
  AiCitation,
  AiConversationSummary,
  AiEmbeddingProviderId,
  AiMessageRecord,
  AiProviderId,
  EligibleAiProduct,
  IntegrationTestStatus,
  RagChunkMatch,
  RagDocumentRecord,
  RagIndexStatus,
  RagScopeType,
  RagSourceType,
  ResolvedAiRuntimeConfig,
  StoredIntegrationSecret,
} from "@/domain/ai-tutor/types";
import type { ProductDiscipline } from "@/domain/catalog/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type { AppError, Result } from "@/domain/shared/result";

export interface EmbedTextInput {
  readonly text: string;
  readonly taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";
  readonly runtime: ResolvedAiRuntimeConfig;
}

export interface GenerateGroundedAnswerInput {
  readonly locale: SupportedLocale;
  readonly systemPrompt: string;
  readonly userPromptWithContext: string;
  readonly sanitizedQuestion: string;
  readonly chunks: readonly RagChunkMatch[];
  readonly history: readonly { readonly role: "USER" | "ASSISTANT"; readonly content: string }[];
  readonly runtime: ResolvedAiRuntimeConfig;
}

export interface GeneratedAnswerOutput {
  readonly answer: string;
  readonly tokensIn: number;
  readonly tokensOut: number;
  readonly usedLocalDemo: boolean;
}

export interface TestProviderConnectionInput {
  readonly provider: AiProviderId;
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly model: string;
}

/**
 * Porta hexagonal multi-provedor para geração de embeddings 768d, respostas ancoradas
 * e teste de conectividade (Google Gemini, OpenAI, OpenRouter, Anthropic e Compatíveis).
 */
export interface AiTutorPort {
  embedText(
    input: EmbedTextInput,
  ): Promise<Result<{ readonly embedding: readonly number[]; readonly signature: string }, AppError>>;

  generateGroundedAnswer(
    input: GenerateGroundedAnswerInput,
  ): Promise<Result<GeneratedAnswerOutput, AppError>>;

  testProviderConnection(
    input: TestProviderConnectionInput,
  ): Promise<Result<{ readonly okMessage: string }, AppError>>;
}

export interface QuotaReservationResult {
  readonly allowed: boolean;
  readonly reason?: "STUDENT_LIMIT" | "GLOBAL_LIMIT";
  readonly usedToday: number;
  readonly dailyLimit: number;
}

export interface CreateRagDocumentInput {
  readonly id: string;
  readonly title: string;
  readonly discipline: ProductDiscipline;
  readonly locale: SupportedLocale;
  readonly scopeType: RagScopeType;
  readonly productId: string | null;
  readonly sourceType: RagSourceType;
  readonly sourceRefId: string | null;
  readonly rawContent: string;
  readonly r2ObjectKey: string | null;
  readonly contentHash: string;
  readonly embeddingSignature: string;
}

export interface SaveIndexedChunkInput {
  readonly id: string;
  readonly chunkIndex: number;
  readonly sectionLabel: string;
  readonly content: string;
  readonly tokenCount: number;
  readonly embedding: readonly number[];
}

/**
 * Porta de persistência do módulo `ai-tutor` + cofre criptografado `integration_secrets`.
 */
export interface AiTutorRepositoryPort {
  // Cofre de integrações
  listIntegrationSecrets(): Promise<readonly StoredIntegrationSecret[]>;
  getIntegrationSecret(provider: string): Promise<StoredIntegrationSecret | null>;
  upsertIntegrationSecret(input: {
    readonly provider: string;
    readonly apiKeyEncrypted?: string | null;
    readonly keyHint?: string | null;
    readonly configJson: Readonly<Record<string, unknown>>;
    readonly updatedByUserId: string;
  }): Promise<StoredIntegrationSecret>;
  clearIntegrationApiKey(provider: string, updatedByUserId: string): Promise<void>;
  recordIntegrationTestResult(input: {
    readonly provider: string;
    readonly status: Exclude<IntegrationTestStatus, null>;
    readonly message: string;
    readonly testedAt: Date;
    readonly updatedByUserId: string;
  }): Promise<void>;

  // Elegibilidade por Entitlements ativos & Cotas atômicas
  listEligibleAiProductsForUser(
    userId: string,
    locale: SupportedLocale,
    now: Date,
  ): Promise<readonly EligibleAiProduct[]>;
  getStudentDailyUsage(userId: string, usageDateUtc: string): Promise<number>;
  consumeDailyQuotaAtomically(input: {
    readonly userId: string;
    readonly usageDateUtc: string;
    readonly studentDailyLimit: number;
    readonly globalDailyLimit: number;
  }): Promise<QuotaReservationResult>;
  refundDailyQuota(userId: string, usageDateUtc: string): Promise<void>;
  addQuotaTokenUsage(input: {
    readonly userId: string;
    readonly usageDateUtc: string;
    readonly tokensIn: number;
    readonly tokensOut: number;
  }): Promise<void>;

  // Base de conhecimento & Busca vetorial ACL-first no SQL
  getKnowledgeStats(activeEmbeddingSignature: string): Promise<{
    readonly totalDocuments: number;
    readonly readyDocuments: number;
    readonly pendingDocuments: number;
    readonly failedDocuments: number;
    readonly outdatedSignatureDocuments: number;
  }>;
  listRagDocuments(locale: SupportedLocale): Promise<readonly RagDocumentRecord[]>;
  createRagDocument(input: CreateRagDocumentInput): Promise<RagDocumentRecord>;
  listPendingDocumentsForIndexing(
    activeEmbeddingSignature: string,
    limit: number,
  ): Promise<readonly RagDocumentRecord[]>;
  markDocumentsOutdatedForReindex(activeEmbeddingSignature: string): Promise<number>;
  updateDocumentIndexStatus(input: {
    readonly documentId: string;
    readonly status: RagIndexStatus;
    readonly lastError: string | null;
  }): Promise<void>;
  replaceDocumentChunksTransaction(input: {
    readonly documentId: string;
    readonly productId: string | null;
    readonly discipline: ProductDiscipline;
    readonly scopeType: RagScopeType;
    readonly embeddingSignature: string;
    readonly chunks: readonly SaveIndexedChunkInput[];
    readonly indexedAt: Date;
  }): Promise<void>;

  /**
   * Busca vetorial com filtro ACL de `entitlements` e `discipline` executado
   * estritamente na cláusula WHERE do PostgreSQL ANTES do ranking HNSW (`STRIDE §1.3`).
   */
  searchAuthorizedChunks(input: {
    readonly queryEmbedding: readonly number[];
    readonly embeddingSignature: string;
    readonly authorizedProductIds: readonly string[];
    readonly allowedDisciplines: readonly ProductDiscipline[];
    readonly filterProductId: string | null;
    readonly topK: number;
  }): Promise<readonly RagChunkMatch[]>;

  // Conversas e mensagens escopadas por aluno (anti-IDOR)
  listUserConversations(userId: string, limit: number): Promise<readonly AiConversationSummary[]>;
  getUserConversation(
    userId: string,
    conversationId: string,
  ): Promise<AiConversationSummary | null>;
  createConversation(input: {
    readonly id: string;
    readonly userId: string;
    readonly productId: string | null;
    readonly discipline: ProductDiscipline;
    readonly locale: SupportedLocale;
    readonly title: string;
  }): Promise<AiConversationSummary>;
  listConversationMessages(
    userId: string,
    conversationId: string,
    limit: number,
  ): Promise<readonly AiMessageRecord[] | null>;
  appendConversationMessage(input: {
    readonly id: string;
    readonly conversationId: string;
    readonly role: "USER" | "ASSISTANT";
    readonly content: string;
    readonly citations: readonly AiCitation[];
    readonly grounded: boolean;
    readonly tokensIn: number;
    readonly tokensOut: number;
  }): Promise<AiMessageRecord>;

  // Produtos para seleção no Admin
  listPublishedProductsForAdmin(
    locale: SupportedLocale,
  ): Promise<readonly { readonly id: string; readonly title: string; readonly discipline: ProductDiscipline }[]>;

  // Auditoria append-only
  appendAuditLog(input: {
    readonly id: string;
    readonly actorUserId: string;
    readonly action: string;
    readonly resourceType: string;
    readonly resourceId: string | null;
    readonly metadataSafe: Readonly<Record<string, unknown>>;
    readonly ipHash: string | null;
  }): Promise<void>;
}

export type EmbeddingProviderConfigChoice = {
  readonly provider: AiEmbeddingProviderId;
  readonly model: string;
};
