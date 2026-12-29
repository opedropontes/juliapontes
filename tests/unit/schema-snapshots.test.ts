import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { generateDrizzleJson, generateMigration, type DrizzleSnapshotJSON } from "drizzle-kit/api";
import { describe, expect, it } from "vitest";
import * as schema from "@/infrastructure/db/schema";

/**
 * Governança de schema (issue #45): `src/infrastructure/db/schema.ts` precisa refletir
 * fielmente as migrações SQL físicas (inclusive índices parciais e checks declarados em
 * SQL manual) e a cadeia `drizzle/meta/NNNN_snapshot.json` precisa acompanhar cada
 * entrada do `_journal.json`, para que `drizzle-kit generate` seja um no-op.
 */
const repoRoot = resolve(import.meta.dirname, "../..");
const drizzleDir = join(repoRoot, "drizzle");
const metaDir = join(drizzleDir, "meta");
const schemaSource = readFileSync(join(repoRoot, "src/infrastructure/db/schema.ts"), "utf8");

interface JournalEntry {
  readonly idx: number;
  readonly tag: string;
}

const readJournal = (): { readonly entries: readonly JournalEntry[] } =>
  JSON.parse(readFileSync(join(metaDir, "_journal.json"), "utf8")) as {
    readonly entries: readonly JournalEntry[];
  };

const snapshotFile = (idx: number): string => join(metaDir, `${String(idx).padStart(4, "0")}_snapshot.json`);

const readSnapshot = (idx: number): DrizzleSnapshotJSON =>
  JSON.parse(readFileSync(snapshotFile(idx), "utf8")) as DrizzleSnapshotJSON;

const latestIdx = (): number => Math.max(...readJournal().entries.map((entry) => entry.idx));

const PARTIAL_INDEXES: ReadonlyArray<readonly [table: string, index: string, predicate: RegExp, unique: boolean]> =
  [
    ["module_items", "module_items_lesson_unique_idx", /"lesson_id" IS NOT NULL/u, true],
    ["module_items", "module_items_assessment_unique_idx", /"assessment_id" IS NOT NULL/u, true],
    ["module_items", "module_items_material_unique_idx", /"material_id" IS NOT NULL/u, true],
    [
      "commercial_rules",
      "commercial_rules_single_default_idx",
      /"is_default" = true AND "commercial_rules"\."deleted_at" IS NULL/u,
      true,
    ],
    ["offer_campaigns", "offer_campaigns_window_idx", /"deleted_at" IS NULL/u, false],
    ["orders", "orders_paid_at_paid_idx", /"orders"\."status" = 'PAID'/u, false],
    ["products", "products_sellable_unique_idx", /"products"\."deleted_at" IS NULL/u, true],
  ];

const PHYSICAL_CHECKS: ReadonlyArray<readonly [table: string, check: string]> = [
  ["question_bank_items", "question_bank_items_prompt_required"],
  ["question_bank_media", "question_bank_media_kind_check"],
  ["assessments", "assessments_passing_score_range"],
  ["assessments", "assessments_title_required"],
  ["assessment_items", "assessment_items_points_positive"],
  ["assessment_random_rules", "assessment_random_rules_count_range"],
  ["assessment_attempts", "assessment_attempts_context_check"],
];

