import type {
  CreateRagDocumentContractInput,
  TestAiProviderConnectionInput,
  UpdateAiRoutingSettingsInput,
  UpsertAiProviderCredentialInput,
} from "@/application/contracts/ai-tutor.contracts";
import type { RequestContext } from "@/application/identity/identity.service";
import { chunkEditorialDocument, computeDocumentContentHash } from "@/domain/ai-tutor/chunking";
import { computeLexicalOverlapRatio } from "@/domain/ai-tutor/embedding-math";
import {
  buildGroundedSystemPrompt,
  buildUserPromptWithContext,
  detectPromptInjection,
  getNoGroundedContextMessage,
  getPromptInjectionRefusalMessage,
  sanitizeModelOutput,
  sanitizeUserQuestion,
} from "@/domain/ai-tutor/prompt-guard";
import { validateExternalProviderBaseUrl } from "@/domain/ai-tutor/ssrf-guard";
import {
  AI_EMBEDDING_PROVIDER_IDS,
  AI_PROVIDER_CATALOG,
  AI_PROVIDER_IDS,
  buildEmbeddingSignature,
  DEFAULT_AI_DAILY_QUOTA_PER_STUDENT,
  DEFAULT_AI_GLOBAL_DAILY_QUOTA,
  LOCAL_DEV_EMBEDDING_SIGNATURE,
  maskApiKey,
  type AiCitation,
  type AiEmbeddingProviderId,
  type AiIntegrationsOverview,
  type AiMessageRecord,
  type AiProviderId,
  type AiTutorRoutingSettings,
  type ChatTurnResult,
  type CredentialSource,
  type IntegrationProviderPublicStatus,
  type RagDocumentRecord,
  type ResolvedAiRuntimeConfig,
  type StoredIntegrationSecret,
  type StudentTutorOverview,
} from "@/domain/ai-tutor/types";
import {
  getModerationBlockedMessage,
  moderateStudentText,
} from "@/domain/moderation/content-moderator";
import type { ProductDiscipline } from "@/domain/catalog/types";
import { assertPermission } from "@/domain/identity/rbac";
import type { AuthenticatedActor, SupportedLocale } from "@/domain/identity/types";
import type { AiTutorPort, AiTutorRepositoryPort } from "@/domain/ports/ai-tutor.ports";
import type { ClockPort } from "@/domain/ports/health-check.port";
import type { SecretCipherPort } from "@/domain/ports/security.ports";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";

const SETTINGS_PROVIDER_KEY = "AI_TUTOR_SETTINGS";
const MIN_SIMILARITY_REMOTE = 0.30;
const MIN_SIMILARITY_LOCAL = 0.18;
const MIN_LEXICAL_OVERLAP_LOCAL = 0.34;
const RELATIVE_SCORE_CUTOFF = 0.72;
const TOP_K_CHUNKS = 4;

export interface AiTutorServiceDeps {
  readonly repo: AiTutorRepositoryPort;
  readonly aiPort: AiTutorPort;
  readonly cipher: SecretCipherPort;
  readonly clock: ClockPort;
  readonly allowLocalDemoFallback: boolean;
  readonly envApiKeys: Readonly<Partial<Record<AiProviderId, string | undefined>>>;
  readonly geminiBaseUrl: string;
}

function getUtcDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function buildConversationTitle(question: string, maxLen = 72): string {
  const clean = question.trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(" ");
  const safeSlice = lastSpace > Math.floor(maxLen * 0.5) ? cut.slice(0, lastSpace) : cut;
  return `${safeSlice.trimEnd()}…`;
}

function parseRoutingSettings(
  stored: StoredIntegrationSecret | undefined,
): AiTutorRoutingSettings {
  const cfg = stored?.configJson ?? {};
  const enabled = typeof cfg.enabled === "boolean" ? cfg.enabled : true;

  const rawChatProvider =
    typeof cfg.chatProvider === "string" &&
    (AI_PROVIDER_IDS as readonly string[]).includes(cfg.chatProvider)
      ? (cfg.chatProvider as AiProviderId)
      : "GEMINI";

  const rawEmbeddingProvider =
    typeof cfg.embeddingProvider === "string" &&
    (AI_EMBEDDING_PROVIDER_IDS as readonly string[]).includes(cfg.embeddingProvider)
      ? (cfg.embeddingProvider as AiEmbeddingProviderId)
      : "GEMINI";

  const chatModel =
    typeof cfg.chatModel === "string" && cfg.chatModel.trim().length >= 2
      ? cfg.chatModel.trim()
      : AI_PROVIDER_CATALOG[rawChatProvider].defaultChatModel;

  const embeddingModel =
    typeof cfg.embeddingModel === "string" && cfg.embeddingModel.trim().length >= 2
      ? cfg.embeddingModel.trim()
      : (AI_PROVIDER_CATALOG[rawEmbeddingProvider].defaultEmbeddingModel ?? "gemini-embedding-001");

  const dailyQuotaPerStudent =
    typeof cfg.dailyQuotaPerStudent === "number" &&
    Number.isInteger(cfg.dailyQuotaPerStudent) &&
    cfg.dailyQuotaPerStudent >= 1 &&
    cfg.dailyQuotaPerStudent <= 200
      ? cfg.dailyQuotaPerStudent
      : DEFAULT_AI_DAILY_QUOTA_PER_STUDENT;

  const globalDailyQuota =
    typeof cfg.globalDailyQuota === "number" &&
    Number.isInteger(cfg.globalDailyQuota) &&
    cfg.globalDailyQuota >= 10 &&
    cfg.globalDailyQuota <= 50_000
      ? cfg.globalDailyQuota
      : DEFAULT_AI_GLOBAL_DAILY_QUOTA;

  return Object.freeze({
    enabled,
    chatProvider: rawChatProvider,
    chatModel,
    embeddingProvider: rawEmbeddingProvider,
    embeddingModel,
    dailyQuotaPerStudent,
    globalDailyQuota,
  });
}

