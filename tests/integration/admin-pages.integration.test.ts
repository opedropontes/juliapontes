import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import { ContentService } from "@/application/content/content.service";
import type { RichTextDoc } from "@/domain/content/rich-doc";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { ok } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { PgContentRepository } from "@/infrastructure/content/pg-content.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  institutionalPages,
  users,
} from "@/infrastructure/db/schema";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

const databaseUrl = process.env.DATABASE_URL;

const RICH_DOC: RichTextDoc = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Sala de imprensa" }] },
    { type: "paragraph", content: [{ type: "text", text: "Materiais oficiais para jornalistas." }] },
  ],
};

describe.skipIf(!databaseUrl)("Integração PostgreSQL — Páginas institucionais (item 2 do PO)", () => {
  const createdPageIds: string[] = [];
  const createdUserIds: string[] = [];

  const cipher = new AesSecretCipherAdapter({
    encryptionKey: "dev_only_integration_encryption_key_min_32_chars",
    sessionSecret: "dev_only_integration_session_secret_min_32_chars",
  });

  const adminService = new AdminService({
    repo: new PgAdminRepository(databaseUrl ?? ""),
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

  const ctx = {
    clientIp: "127.0.0.1",
    origin: "http://localhost:3001",
    userAgent: "vitest-admin-pages",
  };

  async function createAdminActor(): Promise<AuthenticatedActor> {
    const { db } = getDb(databaseUrl!);
    const now = new Date();
    const id = generateUuidV7();
    const email = `pages-admin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@juliapontes.test`;
    await db.insert(users).values({
      id,
      name: "Editora Páginas",
      email,
      role: "EDITOR",
      preferredLocale: "pt",
      emailVerifiedAt: now,
    });
    createdUserIds.push(id);
    return {
      sessionId: generateUuidV7(),
      twoFactorEnabled: false,
      twoFactorVerifiedAt: null,
      user: {
        id,
        name: "Editora Páginas",
        email,
        passwordHash: null,
        emailVerifiedAt: now,
        role: "EDITOR",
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
      if (createdUserIds.length > 0) {
        await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
      }
      if (createdPageIds.length > 0) {
        await db
          .delete(institutionalPages)
          .where(inArray(institutionalPages.id, createdPageIds));
      }
      if (createdUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
      await closeDb();
    }
  });

  it("cria, publica, edita, exclui (soft) com tombstone de slug, restaura e audita", async () => {
    const editor = await createAdminActor();
    const slug = `imprensa-${Date.now()}`;

    // 1. Cria PUBLISHED bilíngue (PT + IT) com conteúdo rico e SEO
    const created = await adminService.upsertInstitutionalPage(
      editor,
      {
        slug,
        status: "PUBLISHED",
        pt: {
          title: "Imprensa",
          summary: "Materiais e contatos para jornalistas.",
          richContent: RICH_DOC,
          seoTitle: "Imprensa — Júlia Pontes",
          seoDescription: "Fale com a assessoria.",
        },
        it: {
          title: "Stampa",
          summary: "Materiali e contatti per i giornalisti.",
        },
      },
      ctx,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const pageId = created.data.id;
    createdPageIds.push(pageId);
    expect(created.data.slug).toBe(slug);
    expect(created.data.status).toBe("PUBLISHED");
    expect(created.data.deletedAt).toBeNull();
    expect(created.data.translations.pt?.title).toBe("Imprensa");
    expect(created.data.translations.pt?.richContent).toMatchObject({ type: "doc" });
    expect(created.data.translations.it?.title).toBe("Stampa");
    expect(created.data.translations.it?.seoTitle).toBeNull();

    // 2. Leitura pública resolve PT e IT pelo mesmo slug (fallback automático)
    const ptView = await contentService.getPublishedInstitutionalPage("pt", slug);
    expect(ptView?.title).toBe("Imprensa");
    expect(ptView?.seoTitle).toBe("Imprensa — Júlia Pontes");
    expect(ptView?.richContent).toMatchObject({ type: "doc" });
    const itView = await contentService.getPublishedInstitutionalPage("it", slug);
    expect(itView?.title).toBe("Stampa");
    expect(await contentService.listPublishedInstitutionalPageSlugs()).toContain(slug);

    // 3. Slug duplicado em outra página → 409
    const dup = await adminService.upsertInstitutionalPage(
      editor,
      {
        slug,
        status: "DRAFT",
        pt: { title: "Duplicada", summary: "Tentativa de slug duplicado." },
      },
      ctx,
    );
    expect(dup.ok).toBe(false);
    if (!dup.ok) {
      expect(dup.error.httpStatus).toBe(409);
      expect(dup.error.messageKey).toBe("adminStudio.errors.slugAlreadyExists");
    }

    // 4. Lista paginada com busca encontra a página; sem includeDeleted não mostra lixeira
    const listed = await adminService.listInstitutionalPages(editor, {
      search: "Imprensa",
      page: 1,
      pageSize: 10,
    });
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      expect(listed.data.items.some((p) => p.id === pageId)).toBe(true);
    }

    // 5. Atualiza para DRAFT e troca título PT → público some (404) e lista reflete
    const updated = await adminService.upsertInstitutionalPage(
      editor,
      {
        id: pageId,
        slug,
        status: "DRAFT",
        pt: { title: "Imprensa (rascunho)", summary: "Resumo atualizado do rascunho." },
        it: { title: "Stampa (bozza)", summary: "Riepilogo aggiornato della bozza." },
      },
      ctx,
    );
    expect(updated.ok).toBe(true);
    expect(await contentService.getPublishedInstitutionalPage("pt", slug)).toBeNull();
    expect(await contentService.listPublishedInstitutionalPageSlugs()).not.toContain(slug);
    const listedDraft = await adminService.listInstitutionalPages(editor, { search: slug });
    expect(listedDraft.ok).toBe(true);
    if (listedDraft.ok) {
      const row = listedDraft.data.items.find((p) => p.id === pageId);
      expect(row?.status).toBe("DRAFT");
      expect(row?.translations.pt?.title).toBe("Imprensa (rascunho)");
    }

    // 6. Volta a publicar, exclui (soft delete) → tombstone no slug + some da lista padrão
    const republished = await adminService.upsertInstitutionalPage(
      editor,
      {
        id: pageId,
        slug,
        status: "PUBLISHED",
        pt: { title: "Imprensa", summary: "Materiais e contatos para jornalistas." },
      },
      ctx,
    );
    expect(republished.ok).toBe(true);

    const deleted = await adminService.deleteInstitutionalPage(editor, pageId, ctx);
    expect(deleted.ok).toBe(true);
    expect(await contentService.getPublishedInstitutionalPage("pt", slug)).toBeNull();

    const { db } = getDb(databaseUrl!);
    const tombstoned = await db
      .select({ slug: institutionalPages.slug, deletedAt: institutionalPages.deletedAt })
      .from(institutionalPages)
      .where(eq(institutionalPages.id, pageId));
    expect(tombstoned[0]?.slug).toBe(`${slug}--del-${pageId.replaceAll("-", "").slice(-8)}`);
    expect(tombstoned[0]?.deletedAt).not.toBeNull();

    const activeList = await adminService.listInstitutionalPages(editor, { search: slug });
    expect(activeList.ok).toBe(true);
    if (activeList.ok) expect(activeList.data.items.some((p) => p.id === pageId)).toBe(false);

    const trashList = await adminService.listInstitutionalPages(editor, {
      search: slug,
      includeDeleted: true,
    });
    expect(trashList.ok).toBe(true);
    if (trashList.ok) {
      const trashed = trashList.data.items.find((p) => p.id === pageId);
      expect(trashed?.deletedAt).not.toBeNull();
    }

    const trashOnly = await adminService.listInstitutionalPages(editor, {
      search: slug,
      deletedOnly: true,
    });
    expect(trashOnly.ok).toBe(true);
    if (trashOnly.ok) {
      expect(trashOnly.data.items.every((p) => p.deletedAt !== null)).toBe(true);
      expect(trashOnly.data.items.some((p) => p.id === pageId)).toBe(true);
    }

    // 7. Restaura → slug original de volta e público volta a encontrar
    const restored = await adminService.restoreInstitutionalPage(editor, pageId, ctx);
    expect(restored.ok).toBe(true);
    const afterRestore = await db
      .select({ slug: institutionalPages.slug, deletedAt: institutionalPages.deletedAt })
      .from(institutionalPages)
      .where(eq(institutionalPages.id, pageId));
    expect(afterRestore[0]?.slug).toBe(slug);
    expect(afterRestore[0]?.deletedAt).toBeNull();
    expect((await contentService.getPublishedInstitutionalPage("pt", slug))?.title).toBe(
      "Imprensa",
    );

    // 8. Excluir de novo e criar outra página com o mesmo slug (reuso); restaurar a antiga
    //    gera variante segura `-restaurado-<id>` sem colidir com a nova
    expect((await adminService.deleteInstitutionalPage(editor, pageId, ctx)).ok).toBe(true);
    const reused = await adminService.upsertInstitutionalPage(
      editor,
      {
        slug,
        status: "PUBLISHED",
        pt: { title: "Imprensa 2", summary: "Nova página com o mesmo endereço." },
      },
      ctx,
    );
    expect(reused.ok).toBe(true);
    if (reused.ok) {
      createdPageIds.push(reused.data.id);
      expect(reused.data.slug).toBe(slug);
    }
    expect((await adminService.restoreInstitutionalPage(editor, pageId, ctx)).ok).toBe(true);
    const restoredOld = await db
      .select({ slug: institutionalPages.slug })
      .from(institutionalPages)
      .where(eq(institutionalPages.id, pageId));
    expect(restoredOld[0]?.slug).toBe(
      `${slug}-restaurado-${pageId.replaceAll("-", "").slice(-4)}`,
    );

    // 9. Auditoria gravada para o ator
    const auditRows = await db
      .select({ action: auditLogs.action, resourceId: auditLogs.resourceId })
      .from(auditLogs)
      .where(eq(auditLogs.actorUserId, editor.user.id));
    const actions = auditRows.filter((r) => r.resourceId === pageId).map((r) => r.action);
    expect(actions).toContain("INSTITUTIONAL_PAGE_CREATED");
    expect(actions).toContain("INSTITUTIONAL_PAGE_UPDATED");
    expect(actions).toContain("INSTITUTIONAL_PAGE_DELETED");
    expect(actions).toContain("INSTITUTIONAL_PAGE_RESTORED");
  });

  it("publica página só em PT e o idioma IT cai no fallback PT", async () => {
    const editor = await createAdminActor();
    const slug = `sobre-${Date.now()}`;

    const created = await adminService.upsertInstitutionalPage(
      editor,
      {
        slug,
        status: "PUBLISHED",
        pt: { title: "Sobre a Júlia", summary: "Trajetória, formação e método de ensino." },
      },
      ctx,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdPageIds.push(created.data.id);

    const fallback = await contentService.getPublishedInstitutionalPage("it", slug);
    expect(fallback?.title).toBe("Sobre a Júlia");
    expect(fallback?.summary).toBe("Trajetória, formação e método de ensino.");
    expect(fallback?.richContent).toBeNull();
  });
});
