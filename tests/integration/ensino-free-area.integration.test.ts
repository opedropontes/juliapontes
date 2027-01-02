// Spec: docs/specs/estudio-v3-fase-g-area-gratuita.md
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/infrastructure/db/client";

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

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — flags da Área Gratuita no Ensino (FR-001, migração 0029)",
  () => {
    afterAll(async () => {
      if (databaseUrl) await closeDb();
    });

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
