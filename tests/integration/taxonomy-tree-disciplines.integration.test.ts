import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { TaxonomyService } from "@/application/taxonomy/taxonomy.service";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  auditLogs,
  categories,
  disciplines,
  entityDisciplines,
  users,
} from "@/infrastructure/db/schema";
import { PgTaxonomyRepository } from "@/infrastructure/taxonomy/pg-taxonomy.repository";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — taxonomia em árvore (parent_id) e disciplinas N-N (issue #109)",
  () => {
    const createdUserIds: string[] = [];
    const createdCategoryIds: string[] = [];
    const createdDisciplineIds: string[] = [];
    const createdEntityIds: string[] = [];

    function suffix(): string {
      return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    }

    async function createActor(
      role: "ADMIN" | "EDITOR",
      twoFactorVerified: boolean,
    ): Promise<AuthenticatedActor> {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const id = generateUuidV7(now.getTime());
      const email = `tax-tree-${role.toLowerCase()}-${suffix()}@juliapontes.test`;
      await db.insert(users).values({
        id,
        name: `Usuario Taxonomia ${role}`,
        email,
        role,
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(id);
      return {
        sessionId: generateUuidV7(now.getTime()),
        twoFactorEnabled: role === "ADMIN",
        twoFactorVerifiedAt: twoFactorVerified ? now : null,
        user: {
          id,
          name: `Usuario Taxonomia ${role}`,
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

    function createService(): TaxonomyService {
      return new TaxonomyService(new PgTaxonomyRepository(databaseUrl!), {
        now: () => new Date(),
      });
    }

    afterAll(async () => {
      const { db } = getDb(databaseUrl!);
      if (createdEntityIds.length > 0) {
        await db
          .delete(entityDisciplines)
          .where(inArray(entityDisciplines.entityId, createdEntityIds));
      }
      if (createdCategoryIds.length > 0) {
        await db.delete(categories).where(inArray(categories.id, createdCategoryIds));
      }
      if (createdDisciplineIds.length > 0) {
        await db.delete(disciplines).where(inArray(disciplines.id, createdDisciplineIds));
      }
      if (createdUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
      await closeDb();
    });

    it("move categorias na árvore: descendente → 422, irmã/raiz → 200, com audit_logs", async () => {
      const service = createService();
      const admin = await createActor("ADMIN", true);
      const tag = suffix();
      const base = { namePt: "Categoria Árvore", nameIt: "Categoria Albero", position: 1 };

      const rootRes = await service.upsertCategory(admin, { ...base, slug: `cat-root-${tag}` });
      expect(rootRes.ok).toBe(true);
      if (!rootRes.ok) return;
      createdCategoryIds.push(rootRes.data.id);
      expect(rootRes.data.parentId).toBeNull();

      const childRes = await service.upsertCategory(admin, {
        ...base,
        slug: `cat-child-${tag}`,
        parentId: rootRes.data.id,
      });
      expect(childRes.ok).toBe(true);
      if (!childRes.ok) return;
      createdCategoryIds.push(childRes.data.id);
      expect(childRes.data.parentId).toBe(rootRes.data.id);

      const grandchildRes = await service.upsertCategory(admin, {
        ...base,
        slug: `cat-grand-${tag}`,
        parentId: childRes.data.id,
      });
      expect(grandchildRes.ok).toBe(true);
      if (!grandchildRes.ok) return;
      createdCategoryIds.push(grandchildRes.data.id);

      // Snapshot expõe parentId
      const snap = await service.getSnapshot(admin);
      expect(snap.ok).toBe(true);
      if (snap.ok) {
        const row = snap.data.categories.find((c) => c.id === grandchildRes.data.id);
        expect(row?.parentId).toBe(childRes.data.id);
      }

      // Mover raiz para descendente → 422 e nada muda no banco
      const cycleRes = await service.setCategoryParent(admin, rootRes.data.id, grandchildRes.data.id);
      expect(cycleRes.ok).toBe(false);
      if (!cycleRes.ok) {
        expect(cycleRes.error.code).toBe("VALIDATION_ERROR");
        expect(cycleRes.error.httpStatus).toBe(422);
        expect(cycleRes.error.messageKey).toBe("adminStudio.errors.categoryCycle");
      }
      const { db } = getDb(databaseUrl!);
      const [rootRow] = await db
        .select({ parentId: categories.parentId })
        .from(categories)
        .where(eq(categories.id, rootRes.data.id));
      expect(rootRow?.parentId).toBeNull();

      // Mover neto para a raiz → ok
      const toRoot = await service.setCategoryParent(admin, grandchildRes.data.id, null);
      expect(toRoot.ok).toBe(true);
      if (toRoot.ok) expect(toRoot.data.parentId).toBeNull();

      // Mover neto para a irmã (child) → ok
      const toSibling = await service.setCategoryParent(admin, grandchildRes.data.id, childRes.data.id);
      expect(toSibling.ok).toBe(true);
      if (toSibling.ok) expect(toSibling.data.parentId).toBe(childRes.data.id);

      // Mãe inexistente → 422; categoria inexistente → 404
      const missingParent = await service.setCategoryParent(
        admin,
        grandchildRes.data.id,
        generateUuidV7(),
      );
      expect(missingParent.ok).toBe(false);
      if (!missingParent.ok) {
        expect(missingParent.error.httpStatus).toBe(422);
        expect(missingParent.error.messageKey).toBe("adminStudio.errors.parentCategoryNotFound");
      }
      const missingCategory = await service.setCategoryParent(admin, generateUuidV7(), null);
      expect(missingCategory.ok).toBe(false);
      if (!missingCategory.ok) expect(missingCategory.error.code).toBe("NOT_FOUND");

      // audit_logs gravado na mesma transação
      const auditRows = await db
        .select({ action: auditLogs.action, resourceId: auditLogs.resourceId })
        .from(auditLogs)
        .where(and(eq(auditLogs.actorUserId, admin.user.id), eq(auditLogs.action, "TAXONOMY_CATEGORY_MOVED")));
      expect(auditRows.some((row) => row.resourceId === grandchildRes.data.id)).toBe(true);
    });

    it("CHECK categories_parent_not_self impede parent_id = id no banco", async () => {
      const service = createService();
      const admin = await createActor("ADMIN", true);
      const tag = suffix();
      const res = await service.upsertCategory(admin, {
        slug: `cat-check-${tag}`,
        namePt: "Categoria Check",
        nameIt: "Categoria Check",
        position: 1,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      createdCategoryIds.push(res.data.id);

      const { db } = getDb(databaseUrl!);
      await expect(
        db.update(categories).set({ parentId: res.data.id }).where(eq(categories.id, res.data.id)),
      ).rejects.toThrow();
    });

    it("entity_disciplines: substitui conjunto N-N com enum estendido, valida disciplina e grava auditoria", async () => {
      const service = createService();
      const admin = await createActor("ADMIN", true);
      const tag = suffix();

      const d1 = await service.upsertDiscipline(admin, {
        slug: `disc-tree-a-${tag}`,
        namePt: "Disciplina A",
        nameIt: "Disciplina A",
        position: 1,
        isActive: true,
      });
      const d2 = await service.upsertDiscipline(admin, {
        slug: `disc-tree-b-${tag}`,
        namePt: "Disciplina B",
        nameIt: "Disciplina B",
        position: 2,
        isActive: true,
      });
      expect(d1.ok && d2.ok).toBe(true);
      if (!d1.ok || !d2.ok) return;
      createdDisciplineIds.push(d1.data.id, d2.data.id);

      const lessonId = generateUuidV7();
      const courseId = generateUuidV7();
      createdEntityIds.push(lessonId, courseId);

      const setRes = await service.setEntityDisciplines(admin, "LESSON", lessonId, [
        d1.data.id,
        d2.data.id,
        d1.data.id,
      ]);
      expect(setRes.ok).toBe(true);

      const got = await service.getEntityDisciplines(admin, "LESSON", lessonId);
      expect(got.ok).toBe(true);
      if (got.ok) expect([...got.data].sort()).toEqual([d1.data.id, d2.data.id].sort());

      // Substituir o conjunto (remove d1)
      expect((await service.setEntityDisciplines(admin, "LESSON", lessonId, [d2.data.id])).ok).toBe(true);
      const gotAfter = await service.getEntityDisciplines(admin, "LESSON", lessonId);
      if (gotAfter.ok) expect(gotAfter.data).toEqual([d2.data.id]);

      // Enum estendido aceita COURSE/MODULE/FORMATION
      expect((await service.setEntityDisciplines(admin, "COURSE", courseId, [d1.data.id])).ok).toBe(true);
      const courseDiscs = await service.getEntityDisciplines(admin, "COURSE", courseId);
      if (courseDiscs.ok) expect(courseDiscs.data).toEqual([d1.data.id]);

      // Disciplina inexistente → 422 e conjunto anterior preservado
      const invalid = await service.setEntityDisciplines(admin, "LESSON", lessonId, [generateUuidV7()]);
      expect(invalid.ok).toBe(false);
      if (!invalid.ok) {
        expect(invalid.error.httpStatus).toBe(422);
        expect(invalid.error.messageKey).toBe("adminStudio.errors.disciplineNotFound");
      }
      const gotPreserved = await service.getEntityDisciplines(admin, "LESSON", lessonId);
      if (gotPreserved.ok) expect(gotPreserved.data).toEqual([d2.data.id]);

      // Limpar vínculos
      expect((await service.setEntityDisciplines(admin, "LESSON", lessonId, [])).ok).toBe(true);
      const cleared = await service.getEntityDisciplines(admin, "LESSON", lessonId);
      if (cleared.ok) expect(cleared.data).toEqual([]);

      const { db } = getDb(databaseUrl!);
      const auditRows = await db
        .select({ action: auditLogs.action, resourceId: auditLogs.resourceId })
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.actorUserId, admin.user.id),
            eq(auditLogs.action, "TAXONOMY_ENTITY_DISCIPLINES_UPDATED"),
          ),
        );
      expect(auditRows.some((row) => row.resourceId === lessonId)).toBe(true);
    });

    it("RBAC: EDITOR é negado (403) em toda a gestão de taxonomia; ADMIN sem 2FA recebe TWO_FACTOR_REQUIRED", async () => {
      const service = createService();
      const admin = await createActor("ADMIN", true);
      const adminNo2fa = await createActor("ADMIN", false);
      const editor = await createActor("EDITOR", false);
      const tag = suffix();

      const cat = await service.upsertCategory(admin, {
        slug: `cat-rbac-${tag}`,
        namePt: "Categoria RBAC",
        nameIt: "Categoria RBAC",
        position: 1,
      });
      expect(cat.ok).toBe(true);
      if (!cat.ok) return;
      createdCategoryIds.push(cat.data.id);

      const editorMove = await service.setCategoryParent(editor, cat.data.id, null);
      expect(editorMove.ok).toBe(false);
      if (!editorMove.ok) expect(editorMove.error.code).toBe("FORBIDDEN");

      const no2faMove = await service.setCategoryParent(adminNo2fa, cat.data.id, null);
      expect(no2faMove.ok).toBe(false);
      if (!no2faMove.ok) expect(no2faMove.error.code).toBe("TWO_FACTOR_REQUIRED");

      const entityId = generateUuidV7();
      createdEntityIds.push(entityId);
      const editorSet = await service.setEntityDisciplines(editor, "MODULE", entityId, []);
      expect(editorSet.ok).toBe(false);
      if (!editorSet.ok) expect(editorSet.error.code).toBe("FORBIDDEN");

      // Leitura do snapshot continua liberada para EDITOR (formulários de conteúdo)
      const editorSnap = await service.getSnapshot(editor);
      expect(editorSnap.ok).toBe(true);
    });
  },
);