function resolveBaseUrlForProvider(
  provider: AiProviderId,
  stored: StoredIntegrationSecret | undefined,
  geminiBaseUrl: string,
): string {
  if (provider === "GEMINI") {
    return geminiBaseUrl;
  }
  if (provider === "OPENAI_COMPATIBLE") {
    const raw = stored?.configJson?.baseUrl;
    return typeof raw === "string" ? raw.trim() : "";
  }
  return AI_PROVIDER_CATALOG[provider].defaultBaseUrl;
}

/**
 * Casos de uso do módulo `ai-tutor` + gerenciamento seguro de provedores de IA via menu Integrações.
 */
export class AiTutorService {
  private readonly deps: AiTutorServiceDeps;

  constructor(deps: AiTutorServiceDeps) {
    this.deps = deps;
  }

  private resolveProviderApiKey(
    provider: AiProviderId,
    stored: StoredIntegrationSecret | undefined,
  ): { readonly apiKey: string | null; readonly source: CredentialSource; readonly keyHint: string | null } {
    if (stored?.apiKeyEncrypted) {
      const decrypted = this.deps.cipher.decrypt(stored.apiKeyEncrypted);
      if (decrypted.ok && decrypted.data.trim().length > 0) {
        return {
          apiKey: decrypted.data.trim(),
          source: "DATABASE",
          keyHint: stored.keyHint ?? maskApiKey(decrypted.data),
        };
      }
    }

    const envKey = this.deps.envApiKeys[provider]?.trim();
    if (envKey) {
      return {
        apiKey: envKey,
        source: "ENV",
        keyHint: maskApiKey(envKey),
      };
    }

    return { apiKey: null, source: "NONE", keyHint: null };
  }

  /**
   * Resolve a configuração efetiva em tempo de execução (provedor de chat + provedor de busca 768d).
   */
  async resolveRuntimeConfig(): Promise<{
    readonly settings: AiTutorRoutingSettings;
    readonly runtime: ResolvedAiRuntimeConfig;
    readonly secretsMap: ReadonlyMap<string, StoredIntegrationSecret>;
  }> {
    const rows = await this.deps.repo.listIntegrationSecrets();
    const secretsMap = new Map(rows.map((r) => [r.provider, r]));
    const settings = parseRoutingSettings(secretsMap.get(SETTINGS_PROVIDER_KEY));

    const chatStored = secretsMap.get(settings.chatProvider);
    const chatCred = this.resolveProviderApiKey(settings.chatProvider, chatStored);
    const chatBaseUrl = resolveBaseUrlForProvider(
      settings.chatProvider,
      chatStored,
      this.deps.geminiBaseUrl,
    );

    const embStored = secretsMap.get(settings.embeddingProvider);
    const embCred = this.resolveProviderApiKey(settings.embeddingProvider, embStored);
    const embBaseUrl = resolveBaseUrlForProvider(
      settings.embeddingProvider,
      embStored,
      this.deps.geminiBaseUrl,
    );

    const chatReady = Boolean(chatCred.apiKey && chatBaseUrl);
    const embReady = Boolean(embCred.apiKey && embBaseUrl);

    const chat = chatReady
      ? Object.freeze({
          provider: settings.chatProvider,
          apiKey: chatCred.apiKey!,
          baseUrl: chatBaseUrl,
          model: settings.chatModel,
        })
      : null;

    const embedding = embReady
      ? Object.freeze({
          mode: "REMOTE" as const,
          provider: settings.embeddingProvider,
          apiKey: embCred.apiKey!,
          baseUrl: embBaseUrl,
          model: settings.embeddingModel,
          signature: buildEmbeddingSignature(settings.embeddingProvider, settings.embeddingModel),
        })
      : this.deps.allowLocalDemoFallback
        ? Object.freeze({
            mode: "LOCAL_DEV" as const,
            signature: LOCAL_DEV_EMBEDDING_SIGNATURE,
          })
        : null;

    const runtime: ResolvedAiRuntimeConfig = Object.freeze({
      enabled: settings.enabled,
      localDemoFallback: this.deps.allowLocalDemoFallback && (!chatReady || !embReady),
      chat,
      embedding,
      dailyQuotaPerStudent: settings.dailyQuotaPerStudent,
      globalDailyQuota: settings.globalDailyQuota,
    });

    return { settings, runtime, secretsMap };
  }

  // ============================================================================
  // Gestão Administrativa — Menu "Integrações" & Base de Estudos (`ADMIN` + 2FA)
  // ============================================================================

