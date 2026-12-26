import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { formatPgVectorLiteral } from "@/domain/ai-tutor/embedding-math";
import type {
  AiCitation,
  AiConversationSummary,
  AiMessageRecord,
  EligibleAiProduct,
  IntegrationTestStatus,
  RagChunkMatch,
  RagDocumentRecord,
  RagIndexStatus,
  RagScopeType,
  StoredIntegrationSecret,
} from "@/domain/ai-tutor/types";
import type { ProductDiscipline } from "@/domain/catalog/types";
import type { SupportedLocale } from "@/domain/identity/types";
import type {
  AiTutorRepositoryPort,
  CreateRagDocumentInput,
  QuotaReservationResult,
  SaveIndexedChunkInput,
} from "@/domain/ports/ai-tutor.ports";
import { getDb } from "@/infrastructure/db/client";
import {
  aiConversations,
  aiMessages,
  aiUsageQuotas,
  auditLogs,
  courses,
  entitlements,
  integrationSecrets,
  products,
  productTranslations,
  ragDocuments,
} from "@/infrastructure/db/schema";

function mapStoredSecret(row: typeof integrationSecrets.$inferSelect): StoredIntegrationSecret {
  return Object.freeze({
    provider: row.provider,
    apiKeyEncrypted: row.apiKeyEncrypted,
    keyHint: row.keyHint,
    configJson: row.configJson ?? {},
    lastTestedAt: row.lastTestedAt,
    lastTestStatus:
      row.lastTestStatus === "OK" || row.lastTestStatus === "FAILED" ? row.lastTestStatus : null,
    lastTestMessage: row.lastTestMessage,
    updatedByUserId: row.updatedByUserId,
    updatedAt: row.updatedAt,
  });
}