describe("Governança de schema — schema.ts × snapshots Drizzle", () => {
  it("registra um snapshot versionado e encadeado para cada entrada do _journal.json", () => {
    const journal = readJournal();
    let previous: DrizzleSnapshotJSON | undefined;

    for (const entry of journal.entries) {
      const file = snapshotFile(entry.idx);
      expect(existsSync(file), `snapshot ausente para ${entry.tag} (${file})`).toBe(true);
      const snapshot = readSnapshot(entry.idx);
      expect(snapshot.version, `versão do snapshot de ${entry.tag}`).toBe("7");
      expect(snapshot.dialect, `dialeto do snapshot de ${entry.tag}`).toBe("postgresql");
      if (previous) {
        expect(snapshot.prevId, `prevId do snapshot de ${entry.tag} deve encadear o anterior`).toBe(previous.id);
      }
      previous = snapshot;
    }
  });

  it("declara no schema.ts os índices parciais e checks físicos das migrações 0008/0010", () => {
    for (const [, index] of PARTIAL_INDEXES) {
      const declaration = new RegExp(`(?:uniqueIndex|index)\\(\\s*"${index}"\\s*\\)[\\s\\S]{0,240}?\\.where\\(`, "u");
      expect(schemaSource, `índice parcial ${index} deve ser declarado com .where(...) em schema.ts`).toMatch(
        declaration,
      );
    }
    for (const [, checkName] of PHYSICAL_CHECKS) {
      expect(schemaSource, `check ${checkName} deve ser declarado em schema.ts`).toContain(`"${checkName}"`);
    }
    // Migração 0022 (issue #109): CHECK que impede categoria mãe de si mesma.
    expect(schemaSource, "check categories_parent_not_self deve ser declarado em schema.ts").toContain(
      '"categories_parent_not_self"',
    );
  });

  it("documenta explicitamente por que o EXCLUDE USING gist não é declarável no schema.ts", () => {
    const start = schemaSource.indexOf("Reservas de aulas particulares");
    const end = schemaSource.indexOf("export const privateLessonBookings");
    expect(start, "comentário de private_lesson_bookings ausente").toBeGreaterThan(-1);
    const note = schemaSource.slice(start, end);
    expect(note).toContain("private_lesson_bookings_no_overlap_active");
    expect(note).toContain("EXCLUDE USING gist");
    expect(note).toMatch(/drizzle-kit[\s\S]*não|não[\s\S]*drizzle-kit/u);
  });

  it("mantém no último snapshot os predicados parciais e checks físicos que o push/generate não pode remover", () => {
    const latest = readSnapshot(latestIdx());

    for (const [table, index, predicate, unique] of PARTIAL_INDEXES) {
      const declared = latest.tables[`public.${table}`]?.indexes[index];
      expect(declared, `${table}.${index} ausente no snapshot`).toBeDefined();
      expect(declared?.isUnique).toBe(unique);
      expect(declared?.where ?? "", `predicado de ${index}`).toMatch(predicate);
    }
    for (const [table, checkName] of PHYSICAL_CHECKS) {
      expect(latest.tables[`public.${table}`]?.checkConstraints[checkName], `${table}.${checkName}`).toBeDefined();
    }
    expect(
      latest.tables["public.categories"]?.checkConstraints.categories_parent_not_self,
      "categories.categories_parent_not_self",
    ).toBeDefined();
  });

  it("os saltos de snapshot 0007→0012 são aditivos e coerentes com as migrações SQL manuais", async () => {
    const diff = async (from: number, to: number): Promise<readonly string[]> =>
      generateMigration(readSnapshot(from), readSnapshot(to));

    const d8 = (await diff(7, 8)).join("\n");
    expect((d8.match(/CREATE TABLE "/gu) ?? []).length).toBe(15);
    for (const [, index, , ] of PARTIAL_INDEXES.slice(0, 3)) {
      expect(d8).toMatch(new RegExp(`CREATE UNIQUE INDEX "${index}"[^;]*WHERE[^;]*IS NOT NULL`, "su"));
    }
    for (const [, checkName] of PHYSICAL_CHECKS) {
      expect(d8).toContain(checkName);
    }
    expect(d8).toContain('ALTER TYPE "public"."media_asset_kind" ADD VALUE');
    expect(d8).not.toMatch(/DROP\s+(?:TABLE|INDEX|CONSTRAINT|COLUMN)/iu);

    const d9 = await diff(8, 9);
    expect(d9).toHaveLength(2);
    const d9Text = d9.join("\n");
    expect(d9Text).toContain(`ALTER TYPE "public"."free_resource_type" ADD VALUE 'EXTERNAL_LINK'`);
    expect(d9Text).toContain(`ALTER TABLE "support_materials" ADD COLUMN "external_url" text`);

    const d10 = (await diff(9, 10)).join("\n");
    expect(d10).toContain(`CREATE TABLE "commercial_rules"`);
    expect(d10).toContain(`CREATE TABLE "offer_campaigns"`);
    for (const [, index, , ] of PARTIAL_INDEXES.slice(3, 5)) {
      expect(d10).toMatch(new RegExp(`INDEX "${index}"[^;]*WHERE[^;]*`, "su"));
    }
    expect(d10).not.toMatch(/DROP\s+(?:TABLE|INDEX|CONSTRAINT|COLUMN)/iu);

    const d11 = await diff(10, 11);
    expect(d11).toHaveLength(3);
    for (const index of ["users_created_at_idx", "audit_logs_created_at_idx", "orders_created_at_idx"]) {
      expect(d11.join("\n")).toContain(`CREATE INDEX "${index}"`);
    }

    const d12 = await diff(11, 12);
    expect(d12.filter((stmt) => stmt.startsWith("ALTER TABLE"))).toHaveLength(4);
    expect(d12.filter((stmt) => stmt.startsWith("CREATE INDEX"))).toHaveLength(4);

    // Migração 0021 (ADR-0015 — relatórios comerciais): índice parcial de `orders.paid_at` (PAID).
    const d21 = (await diff(20, 21)).join("\n");
    expect(d21).toContain('CREATE INDEX "orders_paid_at_paid_idx" ON "orders" USING btree ("paid_at")');
    expect(d21).toContain(`WHERE "orders"."status" = 'PAID'`);

    // Migração 0022 (issue #109 — taxonomia em árvore + disciplinas N-N):
    // enum estendido, `categories.parent_id` com CHECK, índices e `entity_disciplines`.
    const d22 = (await diff(21, 22)).join("\n");
    for (const value of ["LESSON", "MODULE", "COURSE", "FORMATION"]) {
      expect(d22).toContain(`ALTER TYPE "public"."taxonomy_entity_type" ADD VALUE '${value}'`);
    }
    expect(d22).toContain('CREATE TABLE "entity_disciplines"');
    expect(d22).toContain('ALTER TABLE "categories" ADD COLUMN "parent_id" uuid');
    expect(d22).toContain('CREATE INDEX "categories_parent_pos_idx"');
    expect(d22).toContain('CREATE INDEX "entity_disciplines_discipline_idx"');
    expect(d22).toContain("categories_parent_not_self");

    // Migração 0023 (issue #111 — Comercial: casca de produto vendável + kanban de leads):
    // enum `product_sellable_enum`, colunas/índices em `products` e as 3 tabelas de leads.
    const d23 = (await diff(22, 23)).join("\n");
    expect(d23).toContain(
      'CREATE TYPE "public"."product_sellable_enum" AS ENUM(\'MATERIAL\', \'LESSON\', \'COURSE\', \'FORMATION\', \'LIVE_CLASS\', \'SUBSCRIPTION_PLAN\', \'LESSON_PACK_101\')',
    );
    expect(d23).toContain('ALTER TABLE "products" ADD COLUMN "sellable_type" "product_sellable_enum"');
    expect(d23).toContain('ALTER TABLE "products" ADD COLUMN "sellable_id" uuid');
    expect(d23).toContain('CREATE INDEX "products_sellable_idx" ON "products" USING btree ("sellable_type","sellable_id")');
    expect(d23).toMatch(
      /CREATE UNIQUE INDEX "products_sellable_unique_idx"[^;]*WHERE "products"\."deleted_at" IS NULL/su,
    );
    for (const table of ["lead_stages", "leads", "lead_notes"]) {
      expect(d23).toContain(`CREATE TABLE "${table}"`);
    }
    expect(d23).not.toMatch(/DROP\s+(?:TABLE|INDEX|CONSTRAINT|COLUMN)/iu);

    // Migração 0024 (issue #113 — Newsletter double opt-in): enum `newsletter_status`,
    // tabela `newsletter_subscribers` e índice único funcional em `lower(email)`.
    const d24 = (await diff(23, 24)).join("\n");
    expect(d24).toContain(
      'CREATE TYPE "public"."newsletter_status" AS ENUM(\'PENDING\', \'CONFIRMED\', \'UNSUBSCRIBED\')',
    );
    expect(d24).toContain('CREATE TABLE "newsletter_subscribers"');
    expect(d24).toMatch(
      /CREATE UNIQUE INDEX "newsletter_subscribers_email_unique_idx"[^;]*USING btree \(lower\("email"\)\)/su,
    );
    expect(d24).not.toMatch(/DROP\s+(?:TABLE|INDEX|CONSTRAINT|COLUMN)/iu);

    // Migração 0025 (issue #115 — Ensino: relações reutilizáveis M2): enums de pré-requisito e
    // content_links, 7 tabelas novas, `modules` (slug/status/deleted_at, course_id nullable),
    // `quizzes.lesson_id` nullable e o CHECK `prerequisites_not_self`.
    const d25 = (await diff(24, 25)).join("\n");
    expect(d25).toContain(
      'CREATE TYPE "public"."teaching_entity_type" AS ENUM(\'SUPPORT_MATERIAL\', \'LESSON\', \'QUESTION\', \'ASSESSMENT\', \'MODULE\', \'COURSE\', \'FORMATION\')',
    );
    expect(d25).toContain(
      'CREATE TYPE "public"."content_link_parent" AS ENUM(\'LESSON\', \'MODULE\', \'COURSE\', \'FORMATION\')',
    );
    expect(d25).toContain(
      'CREATE TYPE "public"."content_link_child" AS ENUM(\'SUPPORT_MATERIAL\', \'ASSESSMENT\')',
    );
    for (const table of [
      "course_modules",
      "module_lessons",
      "content_links",
      "formations",
      "formation_translations",
      "formation_courses",
      "prerequisites",
    ]) {
      expect(d25).toContain(`CREATE TABLE "${table}"`);
    }
    expect(d25).toContain('ALTER TABLE "modules" ALTER COLUMN "course_id" DROP NOT NULL');
    expect(d25).toContain('ALTER TABLE "quizzes" ALTER COLUMN "lesson_id" DROP NOT NULL');
    expect(d25).toContain('ALTER TABLE "modules" ADD COLUMN "slug" text');
    expect(d25).toContain('ALTER TABLE "modules" ADD COLUMN "status" "content_status" DEFAULT \'DRAFT\' NOT NULL');
    expect(d25).toContain('ALTER TABLE "modules" ADD COLUMN "deleted_at" timestamp with time zone');
    expect(d25).toContain('CREATE UNIQUE INDEX "modules_slug_unique_idx" ON "modules" USING btree ("slug")');
    expect(d25).toContain('CREATE UNIQUE INDEX "content_links_unique_idx"');
    expect(d25).toContain('CREATE UNIQUE INDEX "formations_slug_unique_idx"');
    expect(d25).toContain("prerequisites_not_self");
    expect(d25).not.toMatch(/DROP\s+(?:TABLE|INDEX|CONSTRAINT|COLUMN)/iu);

    // Migração 0027 (issue #119 — Aulas Ao Vivo M5): enum `live_class_link_type`,
    // tabelas `live_classes`/`live_class_links`, FK de produto (SET NULL), CHECK de capacidade
    // e índices de data/produto/alvo. Aditiva: nada de DROP.
    const d27 = (await diff(26, 27)).join("\n");
    expect(d27).toContain(
      'CREATE TYPE "public"."live_class_link_type" AS ENUM(\'COURSE\', \'FORMATION\')',
    );
    expect(d27).toContain('CREATE TABLE "live_classes"');
    expect(d27).toContain('CREATE TABLE "live_class_links"');
    expect(d27).toContain('CONSTRAINT "live_class_links_live_class_id_link_type_link_id_pk" PRIMARY KEY');
    expect(d27).toContain(
      'CONSTRAINT "live_classes_enrolled_lte_max_seats" CHECK ("live_classes"."enrolled_count" >= 0 AND "live_classes"."max_seats" >= 0 AND ("live_classes"."max_seats" = 0 OR "live_classes"."enrolled_count" <= "live_classes"."max_seats"))',
    );
    expect(d27).toContain(
      'ADD CONSTRAINT "live_classes_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null',
    );
    expect(d27).toContain('CREATE INDEX "live_classes_starts_at_idx" ON "live_classes" USING btree ("starts_at")');
    expect(d27).toContain(
      'CREATE INDEX "live_classes_product_id_idx" ON "live_classes" USING btree ("product_id")',
    );
    expect(d27).toContain(
      'CREATE INDEX "live_class_links_target_idx" ON "live_class_links" USING btree ("link_type","link_id")',
    );
    expect(d27).not.toMatch(/DROP\s+(?:TABLE|INDEX|CONSTRAINT|COLUMN)/iu);
  });

  it("migração 0027 contém o backfill cohorts → live_classes (M5 — #119)", () => {
    const sqlText = readFileSync(join(drizzleDir, "0027_live_classes.sql"), "utf8");
    expect(sqlText).toMatch(
      /INSERT INTO "live_classes" \("id", "title_pt", "title_it", "description_pt", "description_it", "starts_at", "ends_at", "meeting_provider", "meeting_url", "max_seats", "enrolled_count", "product_id", "status", "created_at", "updated_at", "deleted_at"\)\s+SELECT "id", "name", "name", "schedule_description_pt", "schedule_description_it", "starts_at", "ends_at", "meeting_provider", "meeting_url", "max_seats", "enrolled_count", "product_id", 'PUBLISHED', "created_at", "updated_at", NULL\s+FROM "cohorts"\s+ON CONFLICT \("id"\) DO NOTHING;/u,
    );
    expect(sqlText).not.toMatch(/DELETE\s+FROM|DROP\s+(?:TABLE|TYPE|INDEX|CONSTRAINT)|TRUNCATE/iu);
  });

  it("migração 0025 contém os backfills course_modules e module_lessons (M2 — #115)", () => {
    const sqlText = readFileSync(join(drizzleDir, "0025_ensino_relacoes_reutilizaveis.sql"), "utf8");
    expect(sqlText).toMatch(
      /INSERT INTO "course_modules" \("course_id", "module_id", "position"\)\s+SELECT "course_id", "id", "position" FROM "modules" WHERE "course_id" IS NOT NULL\s+ON CONFLICT DO NOTHING;/u,
    );
    expect(sqlText).toMatch(
      /INSERT INTO "module_lessons" \("module_id", "lesson_id", "position"\)\s+SELECT "module_id", "lesson_id", "position" FROM "module_items" WHERE "item_type" = 'LESSON' AND "lesson_id" IS NOT NULL\s+ON CONFLICT DO NOTHING;/u,
    );
  });

  it("migração 0023 contém o backfill cursos→COURSE e o seed das 5 etapas padrão de leads", () => {
    const sqlText = readFileSync(join(drizzleDir, "0023_comercial_products_leads.sql"), "utf8");
    expect(sqlText).toMatch(
      /UPDATE "products" p\s+SET "sellable_type" = 'COURSE', "sellable_id" = c\."id"\s+FROM "courses" c\s+WHERE c\."product_id" = p\."id";/u,
    );
    for (const [name, won, lost] of [
      ["Novo", false, false],
      ["Contatado", false, false],
      ["Proposta", false, false],
      ["Cliente", true, false],
      ["Perdido", false, true],
    ] as const) {
      const rowPattern = new RegExp(
        `'${name}', \\d+, ${won ? "true" : "false"}, ${lost ? "true" : "false"}, NULL, now\\(\\)`,
        "u",
      );
      expect(sqlText, `seed da etapa ${name} ausente na migração 0023`).toMatch(rowPattern);
    }
  });

  it("migração 0026 contém o backfill module_items → module_lessons/content_links (fase 6b — #117)", () => {
    const sqlText = readFileSync(
      join(drizzleDir, "0026_migrar_module_items_para_content_links.sql"),
      "utf8",
    );
    expect(sqlText).toMatch(
      /INSERT INTO "module_lessons" \("module_id", "lesson_id", "position"\)\s+SELECT "module_id", "lesson_id", "position"\s+FROM "module_items"\s+WHERE "item_type" = 'LESSON' AND "lesson_id" IS NOT NULL\s+ON CONFLICT DO NOTHING;/u,
    );
    expect(sqlText).toMatch(
      /INSERT INTO "content_links" \("id", "parent_type", "parent_id", "child_type", "child_id", "position", "created_at"\)\s+SELECT "id", 'MODULE', "module_id", 'SUPPORT_MATERIAL', "material_id", "position", "created_at"\s+FROM "module_items"\s+WHERE "item_type" = 'MATERIAL' AND "material_id" IS NOT NULL\s+ON CONFLICT DO NOTHING;/u,
    );
    expect(sqlText).toMatch(
      /INSERT INTO "content_links" \("id", "parent_type", "parent_id", "child_type", "child_id", "position", "created_at"\)\s+SELECT "id", 'MODULE', "module_id", 'ASSESSMENT', "assessment_id", "position", "created_at"\s+FROM "module_items"\s+WHERE "item_type" IN \('QUIZ', 'EXERCISE_LIST'\) AND "assessment_id" IS NOT NULL\s+ON CONFLICT DO NOTHING;/u,
    );
    expect(sqlText).not.toMatch(/DELETE|DROP|TRUNCATE/iu);
  });

  it("é no-op: drizzle-kit generate não propõe mudanças entre o último snapshot e o schema.ts", async () => {
    const lastIdx = latestIdx();
    const latest = readSnapshot(lastIdx);
    const current = generateDrizzleJson({ ...schema }, latest.id);
    await expect(generateMigration(latest, current)).resolves.toEqual([]);
  });
});
