// Spec: docs/specs/0001-estudio-v3-fase-f-aparencia-menu.md
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/infrastructure/db/client";

const databaseUrl = process.env.DATABASE_URL;
const drizzleDir = resolve(import.meta.dirname, "../../drizzle");

/**
 * Lê as instruções da migração que substitui `navigation_items.area` por
 * `show_in_header`/`show_in_footer` (localizada pelo conteúdo, não pelo número).
 *
 * @returns Instruções SQL da migração ou `undefined` enquanto ela não existir em `drizzle/`.
 * @throws Propaga erro de leitura do diretório `drizzle/`.
 * @example
 * const statements = flagsMigrationStatements();
 */
function flagsMigrationStatements(): readonly string[] | undefined {
  const file = readdirSync(drizzleDir)
    .filter((name) => name.endsWith(".sql"))
    .find((name) => {
      const sql = readFileSync(join(drizzleDir, name), "utf8");
      return sql.includes("show_in_header") && sql.includes("show_in_footer") && sql.includes("navigation_items");
    });
  if (!file) return undefined;
  return readFileSync(join(drizzleDir, file), "utf8")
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

/**
 * Seleciona as instruções da migração que alteram `navigation_items` para as flags
 * (ADD/ALTER COLUMN, UPDATE de backfill e DROP COLUMN `area`), descartando índices e tipos.
 *
 * @returns Instruções executáveis contra a tabela temporária que simula o schema legado.
 * @throws Nunca lança.
 * @example
 * const statements = navigationItemsMigrationStatements();
 */
function navigationItemsMigrationStatements(): readonly string[] {
  return (flagsMigrationStatements() ?? [])
    .filter((sql) => /^(?:ALTER TABLE|UPDATE)\s+(?:"?public"?\.)?"?navigation_items"?/iu.test(sql))
    .filter((sql) => /show_in_header|show_in_footer|"area"/u.test(sql))
    .map((sql) => sql.replaceAll('"public"."navigation_items"', '"navigation_items"'));
}

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — flags de exibição de navigation_items (FR-001, migração 0028)",
  () => {
    afterAll(async () => {
      if (databaseUrl) await closeDb();
    });

    it("migração aplicada: navigation_items perdeu area e ganhou show_in_header/show_in_footer boolean NOT NULL", async () => {
      const { pool } = getDb(databaseUrl!);
      const result = await pool.query<{ column_name: string; data_type: string; is_nullable: string }>(
        `SELECT column_name, data_type, is_nullable
           FROM information_schema.columns
          WHERE table_schema = current_schema() AND table_name = 'navigation_items'`,
      );
      const byName = new Map(result.rows.map((row) => [row.column_name, row]));

      expect(byName.has("area"), "coluna legada navigation_items.area ainda existe").toBe(false);
      expect(byName.get("show_in_header"), "coluna show_in_header ausente").toMatchObject({
        data_type: "boolean",
        is_nullable: "NO",
      });
      expect(byName.get("show_in_footer"), "coluna show_in_footer ausente").toMatchObject({
        data_type: "boolean",
        is_nullable: "NO",
      });
    });

    it("backfill da migração: area='HEADER' fica show_in_header=true/show_in_footer=false e area='FOOTER' o inverso", async () => {
      const statements = navigationItemsMigrationStatements();
      expect(
        statements.length,
        "migração com show_in_header/show_in_footer + backfill de area ausente em drizzle/",
      ).toBeGreaterThan(0);

      const { pool } = getDb(databaseUrl!);
      const client = await pool.connect();
      const headerId = "01950600-0000-7000-8000-000000000101";
      const footerId = "01950600-0000-7000-8000-000000000102";
      try {
        await client.query("BEGIN");
        // Tabela temporária no formato legado (pré-0028): o nome sombreia public.navigation_items
        // na sessão, então as instruções reais da migração rodam contra ela e não no banco real.
        await client.query(`CREATE TEMP TABLE "navigation_items" (
          "id" uuid PRIMARY KEY NOT NULL,
          "area" text NOT NULL,
          "href" text NOT NULL,
          "label_pt" text NOT NULL,
          "label_it" text NOT NULL,
          "position" integer DEFAULT 1 NOT NULL,
          "is_visible" boolean DEFAULT true NOT NULL,
          "created_at" timestamp with time zone DEFAULT now() NOT NULL,
          "updated_at" timestamp with time zone DEFAULT now() NOT NULL
        ) ON COMMIT DROP`);
        await client.query(
          `INSERT INTO "navigation_items" ("id", "area", "href", "label_pt", "label_it", "position")
           VALUES ($1, 'HEADER', '/sobre', 'Sobre', 'Chi siamo', 1),
                  ($2, 'FOOTER', '/contato', 'Contato', 'Contatti', 2)`,
          [headerId, footerId],
        );

        for (const sql of statements) {
          await client.query(sql);
        }

        const migrated = await client.query<{
          id: string;
          show_in_header: boolean;
          show_in_footer: boolean;
        }>(`SELECT "id", "show_in_header", "show_in_footer" FROM "navigation_items" ORDER BY "position"`);
        expect(migrated.rows).toEqual([
          { id: headerId, show_in_header: true, show_in_footer: false },
          { id: footerId, show_in_header: false, show_in_footer: true },
        ]);
      } finally {
        await client.query("ROLLBACK").catch(() => undefined);
        client.release();
      }
    });
  },
);
