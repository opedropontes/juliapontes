// Spec: docs/specs/0018-estudio-v3-fase-h-acoes-em-lote.md
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import { ContentService } from "@/application/content/content.service";
import { NewsletterService } from "@/application/newsletter/newsletter.service";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import type { NewsletterEmailPort } from "@/domain/ports/newsletter.ports";
import { ok } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { PgContentRepository } from "@/infrastructure/content/pg-content.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  blogPosts,
  institutionalPages,
  mediaAssets,
  newsletterSubscribers,
  ragDocuments,
  users,
} from "@/infrastructure/db/schema";
import { PgNewsletterRepository } from "@/infrastructure/newsletter/pg-newsletter.repository";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — Fase H bloco 1: ações em lote de conteúdo/site (FR-002..FR-005)",
  () => {
    const createdUserIds: string[] = [];
    const createdPostIds: string[] = [];
    const createdPageIds: string[] = [];
    const createdAssetIds: string[] = [];
    const createdEmails: string[] = [];

    const cipher = new AesSecretCipherAdapter({
      encryptionKey: "dev_only_integration_encryption_key_min_32_chars",
      sessionSecret: "dev_only_integration_session_secret_min_32_chars",
    });
    const adminRepo = new PgAdminRepository(databaseUrl ?? "");
    const adminService = new AdminService({
      repo: adminRepo,
      storage: new CloudflareR2StorageAdapter({
        accountId: undefined,
        accessKeyId: undefined,
        secretAccessKey: undefined,
        bucket: undefined,
        isProductionHttps: false,
      }),
      optimizer: new SharpImageOptimizerAdapter(),
      stockMedia: new StockMediaHttpAdapter(false),
      cipher,
      clock: { now: () => new Date() },
      envMediaKeys: {},
      resendConfigured: false,
    });
    const contentService = new ContentService({
      repo: new PgContentRepository(databaseUrl ?? ""),
      storage: new CloudflareR2StorageAdapter({
        accountId: undefined,
        accessKeyId: undefined,
        secretAccessKey: undefined,
        bucket: undefined,
        isProductionHttps: false,
      }),
      botProtection: { verifyToken: async () => ok(undefined) },
      rateLimiter: {
        checkAndConsume: async () => ({ allowed: true, retryAfterSeconds: 0 }),
        reset: async () => {},
      },
      cipher,
      clock: { now: () => new Date() },
    });
    const emailProvider: NewsletterEmailPort = {
      sendNewsletterConfirmationEmail: async () => ok(undefined),
    };
    const newsletterService = new NewsletterService({
      repo: new PgNewsletterRepository(databaseUrl ?? ""),
      clock: { now: () => new Date() },
      emailProvider,
      tokenSecret: "integration_newsletter_secret_min_32_chars_0",
      appUrl: "https://app.juliapontes.test",
      audit: adminRepo,
    });

    const ctx = {
      clientIp: "127.0.0.1",
      origin: "http://localhost:3001",
      userAgent: "vitest-admin-content-bulk",
    };

    async function createActor(
      suffix: string,
      role: UserRole,
      twoFactorVerified = true,
    ): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const id = generateUuidV7();
      const email = `content-bulk-${suffix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@juliapontes.test`;
      await db.insert(users).values({
        id,
        name: `Teste ${suffix}`,
        email,
        role,
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(id);
      return {
        sessionId: generateUuidV7(),
        twoFactorEnabled: role === "ADMIN",
        twoFactorVerifiedAt: role === "ADMIN" && twoFactorVerified ? now : null,
        user: {
          id,
          name: `Teste ${suffix}`,
          email,
          passwordHash: null,
          emailVerifiedAt: now,
          role,
          preferredLocale: "pt",
          phone: null,
          birthDate: null,
          guardianName: null,
          guardianEmail: null,
          guardianConsentAt: null,
          acceptedTermsAt: now,
          marketingConsentAt: null,
          anonymizedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      };
    }

    afterAll(async () => {
      if (databaseUrl) {
        const { db } = getDb(databaseUrl);
        if (createdPostIds.length > 0) {
          await db.delete(ragDocuments).where(inArray(ragDocuments.sourceRefId, createdPostIds));
          await db.delete(blogPosts).where(inArray(blogPosts.id, createdPostIds));
        }
        if (createdPageIds.length > 0) {
          await db.delete(institutionalPages).where(inArray(institutionalPages.id, createdPageIds));
        }
        if (createdAssetIds.length > 0) {
          await db.delete(mediaAssets).where(inArray(mediaAssets.id, createdAssetIds));
        }
        if (createdEmails.length > 0) {
          await db.delete(newsletterSubscribers).where(inArray(newsletterSubscribers.email, createdEmails));
        }
        if (createdUserIds.length > 0) {
          await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
          await db.delete(users).where(inArray(users.id, createdUserIds));
        }
        await closeDb();
      }
    });

    it("blog: publica, despublica (idempotente), republica, manda para a lixeira e audita (FR-002)", async () => {
      const editor = await createActor("blog-editor", "EDITOR");
      const { db } = getDb(databaseUrl!);
      const slug = `artigo-bulk-${Date.now()}`;

      const created = await adminService.upsertBlogPost(
        editor,
        {
          discipline: "ITALIAN",
          status: "PUBLISHED",
          readingMinutes: 4,
          indexInTutor: true,
          pt: {
            slug,
            title: "Artigo em lote",
            excerpt: "Resumo objetivo do artigo em lote para integração.",
            content: [{ type: "paragraph", text: "Conteúdo de teste do lote." }],
          },
        },
        ctx,
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const postId = created.data.id;
      createdPostIds.push(postId);
      const firstPublishedAt = created.data.publishedAt;
      expect(firstPublishedAt).not.toBeNull();

      const ragBefore = await db
        .select({ isEnabled: ragDocuments.isEnabled })
        .from(ragDocuments)
        .where(eq(ragDocuments.sourceRefId, postId));
      expect(ragBefore[0]?.isEnabled).toBe(true);

      // Despublicar → DRAFT, mantém published_at e desabilita o documento do Tutor IA.
      const unpublished = await adminService.setBlogPostStatus(editor, postId, "DRAFT", ctx);
      expect(unpublished.ok).toBe(true);
      const afterUnpublish = await db
        .select({ status: blogPosts.status, publishedAt: blogPosts.publishedAt })
        .from(blogPosts)
        .where(eq(blogPosts.id, postId));
      expect(afterUnpublish[0]?.status).toBe("DRAFT");
      expect(afterUnpublish[0]?.publishedAt?.toISOString()).toBe(firstPublishedAt);
      const ragAfterUnpublish = await db
        .select({ isEnabled: ragDocuments.isEnabled })
        .from(ragDocuments)
        .where(eq(ragDocuments.sourceRefId, postId));
      expect(ragAfterUnpublish[0]?.isEnabled).toBe(false);

      // Idempotente: despublicar de novo continua ok.
      expect((await adminService.setBlogPostStatus(editor, postId, "DRAFT")).ok).toBe(true);

      // Republicar → PUBLISHED, mantém published_at e reabilita o documento RAG.
      const republished = await adminService.setBlogPostStatus(editor, postId, "PUBLISHED", ctx);
      expect(republished.ok).toBe(true);
      const afterRepublish = await db
        .select({ status: blogPosts.status, publishedAt: blogPosts.publishedAt })
        .from(blogPosts)
        .where(eq(blogPosts.id, postId));
      expect(afterRepublish[0]?.status).toBe("PUBLISHED");
      expect(afterRepublish[0]?.publishedAt?.toISOString()).toBe(firstPublishedAt);
      const ragAfterRepublish = await db
        .select({ isEnabled: ragDocuments.isEnabled })
        .from(ragDocuments)
        .where(eq(ragDocuments.sourceRefId, postId));
      expect(ragAfterRepublish[0]?.isEnabled).toBe(true);

      // Lixeira (soft delete) → id não pode mais trocar de status.
      expect((await adminService.deleteBlogPost(editor, postId, ctx)).ok).toBe(true);
      const trashed = await db
        .select({ deletedAt: blogPosts.deletedAt })
        .from(blogPosts)
        .where(eq(blogPosts.id, postId));
      expect(trashed[0]?.deletedAt).not.toBeNull();

      const onTrash = await adminService.setBlogPostStatus(editor, postId, "PUBLISHED", ctx);
      expect(onTrash.ok).toBe(false);
      if (!onTrash.ok) {
        expect(onTrash.error.httpStatus).toBe(404);
        expect(onTrash.error.messageKey).toBe("adminStudio.errors.notFound");
      }

      const missing = await adminService.setBlogPostStatus(editor, generateUuidV7(), "DRAFT");
      expect(missing.ok).toBe(false);

      const anon = await adminService.setBlogPostStatus(null, postId, "PUBLISHED");
      expect(anon.ok).toBe(false);
      if (!anon.ok) expect(anon.error.code).toBe("UNAUTHORIZED");

      // Auditoria: BLOG_POST_UPDATED com o status aplicado + BLOG_POST_DELETED.
      const auditRows = await db
        .select({ action: auditLogs.action, resourceId: auditLogs.resourceId, metadata: auditLogs.metadataSafe })
        .from(auditLogs)
        .where(and(eq(auditLogs.actorUserId, editor.user.id), eq(auditLogs.resourceId, postId)));
      const updatedStatuses = auditRows
        .filter((row) => row.action === "BLOG_POST_UPDATED")
        .map((row) => row.metadata.status);
      expect(updatedStatuses).toContain("DRAFT");
      expect(updatedStatuses).toContain("PUBLISHED");
      expect(auditRows.map((row) => row.action)).toContain("BLOG_POST_DELETED");
    });

    it("páginas: publica, despublica, manda para a lixeira, restaura e audita (FR-003)", async () => {
      const editor = await createActor("pages-editor", "EDITOR");
      const { db } = getDb(databaseUrl!);
      const slug = `pagina-bulk-${Date.now()}`;

      const created = await adminService.upsertInstitutionalPage(
        editor,
        {
          slug,
          status: "DRAFT",
          pt: { title: "Página em lote", summary: "Resumo da página em lote para integração." },
        },
        ctx,
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const pageId = created.data.id;
      createdPageIds.push(pageId);
      expect(await contentService.getPublishedInstitutionalPage("pt", slug)).toBeNull();

      // Publicar em lote → rota pública passa a encontrar.
      expect((await adminService.setInstitutionalPageStatus(editor, pageId, "PUBLISHED", ctx)).ok).toBe(
        true,
      );
      expect((await contentService.getPublishedInstitutionalPage("pt", slug))?.title).toBe(
        "Página em lote",
      );

      // Idempotente: publicar de novo continua ok.
      expect((await adminService.setInstitutionalPageStatus(editor, pageId, "PUBLISHED")).ok).toBe(true);

      // Despublicar em lote → some do site.
      expect((await adminService.setInstitutionalPageStatus(editor, pageId, "DRAFT", ctx)).ok).toBe(true);
      expect(await contentService.getPublishedInstitutionalPage("pt", slug)).toBeNull();

      // Lixeira: trocar status de página na lixeira falha; restaurar devolve a página.
      expect((await adminService.deleteInstitutionalPage(editor, pageId, ctx)).ok).toBe(true);
      const onTrash = await adminService.setInstitutionalPageStatus(editor, pageId, "PUBLISHED", ctx);
      expect(onTrash.ok).toBe(false);
      if (!onTrash.ok) expect(onTrash.error.httpStatus).toBe(404);
      expect((await adminService.restoreInstitutionalPage(editor, pageId, ctx)).ok).toBe(true);
      expect((await adminService.setInstitutionalPageStatus(editor, pageId, "PUBLISHED", ctx)).ok).toBe(
        true,
      );

      const missing = await adminService.setInstitutionalPageStatus(editor, generateUuidV7(), "DRAFT");
      expect(missing.ok).toBe(false);

      const auditRows = await db
        .select({ action: auditLogs.action, metadata: auditLogs.metadataSafe })
        .from(auditLogs)
        .where(and(eq(auditLogs.actorUserId, editor.user.id), eq(auditLogs.resourceId, pageId)));
      const updatedStatuses = auditRows
        .filter((row) => row.action === "INSTITUTIONAL_PAGE_UPDATED")
        .map((row) => row.metadata.status);
      expect(updatedStatuses).toContain("PUBLISHED");
      expect(updatedStatuses).toContain("DRAFT");
      expect(auditRows.map((row) => row.action)).toContain("INSTITUTIONAL_PAGE_DELETED");
      expect(auditRows.map((row) => row.action)).toContain("INSTITUTIONAL_PAGE_RESTORED");
    });

    it("mídia: exclui em lote (soft delete), falha na segunda exclusão do mesmo id e audita (FR-004)", async () => {
      const editor = await createActor("media-editor", "EDITOR");
      const { db } = getDb(databaseUrl!);
      const assetId = generateUuidV7();
      createdAssetIds.push(assetId);
      await db.insert(mediaAssets).values({
        id: assetId,
        kind: "IMAGE",
        sourceProvider: "UPLOAD",
        r2ObjectKey: `bulk/${assetId}.webp`,
        fileName: "lote.webp",
        mimeType: "image/webp",
        fileSizeBytes: 2048,
        width: 800,
        height: 600,
        altPt: "Imagem do lote",
        uploadedByUserId: editor.user.id,
      });

      expect((await adminService.deleteMediaAsset(editor, assetId, ctx)).ok).toBe(true);
      const rows = await db
        .select({ deletedAt: mediaAssets.deletedAt })
        .from(mediaAssets)
        .where(eq(mediaAssets.id, assetId));
      expect(rows[0]?.deletedAt).not.toBeNull();

      const again = await adminService.deleteMediaAsset(editor, assetId, ctx);
      expect(again.ok).toBe(false);
      if (!again.ok) expect(again.error.httpStatus).toBe(404);

      const auditRows = await db
        .select({ action: auditLogs.action })
        .from(auditLogs)
        .where(and(eq(auditLogs.actorUserId, editor.user.id), eq(auditLogs.resourceId, assetId)));
      expect(auditRows.map((row) => row.action)).toContain("MEDIA_ASSET_DELETED");
    });

    it("newsletter: desinscreve (idempotente), exclui definitivamente, aplica RBAC+2FA e audita (FR-005)", async () => {
      const admin = await createActor("newsletter-admin", "ADMIN", true);
      const adminNo2fa = await createActor("newsletter-no2fa", "ADMIN", false);
      const editor = await createActor("newsletter-editor", "EDITOR");
      const { db } = getDb(databaseUrl!);

      const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const confirmedId = generateUuidV7();
      const pendingId = generateUuidV7();
      const emailConfirmed = `newsletter-bulk-a-${suffix}@juliapontes.test`;
      const emailPending = `newsletter-bulk-b-${suffix}@juliapontes.test`;
      createdEmails.push(emailConfirmed, emailPending);
      await db.insert(newsletterSubscribers).values([
        { id: confirmedId, email: emailConfirmed, locale: "pt", status: "CONFIRMED", confirmedAt: new Date() },
        { id: pendingId, email: emailPending, locale: "it", status: "PENDING" },
      ]);

      // RBAC/2FA: EDITOR não tem content:manage_newsletter; ADMIN sem 2FA é barrado.
      const asEditor = await newsletterService.unsubscribeAdmin(editor, confirmedId);
      expect(asEditor.ok).toBe(false);
      if (!asEditor.ok) expect(asEditor.error.code).toBe("FORBIDDEN");
      const asNo2fa = await newsletterService.unsubscribeAdmin(adminNo2fa, confirmedId);
      expect(asNo2fa.ok).toBe(false);
      if (!asNo2fa.ok) expect(asNo2fa.error.code).toBe("TWO_FACTOR_REQUIRED");

      // Desinscrever → UNSUBSCRIBED + unsubscribed_at.
      expect((await newsletterService.unsubscribeAdmin(admin, confirmedId, ctx)).ok).toBe(true);
      const [unsubscribed] = await db
        .select({ status: newsletterSubscribers.status, unsubscribedAt: newsletterSubscribers.unsubscribedAt })
        .from(newsletterSubscribers)
        .where(eq(newsletterSubscribers.id, confirmedId));
      expect(unsubscribed?.status).toBe("UNSUBSCRIBED");
      expect(unsubscribed?.unsubscribedAt).not.toBeNull();
      const firstUnsubscribedAt = unsubscribed?.unsubscribedAt?.toISOString();

      // Idempotente: desinscrever de novo não falha e preserva unsubscribed_at.
      expect((await newsletterService.unsubscribeAdmin(admin, confirmedId)).ok).toBe(true);
      const [still] = await db
        .select({ unsubscribedAt: newsletterSubscribers.unsubscribedAt })
        .from(newsletterSubscribers)
        .where(eq(newsletterSubscribers.id, confirmedId));
      expect(still?.unsubscribedAt?.toISOString()).toBe(firstUnsubscribedAt);

      // Excluir definitivamente → some do banco; segunda exclusão e id inexistente → NOT_FOUND.
      expect((await newsletterService.deleteAdmin(admin, pendingId, ctx)).ok).toBe(true);
      const gone = await db
        .select({ id: newsletterSubscribers.id })
        .from(newsletterSubscribers)
        .where(eq(newsletterSubscribers.id, pendingId));
      expect(gone).toHaveLength(0);
      const deleteAgain = await newsletterService.deleteAdmin(admin, pendingId, ctx);
      expect(deleteAgain.ok).toBe(false);
      if (!deleteAgain.ok) expect(deleteAgain.error.httpStatus).toBe(404);
      const missing = await newsletterService.unsubscribeAdmin(admin, generateUuidV7());
      expect(missing.ok).toBe(false);

      // Auditoria das duas ações, com resourceType newsletter_subscriber.
      const auditRows = await db
        .select({
          action: auditLogs.action,
          resourceType: auditLogs.resourceType,
          resourceId: auditLogs.resourceId,
        })
        .from(auditLogs)
        .where(eq(auditLogs.actorUserId, admin.user.id));
      const unsubAudit = auditRows.find(
        (row) => row.action === "NEWSLETTER_SUBSCRIBER_UNSUBSCRIBED" && row.resourceId === confirmedId,
      );
      expect(unsubAudit?.resourceType).toBe("newsletter_subscriber");
      const deleteAudit = auditRows.find(
        (row) => row.action === "NEWSLETTER_SUBSCRIBER_DELETED" && row.resourceId === pendingId,
      );
      expect(deleteAudit?.resourceType).toBe("newsletter_subscriber");
    });
  },
);