  async getAdminIntegrationsOverview(
    actor: AuthenticatedActor | null,
  ): Promise<Result<AiIntegrationsOverview, AppError>> {
    const auth = assertPermission(actor, "integrations:manage_secrets");
    if (!auth.ok) return auth;

    const { settings, runtime, secretsMap } = await this.resolveRuntimeConfig();
    const activeSignature =
      runtime.embedding?.signature ??
      buildEmbeddingSignature(settings.embeddingProvider, settings.embeddingModel);
    const knowledgeStats = await this.deps.repo.getKnowledgeStats(activeSignature);

    const providers: IntegrationProviderPublicStatus[] = AI_PROVIDER_IDS.map((providerId) => {
      const entry = AI_PROVIDER_CATALOG[providerId];
      const stored = secretsMap.get(providerId);
      const resolvedKey = this.resolveProviderApiKey(providerId, stored);
      const baseUrl = resolveBaseUrlForProvider(providerId, stored, this.deps.geminiBaseUrl);

      return Object.freeze({
        provider: providerId,
        displayName: entry.displayName,
        configured: Boolean(resolvedKey.apiKey && (providerId !== "OPENAI_COMPATIBLE" || baseUrl)),
        source: resolvedKey.source,
        keyHint: resolvedKey.keyHint,
        baseUrl,
        allowsCustomBaseUrl: entry.allowsCustomBaseUrl,
        allowsCustomModelId: entry.allowsCustomModelId,
        supportsEmbeddings: entry.supportsEmbeddings,
        defaultChatModel: entry.defaultChatModel,
        chatModels: entry.chatModels,
        defaultEmbeddingModel: entry.defaultEmbeddingModel,
        embeddingModels: entry.embeddingModels,
        lastTestedAt: stored?.lastTestedAt ? stored.lastTestedAt.toISOString() : null,
        lastTestStatus: stored?.lastTestStatus ?? null,
        lastTestMessage: stored?.lastTestMessage ?? null,
      });
    });

    return ok(
      Object.freeze({
        settings,
        activeEmbeddingSignature: activeSignature,
        localDemoModeActive: runtime.localDemoFallback,
        providers: Object.freeze(providers),
        knowledgeStats,
      }),
    );
  }

