import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import { ContentService } from "@/application/content/content.service";
import { DEFAULT_UI_THEME, UI_THEME_SETTING_KEY } from "@/domain/content/theme";
import type { UiThemeConfig } from "@/domain/content/types";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";
import { ok } from "@/domain/shared/result";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { buildThemeCss } from "@/infrastructure/content/theme-css";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { PgContentRepository } from "@/infrastructure/content/pg-content.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { auditLogs, mediaAssets, siteSettings, users } from "@/infrastructure/db/schema";
import { PgRateLimiterAdapter } from "@/infrastructure/identity/pg-rate-limiter.adapter";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";

const databaseUrl = process.env.DATABASE_URL;

const LOGO_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 32" width="120" height="32"><title>Júlia Pontes</title><g fill="#8E3524"><path d="M0 0h120v32H0z"/></g></svg>';

const CUSTOM_THEME: UiThemeConfig = {
  ...DEFAULT_UI_THEME,
  public: {
    ...DEFAULT_UI_THEME.public,
    light: { ...DEFAULT_UI_THEME.public.light, brandPrimary: "#0055aa" },
  },
  fonts: { serif: "source-serif-4", sans: "ibm-plex-sans" },
};

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — aparência configurável (tema + marca, item 4 do PO)",
  () => {
    const createdUserIds: string[] = [];
    const createdMediaAssetIds: string[] = [];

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

    async function resetThemeSetting(): Promise<void> {
      const { db } = getDb(databaseUrl!);
      await db.delete(siteSettings).where(eq(siteSettings.key, UI_THEME_SETTING_KEY));
    }

    async function createActor(
      role: UserRole,
      twoFactorVerified = role === "ADMIN",
    ): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const id = generateUuidV7();
      const email = `theme-${role.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@juliapontes.test`;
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
        await db.delete(siteSettings).where(eq(siteSettings.key, UI_THEME_SETTING_KEY));
        if (createdMediaAssetIds.length > 0) {
          await db.delete(mediaAssets).where(inArray(mediaAssets.id, createdMediaAssetIds));
        }
        if (createdUserIds.length > 0) {
          await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
          await db.delete(users).where(inArray(users.id, createdUserIds));
        }
        await closeDb();
      }
    });

    it("RBAC, defaults, save com contraste válido, leitura pública, CSS dinâmico e auditoria", async () => {
      const { db } = getDb(databaseUrl!);
      await resetThemeSetting();

      const admin = await createActor("ADMIN");
      const editor = await createActor("EDITOR");
      const service = createAdminService();
      const contentService = createContentService();
      const ctx = { clientIp: "127.0.0.1", origin: "http://localhost:3001", userAgent: "vitest-theme" };

      // RBAC: content:manage_site_ui é ADMIN com 2FA — EDITOR é negado nas duas pontas.
      const deniedRead = await service.getUiThemeSettings(editor);
      expect(deniedRead.ok).toBe(false);
      if (!deniedRead.ok) expect(deniedRead.error.code).toBe("FORBIDDEN");
      const deniedSave = await service.saveUiThemeSettings(editor, CUSTOM_THEME, ctx);
      expect(deniedSave.ok).toBe(false);
      if (!deniedSave.ok) expect(deniedSave.error.code).toBe("FORBIDDEN");

      // Sem linha em site_settings → tema padrão (espelho de tokens.css).
      const initial = await service.getUiThemeSettings(admin);
      expect(initial.ok).toBe(true);
      if (!initial.ok) return;
      expect(initial.data).toEqual(DEFAULT_UI_THEME);
      expect(await contentService.getUiTheme()).toEqual(DEFAULT_UI_THEME);

      // Salva tema customizado (brandPrimary clara #0055AA → normalizado em minúsculas).
      const saved = await service.saveUiThemeSettings(admin, CUSTOM_THEME, ctx);
      expect(saved.ok).toBe(true);
      if (!saved.ok) return;
      expect(saved.data.public.light.brandPrimary).toBe("#0055aa");

      const afterSave = await service.getUiThemeSettings(admin);
      expect(afterSave.ok).toBe(true);
      if (afterSave.ok) expect(afterSave.data.public.light.brandPrimary).toBe("#0055aa");

      // Leitura pública (layout/SiteHeader) enxerga o tema salvo e o CSS reflete a cor.
      const publicTheme = await contentService.getUiTheme();
      expect(publicTheme.public.light.brandPrimary).toBe("#0055aa");
      expect(buildThemeCss(publicTheme)).toContain("--color-brand-primary:#0055aa");

      // Auditoria registrada com metadata segura (sem o objeto inteiro do tema).
      const audits = await db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.actorUserId, admin.user.id), eq(auditLogs.action, "UI_THEME_UPDATED")));
      expect(audits.length).toBe(1);
      expect(audits[0]?.resourceType).toBe("site_settings");

      // Contraste insuficiente (amarelo sobre o canvas claro) → 422 com lista de pares violados.
      const broken: UiThemeConfig = {
        ...CUSTOM_THEME,
        public: {
          ...CUSTOM_THEME.public,
          light: { ...CUSTOM_THEME.public.light, primary: "#ffff00" },
        },
      };
      const rejected = await service.saveUiThemeSettings(admin, broken, ctx);
      expect(rejected.ok).toBe(false);
      if (!rejected.ok) {
        expect(rejected.error.code).toBe("VALIDATION_ERROR");
        expect(rejected.error.httpStatus).toBe(422);
        expect(rejected.error.messageKey).toBe("adminStudio.appearance.errors.contrast");
        const violations = rejected.error.details?.violations as
          | ReadonlyArray<{ theme: string; pair: string; ratio: number; min: number }>
          | undefined;
        expect(Array.isArray(violations)).toBe(true);
        const pair = violations?.find((v) => v.theme === "light" && v.pair === "primary×canvas");
        expect(pair).toBeDefined();
        expect(pair?.min).toBe(4.5);
        expect(pair?.ratio).toBeLessThan(4.5);
      }
      // O tema salvo anteriormente permanece intacto após a recusa.
      expect(await contentService.getUiTheme()).toEqual({
        ...CUSTOM_THEME,
        public: {
          ...CUSTOM_THEME.public,
          light: { ...CUSTOM_THEME.public.light, brandPrimary: "#0055aa" },
        },
      });

      // Restaurar o padrão grava o DEFAULT e a leitura pública volta ao original.
      const restored = await service.saveUiThemeSettings(admin, DEFAULT_UI_THEME, ctx);
      expect(restored.ok).toBe(true);
      expect(await contentService.getUiTheme()).toEqual(DEFAULT_UI_THEME);
    });

    it("marca: SVG é sanitizado no upload, vira público quando referenciado pelo tema e assets inválidos são recusados", async () => {
      const { db } = getDb(databaseUrl!);
      await resetThemeSetting();

      const admin = await createActor("ADMIN");
      const service = createAdminService();
      const ctx = { clientIp: "127.0.0.1", origin: "http://localhost:3001", userAgent: "vitest-theme-brand" };
      const encoder = new TextEncoder();

      // 1. Upload de SVG válido → persistido como image/svg+xml (sem passar pelo sharp/WebP).
      const uploaded = await service.uploadMediaAsset(
        admin,
        { bytes: encoder.encode(LOGO_SVG), altPt: "Logotipo Júlia Pontes", originalName: "logo.svg" },
        ctx,
      );
      expect(uploaded.ok).toBe(true);
      if (!uploaded.ok) return;
      createdMediaAssetIds.push(uploaded.data.id);
      expect(uploaded.data.mimeType).toBe("image/svg+xml");
      expect(uploaded.data.fileName.endsWith(".svg")).toBe(true);

      // 2. SVG com script é recusado (400) e nada é persistido.
      const malicious = await service.uploadMediaAsset(
        admin,
        {
          bytes: encoder.encode(`${LOGO_SVG}<script>alert(1)</script>`),
          altPt: "Logo inválido",
          originalName: "evil.svg",
        },
        ctx,
      );
      expect(malicious.ok).toBe(false);
      if (!malicious.ok) {
        expect(malicious.error.code).toBe("VALIDATION_ERROR");
        expect(malicious.error.messageKey).toBe("adminStudio.errors.invalidSvg");
      }

      // 3. Asset ainda não referenciado por conteúdo publicado → 404 na rota pública.
      const beforeRef = await service.getPublicMediaAssetBytes(uploaded.data.id);
      expect(beforeRef.ok).toBe(false);

      // 4. Asset inexistente no tema → 400 (não grava referência quebrada).
      const missingAssetTheme: UiThemeConfig = {
        ...DEFAULT_UI_THEME,
        brand: { ...DEFAULT_UI_THEME.brand, logoLightAssetId: generateUuidV7() },
      };
      const missing = await service.saveUiThemeSettings(admin, missingAssetTheme, ctx);
      expect(missing.ok).toBe(false);
      if (!missing.ok) {
        expect(missing.error.code).toBe("VALIDATION_ERROR");
        expect(missing.error.messageKey).toBe("adminStudio.appearance.errors.assetNotFound");
      }

      // 5. Asset acima de 1 MB (linha sintética) → 400 assetTooLarge.
      const bigId = generateUuidV7();
      await db.insert(mediaAssets).values({
        id: bigId,
        kind: "IMAGE",
        sourceProvider: "UPLOAD",
        r2ObjectKey: `media/test/${bigId}.webp`,
        fileName: `grande-${bigId.slice(-8)}.webp`,
        mimeType: "image/webp",
        fileSizeBytes: 1024 * 1024 + 1,
        altPt: "Imagem grande",
      });
      createdMediaAssetIds.push(bigId);
      const bigTheme: UiThemeConfig = {
        ...DEFAULT_UI_THEME,
        brand: { ...DEFAULT_UI_THEME.brand, faviconAssetId: bigId },
      };
      const tooLarge = await service.saveUiThemeSettings(admin, bigTheme, ctx);
      expect(tooLarge.ok).toBe(false);
      if (!tooLarge.ok) {
        expect(tooLarge.error.code).toBe("VALIDATION_ERROR");
        expect(tooLarge.error.messageKey).toBe("adminStudio.appearance.errors.assetTooLarge");
      }

      // 6. Tema com logo e favicon apontando para o SVG salvo → asset passa a ser público.
      const brandTheme: UiThemeConfig = {
        ...DEFAULT_UI_THEME,
        brand: {
          logoLightAssetId: uploaded.data.id,
          logoDarkAssetId: null,
          logoAltPt: "Júlia Pontes",
          logoAltIt: "Júlia Pontes",
          faviconAssetId: uploaded.data.id,
        },
      };
      const brandSaved = await service.saveUiThemeSettings(admin, brandTheme, ctx);
      expect(brandSaved.ok).toBe(true);

      const publicAsset = await service.getPublicMediaAssetBytes(uploaded.data.id);
      expect(publicAsset.ok).toBe(true);
      if (publicAsset.ok) {
        expect(publicAsset.data.mimeType).toBe("image/svg+xml");
        const text = new TextDecoder().decode(publicAsset.data.bytes);
        expect(text).toContain("<svg");
        expect(text).not.toContain("<script");
      }

      // 7. Remove a referência (tema padrão) → asset volta a responder 404 na rota pública.
      await service.saveUiThemeSettings(admin, DEFAULT_UI_THEME, ctx);
      const afterUnref = await service.getPublicMediaAssetBytes(uploaded.data.id);
      expect(afterUnref.ok).toBe(false);
    });
  },
);
