// Spec: docs/specs/estudio-v3-fase-g-area-gratuita.md
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import { AssessmentsService } from "@/application/assessments/assessments.service";
import { FormationsService } from "@/application/teaching/formations.service";
import { ModulesService } from "@/application/teaching/modules.service";
import { TaxonomyService } from "@/application/taxonomy/taxonomy.service";
import { freeAreaTodayIso } from "@/domain/content/free-area";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { PgAdminRepository } from "@/infrastructure/admin/pg-admin.repository";
import { PgAssessmentsRepository } from "@/infrastructure/assessments/pg-assessments.repository";
import { listUnifiedFreeAreaItems } from "@/infrastructure/content/free-area-aggregator";
import { PgContentRepository } from "@/infrastructure/content/pg-content.repository";
import { closeDb, getDb } from "@/infrastructure/db/client";
import {
  assessments,
  auditLogs,
  courses,
  formations,
  lessons,
  modules,
  products,
  supportMaterials,
  users,
} from "@/infrastructure/db/schema";
import { SharpImageOptimizerAdapter } from "@/infrastructure/media/sharp-image-optimizer.adapter";
import { StockMediaHttpAdapter } from "@/infrastructure/media/stock-media.adapter";
import { AesSecretCipherAdapter } from "@/infrastructure/security/aes-secret-cipher.adapter";
import { CloudflareR2StorageAdapter } from "@/infrastructure/storage/r2-storage.adapter";
import { PgTaxonomyRepository } from "@/infrastructure/taxonomy/pg-taxonomy.repository";
import { PgTeachingRepository } from "@/infrastructure/teaching/pg-teaching.repository";

const databaseUrl = process.env.DATABASE_URL;
const drizzleDir = resolve(import.meta.dirname, "../../drizzle");
const metaDir = join(drizzleDir, "meta");
const MIGRATION_TAG = "0029_ensino_free_area_flags";

/** Entidades que ganham `is_free_area` + `free_area_until` (FR-001). */
const ENTITIES_WITH_BOTH_FLAGS = ["courses", "modules", "lessons", "formations"] as const;
/** Entidades que já têm `is_free_area` e ganham só `free_area_until` (FR-001). */
const ENTITIES_WITH_UNTIL_ONLY = ["support_materials", "assessments"] as const;

interface ColumnRow {
  readonly table_name: string;
  readonly column_name: string;
  readonly data_type: string;
  readonly is_nullable: string;
  readonly column_default: string | null;
}

/**
 * Lê as colunas das 6 tabelas de Ensino no schema atual do PostgreSQL.
 *
 * @param pool Pool `pg` conectado ao banco da suíte de integração.
 * @returns Mapa `tabela → coluna → metadados` (data_type, is_nullable, column_default).
 * @throws Propaga erro do PostgreSQL em falha de consulta.
 * @example
 * const columns = await ensinoColumns(pool);
 * columns.get("courses")?.get("is_free_area")?.data_type; // => "boolean"
 */
async function ensinoColumns(
  pool: { query: (sql: string, params?: unknown[]) => Promise<{ rows: ColumnRow[] }> },
): Promise<Map<string, Map<string, ColumnRow>>> {
  const tables = [...ENTITIES_WITH_BOTH_FLAGS, ...ENTITIES_WITH_UNTIL_ONLY];
  const result = await pool.query(
    `SELECT table_name, column_name, data_type, is_nullable, column_default
       FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = ANY($1::text[])`,
    [tables],
  );
  const byTable = new Map<string, Map<string, ColumnRow>>();
  for (const row of result.rows) {
    const table = byTable.get(row.table_name) ?? new Map<string, ColumnRow>();
    table.set(row.column_name, row);
    byTable.set(row.table_name, table);
  }
  return byTable;
}

/**
 * Lê o SQL da migração G1 (localizada pelo nome do arquivo `0029_ensino_free_area_flags.sql`).
 *
 * @returns Instruções SQL individuais (vazio quando o arquivo ainda não existe — RED).
 * @throws Propaga erro de leitura do arquivo quando presente.
 * @example
 * const statements = freeAreaMigrationStatements();
 */