function mapRagDocument(
  row: typeof ragDocuments.$inferSelect,
  productTitle?: string | null,
): RagDocumentRecord {
  return Object.freeze({
    id: row.id,
    title: row.title,
    discipline: row.discipline,
    locale: row.locale,
    scopeType: row.scopeType,
    productId: row.productId,
    productTitle: productTitle ?? null,
    sourceType: row.sourceType,
    sourceRefId: row.sourceRefId,
    rawContent: row.rawContent,
    r2ObjectKey: row.r2ObjectKey,
    indexStatus: row.indexStatus,
    embeddingSignature: row.embeddingSignature,
    contentHash: row.contentHash,
    isEnabled: row.isEnabled,
    lastIndexedAt: row.lastIndexedAt,
    lastError: row.lastError,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

/**
 * Repositório PostgreSQL 16 + `pgvector` (HNSW) do módulo `ai-tutor` e cofre `integration_secrets`.
 * Garante filtragem ACL por `entitlements` diretamente no SQL (`STRIDE §1.3`) e cotas diárias atômicas.
 */
export class PgAiTutorRepository implements AiTutorRepositoryPort {
  private readonly databaseUrl: string;

  constructor(databaseUrl: string) {
    this.databaseUrl = databaseUrl;
  }

  async listIntegrationSecrets(): Promise<readonly StoredIntegrationSecret[]> {
    const { db } = getDb(this.databaseUrl);
    const rows = await db.select().from(integrationSecrets);
    return Object.freeze(rows.map(mapStoredSecret));
  }

  async getIntegrationSecret(provider: string): Promise<StoredIntegrationSecret | null> {
    const { db } = getDb(this.databaseUrl);
    const [row] = await db
      .select()
      .from(integrationSecrets)
      .where(eq(integrationSecrets.provider, provider))
      .limit(1);
    return row ? mapStoredSecret(row) : null;
  }

  async upsertIntegrationSecret(input: {
    readonly provider: string;
    readonly apiKeyEncrypted?: string | null;
    readonly keyHint?: string | null;
    readonly configJson: Readonly<Record<string, unknown>>;
    readonly updatedByUserId: string;
  }): Promise<StoredIntegrationSecret> {
    const { db } = getDb(this.databaseUrl);
    const existing = await this.getIntegrationSecret(input.provider);

    const nextApiKeyEncrypted =
      input.apiKeyEncrypted !== undefined
        ? input.apiKeyEncrypted
        : (existing?.apiKeyEncrypted ?? null);
    const nextKeyHint =
      input.keyHint !== undefined ? input.keyHint : (existing?.keyHint ?? null);

    const [saved] = await db
      .insert(integrationSecrets)
      .values({
        provider: input.provider,
        apiKeyEncrypted: nextApiKeyEncrypted,
        keyHint: nextKeyHint,
        configJson: input.configJson,
        updatedByUserId: input.updatedByUserId,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: integrationSecrets.provider,
        set: {
          apiKeyEncrypted: nextApiKeyEncrypted,
          keyHint: nextKeyHint,
          configJson: input.configJson,
          updatedByUserId: input.updatedByUserId,
          updatedAt: new Date(),
        },
      })
      .returning();

    if (!saved) {
      throw new Error("Falha ao persistir configuração de integração.");
    }

    return mapStoredSecret(saved);
  }

  async clearIntegrationApiKey(provider: string, updatedByUserId: string): Promise<void> {
    const { db } = getDb(this.databaseUrl);
    await db
      .update(integrationSecrets)
      .set({
        apiKeyEncrypted: null,
        keyHint: null,
        lastTestStatus: null,
        lastTestMessage: null,
        lastTestedAt: null,
        updatedByUserId,
        updatedAt: new Date(),
      })
      .where(eq(integrationSecrets.provider, provider));
  }

  async recordIntegrationTestResult(input: {
    readonly provider: string;
    readonly status: Exclude<IntegrationTestStatus, null>;
    readonly message: string;
    readonly testedAt: Date;
    readonly updatedByUserId: string;
  }): Promise<void> {
    const { db } = getDb(this.databaseUrl);
    await db
      .insert(integrationSecrets)
      .values({
        provider: input.provider,
        configJson: {},
        lastTestedAt: input.testedAt,
        lastTestStatus: input.status,
        lastTestMessage: input.message.slice(0, 240),
        updatedByUserId: input.updatedByUserId,
        updatedAt: input.testedAt,
      })
      .onConflictDoUpdate({
        target: integrationSecrets.provider,
        set: {
          lastTestedAt: input.testedAt,
          lastTestStatus: input.status,
          lastTestMessage: input.message.slice(0, 240),
          updatedByUserId: input.updatedByUserId,
          updatedAt: input.testedAt,
        },
      });
  }

  async listEligibleAiProductsForUser(
    userId: string,
    locale: SupportedLocale,
    now: Date,
  ): Promise<readonly EligibleAiProduct[]> {
    const { db } = getDb(this.databaseUrl);

    const rows = await db
      .select({
        productId: products.id,
        discipline: products.discipline,
        aiDailyQuotaOverride: products.aiDailyQuotaOverride,
        courseId: courses.id,
      })
      .from(entitlements)
      .innerJoin(products, eq(products.id, entitlements.productId))
      .leftJoin(courses, eq(courses.productId, products.id))
      .where(
        and(
          eq(entitlements.userId, userId),
          eq(entitlements.status, "ACTIVE"),
          eq(products.includesAiTutor, true),
          or(isNull(entitlements.expiresAt), sql`${entitlements.expiresAt} > ${now}`),
        ),
      );

    if (rows.length === 0) {
      return Object.freeze([]);
    }

    const uniqueByProduct = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      if (!uniqueByProduct.has(row.productId)) {
        uniqueByProduct.set(row.productId, row);
      }
    }

    const productIds = [...uniqueByProduct.keys()];
    const translations = await db
      .select({
        productId: productTranslations.productId,
        locale: productTranslations.locale,
        title: productTranslations.title,
      })
      .from(productTranslations)
      .where(inArray(productTranslations.productId, productIds));

    const titleMap = new Map<string, string>();
    for (const productId of productIds) {
      const exact = translations.find((t) => t.productId === productId && t.locale === locale);
      const fallback = translations.find((t) => t.productId === productId);
      titleMap.set(productId, exact?.title ?? fallback?.title ?? "Curso");
    }

    return Object.freeze(
      [...uniqueByProduct.values()].map((row) =>
        Object.freeze({
          productId: row.productId,
          courseId: row.courseId ?? null,
          title: titleMap.get(row.productId) ?? "Curso",
          discipline: row.discipline,
          aiDailyQuotaOverride: row.aiDailyQuotaOverride,
        }),
      ),
    );
  }

  async getStudentDailyUsage(userId: string, usageDateUtc: string): Promise<number> {
    const { db } = getDb(this.databaseUrl);
    const [row] = await db
      .select({ messagesCount: aiUsageQuotas.messagesCount })
      .from(aiUsageQuotas)
      .where(and(eq(aiUsageQuotas.userId, userId), eq(aiUsageQuotas.usageDateUtc, usageDateUtc)))
      .limit(1);
    return row?.messagesCount ?? 0;
  }

  async consumeDailyQuotaAtomically(input: {
    readonly userId: string;
    readonly usageDateUtc: string;
    readonly studentDailyLimit: number;
    readonly globalDailyLimit: number;
  }): Promise<QuotaReservationResult> {
    const { pool } = getDb(this.databaseUrl);
    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `ai_quota_global_${input.usageDateUtc}`,
      ]);

      const globalRes = await client.query<{ total: string }>(
        `SELECT COALESCE(SUM(messages_count), 0)::text AS total
         FROM ai_usage_quotas
         WHERE usage_date_utc = $1::date`,
        [input.usageDateUtc],
      );
      const globalUsed = Number.parseInt(globalRes.rows[0]?.total ?? "0", 10);

      const userRes = await client.query<{ messages_count: number }>(
        `SELECT messages_count
         FROM ai_usage_quotas
         WHERE user_id = $1::uuid AND usage_date_utc = $2::date`,
        [input.userId, input.usageDateUtc],
      );
      const userUsed = userRes.rows[0]?.messages_count ?? 0;

      if (globalUsed >= input.globalDailyLimit) {
        await client.query("ROLLBACK");
        return Object.freeze({
          allowed: false,
          reason: "GLOBAL_LIMIT",
          usedToday: userUsed,
          dailyLimit: input.studentDailyLimit,
        });
      }

      if (userUsed >= input.studentDailyLimit) {
        await client.query("ROLLBACK");
        return Object.freeze({
          allowed: false,
          reason: "STUDENT_LIMIT",
          usedToday: userUsed,
          dailyLimit: input.studentDailyLimit,
        });
      }

      const upsertRes = await client.query<{ messages_count: number }>(
        `INSERT INTO ai_usage_quotas (user_id, usage_date_utc, messages_count, updated_at)
         VALUES ($1::uuid, $2::date, 1, NOW())
         ON CONFLICT (user_id, usage_date_utc)
         DO UPDATE SET
           messages_count = ai_usage_quotas.messages_count + 1,
           updated_at = NOW()
         WHERE ai_usage_quotas.messages_count < $3
         RETURNING messages_count`,
        [input.userId, input.usageDateUtc, input.studentDailyLimit],
      );

      if (upsertRes.rows.length === 0) {
        await client.query("ROLLBACK");
        return Object.freeze({
          allowed: false,
          reason: "STUDENT_LIMIT",
          usedToday: input.studentDailyLimit,
          dailyLimit: input.studentDailyLimit,
        });
      }

      await client.query("COMMIT");
      return Object.freeze({
        allowed: true,
        usedToday: upsertRes.rows[0]?.messages_count ?? userUsed + 1,
        dailyLimit: input.studentDailyLimit,
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async refundDailyQuota(userId: string, usageDateUtc: string): Promise<void> {
    const { pool } = getDb(this.databaseUrl);
    await pool.query(
      `UPDATE ai_usage_quotas
       SET messages_count = GREATEST(0, messages_count - 1), updated_at = NOW()
       WHERE user_id = $1::uuid AND usage_date_utc = $2::date`,
      [userId, usageDateUtc],
    );
  }

  async addQuotaTokenUsage(input: {
    readonly userId: string;
    readonly usageDateUtc: string;
    readonly tokensIn: number;
    readonly tokensOut: number;
  }): Promise<void> {
    const { pool } = getDb(this.databaseUrl);
    await pool.query(
      `UPDATE ai_usage_quotas
       SET tokens_in = tokens_in + $3,
           tokens_out = tokens_out + $4,
           updated_at = NOW()
       WHERE user_id = $1::uuid AND usage_date_utc = $2::date`,
      [input.userId, input.usageDateUtc, Math.max(0, input.tokensIn), Math.max(0, input.tokensOut)],
    );
  }

  async getKnowledgeStats(activeEmbeddingSignature: string): Promise<{
    readonly totalDocuments: number;
    readonly readyDocuments: number;
    readonly pendingDocuments: number;
    readonly failedDocuments: number;
    readonly outdatedSignatureDocuments: number;
  }> {
    const { db } = getDb(this.databaseUrl);
    const rows = await db
      .select({
        indexStatus: ragDocuments.indexStatus,
        embeddingSignature: ragDocuments.embeddingSignature,
        isEnabled: ragDocuments.isEnabled,
      })
      .from(ragDocuments);

    let readyDocuments = 0;
    let pendingDocuments = 0;
    let failedDocuments = 0;
    let outdatedSignatureDocuments = 0;

    for (const row of rows) {
      if (!row.isEnabled) continue;
      if (row.indexStatus === "READY" && row.embeddingSignature === activeEmbeddingSignature) {
        readyDocuments += 1;
      } else if (row.indexStatus === "READY" && row.embeddingSignature !== activeEmbeddingSignature) {
        outdatedSignatureDocuments += 1;
        pendingDocuments += 1;
      } else if (row.indexStatus === "FAILED") {
        failedDocuments += 1;
      } else {
        pendingDocuments += 1;
      }
    }

    return Object.freeze({
      totalDocuments: rows.filter((r) => r.isEnabled).length,
      readyDocuments,
      pendingDocuments,
      failedDocuments,
      outdatedSignatureDocuments,
    });
  }

  async listRagDocuments(locale: SupportedLocale): Promise<readonly RagDocumentRecord[]> {
    const { db } = getDb(this.databaseUrl);
    const docs = await db.select().from(ragDocuments).orderBy(desc(ragDocuments.updatedAt));
    const productIds = docs
      .map((d) => d.productId)
      .filter((id): id is string => typeof id === "string");

    const titleMap = new Map<string, string>();
    if (productIds.length > 0) {
      const translations = await db
        .select({
          productId: productTranslations.productId,
          locale: productTranslations.locale,
          title: productTranslations.title,
        })
        .from(productTranslations)
        .where(inArray(productTranslations.productId, productIds));

      for (const productId of productIds) {
        const exact = translations.find((t) => t.productId === productId && t.locale === locale);
        const fallback = translations.find((t) => t.productId === productId);
        if (exact ?? fallback) {
          titleMap.set(productId, (exact ?? fallback)!.title);
        }
      }
    }

    return Object.freeze(
      docs.map((doc) => mapRagDocument(doc, doc.productId ? titleMap.get(doc.productId) : null)),
    );
  }

  async createRagDocument(input: CreateRagDocumentInput): Promise<RagDocumentRecord> {
    const { db } = getDb(this.databaseUrl);
    const [inserted] = await db
      .insert(ragDocuments)
      .values({
        id: input.id,
        title: input.title,
        discipline: input.discipline,
        locale: input.locale,
        scopeType: input.scopeType,
        productId: input.productId,
        sourceType: input.sourceType,
        sourceRefId: input.sourceRefId,
        rawContent: input.rawContent,
        r2ObjectKey: input.r2ObjectKey,
        indexStatus: "PENDING",
        embeddingSignature: input.embeddingSignature,
        contentHash: input.contentHash,
        isEnabled: true,
      })
      .returning();

    if (!inserted) {
      throw new Error("Falha ao criar documento na base de conhecimento.");
    }
    return mapRagDocument(inserted);
  }

  async listPendingDocumentsForIndexing(
    activeEmbeddingSignature: string,
    limit: number,
  ): Promise<readonly RagDocumentRecord[]> {
    const { db } = getDb(this.databaseUrl);
    const rows = await db
      .select()
      .from(ragDocuments)
      .where(
        and(
          eq(ragDocuments.isEnabled, true),
          or(
            eq(ragDocuments.indexStatus, "PENDING"),
            and(
              eq(ragDocuments.indexStatus, "READY"),
              ne(ragDocuments.embeddingSignature, activeEmbeddingSignature),
            ),
          ),
        ),
      )
      .orderBy(asc(ragDocuments.updatedAt))
      .limit(limit);

    return Object.freeze(rows.map((r) => mapRagDocument(r)));
  }

  async markDocumentsOutdatedForReindex(activeEmbeddingSignature: string): Promise<number> {
    const { db } = getDb(this.databaseUrl);
    const updated = await db
      .update(ragDocuments)
      .set({
        indexStatus: "PENDING",
        lastError: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(ragDocuments.isEnabled, true),
          ne(ragDocuments.embeddingSignature, activeEmbeddingSignature),
        ),
      )
      .returning({ id: ragDocuments.id });
    return updated.length;
  }

  async updateDocumentIndexStatus(input: {
    readonly documentId: string;
    readonly status: RagIndexStatus;
    readonly lastError: string | null;
  }): Promise<void> {
    const { db } = getDb(this.databaseUrl);
    await db
      .update(ragDocuments)
      .set({
        indexStatus: input.status,
        lastError: input.lastError ? input.lastError.slice(0, 300) : null,
        updatedAt: new Date(),
      })
      .where(eq(ragDocuments.id, input.documentId));
  }

  async replaceDocumentChunksTransaction(input: {
    readonly documentId: string;
    readonly productId: string | null;
    readonly discipline: ProductDiscipline;
    readonly scopeType: RagScopeType;
    readonly embeddingSignature: string;
    readonly chunks: readonly SaveIndexedChunkInput[];
    readonly indexedAt: Date;
  }): Promise<void> {
    const { pool } = getDb(this.databaseUrl);
    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM rag_chunks WHERE document_id = $1::uuid", [input.documentId]);

      for (const chunk of input.chunks) {
        const vectorLiteral = formatPgVectorLiteral(chunk.embedding);
        await client.query(
          `INSERT INTO rag_chunks (
             id, document_id, product_id, discipline, scope_type,
             chunk_index, section_label, content, token_count, embedding
           )
           VALUES (
             $1::uuid, $2::uuid, $3::uuid, $4::product_discipline, $5::rag_scope_type,
             $6, $7, $8, $9, $10::vector
           )`,
          [
            chunk.id,
            input.documentId,
            input.productId,
            input.discipline,
            input.scopeType,
            chunk.chunkIndex,
            chunk.sectionLabel,
            chunk.content,
            chunk.tokenCount,
            vectorLiteral,
          ],
        );
      }

      await client.query(
        `UPDATE rag_documents
         SET index_status = 'READY',
             embedding_signature = $2,
             last_indexed_at = $3,
             last_error = NULL,
             updated_at = $3
         WHERE id = $1::uuid`,
        [input.documentId, input.embeddingSignature, input.indexedAt],
      );

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async searchAuthorizedChunks(input: {
    readonly queryEmbedding: readonly number[];
    readonly embeddingSignature: string;
    readonly authorizedProductIds: readonly string[];
    readonly allowedDisciplines: readonly ProductDiscipline[];
    readonly filterProductId: string | null;
    readonly topK: number;
  }): Promise<readonly RagChunkMatch[]> {
    // Fail-closed: sem entitlements ativos, nunca executa busca vetorial
    if (input.authorizedProductIds.length === 0 || input.allowedDisciplines.length === 0) {
      return Object.freeze([]);
    }

    const { pool } = getDb(this.databaseUrl);
    const vectorLiteral = formatPgVectorLiteral(input.queryEmbedding);

    const res = await pool.query<{
      chunk_id: string;
      document_id: string;
      document_title: string;
      product_id: string | null;
      discipline: ProductDiscipline;
      scope_type: RagScopeType;
      section_label: string;
      content: string;
      similarity: number;
    }>(
      `SELECT
         rc.id AS chunk_id,
         rc.document_id,
         rd.title AS document_title,
         rc.product_id,
         rc.discipline,
         rc.scope_type,
         rc.section_label,
         rc.content,
         (1 - (rc.embedding <=> $1::vector))::float8 AS similarity
       FROM rag_chunks rc
       INNER JOIN rag_documents rd ON rd.id = rc.document_id
       WHERE rd.is_enabled = true
         AND rd.index_status = 'READY'
         AND rd.embedding_signature = $2
         AND (
           (
             rc.scope_type = 'GLOBAL_PAID'
             AND (rc.discipline = 'BOTH' OR rc.discipline = ANY($4::product_discipline[]))
           )
           OR (
             rc.scope_type = 'PRODUCT_SPECIFIC'
             AND rc.product_id = ANY($3::uuid[])
           )
         )
         AND (
           $5::uuid IS NULL
           OR rc.product_id = $5::uuid
           OR (
             rc.scope_type = 'GLOBAL_PAID'
             AND (rc.discipline = 'BOTH' OR rc.discipline = ANY($4::product_discipline[]))
           )
         )
       ORDER BY rc.embedding <=> $1::vector ASC
       LIMIT $6`,
      [
        vectorLiteral,
        input.embeddingSignature,
        [...input.authorizedProductIds],
        [...input.allowedDisciplines],
        input.filterProductId,
        Math.max(1, Math.min(10, input.topK)),
      ],
    );

    return Object.freeze(
      res.rows.map((row) =>
        Object.freeze({
          chunkId: row.chunk_id,
          documentId: row.document_id,
          documentTitle: row.document_title,
          productId: row.product_id,
          discipline: row.discipline,
          scopeType: row.scope_type,
          sectionLabel: row.section_label,
          content: row.content,
          similarity: Number.isFinite(row.similarity) ? row.similarity : 0,
        }),
      ),
    );
  }

  async listUserConversations(
    userId: string,
    limit: number,
  ): Promise<readonly AiConversationSummary[]> {
    const { db } = getDb(this.databaseUrl);
    const rows = await db
      .select()
      .from(aiConversations)
      .where(eq(aiConversations.userId, userId))
      .orderBy(desc(aiConversations.updatedAt))
      .limit(limit);

    return Object.freeze(
      rows.map((row) =>
        Object.freeze({
          id: row.id,
          productId: row.productId,
          discipline: row.discipline,
          locale: row.locale,
          title: row.title,
          updatedAt: row.updatedAt.toISOString(),
        }),
      ),
    );
  }

  async getUserConversation(
    userId: string,
    conversationId: string,
  ): Promise<AiConversationSummary | null> {
    const { db } = getDb(this.databaseUrl);
    const [row] = await db
      .select()
      .from(aiConversations)
      .where(and(eq(aiConversations.id, conversationId), eq(aiConversations.userId, userId)))
      .limit(1);

    if (!row) return null;

    return Object.freeze({
      id: row.id,
      productId: row.productId,
      discipline: row.discipline,
      locale: row.locale,
      title: row.title,
      updatedAt: row.updatedAt.toISOString(),
    });
  }

  async createConversation(input: {
    readonly id: string;
    readonly userId: string;
    readonly productId: string | null;
    readonly discipline: ProductDiscipline;
    readonly locale: SupportedLocale;
    readonly title: string;
  }): Promise<AiConversationSummary> {
    const { db } = getDb(this.databaseUrl);
    const [row] = await db
      .insert(aiConversations)
      .values({
        id: input.id,
        userId: input.userId,
        productId: input.productId,
        discipline: input.discipline,
        locale: input.locale,
        title: input.title,
      })
      .returning();

    if (!row) {
      throw new Error("Falha ao criar conversa do Tutor.");
    }

    return Object.freeze({
      id: row.id,
      productId: row.productId,
      discipline: row.discipline,
      locale: row.locale,
      title: row.title,
      updatedAt: row.updatedAt.toISOString(),
    });
  }

  async listConversationMessages(
    userId: string,
    conversationId: string,
    limit: number,
  ): Promise<readonly AiMessageRecord[] | null> {
    const conversation = await this.getUserConversation(userId, conversationId);
    if (!conversation) return null;

    const { db } = getDb(this.databaseUrl);
    const rows = await db
      .select()
      .from(aiMessages)
      .where(eq(aiMessages.conversationId, conversationId))
      .orderBy(asc(aiMessages.createdAt))
      .limit(limit);

    return Object.freeze(
      rows.map((row) =>
        Object.freeze({
          id: row.id,
          conversationId: row.conversationId,
          role: row.role,
          content: row.content,
          citations: Object.freeze(row.citationsJson ?? []),
          grounded: row.grounded,
          tokensIn: row.tokensIn,
          tokensOut: row.tokensOut,
          createdAt: row.createdAt.toISOString(),
        }),
      ),
    );
  }

  async appendConversationMessage(input: {
    readonly id: string;
    readonly conversationId: string;
    readonly role: "USER" | "ASSISTANT";
    readonly content: string;
    readonly citations: readonly AiCitation[];
    readonly grounded: boolean;
    readonly tokensIn: number;
    readonly tokensOut: number;
  }): Promise<AiMessageRecord> {
    const { db } = getDb(this.databaseUrl);
    const now = new Date();
    const [row] = await db
      .insert(aiMessages)
      .values({
        id: input.id,
        conversationId: input.conversationId,
        role: input.role,
        content: input.content,
        citationsJson: input.citations,
        grounded: input.grounded,
        tokensIn: input.tokensIn,
        tokensOut: input.tokensOut,
        createdAt: now,
      })
      .returning();

    await db
      .update(aiConversations)
      .set({ updatedAt: now })
      .where(eq(aiConversations.id, input.conversationId));

    if (!row) {
      throw new Error("Falha ao registrar mensagem do Tutor.");
    }

    return Object.freeze({
      id: row.id,
      conversationId: row.conversationId,
      role: row.role,
      content: row.content,
      citations: Object.freeze(row.citationsJson ?? []),
      grounded: row.grounded,
      tokensIn: row.tokensIn,
      tokensOut: row.tokensOut,
      createdAt: row.createdAt.toISOString(),
    });
  }

  async listPublishedProductsForAdmin(
    locale: SupportedLocale,
  ): Promise<readonly { readonly id: string; readonly title: string; readonly discipline: ProductDiscipline }[]> {
    const { db } = getDb(this.databaseUrl);
    const productRows = await db
      .select({ id: products.id, discipline: products.discipline })
      .from(products)
      .orderBy(asc(products.position));

    if (productRows.length === 0) return Object.freeze([]);

    const translations = await db
      .select({
        productId: productTranslations.productId,
        locale: productTranslations.locale,
        title: productTranslations.title,
      })
      .from(productTranslations)
      .where(inArray(productTranslations.productId, productRows.map((p) => p.id)));

    return Object.freeze(
      productRows.map((p) => {
        const exact = translations.find((t) => t.productId === p.id && t.locale === locale);
        const fallback = translations.find((t) => t.productId === p.id);
        return Object.freeze({
          id: p.id,
          title: exact?.title ?? fallback?.title ?? p.id,
          discipline: p.discipline,
        });
      }),
    );
  }

  async appendAuditLog(input: {
    readonly id: string;
    readonly actorUserId: string;
    readonly action: string;
    readonly resourceType: string;
    readonly resourceId: string | null;
    readonly metadataSafe: Readonly<Record<string, unknown>>;
    readonly ipHash: string | null;
  }): Promise<void> {
    const { db } = getDb(this.databaseUrl);
    await db.insert(auditLogs).values({
      id: input.id,
      actorUserId: input.actorUserId,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      metadataSafe: input.metadataSafe,
      ipHash: input.ipHash,
    });
  }
}