  async updateAiRoutingSettings(
    actor: AuthenticatedActor | null,
    input: UpdateAiRoutingSettingsInput,
    reqCtx?: RequestContext,
  ): Promise<Result<AiIntegrationsOverview, AppError>> {
    const auth = assertPermission(actor, "integrations:manage_secrets");
    if (!auth.ok) return auth;

    if (input.globalDailyQuota < input.dailyQuotaPerStudent) {
      return err(createAppError("VALIDATION_ERROR", 400, "integrations.errors.quotaMismatch"));
    }

    await this.deps.repo.upsertIntegrationSecret({
      provider: SETTINGS_PROVIDER_KEY,
      configJson: {
        enabled: input.enabled,
        chatProvider: input.chatProvider,
        chatModel: input.chatModel.trim(),
        embeddingProvider: input.embeddingProvider,
        embeddingModel: input.embeddingModel.trim(),
        dailyQuotaPerStudent: input.dailyQuotaPerStudent,
        globalDailyQuota: input.globalDailyQuota,
      },
      updatedByUserId: auth.data.user.id,
    });

    const { runtime } = await this.resolveRuntimeConfig();
    const activeSignature =
      runtime.embedding?.signature ??
      buildEmbeddingSignature(input.embeddingProvider, input.embeddingModel);
    const markedForReindex = await this.deps.repo.markDocumentsOutdatedForReindex(activeSignature);

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(),
      actorUserId: auth.data.user.id,
      action: "AI_ROUTING_SETTINGS_UPDATED",
      resourceType: "integration_secret",
      resourceId: SETTINGS_PROVIDER_KEY,
      metadataSafe: {
        enabled: input.enabled,
        chatProvider: input.chatProvider,
        chatModel: input.chatModel,
        embeddingProvider: input.embeddingProvider,
        embeddingModel: input.embeddingModel,
        dailyQuotaPerStudent: input.dailyQuotaPerStudent,
        globalDailyQuota: input.globalDailyQuota,
        markedForReindex,
      },
      ipHash: reqCtx ? this.deps.cipher.hmacHex(reqCtx.clientIp) : null,
    });

    return this.getAdminIntegrationsOverview(auth.data);
  }

  async upsertProviderCredential(
    actor: AuthenticatedActor | null,
    provider: AiProviderId,
    input: UpsertAiProviderCredentialInput,
    reqCtx?: RequestContext,
  ): Promise<Result<AiIntegrationsOverview, AppError>> {
    const auth = assertPermission(actor, "integrations:manage_secrets");
    if (!auth.ok) return auth;

    const existing = await this.deps.repo.getIntegrationSecret(provider);
    let sanitizedBaseUrl: string | undefined;

    if (provider === "OPENAI_COMPATIBLE") {
      const candidateUrl =
        input.baseUrl !== undefined
          ? input.baseUrl.trim()
          : typeof existing?.configJson?.baseUrl === "string"
            ? existing.configJson.baseUrl
            : "";

      if (!candidateUrl) {
        return err(createAppError("VALIDATION_ERROR", 400, "integrations.errors.baseUrlRequired"));
      }
      const checked = validateExternalProviderBaseUrl(candidateUrl);
      if (!checked.ok) return checked;
      sanitizedBaseUrl = checked.data;
    }

    const trimmedKey = input.apiKey?.trim();
    if (!trimmedKey && !existing?.apiKeyEncrypted) {
      return err(createAppError("VALIDATION_ERROR", 400, "integrations.errors.apiKeyRequired"));
    }

    const encrypted = trimmedKey ? this.deps.cipher.encrypt(trimmedKey) : undefined;
    const keyHint = trimmedKey ? maskApiKey(trimmedKey) : undefined;

    await this.deps.repo.upsertIntegrationSecret({
      provider,
      ...(encrypted !== undefined ? { apiKeyEncrypted: encrypted, keyHint } : {}),
      configJson:
        provider === "OPENAI_COMPATIBLE" && sanitizedBaseUrl
          ? { ...existing?.configJson, baseUrl: sanitizedBaseUrl }
          : (existing?.configJson ?? {}),
      updatedByUserId: auth.data.user.id,
    });

    // Se este provedor é o provedor de busca ativo e acabou de receber chave real,
    // marca documentos locais para reindexação no espaço vetorial real.
    const { runtime } = await this.resolveRuntimeConfig();
    if (runtime.embedding?.mode === "REMOTE" && runtime.embedding.provider === provider) {
      await this.deps.repo.markDocumentsOutdatedForReindex(runtime.embedding.signature);
    }

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(),
      actorUserId: auth.data.user.id,
      action: "INTEGRATION_CREDENTIAL_SAVED",
      resourceType: "integration_secret",
      resourceId: provider,
      metadataSafe: {
        provider,
        keyRotated: Boolean(trimmedKey),
        keyHint: keyHint ?? existing?.keyHint ?? null,
        hasCustomBaseUrl: Boolean(sanitizedBaseUrl),
      },
      ipHash: reqCtx ? this.deps.cipher.hmacHex(reqCtx.clientIp) : null,
    });

    return this.getAdminIntegrationsOverview(auth.data);
  }

  async removeProviderCredential(
    actor: AuthenticatedActor | null,
    provider: AiProviderId,
    reqCtx?: RequestContext,
  ): Promise<Result<AiIntegrationsOverview, AppError>> {
    const auth = assertPermission(actor, "integrations:manage_secrets");
    if (!auth.ok) return auth;

    await this.deps.repo.clearIntegrationApiKey(provider, auth.data.user.id);

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(),
      actorUserId: auth.data.user.id,
      action: "INTEGRATION_CREDENTIAL_REMOVED",
      resourceType: "integration_secret",
      resourceId: provider,
      metadataSafe: { provider },
      ipHash: reqCtx ? this.deps.cipher.hmacHex(reqCtx.clientIp) : null,
    });

    return this.getAdminIntegrationsOverview(auth.data);
  }

  async testProviderCredential(
    actor: AuthenticatedActor | null,
    provider: AiProviderId,
    input: TestAiProviderConnectionInput,
    reqCtx?: RequestContext,
  ): Promise<Result<{ readonly okMessage: string; readonly overview: AiIntegrationsOverview }, AppError>> {
    const auth = assertPermission(actor, "integrations:manage_secrets");
    if (!auth.ok) return auth;

    const { settings, secretsMap } = await this.resolveRuntimeConfig();
    const stored = secretsMap.get(provider);
    const resolvedKey = this.resolveProviderApiKey(provider, stored);

    const apiKeyToTest = input.apiKey?.trim() || resolvedKey.apiKey;
    if (!apiKeyToTest) {
      return err(createAppError("VALIDATION_ERROR", 400, "integrations.errors.apiKeyRequired"));
    }

    let baseUrlToTest =
      provider === "OPENAI_COMPATIBLE"
        ? (input.baseUrl?.trim() || resolveBaseUrlForProvider(provider, stored, this.deps.geminiBaseUrl))
        : resolveBaseUrlForProvider(provider, stored, this.deps.geminiBaseUrl);

    if (provider === "OPENAI_COMPATIBLE") {
      const checked = validateExternalProviderBaseUrl(baseUrlToTest);
      if (!checked.ok) return checked;
      baseUrlToTest = checked.data;
    }

    const modelToTest =
      input.model?.trim() ||
      (settings.chatProvider === provider
        ? settings.chatModel
        : AI_PROVIDER_CATALOG[provider].defaultChatModel);

    const testResult = await this.deps.aiPort.testProviderConnection({
      provider,
      apiKey: apiKeyToTest,
      baseUrl: baseUrlToTest,
      model: modelToTest,
    });

    const testedAt = this.deps.clock.now();
    await this.deps.repo.recordIntegrationTestResult({
      provider,
      status: testResult.ok ? "OK" : "FAILED",
      message: testResult.ok
        ? testResult.data.okMessage
        : `Falha ao validar conexão (${testResult.error.code}).`,
      testedAt,
      updatedByUserId: auth.data.user.id,
    });

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(),
      actorUserId: auth.data.user.id,
      action: "INTEGRATION_CONNECTION_TESTED",
      resourceType: "integration_secret",
      resourceId: provider,
      metadataSafe: {
        provider,
        model: modelToTest,
        outcome: testResult.ok ? "OK" : "FAILED",
      },
      ipHash: reqCtx ? this.deps.cipher.hmacHex(reqCtx.clientIp) : null,
    });

    if (!testResult.ok) {
      return testResult;
    }

    const overviewRes = await this.getAdminIntegrationsOverview(auth.data);
    if (!overviewRes.ok) return overviewRes;

    return ok({
      okMessage: testResult.data.okMessage,
      overview: overviewRes.data,
    });
  }

  async listAdminKnowledgeDocuments(
    actor: AuthenticatedActor | null,
    locale: SupportedLocale,
  ): Promise<
    Result<
      {
        readonly documents: readonly RagDocumentRecord[];
        readonly products: readonly { readonly id: string; readonly title: string; readonly discipline: ProductDiscipline }[];
      },
      AppError
    >
  > {
    const auth = assertPermission(actor, "ai_tutor:manage_knowledge");
    if (!auth.ok) return auth;

    const [documents, products] = await Promise.all([
      this.deps.repo.listRagDocuments(locale),
      this.deps.repo.listPublishedProductsForAdmin(locale),
    ]);

    return ok(Object.freeze({ documents, products }));
  }

  async createAdminKnowledgeDocument(
    actor: AuthenticatedActor | null,
    input: CreateRagDocumentContractInput,
    reqCtx?: RequestContext,
  ): Promise<Result<{ readonly document: RagDocumentRecord; readonly indexedNow: boolean }, AppError>> {
    const auth = assertPermission(actor, "ai_tutor:manage_knowledge");
    if (!auth.ok) return auth;

    const { runtime } = await this.resolveRuntimeConfig();
    const activeSignature = runtime.embedding?.signature ?? LOCAL_DEV_EMBEDDING_SIGNATURE;

    const created = await this.deps.repo.createRagDocument({
      id: generateUuidV7(),
      title: input.title,
      discipline: input.discipline,
      locale: input.locale,
      scopeType: input.scopeType,
      productId: input.scopeType === "PRODUCT_SPECIFIC" ? (input.productId ?? null) : null,
      sourceType: "MANUAL_NOTE",
      sourceRefId: null,
      rawContent: input.rawContent,
      r2ObjectKey: null,
      contentHash: computeDocumentContentHash(input.rawContent),
      embeddingSignature: activeSignature,
    });

    let indexedNow = false;
    if (runtime.embedding) {
      const summary = await this.indexPendingDocuments(3);
      indexedNow = summary.indexed > 0;
    }

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(),
      actorUserId: auth.data.user.id,
      action: "AI_KNOWLEDGE_DOCUMENT_CREATED",
      resourceType: "rag_document",
      resourceId: created.id,
      metadataSafe: {
        title: created.title,
        discipline: created.discipline,
        scopeType: created.scopeType,
        productId: created.productId,
        indexedNow,
      },
      ipHash: reqCtx ? this.deps.cipher.hmacHex(reqCtx.clientIp) : null,
    });

    return ok({ document: created, indexedNow });
  }

  async reindexKnowledgeBaseForAdmin(
    actor: AuthenticatedActor | null,
    reqCtx?: RequestContext,
  ): Promise<
    Result<{ readonly processed: number; readonly indexed: number; readonly failed: number }, AppError>
  > {
    const auth = assertPermission(actor, "ai_tutor:manage_knowledge");
    if (!auth.ok) return auth;

    const { runtime } = await this.resolveRuntimeConfig();
    if (!runtime.embedding) {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 503, "aiTutor.errors.notConfigured"));
    }

    await this.deps.repo.markDocumentsOutdatedForReindex(runtime.embedding.signature);
    const summary = await this.indexPendingDocuments(25);

    await this.deps.repo.appendAuditLog({
      id: generateUuidV7(),
      actorUserId: auth.data.user.id,
      action: "AI_KNOWLEDGE_REINDEX_TRIGGERED",
      resourceType: "rag_document",
      resourceId: null,
      metadataSafe: {
        signature: runtime.embedding.signature,
        ...summary,
      },
      ipHash: reqCtx ? this.deps.cipher.hmacHex(reqCtx.clientIp) : null,
    });

    return ok(summary);
  }

  // ============================================================================
  // Worker Assíncrono de Ingestão / Chunking / Embeddings (`pgvector`)
  // ============================================================================

  async indexPendingDocuments(
    batchLimit = 5,
  ): Promise<{ readonly processed: number; readonly indexed: number; readonly failed: number }> {
    const { runtime } = await this.resolveRuntimeConfig();
    if (!runtime.embedding) {
      return { processed: 0, indexed: 0, failed: 0 };
    }

    const activeSignature = runtime.embedding.signature;
    const pendingDocs = await this.deps.repo.listPendingDocumentsForIndexing(
      activeSignature,
      batchLimit,
    );

    let indexed = 0;
    let failed = 0;

    for (const doc of pendingDocs) {
      await this.deps.repo.updateDocumentIndexStatus({
        documentId: doc.id,
        status: "INDEXING",
        lastError: null,
      });

      const drafts = chunkEditorialDocument(doc.rawContent, doc.title);
      if (drafts.length === 0) {
        await this.deps.repo.updateDocumentIndexStatus({
          documentId: doc.id,
          status: "FAILED",
          lastError: "Documento sem conteúdo textual indexável.",
        });
        failed += 1;
        continue;
      }

      const embeddedChunks = [];
      let failedReason: string | null = null;

      for (const draft of drafts) {
        const textToEmbed = `${draft.sectionLabel}\n${draft.content}`;
        const embRes = await this.deps.aiPort.embedText({
          text: textToEmbed,
          taskType: "RETRIEVAL_DOCUMENT",
          runtime,
        });

        if (!embRes.ok) {
          failedReason = `Falha ao vetorizar bloco ${draft.chunkIndex + 1} (${embRes.error.code}).`;
          break;
        }

        embeddedChunks.push({
          id: generateUuidV7(),
          chunkIndex: draft.chunkIndex,
          sectionLabel: draft.sectionLabel,
          content: draft.content,
          tokenCount: draft.tokenCount,
          embedding: embRes.data.embedding,
        });
      }

      if (failedReason) {
        await this.deps.repo.updateDocumentIndexStatus({
          documentId: doc.id,
          status: "FAILED",
          lastError: failedReason,
        });
        failed += 1;
        continue;
      }

      await this.deps.repo.replaceDocumentChunksTransaction({
        documentId: doc.id,
        productId: doc.productId,
        discipline: doc.discipline,
        scopeType: doc.scopeType,
        embeddingSignature: activeSignature,
        chunks: embeddedChunks,
        indexedAt: this.deps.clock.now(),
      });
      indexed += 1;
    }

    return { processed: pendingDocs.length, indexed, failed };
  }

  // ============================================================================
  // Área do Aluno — Visão Geral, Histórico e Chat RAG Seguro (`STRIDE §1.3`)
  // ============================================================================

  async getStudentTutorOverview(
    actor: AuthenticatedActor | null,
    locale: SupportedLocale,
  ): Promise<Result<StudentTutorOverview, AppError>> {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const usageDateUtc = getUtcDateString(now);

    const [{ runtime }, eligibleProducts, usedToday, conversations] = await Promise.all([
      this.resolveRuntimeConfig(),
      this.deps.repo.listEligibleAiProductsForUser(auth.data.user.id, locale, now),
      this.deps.repo.getStudentDailyUsage(auth.data.user.id, usageDateUtc),
      this.deps.repo.listUserConversations(auth.data.user.id, 15),
    ]);

    const studentLimit = this.computeStudentDailyLimit(
      runtime.dailyQuotaPerStudent,
      eligibleProducts,
    );

    const tutorAvailable =
      runtime.enabled &&
      Boolean(runtime.embedding) &&
      (Boolean(runtime.chat) || runtime.localDemoFallback);

    return ok(
      Object.freeze({
        eligible: eligibleProducts.length > 0,
        tutorAvailable,
        localDemoMode: runtime.localDemoFallback,
        dailyLimit: studentLimit,
        usedToday,
        remainingToday: Math.max(0, studentLimit - usedToday),
        eligibleProducts,
        conversations,
      }),
    );
  }

  async getStudentConversationMessages(
    actor: AuthenticatedActor | null,
    conversationId: string,
  ): Promise<Result<readonly AiMessageRecord[], AppError>> {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const messages = await this.deps.repo.listConversationMessages(
      auth.data.user.id,
      conversationId,
      60,
    );
    if (!messages) {
      return err(createAppError("NOT_FOUND", 404, "aiTutor.errors.conversationNotFound"));
    }

    return ok(messages);
  }

  async sendStudentMessage(
    actor: AuthenticatedActor | null,
    input: {
      readonly conversationId?: string;
      readonly productId?: string;
      readonly message: string;
      readonly locale: SupportedLocale;
    },
  ): Promise<Result<ChatTurnResult, AppError>> {
    const auth = assertPermission(actor, "student:access_workspace");
    if (!auth.ok) return auth;

    const now = this.deps.clock.now();
    const usageDateUtc = getUtcDateString(now);

    // 1. Verificação estrita de Entitlements ativos com `includes_ai_tutor = true`
    const eligibleProducts = await this.deps.repo.listEligibleAiProductsForUser(
      auth.data.user.id,
      input.locale,
      now,
    );
    if (eligibleProducts.length === 0) {
      return err(createAppError("FORBIDDEN", 403, "aiTutor.errors.noEligibleEntitlement"));
    }

    if (
      input.productId &&
      !eligibleProducts.some((item) => item.productId === input.productId)
    ) {
      return err(createAppError("FORBIDDEN", 403, "aiTutor.errors.productNotEntitled"));
    }

    // 2. Verifica se o Tutor está habilitado e configurado
    const { runtime } = await this.resolveRuntimeConfig();
    if (!runtime.enabled) {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 503, "aiTutor.errors.paused"));
    }
    if (!runtime.embedding || (!runtime.chat && !runtime.localDemoFallback)) {
      return err(createAppError("EXTERNAL_PROVIDER_ERROR", 503, "aiTutor.errors.notConfigured"));
    }

    // 3. Sanitização + Detecção prévia de Prompt Injection (sem consumir provedor externo!)
    const sanitizedQuestion = sanitizeUserQuestion(input.message);
    if (sanitizedQuestion.length < 2) {
      return err(createAppError("VALIDATION_ERROR", 400, "aiTutor.errors.messageTooShort"));
    }

    const authorizedProductIds = eligibleProducts.map((p) => p.productId);
    const selectedProduct = input.productId
      ? eligibleProducts.find((p) => p.productId === input.productId) ?? null
      : null;

    const allowedDisciplines: ProductDiscipline[] = selectedProduct
      ? [selectedProduct.discipline]
      : [...new Set(eligibleProducts.map((p) => p.discipline))];

    const activeDiscipline: ProductDiscipline = selectedProduct?.discipline ?? allowedDisciplines[0] ?? "ITALIAN";

    // Valida/resolve conversa (sempre escopada por userId — anti-IDOR)
    let conversation = input.conversationId
      ? await this.deps.repo.getUserConversation(auth.data.user.id, input.conversationId)
      : null;

    if (input.conversationId && !conversation) {
      return err(createAppError("NOT_FOUND", 404, "aiTutor.errors.conversationNotFound"));
    }

    const studentLimit = this.computeStudentDailyLimit(
      runtime.dailyQuotaPerStudent,
      eligibleProducts,
    );

    // 3b. Pré-filtro determinístico anti-conteúdo ilícito/ódio/autoagressão (Issue #26 / DT-03)
    // Bloqueia antes de chamar qualquer provedor externo, protegendo alunos e chaves da plataforma.
    const moderation = moderateStudentText(sanitizedQuestion);
    if (moderation.action === "BLOCK_SEVERE") {
      if (!conversation) {
        conversation = await this.deps.repo.createConversation({
          id: generateUuidV7(),
          userId: auth.data.user.id,
          productId: selectedProduct?.productId ?? null,
          discipline: activeDiscipline,
          locale: input.locale,
          title:
            input.locale === "it"
              ? "Messaggio bloccato per sicurezza"
              : "Mensagem bloqueada por segurança",
        });
      }

      const userMessage = await this.deps.repo.appendConversationMessage({
        id: generateUuidV7(),
        conversationId: conversation.id,
        role: "USER",
        content:
          input.locale === "it"
            ? "[Messaggio rimosso dalla moderazione di sicurezza]"
            : "[Mensagem removida pela moderação de segurança]",
        citations: [],
        grounded: false,
        tokensIn: 0,
        tokensOut: 0,
      });

      const assistantMessage = await this.deps.repo.appendConversationMessage({
        id: generateUuidV7(),
        conversationId: conversation.id,
        role: "ASSISTANT",
        content: getModerationBlockedMessage(input.locale),
        citations: [],
        grounded: false,
        tokensIn: 0,
        tokensOut: 0,
      });

      const usedToday = await this.deps.repo.getStudentDailyUsage(auth.data.user.id, usageDateUtc);
      return ok(
        Object.freeze({
          conversationId: conversation.id,
          conversationTitle: conversation.title,
          userMessage,
          assistantMessage,
          citations: Object.freeze([]),
          grounded: false,
          remainingQuotaToday: Math.max(0, studentLimit - usedToday),
          dailyLimit: studentLimit,
          localDemoMode: runtime.localDemoFallback,
        }),
      );
    }

    const injectionCheck = detectPromptInjection(sanitizedQuestion);
    if (injectionCheck.blocked) {
      // Ainda respeita cota para impedir spam de ataques adversariais
      const quotaRes = await this.deps.repo.consumeDailyQuotaAtomically({
        userId: auth.data.user.id,
        usageDateUtc,
        studentDailyLimit: studentLimit,
        globalDailyLimit: runtime.globalDailyQuota,
      });
      if (!quotaRes.allowed) {
        return err(createAppError("AI_QUOTA_EXCEEDED", 429, "aiTutor.errors.quotaExceeded"));
      }

      if (!conversation) {
        conversation = await this.deps.repo.createConversation({
          id: generateUuidV7(),
          userId: auth.data.user.id,
          productId: selectedProduct?.productId ?? null,
          discipline: activeDiscipline,
          locale: input.locale,
          title: buildConversationTitle(sanitizedQuestion),
        });
      }

      const userMessage = await this.deps.repo.appendConversationMessage({
        id: generateUuidV7(),
        conversationId: conversation.id,
        role: "USER",
        content: sanitizedQuestion,
        citations: [],
        grounded: true,
        tokensIn: 0,
        tokensOut: 0,
      });

      const refusal = getPromptInjectionRefusalMessage(input.locale);
      const assistantMessage = await this.deps.repo.appendConversationMessage({
        id: generateUuidV7(),
        conversationId: conversation.id,
        role: "ASSISTANT",
        content: refusal,
        citations: [],
        grounded: false,
        tokensIn: 0,
        tokensOut: 0,
      });

      return ok(
        Object.freeze({
          conversationId: conversation.id,
          conversationTitle: conversation.title,
          userMessage,
          assistantMessage,
          citations: Object.freeze([]),
          grounded: false,
          remainingQuotaToday: Math.max(0, quotaRes.dailyLimit - quotaRes.usedToday),
          dailyLimit: quotaRes.dailyLimit,
          localDemoMode: runtime.localDemoFallback,
        }),
      );
    }

    // 4. Reserva atômica de cota diária (individual + global) ANTES de chamar API externa
    const quotaReservation = await this.deps.repo.consumeDailyQuotaAtomically({
      userId: auth.data.user.id,
      usageDateUtc,
      studentDailyLimit: studentLimit,
      globalDailyLimit: runtime.globalDailyQuota,
    });
    if (!quotaReservation.allowed) {
      return err(
        createAppError(
          "AI_QUOTA_EXCEEDED",
          429,
          quotaReservation.reason === "GLOBAL_LIMIT"
            ? "aiTutor.errors.globalQuotaExceeded"
            : "aiTutor.errors.quotaExceeded",
        ),
      );
    }

    // Garante que materiais pendentes estejam indexados mesmo quando o dev roda só o Next.js sem worker
    const stats = await this.deps.repo.getKnowledgeStats(runtime.embedding.signature);
    if (stats.readyDocuments === 0 && stats.pendingDocuments > 0) {
      await this.indexPendingDocuments(8);
    }

    // 5. Embedding da pergunta + busca vetorial ACL-first no SQL
    const queryEmbeddingRes = await this.deps.aiPort.embedText({
      text: sanitizedQuestion,
      taskType: "RETRIEVAL_QUERY",
      runtime,
    });
    if (!queryEmbeddingRes.ok) {
      await this.deps.repo.refundDailyQuota(auth.data.user.id, usageDateUtc);
      return queryEmbeddingRes;
    }

    const matchedChunks = await this.deps.repo.searchAuthorizedChunks({
      queryEmbedding: queryEmbeddingRes.data.embedding,
      embeddingSignature: queryEmbeddingRes.data.signature,
      authorizedProductIds,
      allowedDisciplines,
      filterProductId: selectedProduct?.productId ?? null,
      topK: TOP_K_CHUNKS,
    });

    const isLocalMode = runtime.embedding.mode === "LOCAL_DEV";
    const minThreshold = isLocalMode ? MIN_SIMILARITY_LOCAL : MIN_SIMILARITY_REMOTE;
    const candidateChunks = matchedChunks.filter((chunk) => {
      if (chunk.similarity < minThreshold) return false;
      if (!isLocalMode) return true;
      const overlap = computeLexicalOverlapRatio(
        sanitizedQuestion,
        `${chunk.sectionLabel} ${chunk.content}`,
      );
      return overlap >= MIN_LEXICAL_OVERLAP_LOCAL;
    });

    const topSimilarity = candidateChunks[0]?.similarity ?? 0;
    const relevantChunks = candidateChunks.filter(
      (chunk) => chunk.similarity >= topSimilarity * RELATIVE_SCORE_CUTOFF,
    );

    // 6. Se não houver trecho relevante autorizado → resposta transparente sem alucinação
    if (relevantChunks.length === 0) {
      if (!conversation) {
        conversation = await this.deps.repo.createConversation({
          id: generateUuidV7(),
          userId: auth.data.user.id,
          productId: selectedProduct?.productId ?? null,
          discipline: activeDiscipline,
          locale: input.locale,
          title: buildConversationTitle(sanitizedQuestion),
        });
      }

      const userMessage = await this.deps.repo.appendConversationMessage({
        id: generateUuidV7(),
        conversationId: conversation.id,
        role: "USER",
        content: sanitizedQuestion,
        citations: [],
        grounded: true,
        tokensIn: 0,
        tokensOut: 0,
      });

      const assistantMessage = await this.deps.repo.appendConversationMessage({
        id: generateUuidV7(),
        conversationId: conversation.id,
        role: "ASSISTANT",
        content: getNoGroundedContextMessage(input.locale),
        citations: [],
        grounded: false,
        tokensIn: 0,
        tokensOut: 0,
      });

      return ok(
        Object.freeze({
          conversationId: conversation.id,
          conversationTitle: conversation.title,
          userMessage,
          assistantMessage,
          citations: Object.freeze([]),
          grounded: false,
          remainingQuotaToday: Math.max(
            0,
            quotaReservation.dailyLimit - quotaReservation.usedToday,
          ),
          dailyLimit: quotaReservation.dailyLimit,
          localDemoMode: runtime.localDemoFallback,
        }),
      );
    }

    // 7. Histórico curto + chamada ao provedor com system prompt isolado e citações obrigatórias
    const previousMessages = conversation
      ? ((await this.deps.repo.listConversationMessages(auth.data.user.id, conversation.id, 6)) ??
        [])
      : [];
    const history = previousMessages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const answerRes = await this.deps.aiPort.generateGroundedAnswer({
      locale: input.locale,
      systemPrompt: buildGroundedSystemPrompt(input.locale),
      userPromptWithContext: buildUserPromptWithContext(sanitizedQuestion, relevantChunks),
      sanitizedQuestion,
      chunks: relevantChunks,
      history,
      runtime,
    });

    if (!answerRes.ok) {
      await this.deps.repo.refundDailyQuota(auth.data.user.id, usageDateUtc);
      return answerRes;
    }

    // Cria a conversa apenas após o provedor responder com sucesso (evita conversas vazias em erro 502)
    if (!conversation) {
      conversation = await this.deps.repo.createConversation({
        id: generateUuidV7(),
        userId: auth.data.user.id,
        productId: selectedProduct?.productId ?? null,
        discipline: activeDiscipline,
        locale: input.locale,
        title: buildConversationTitle(sanitizedQuestion),
      });
    }

    const { safeText } = sanitizeModelOutput(answerRes.data.answer, input.locale);

    // Deduplica citações por documento + seção
    const seenCitations = new Set<string>();
    const citations: AiCitation[] = [];
    for (const chunk of relevantChunks) {
      const key = `${chunk.documentId}::${chunk.sectionLabel}`;
      if (seenCitations.has(key)) continue;
      seenCitations.add(key);
      citations.push(
        Object.freeze({
          documentId: chunk.documentId,
          documentTitle: chunk.documentTitle,
          sectionLabel: chunk.sectionLabel,
          productId: chunk.productId,
        }),
      );
    }

    const userMessage = await this.deps.repo.appendConversationMessage({
      id: generateUuidV7(),
      conversationId: conversation.id,
      role: "USER",
      content: sanitizedQuestion,
      citations: [],
      grounded: true,
      tokensIn: answerRes.data.tokensIn,
      tokensOut: 0,
    });

    const assistantMessage = await this.deps.repo.appendConversationMessage({
      id: generateUuidV7(),
      conversationId: conversation.id,
      role: "ASSISTANT",
      content: safeText,
      citations,
      grounded: true,
      tokensIn: answerRes.data.tokensIn,
      tokensOut: answerRes.data.tokensOut,
    });

    if (answerRes.data.tokensIn > 0 || answerRes.data.tokensOut > 0) {
      await this.deps.repo.addQuotaTokenUsage({
        userId: auth.data.user.id,
        usageDateUtc,
        tokensIn: answerRes.data.tokensIn,
        tokensOut: answerRes.data.tokensOut,
      });
    }

    return ok(
      Object.freeze({
        conversationId: conversation.id,
        conversationTitle: conversation.title,
        userMessage,
        assistantMessage,
        citations: Object.freeze(citations),
        grounded: true,
        remainingQuotaToday: Math.max(
          0,
          quotaReservation.dailyLimit - quotaReservation.usedToday,
        ),
        dailyLimit: quotaReservation.dailyLimit,
        localDemoMode: answerRes.data.usedLocalDemo,
      }),
    );
  }

  private computeStudentDailyLimit(
    defaultLimit: number,
    eligibleProducts: readonly { readonly aiDailyQuotaOverride: number | null }[],
  ): number {
    let best = defaultLimit;
    for (const prod of eligibleProducts) {
      if (typeof prod.aiDailyQuotaOverride === "number" && prod.aiDailyQuotaOverride > best) {
        best = prod.aiDailyQuotaOverride;
      }
    }
    return best;
  }
}
