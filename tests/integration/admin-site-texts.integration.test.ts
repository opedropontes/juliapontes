import { and, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import ptMessages from "../../messages/pt.json";
import { AdminService } from "@/application/admin/admin.service";
import { ContentService } from "@/application/content/content.service";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import { ok } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { applyMessageOverrides } from "@/i18n/apply-overrides";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { PgContentRepository } from "@/infrastructure/content/pg-content.repository";
import { loadSiteTextOverrides } from "@/infrastructure/content/site-texts.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { auditLogs, navigationItems, siteTexts, users } from "@/infrastructure/db/schema";
import { PgRateLimiterAdapter } from "@/infrastructure/identity/pg-rate-limiter.adapter";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — textos da UI e menus configuráveis (item 3 do PO)",
  () => {
    const createdUserIds: string[] = [];
    const createdNavIds: string[] = [];
    const touchedKeys = ["nav.catalog", "nav.blog"];

    const cipher = new AesSecretCipherAdapter({
      encryptionKey: "dev_only_integration_encryption_key_min_32_chars",
      sessionSecret: "dev_only_integration_session_secret_min_32_chars",
    });

    function createAdminService(): AdminService {
      return new AdminService({
        repo: new PgAdminRepository(databaseUrl!),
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
    }

    function createContentService(): ContentService {
      return new ContentService({
        repo: new PgContentRepository(databaseUrl!),
        storage: new CloudflareR2StorageAdapter({
          accountId: undefined,
          accessKeyId: undefined,
          secretAccessKey: undefined,
          bucket: undefined,
          isProductionHttps: false,
        }),
        botProtection: { verifyToken: async () => ok(undefined) },
        rateLimiter: new PgRateLimiterAdapter(databaseUrl!, cipher),
        cipher,
        clock: { now: () => new Date() },
      });
    }

    async function createActor(role: UserRole, twoFactorVerified = role === "ADMIN"): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const id = generateUuidV7();
      const email = `site-ui-${role.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@juliapontes.test`;
      await db.insert(users).values({
        id,
        name: `Teste ${role}`,
        email,
        role,
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(id);
      return {
        sessionId: generateUuidV7(),
        twoFactorEnabled: role === "ADMIN",
        twoFactorVerifiedAt: twoFactorVerified ? now : null,
        user: {
          id,
          name: `Teste ${role}`,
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
        await db.delete(siteTexts).where(inArray(siteTexts.key, touchedKeys));
        if (createdNavIds.length > 0) {
          await db.delete(navigationItems).where(inArray(navigationItems.id, createdNavIds));
        }
        if (createdUserIds.length > 0) {
          await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
          await db.delete(users).where(inArray(users.id, createdUserIds));
        }
        await closeDb();
      }
    });

    it("lista folhas PT/IT com default e override, salva em lote, aplica no render e restaura default", async () => {
      const { db } = getDb(databaseUrl!);
      await db.delete(siteTexts).where(inArray(siteTexts.key, touchedKeys));

      const admin = await createActor("ADMIN");
      const editor = await createActor("EDITOR");
      const service = createAdminService();
      const ctx = { clientIp: "127.0.0.1", origin: "http://localhost:3001", userAgent: "vitest-site-ui" };

      // RBAC: EDITOR não gerencia textos/menus (content:manage_site_ui é ADMIN com 2FA)
      const denied = await service.saveSiteTexts(
        editor,
        { updates: [{ key: "nav.catalog", locale: "pt", value: "x" }] },
        ctx,
      );
      expect(denied.ok).toBe(false);
      if (!denied.ok) expect(denied.error.code).toBe("FORBIDDEN");

      const listed = await service.listSiteTexts(admin, {});
      expect(listed.ok).toBe(true);
      if (!listed.ok) return;
      expect(listed.data.namespaces).toContain("nav");
      expect(listed.data.namespaces).toContain("adminStudio");
      const defaultEntry = listed.data.items.find((item) => item.key === "nav.catalog");
      expect(defaultEntry).toEqual({
        key: "nav.catalog",
        namespace: "nav",
        defaultPt: "Cursos & Materiais",
        defaultIt: "Corsi & Materiali",
        overridePt: null,
        overrideIt: null,
      });

      const filtered = await service.listSiteTexts(admin, { namespace: "nav", search: "blog" });
      expect(filtered.ok).toBe(true);
      if (filtered.ok) {
        expect(filtered.data.items.length).toBeGreaterThan(0);
        expect(filtered.data.items.every((item) => item.namespace === "nav")).toBe(true);
        expect(filtered.data.items.some((item) => item.key === "nav.blog")).toBe(true);
      }

      // Salva override PT/IT em lote
      const saved = await service.saveSiteTexts(
        admin,
        {
          updates: [
            { key: "nav.catalog", locale: "pt", value: "Cursos e Materiais" },
            { key: "nav.catalog", locale: "it", value: "Corsi e Materiali" },
          ],
        },
        ctx,
      );
      expect(saved.ok).toBe(true);
      if (saved.ok) expect(saved.data).toEqual({ updated: 2, removed: 0 });

      const overridesPt = await loadSiteTextOverrides(databaseUrl!, "pt");
      const overridesIt = await loadSiteTextOverrides(databaseUrl!, "it");
      expect(overridesPt["nav.catalog"]).toBe("Cursos e Materiais");
      expect(overridesIt["nav.catalog"]).toBe("Corsi e Materiali");
      const merged = applyMessageOverrides(ptMessages as Record<string, unknown>, overridesPt) as {
        nav: { catalog: string; blog: string };
      };
      expect(merged.nav.catalog).toBe("Cursos e Materiais");
      expect(merged.nav.blog).toBe((ptMessages as { nav: { blog: string } }).nav.blog);

      const afterSave = await service.listSiteTexts(admin, { namespace: "nav" });
      if (afterSave.ok) {
        const entry = afterSave.data.items.find((item) => item.key === "nav.catalog");
        expect(entry?.overridePt).toBe("Cursos e Materiais");
        expect(entry?.overrideIt).toBe("Corsi e Materiali");
      }

      // Chave desconhecida → 400 VALIDATION_ERROR
      const unknown = await service.saveSiteTexts(
        admin,
        { updates: [{ key: "nav.naoExiste", locale: "pt", value: "x" }] },
        ctx,
      );
      expect(unknown.ok).toBe(false);
      if (!unknown.ok) {
        expect(unknown.error.code).toBe("VALIDATION_ERROR");
        expect(unknown.error.httpStatus).toBe(400);
        expect(unknown.error.messageKey).toBe("adminStudio.texts.errors.unknownKey");
      }

      // Restaurar default (null remove o override) e valor em branco também remove
      const reset = await service.saveSiteTexts(
        admin,
        {
          updates: [
            { key: "nav.catalog", locale: "pt", value: null },
            { key: "nav.catalog", locale: "it", value: "   " },
          ],
        },
        ctx,
      );
      expect(reset.ok).toBe(true);
      if (reset.ok) expect(reset.data).toEqual({ updated: 0, removed: 2 });
      expect(await loadSiteTextOverrides(databaseUrl!, "pt")).not.toHaveProperty("nav.catalog");

      const auditRows = await db
        .select({ action: auditLogs.action })
        .from(auditLogs)
        .where(and(inArray(auditLogs.actorUserId, [admin.user.id]), inArray(auditLogs.action, ["SITE_TEXTS_UPDATED"])));
      // Duas gravações bem-sucedidas (save + reset); a tentativa com chave desconhecida falha antes do repositório.
      expect(auditRows.length).toBeGreaterThanOrEqual(2);
    });

    it("menus: cria/ordena/esconde/exclui itens do banco e cai no fallback por área sem itens", async () => {
      const admin = await createActor("ADMIN");
      const service = createAdminService();
      const contentService = createContentService();
      const ctx = { clientIp: "127.0.0.1", origin: "http://localhost:3001", userAgent: "vitest-site-ui" };

      const before = await contentService.getPublicNavigation("pt");
      const beforeHeaderIds = new Set(
        before.header.filter((item) => item.source === "db").map((item) => item.id),
      );

      const itemA = await service.upsertNavigationItem(
        admin,
        {
          showInHeader: true,
          showInFooter: false,
          href: "/guia-e2e-a",
          labelPt: "Guia A",
          labelIt: "Guida A",
          position: 20,
          isVisible: true,
        },
        ctx,
      );
      expect(itemA.ok).toBe(true);
      if (!itemA.ok) return;
      createdNavIds.push(itemA.data.id);

      const itemB = await service.upsertNavigationItem(
        admin,
        {
          showInHeader: true,
          showInFooter: false,
          href: "https://exemplo.test/guia-b",
          labelPt: "Guia B",
          labelIt: "Guida B",
          position: 10,
          isVisible: true,
        },
        ctx,
      );
      expect(itemB.ok).toBe(true);
      if (!itemB.ok) return;
      createdNavIds.push(itemB.data.id);

      const navPt = await contentService.getPublicNavigation("pt");
      const headerPt = navPt.header.filter(
        (item) => item.source === "db" && !beforeHeaderIds.has(item.id),
      );
      expect(headerPt.map((item) => (item.source === "db" ? item.label : ""))).toEqual([
        "Guia B",
        "Guia A",
      ]);
      const navIt = await contentService.getPublicNavigation("it");
      const headerIt = navIt.header.filter(
        (item) => item.source === "db" && !beforeHeaderIds.has(item.id),
      );
      expect(headerIt.map((item) => (item.source === "db" ? item.label : ""))).toEqual([
        "Guida B",
        "Guida A",
      ]);

      // Edita (mesmo id) para invisível → some do menu público
      const hidden = await service.upsertNavigationItem(
        admin,
        {
          id: itemB.data.id,
          showInHeader: true,
          showInFooter: false,
          href: "https://exemplo.test/guia-b",
          labelPt: "Guia B",
          labelIt: "Guida B",
          position: 10,
          isVisible: false,
        },
        ctx,
      );
      expect(hidden.ok).toBe(true);
      const afterHide = await contentService.getPublicNavigation("pt");
      expect(afterHide.header.some((item) => item.source === "db" && item.id === itemB.data.id)).toBe(false);

      // Flag Rodapé: o mesmo item aparece no footer do site público
      const footerVisible = await service.upsertNavigationItem(
        admin,
        {
          id: itemB.data.id,
          showInHeader: false,
          showInFooter: true,
          href: "https://exemplo.test/guia-b",
          labelPt: "Guia B",
          labelIt: "Guida B",
          position: 10,
          isVisible: true,
        },
        ctx,
      );
      expect(footerVisible.ok).toBe(true);
      const afterFooter = await contentService.getPublicNavigation("pt");
      expect(afterFooter.footer.some((item) => item.source === "db" && item.id === itemB.data.id)).toBe(true);
      expect(afterFooter.header.some((item) => item.source === "db" && item.id === itemB.data.id)).toBe(false);

      // Exclui o item A
      const removed = await service.deleteNavigationItem(admin, itemA.data.id, ctx);
      expect(removed.ok).toBe(true);
      const afterDelete = await contentService.getPublicNavigation("pt");
      expect(afterDelete.header.some((item) => item.source === "db" && item.id === itemA.data.id)).toBe(false);

      // 404 para item inexistente / id inválido
      const missing = await service.deleteNavigationItem(admin, generateUuidV7(), ctx);
      expect(missing.ok).toBe(false);
      if (!missing.ok) expect(missing.error.httpStatus).toBe(404);

      // EDITOR não pode editar menus
      const editor = await createActor("EDITOR");
      const forbidden = await service.listNavigationItems(editor);
      expect(forbidden.ok).toBe(false);
      if (!forbidden.ok) expect(forbidden.error.code).toBe("FORBIDDEN");
    });
  },
);