function freeAreaMigrationStatements(): readonly string[] {
  const file = join(drizzleDir, `${MIGRATION_TAG}.sql`);
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("--> statement-breakpoint")
    .map((statement) =>
      statement
        .split("\n")
        .filter((line) => !line.trimStart().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter((statement) => statement.length > 0);
}

afterAll(async () => {
  if (databaseUrl) await closeDb();
});

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — flags da Área Gratuita no Ensino (FR-001, migração 0029)",
  () => {
    // FR-001
    it("courses, modules, lessons e formations têm is_free_area boolean NOT NULL DEFAULT false e free_area_until date nullable", async () => {
      const { pool } = getDb(databaseUrl!);
      const columns = await ensinoColumns(pool);

      for (const table of ENTITIES_WITH_BOTH_FLAGS) {
        const tableColumns = columns.get(table);
        expect(tableColumns, `tabela ${table} ausente no banco`).toBeDefined();
        expect(tableColumns?.get("is_free_area"), `${table}.is_free_area ausente`).toMatchObject({
          data_type: "boolean",
          is_nullable: "NO",
        });
        expect(tableColumns?.get("is_free_area")?.column_default, `${table}.is_free_area default`).toBe("false");
        expect(tableColumns?.get("free_area_until"), `${table}.free_area_until ausente`).toMatchObject({
          data_type: "date",
          is_nullable: "YES",
        });
      }
    });

    // FR-001
    it("support_materials e assessments ganham free_area_until date nullable e mantêm is_free_area boolean NOT NULL", async () => {
      const { pool } = getDb(databaseUrl!);
      const columns = await ensinoColumns(pool);

      for (const table of ENTITIES_WITH_UNTIL_ONLY) {
        const tableColumns = columns.get(table);
        expect(tableColumns, `tabela ${table} ausente no banco`).toBeDefined();
        expect(tableColumns?.get("free_area_until"), `${table}.free_area_until ausente`).toMatchObject({
          data_type: "date",
          is_nullable: "YES",
        });
        expect(tableColumns?.get("is_free_area"), `${table}.is_free_area (já existente) ausente`).toMatchObject({
          data_type: "boolean",
          is_nullable: "NO",
        });
      }
    });

    // FR-001
    it("migração 0029 é sequencial (journal + snapshot encadeado) e aditiva (só ADD COLUMN das flags)", () => {
      const journal = JSON.parse(readFileSync(join(metaDir, "_journal.json"), "utf8")) as {
        entries: ReadonlyArray<{ idx: number; tag: string }>;
      };
      const last = journal.entries.at(-1);
      expect(last, "entrada 0029 ausente no _journal.json").toMatchObject({ idx: 29, tag: MIGRATION_TAG });

      const snapshotFile = join(metaDir, "0029_snapshot.json");
      expect(existsSync(snapshotFile), "snapshot 0029 ausente").toBe(true);
      const previous = JSON.parse(readFileSync(join(metaDir, "0028_snapshot.json"), "utf8")) as { id: string };
      const snapshot = JSON.parse(readFileSync(snapshotFile, "utf8")) as { prevId: string };
      expect(snapshot.prevId, "snapshot 0029 deve encadear o 0028").toBe(previous.id);

      const statements = freeAreaMigrationStatements();
      const expectedAddColumns = [
        ...ENTITIES_WITH_BOTH_FLAGS.flatMap((table) => [
          `${table}.is_free_area`,
          `${table}.free_area_until`,
        ]),
        ...ENTITIES_WITH_UNTIL_ONLY.map((table) => `${table}.free_area_until`),
      ];
      for (const target of expectedAddColumns) {
        const [table, column] = target.split(".");
        const pattern = new RegExp(
          `^ALTER TABLE "(?:public"\\.)?\"?${table}"? ADD COLUMN "${column}" (?:boolean DEFAULT false NOT NULL|date);$`,
          "u",
        );
        expect(
          statements.some((statement) => pattern.test(statement)),
          `instrução ADD COLUMN de ${target} ausente na migração 0029`,
        ).toBe(true);
      }
      expect(statements.join("\n")).not.toMatch(/\b(?:DROP|DELETE|TRUNCATE|UPDATE)\b/iu);
    });
  },
);

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — Área Gratuita: flags + validade nas 7 entidades e agregador público (FR-002/FR-003/FR-004)",
  () => {
    const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const createdUserIds: string[] = [];
    const createdProductIds: string[] = [];
    const createdFormationIds: string[] = [];
    const createdModuleIds: string[] = [];
    const createdLessonIds: string[] = [];
    const createdMaterialIds: string[] = [];
    const createdAssessmentIds: string[] = [];

    const clock = { now: () => new Date() };
    const teachingRepo = new PgTeachingRepository(databaseUrl ?? "");
    const formationsService = new FormationsService({ repo: teachingRepo, clock });
    const modulesService = new ModulesService({ repo: teachingRepo, clock });
    const taxonomyService = new TaxonomyService(new PgTaxonomyRepository(databaseUrl ?? ""), clock);
    const assessmentsService = new AssessmentsService(
      new PgAssessmentsRepository(databaseUrl ?? ""),
      clock,
    );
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
      cipher: new AesSecretCipherAdapter({
        encryptionKey: "dev_only_integration_encryption_key_min_32_chars",
        sessionSecret: "dev_only_integration_session_secret_min_32_chars",
      }),
      clock,
      envMediaKeys: {},
      resendConfigured: false,
    });
    const contentRepo = new PgContentRepository(databaseUrl ?? "");

    // "Hoje" da Área Gratuita = dia civil em São Paulo (mesma referência do SQL do agregador).
    const today = freeAreaTodayIso();
    const shiftDate = (key: string, days: number): string => {
      const [y, m, d] = key.split("-").map(Number);
      return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days)).toISOString().slice(0, 10);
    };
    const yesterday = shiftDate(today, -1);
    const tomorrow = shiftDate(today, 1);

    let admin: AuthenticatedActor;

    beforeAll(async () => {
      const { db } = getDb(databaseUrl!);
      const now = new Date();
      const userId = generateUuidV7();
      const email = `free-area-${runId}@juliapontes.test`;
      await db.insert(users).values({
        id: userId,
        name: "Admin Área Gratuita",
        email,
        role: "ADMIN",
        preferredLocale: "pt",
        emailVerifiedAt: now,
      });
      createdUserIds.push(userId);
      admin = {
        sessionId: generateUuidV7(),
        twoFactorEnabled: true,
        twoFactorVerifiedAt: now,
        user: {
          id: userId,
          name: "Admin Área Gratuita",
          email,
          passwordHash: null,
          emailVerifiedAt: now,
          role: "ADMIN",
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
    });

    afterAll(async () => {
      const { db } = getDb(databaseUrl!);
      if (createdUserIds.length > 0) {
        await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, createdUserIds));
      }
      if (createdAssessmentIds.length > 0) {
        await db.delete(assessments).where(inArray(assessments.id, createdAssessmentIds));
      }
      if (createdMaterialIds.length > 0) {
        await db.delete(supportMaterials).where(inArray(supportMaterials.id, createdMaterialIds));
      }
      if (createdLessonIds.length > 0) {
        await db.delete(lessons).where(inArray(lessons.id, createdLessonIds));
      }
      if (createdModuleIds.length > 0) {
        await db.delete(modules).where(inArray(modules.id, createdModuleIds));
      }
      if (createdFormationIds.length > 0) {
        await db.delete(formations).where(inArray(formations.id, createdFormationIds));
      }
      if (createdProductIds.length > 0) {
        await db.delete(products).where(inArray(products.id, createdProductIds));
      }
      if (createdUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
    });

    type FreeFlags = { readonly isFreeArea?: boolean; readonly freeAreaUntil?: string | null };

    function buildCourseInput(
      tag: string,
      flags: FreeFlags,
      extra: { readonly id?: string; readonly status?: "DRAFT" | "PUBLISHED" } = {},
    ) {
      return {
        ...(extra.id ? { id: extra.id } : {}),
        productType: "RECORDED_COURSE" as const,
        discipline: "ITALIAN" as const,
        level: "ALL" as const,
        cefrLevels: [],
        commercialRuleId: null,
        priceCents: 0,
        billingInterval: "ONE_TIME" as const,
        maxInstallments: 1,
        creditsGranted: 0,
        includesAiTutor: false,
        status: extra.status ?? ("PUBLISHED" as const),
        coverImagePath: null,
        slugPt: `curso-${tag}-${runId}`.toLowerCase(),
        titlePt: `Curso ${tag} ${runId}`,
        subtitlePt: "Curso de teste da Área Gratuita.",
        slugIt: `corso-${tag}-${runId}`.toLowerCase(),
        titleIt: `Corso ${tag} ${runId}`,
        subtitleIt: "Corso di test dell'Area Gratuita.",
        workloadHours: 10,
        certificateEnabled: true,
        ...flags,
      };
    }

    async function makeCourse(
      tag: string,
      flags: FreeFlags,
      status: "DRAFT" | "PUBLISHED" = "PUBLISHED",
    ): Promise<{ readonly productId: string; readonly courseId: string }> {
      const res = await adminService.upsertProductAndCourse(admin, buildCourseInput(tag, flags, { status }));
      if (!res.ok) throw new Error(`Falha ao criar curso: ${res.error.messageKey}`);
      createdProductIds.push(res.data);
      const { db } = getDb(databaseUrl!);
      const [row] = await db
        .select({ id: courses.id })
        .from(courses)
        .where(eq(courses.productId, res.data))
        .limit(1);
      if (!row) throw new Error("Curso criado sem linha em courses");
      return { productId: res.data, courseId: row.id };
    }

    async function makeFormation(tag: string, flags: FreeFlags): Promise<string> {
      const res = await formationsService.upsert(admin, {
        slug: `formacao-${tag}-${runId}`.toLowerCase(),
        position: 1,
        pt: {
          title: `Formação ${tag} ${runId}`,
          summary: "Formação de teste da Área Gratuita.",
          description: "",
        },
        ...flags,
      });
      if (!res.ok) throw new Error(`Falha ao criar formação: ${res.error.messageKey}`);
      createdFormationIds.push(res.data.id);
      return res.data.id;
    }

    async function publishFormation(formationId: string, courseA: string, courseB: string): Promise<void> {
      const linkA = await formationsService.addCourse(admin, formationId, courseA, 1);
      const linkB = await formationsService.addCourse(admin, formationId, courseB, 2);
      if (!linkA.ok || !linkB.ok) throw new Error("Falha ao vincular cursos à formação");
      const published = await formationsService.publish(admin, formationId);
      if (!published.ok) throw new Error(`Falha ao publicar formação: ${published.error.messageKey}`);
    }

    async function makeModule(
      tag: string,
      flags: FreeFlags,
      status: "DRAFT" | "PUBLISHED" = "PUBLISHED",
    ): Promise<string> {
      const res = await modulesService.upsert(admin, {
        titlePt: `Módulo ${tag} ${runId}`,
        titleIt: `Modulo ${tag} ${runId}`,
        slug: `modulo-${tag}-${runId}`.toLowerCase(),
        status,
        position: 1,
        ...flags,
      });
      if (!res.ok) throw new Error(`Falha ao criar módulo: ${res.error.messageKey}`);
      createdModuleIds.push(res.data.id);
      return res.data.id;
    }

    async function makeLesson(tag: string, flags: FreeFlags): Promise<string> {
      const res = await adminService.upsertLesson(admin, {
        moduleId: null,
        position: 1,
        videoProvider: null,
        videoExternalId: null,
        durationSeconds: 300,
        isFreePreview: false,
        titlePt: `Aula ${tag} ${runId}`,
        titleIt: `Lezione ${tag} ${runId}`,
        summaryPt: "Resumo da aula de teste.",
        summaryIt: "Riassunto della lezione di test.",
        contentNotesPt: "Notas da aula de teste.",
        contentNotesIt: "Note della lezione di test.",
        indexInTutor: false,
        categoryIds: [],
        tagIds: [],
        disciplineIds: [],
        ...flags,
      });
      if (!res.ok) throw new Error(`Falha ao criar aula: ${res.error.messageKey}`);
      createdLessonIds.push(res.data);
      return res.data;
    }

    async function makeMaterial(
      tag: string,
      flags: { readonly isFreeArea: boolean; readonly freeAreaUntil?: string | null },
    ): Promise<string> {
      const res = await taxonomyService.upsertSupportMaterial(admin, {
        legacyDiscipline: "ITALIAN",
        levelLabel: "A1",
        resourceType: "PDF_GUIDE",
        freeAccessGate: "PUBLIC",
        status: "PUBLISHED",
        categoryIds: [],
        tagIds: [],
        disciplineIds: [],
        ...flags,
        pt: {
          slug: `material-${tag}-${runId}`.toLowerCase(),
          title: `Material ${tag} ${runId}`,
          summary: "Resumo do material de teste.",
        },
      });
      if (!res.ok) throw new Error(`Falha ao criar material: ${res.error.messageKey}`);
      createdMaterialIds.push(res.data.id);
      return res.data.id;
    }

    async function makeAssessment(
      tag: string,
      flags: { readonly isFreeArea: boolean; readonly freeAreaUntil?: string | null },
    ): Promise<string> {
      const res = await assessmentsService.upsertAssessment(admin, {
        kind: "EXERCISE_LIST",
        selectionMode: "MANUAL",
        disciplineId: null,
        cefrLevel: null,
        difficulty: null,
        slug: `exercicio-${tag}-${runId}`.toLowerCase(),
        titlePt: `Exercício ${tag} ${runId}`,
        titleIt: null,
        descriptionPt: null,
        descriptionIt: null,
        passingScorePct: 70,
        showModelAnswerImmediately: true,
        freeAccessGate: "PUBLIC",
        status: "PUBLISHED",
        categoryIds: [],
        tagIds: [],
        disciplineIds: [],
        items: [],
        randomRules: [],
        ...flags,
      });
      if (!res.ok) throw new Error(`Falha ao criar avaliação: ${res.error.messageKey}`);
      createdAssessmentIds.push(res.data.id);
      return res.data.id;
    }

    // FR-004
    it("Formação grava isFreeArea/freeAreaUntil; ausência não altera e isFreeArea=false zera free_area_until", async () => {
      const id = await makeFormation("flags", { isFreeArea: true, freeAreaUntil: tomorrow });
      const created = await formationsService.getById(admin, id);
      expect(created.ok).toBe(true);
      if (created.ok) {
        expect(created.data.isFreeArea).toBe(true);
        expect(created.data.freeAreaUntil).toBe(tomorrow);
      }

      // Formulário antigo (sem as flags) não pode zerar o que já está gravado.
      const untouched = await formationsService.upsert(admin, {
        id,
        slug: `formacao-flags-${runId}`.toLowerCase(),
        position: 1,
        pt: { title: `Formação flags ${runId}`, summary: "Formação de teste da Área Gratuita.", description: "" },
      });
      expect(untouched.ok).toBe(true);
      if (untouched.ok) {
        expect(untouched.data.isFreeArea).toBe(true);
        expect(untouched.data.freeAreaUntil).toBe(tomorrow);
      }

      const off = await formationsService.upsert(admin, {
        id,
        slug: `formacao-flags-${runId}`.toLowerCase(),
        position: 1,
        pt: { title: `Formação flags ${runId}`, summary: "Formação de teste da Área Gratuita.", description: "" },
        isFreeArea: false,
        freeAreaUntil: tomorrow,
      });
      expect(off.ok).toBe(true);
      if (off.ok) {
        expect(off.data.isFreeArea).toBe(false);
        expect(off.data.freeAreaUntil).toBeNull();
      }
    });

    // FR-004
    it("Módulo grava isFreeArea/freeAreaUntil e isFreeArea=false zera free_area_until", async () => {
      const id = await makeModule("flags", { isFreeArea: true, freeAreaUntil: tomorrow });
      const created = await modulesService.getById(admin, id);
      expect(created.ok).toBe(true);
      if (created.ok) {
        expect(created.data.isFreeArea).toBe(true);
        expect(created.data.freeAreaUntil).toBe(tomorrow);
      }

      const off = await modulesService.upsert(admin, {
        id,
        titlePt: `Módulo flags ${runId}`,
        titleIt: `Modulo flags ${runId}`,
        slug: `modulo-flags-${runId}`.toLowerCase(),
        status: "PUBLISHED",
        position: 1,
        isFreeArea: false,
        freeAreaUntil: tomorrow,
      });
      expect(off.ok).toBe(true);
      if (off.ok) {
        expect(off.data.isFreeArea).toBe(false);
        expect(off.data.freeAreaUntil).toBeNull();
      }
    });

    // FR-004
    it("Curso grava isFreeArea/freeAreaUntil na tabela courses e isFreeArea=false zera free_area_until", async () => {
      const course = await makeCourse("flags", { isFreeArea: true, freeAreaUntil: today });
      const { db } = getDb(databaseUrl!);
      const [row] = await db
        .select({ isFreeArea: courses.isFreeArea, freeAreaUntil: courses.freeAreaUntil })
        .from(courses)
        .where(eq(courses.id, course.courseId))
        .limit(1);
      expect(row).toEqual({ isFreeArea: true, freeAreaUntil: today });

      const list = await adminService.listProductsAndCourses(admin);
      expect(list.ok).toBe(true);
      if (list.ok) {
        const summary = list.data.find((p) => p.id === course.productId);
        expect(summary?.isFreeArea).toBe(true);
        expect(summary?.freeAreaUntil).toBe(today);
      }

      const off = await adminService.upsertProductAndCourse(
        admin,
        buildCourseInput("flags", { isFreeArea: false, freeAreaUntil: tomorrow }, { id: course.productId }),
      );
      expect(off.ok).toBe(true);
      const [rowOff] = await db
        .select({ isFreeArea: courses.isFreeArea, freeAreaUntil: courses.freeAreaUntil })
        .from(courses)
        .where(eq(courses.id, course.courseId))
        .limit(1);
      expect(rowOff).toEqual({ isFreeArea: false, freeAreaUntil: null });
    });

    // FR-004
    it("produto-casca de curso (sellableType COURSE) repassa isFreeArea/freeAreaUntil ao curso alvo", async () => {
      const course = await makeCourse("casca", {});

      // Produto-casca apontando para o curso existente + flags de grátis.
      const wrapper = await adminService.upsertProductAndCourse(admin, {
        ...buildCourseInput("casca-wrapper", { isFreeArea: true, freeAreaUntil: tomorrow }),
        sellableType: "COURSE",
        sellableId: course.courseId,
      });
      expect(wrapper.ok).toBe(true);
      if (!wrapper.ok) return;
      createdProductIds.push(wrapper.data);

      const { db } = getDb(databaseUrl!);
      const [row] = await db
        .select({ isFreeArea: courses.isFreeArea, freeAreaUntil: courses.freeAreaUntil })
        .from(courses)
        .where(eq(courses.id, course.courseId))
        .limit(1);
      expect(row).toEqual({ isFreeArea: true, freeAreaUntil: tomorrow });

      const off = await adminService.upsertProductAndCourse(admin, {
        ...buildCourseInput("casca-wrapper", { isFreeArea: false, freeAreaUntil: tomorrow }),
        id: wrapper.data,
        sellableType: "COURSE",
        sellableId: course.courseId,
      });
      expect(off.ok).toBe(true);
      const [rowOff] = await db
        .select({ isFreeArea: courses.isFreeArea, freeAreaUntil: courses.freeAreaUntil })
        .from(courses)
        .where(eq(courses.id, course.courseId))
        .limit(1);
      expect(rowOff).toEqual({ isFreeArea: false, freeAreaUntil: null });
    });

    // FR-004
    it("Aula (biblioteca) grava isFreeArea/freeAreaUntil e isFreeArea=false zera free_area_until", async () => {
      const id = await makeLesson("flags", { isFreeArea: true, freeAreaUntil: tomorrow });
      const page = await adminService.listLibraryLessons(admin, { q: `Aula flags ${runId}`, page: 1, pageSize: 10 });
      expect(page.ok).toBe(true);
      if (page.ok) {
        const record = page.data.items.find((l) => l.id === id);
        expect(record?.isFreeArea).toBe(true);
        expect(record?.freeAreaUntil).toBe(tomorrow);
      }

      const off = await adminService.updateLibraryLesson(admin, id, {
        videoProvider: null,
        videoExternalId: null,
        durationSeconds: 300,
        isFreePreview: false,
        titlePt: `Aula flags ${runId}`,
        titleIt: `Lezione flags ${runId}`,
        summaryPt: "Resumo da aula de teste.",
        summaryIt: "Riassunto della lezione di test.",
        contentNotesPt: "Notas da aula de teste.",
        contentNotesIt: "Note della lezione di test.",
        indexInTutor: false,
        categoryIds: [],
        tagIds: [],
        disciplineIds: [],
        isFreeArea: false,
        freeAreaUntil: tomorrow,
      });
      expect(off.ok).toBe(true);
      const pageOff = await adminService.listLibraryLessons(admin, { q: `Aula flags ${runId}`, page: 1, pageSize: 10 });
      if (pageOff.ok) {
        const record = pageOff.data.items.find((l) => l.id === id);
        expect(record?.isFreeArea).toBe(false);
        expect(record?.freeAreaUntil).toBeNull();
      }
    });

    // FR-004
    it("Material de Apoio grava free_area_until e isFreeArea=false zera a validade", async () => {
      const id = await makeMaterial("flags", { isFreeArea: true, freeAreaUntil: today });
      const list = await taxonomyService.listSupportMaterials(admin);
      expect(list.ok).toBe(true);
      if (list.ok) {
        const rec = list.data.find((m) => m.id === id);
        expect(rec?.isFreeArea).toBe(true);
        expect(rec?.freeAreaUntil).toBe(today);
      }

      const off = await taxonomyService.upsertSupportMaterial(admin, {
        id,
        legacyDiscipline: "ITALIAN",
        levelLabel: "A1",
        resourceType: "PDF_GUIDE",
        freeAccessGate: "PUBLIC",
        status: "PUBLISHED",
        categoryIds: [],
        tagIds: [],
        disciplineIds: [],
        isFreeArea: false,
        freeAreaUntil: tomorrow,
        pt: {
          slug: `material-flags-${runId}`.toLowerCase(),
          title: `Material flags ${runId}`,
          summary: "Resumo do material de teste.",
        },
      });
      expect(off.ok).toBe(true);
      if (off.ok) {
        expect(off.data.isFreeArea).toBe(false);
        expect(off.data.freeAreaUntil).toBeNull();
      }
    });

    // FR-004
    it("Lista/Quiz grava free_area_until e isFreeArea=false zera a validade", async () => {
      const id = await makeAssessment("flags", { isFreeArea: true, freeAreaUntil: tomorrow });
      const list = await assessmentsService.listAssessments(admin);
      expect(list.ok).toBe(true);
      if (list.ok) {
        const rec = list.data.find((a) => a.id === id);
        expect(rec?.isFreeArea).toBe(true);
        expect(rec?.freeAreaUntil).toBe(tomorrow);
      }

      const off = await assessmentsService.upsertAssessment(admin, {
        id,
        kind: "EXERCISE_LIST",
        selectionMode: "MANUAL",
        disciplineId: null,
        cefrLevel: null,
        difficulty: null,
        slug: `exercicio-flags-${runId}`.toLowerCase(),
        titlePt: `Exercício flags ${runId}`,
        titleIt: null,
        descriptionPt: null,
        descriptionIt: null,
        passingScorePct: 70,
        showModelAnswerImmediately: true,
        freeAccessGate: "PUBLIC",
        status: "PUBLISHED",
        categoryIds: [],
        tagIds: [],
        disciplineIds: [],
        items: [],
        randomRules: [],
        isFreeArea: false,
        freeAreaUntil: tomorrow,
      });
      expect(off.ok).toBe(true);
      if (off.ok) {
        expect(off.data.isFreeArea).toBe(false);
        expect(off.data.freeAreaUntil).toBeNull();
      }
    });

    // FR-003
    it("agregador público lista as 7 entidades de Ensino vigentes e omite vencidas, desligadas ou em rascunho", async () => {
      const baseA = await makeCourse("base-a", {});
      const baseB = await makeCourse("base-b", {});

      const formationValid = await makeFormation("valida", { isFreeArea: true, freeAreaUntil: null });
      await publishFormation(formationValid, baseA.courseId, baseB.courseId);
      const formationExpired = await makeFormation("vencida", { isFreeArea: true, freeAreaUntil: yesterday });
      await publishFormation(formationExpired, baseA.courseId, baseB.courseId);

      const courseValid = await makeCourse("vigente", { isFreeArea: true, freeAreaUntil: today });
      const courseExpired = await makeCourse("vencido", { isFreeArea: true, freeAreaUntil: yesterday });
      const courseFlagOff = await makeCourse("desligado", { isFreeArea: false, freeAreaUntil: tomorrow });

      const moduleValid = await makeModule("vigente", { isFreeArea: true, freeAreaUntil: tomorrow });
      const moduleExpired = await makeModule("vencido", { isFreeArea: true, freeAreaUntil: yesterday });
      const moduleDraft = await makeModule("rascunho", { isFreeArea: true, freeAreaUntil: tomorrow }, "DRAFT");

      const lessonValid = await makeLesson("vigente", { isFreeArea: true, freeAreaUntil: today });
      const lessonExpired = await makeLesson("vencida", { isFreeArea: true, freeAreaUntil: yesterday });

      const materialValid = await makeMaterial("vigente", { isFreeArea: true, freeAreaUntil: today });
      const materialExpired = await makeMaterial("vencido", { isFreeArea: true, freeAreaUntil: yesterday });

      const assessmentValid = await makeAssessment("vigente", { isFreeArea: true, freeAreaUntil: tomorrow });
      const assessmentExpired = await makeAssessment("vencido", { isFreeArea: true, freeAreaUntil: yesterday });
      const assessmentFlagOff = await makeAssessment("desligado", { isFreeArea: false, freeAreaUntil: tomorrow });

      const aggregated = await listUnifiedFreeAreaItems(databaseUrl!, "pt");
      const key = (kind: string, id: string) => `${kind}-${id}`;
      const byKey = new Map(aggregated.items.map((item) => [key(item.kind, item.id), item]));

      expect(byKey.get(key("FORMATION", formationValid))).toBeDefined();
      expect(byKey.get(key("FORMATION", formationExpired))).toBeUndefined();
      expect(byKey.get(key("COURSE", courseValid.productId))).toBeDefined();
      expect(byKey.get(key("COURSE", courseExpired.productId))).toBeUndefined();
      expect(byKey.get(key("COURSE", courseFlagOff.productId))).toBeUndefined();
      expect(byKey.get(key("MODULE", moduleValid))).toBeDefined();
      expect(byKey.get(key("MODULE", moduleExpired))).toBeUndefined();
      expect(byKey.get(key("MODULE", moduleDraft))).toBeUndefined();
      expect(byKey.get(key("LESSON", lessonValid))).toBeDefined();
      expect(byKey.get(key("LESSON", lessonExpired))).toBeUndefined();
      expect(byKey.get(key("MATERIAL", materialValid))).toBeDefined();
      expect(byKey.get(key("MATERIAL", materialExpired))).toBeUndefined();
      expect(byKey.get(key("EXERCISE", assessmentValid))).toBeDefined();
      expect(byKey.get(key("EXERCISE", assessmentExpired))).toBeUndefined();
      expect(byKey.get(key("EXERCISE", assessmentFlagOff))).toBeUndefined();

      // Títulos resolvidos no locale pedido para cada entidade de Ensino.
      expect(byKey.get(key("FORMATION", formationValid))?.title).toBe(`Formação valida ${runId}`);
      expect(byKey.get(key("COURSE", courseValid.productId))?.title).toBe(`Curso vigente ${runId}`);
      expect(byKey.get(key("MODULE", moduleValid))?.title).toBe(`Módulo vigente ${runId}`);
      expect(byKey.get(key("LESSON", lessonValid))?.title).toBe(`Aula vigente ${runId}`);
      expect(byKey.get(key("MATERIAL", materialValid))?.title).toBe(`Material vigente ${runId}`);
      expect(byKey.get(key("EXERCISE", assessmentValid))?.title).toBe(`Exercício vigente ${runId}`);
    });

    // FR-003
    it("filtro de tipo do agregador agrupa Formações/Cursos/Módulos/Aulas em COURSE e separa MATERIAL/EXERCISE", async () => {
      const materialValid = await makeMaterial("filtro", { isFreeArea: true, freeAreaUntil: today });
      const assessmentValid = await makeAssessment("filtro", { isFreeArea: true, freeAreaUntil: today });
      const moduleValid = await makeModule("filtro", { isFreeArea: true, freeAreaUntil: tomorrow });

      const courses = await listUnifiedFreeAreaItems(databaseUrl!, "pt", { kind: "COURSE" });
      const coursesKinds = new Set(courses.items.map((item) => item.kind));
      const coursesIds = new Set(courses.items.map((item) => item.id));
      expect(coursesKinds.has("MODULE")).toBe(true);
      expect(coursesIds.has(moduleValid)).toBe(true);
      expect(coursesIds.has(materialValid)).toBe(false);
      expect(coursesIds.has(assessmentValid)).toBe(false);

      const exercises = await listUnifiedFreeAreaItems(databaseUrl!, "pt", { kind: "EXERCISE" });
      expect(exercises.items.every((item) => item.kind === "EXERCISE")).toBe(true);
      expect(exercises.items.some((item) => item.id === assessmentValid)).toBe(true);

      const materials = await listUnifiedFreeAreaItems(databaseUrl!, "pt", { kind: "MATERIAL" });
      expect(materials.items.every((item) => item.kind === "MATERIAL")).toBe(true);
      expect(materials.items.some((item) => item.id === materialValid)).toBe(true);
      expect(materials.items.some((item) => item.id === assessmentValid)).toBe(false);
    });

    // FR-002 / FR-003
    it("consultas públicas respeitam a validade: material vencido não baixa e exercício vencido não inicia", async () => {
      const materialValid = await makeMaterial("acesso-ok", { isFreeArea: true, freeAreaUntil: today });
      const materialExpired = await makeMaterial("acesso-vencido", {
        isFreeArea: true,
        freeAreaUntil: yesterday,
      });
      expect(await contentRepo.findFreeResourceForDownload(materialValid, "pt")).not.toBeNull();
      expect(await contentRepo.findFreeResourceForDownload(materialExpired, "pt")).toBeNull();

      const assessmentValid = await makeAssessment("acesso-ok", { isFreeArea: true, freeAreaUntil: today });
      const assessmentExpired = await makeAssessment("acesso-vencido", {
        isFreeArea: true,
        freeAreaUntil: yesterday,
      });

      const started = await assessmentsService.startAssessment(assessmentValid, null, {});
      expect(started.ok).toBe(true);

      const blocked = await assessmentsService.startAssessment(assessmentExpired, null, {});
      expect(blocked.ok).toBe(false);
      if (!blocked.ok) {
        expect(blocked.error.code).toBe("FORBIDDEN");
        expect(blocked.error.httpStatus).toBe(403);
      }
    });
  },
);
