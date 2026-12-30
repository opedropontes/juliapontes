import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { generateUuidV7 } from "@/domain/shared/uuid";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { cohorts, liveClasses, products } from "@/infrastructure/db/schema";

const databaseUrl = process.env.DATABASE_URL;
const drizzleDir = resolve(import.meta.dirname, "../../drizzle");

/** Localiza o SQL da migração M5 (0027) e devolve as instruções individuais. */
function migrationStatements(): readonly string[] {
  const file = readdirSync(drizzleDir).find((name) => /^0027_live_classes\.sql$/u.test(name));
  if (!file) throw new Error("migração 0027_live_classes.sql ausente");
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

/** Apenas as instruções de backfill (INSERT INTO "live_classes" … SELECT … FROM "cohorts"). */
function backfillStatements(): readonly string[] {
  return migrationStatements().filter((statement) =>
    /^INSERT INTO "live_classes"[\s\S]*FROM "cohorts"[\s\S]*ON CONFLICT \("id"\) DO NOTHING;$/u.test(statement),
  );
}

describe.skipIf(!databaseUrl)(
  "Integração PostgreSQL — backfill cohorts → live_classes (migração 0027, issue #119)",
  () => {
    const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const createdProductIds: string[] = [];
    const createdCohortIds: string[] = [];
    const createdLiveClassIds: string[] = [];

    afterAll(async () => {
      if (!databaseUrl) return;
      const { db } = getDb(databaseUrl);
      if (createdLiveClassIds.length > 0) {
        await db.delete(liveClasses).where(inArray(liveClasses.id, createdLiveClassIds));
      }
      if (createdCohortIds.length > 0) {
        await db.delete(cohorts).where(inArray(cohorts.id, createdCohortIds));
      }
      if (createdProductIds.length > 0) {
        await db.delete(products).where(inArray(products.id, createdProductIds));
      }
      await closeDb();
    });

    it("mapeia colunas equivalentes de cohorts para live_classes e é idempotente", async () => {
      const { db, pool } = getDb(databaseUrl!);
      const now = new Date();
      const productId = generateUuidV7();
      const cohortId = generateUuidV7();
      const startsAt = new Date("2027-05-04T22:30:00.000Z");
      const endsAt = new Date("2027-06-29T23:59:00.000Z");

      await db.insert(products).values({
        id: productId,
        productType: "LIVE_COHORT",
        discipline: "ITALIAN",
        priceCents: 19900,
        status: "PUBLISHED",
        createdAt: now,
        updatedAt: now,
      });
      createdProductIds.push(productId);

      await db.insert(cohorts).values({
        id: cohortId,
        productId,
        name: `Turma backfill ${runId}`,
        maxSeats: 15,
        enrolledCount: 3,
        startsAt,
        endsAt,
        meetingProvider: "GOOGLE_MEET",
        meetingUrl: "https://meet.google.com/backfill-test",
        scheduleDescriptionPt: "Quartas-feiras, 19h30 (Brasília)",
        scheduleDescriptionIt: "Mercoledì, 19:30 (San Paolo)",
        createdAt: now,
        updatedAt: now,
      });
      createdCohortIds.push(cohortId);

      const statements = backfillStatements();
      expect(statements).toHaveLength(1);
      for (const statement of statements) {
        await pool.query(statement);
      }

      const [migrated] = await db
        .select()
        .from(liveClasses)
        .where(eq(liveClasses.id, cohortId));
      expect(migrated).toBeDefined();
      if (!migrated) return;
      createdLiveClassIds.push(migrated.id);

      expect(migrated.titlePt).toBe(`Turma backfill ${runId}`);
      expect(migrated.titleIt).toBe(`Turma backfill ${runId}`);
      expect(migrated.descriptionPt).toBe("Quartas-feiras, 19h30 (Brasília)");
      expect(migrated.descriptionIt).toBe("Mercoledì, 19:30 (San Paolo)");
      expect(migrated.startsAt.toISOString()).toBe(startsAt.toISOString());
      expect(migrated.endsAt.toISOString()).toBe(endsAt.toISOString());
      expect(migrated.meetingProvider).toBe("GOOGLE_MEET");
      expect(migrated.meetingUrl).toBe("https://meet.google.com/backfill-test");
      expect(migrated.maxSeats).toBe(15);
      expect(migrated.enrolledCount).toBe(3);
      expect(migrated.productId).toBe(productId);
      expect(migrated.status).toBe("PUBLISHED");
      expect(migrated.createdAt.toISOString()).toBe(now.toISOString());
      expect(migrated.deletedAt).toBeNull();

      // Reexecutar o backfill não duplica nem sobrescreve a linha já migrada.
      await db
        .update(liveClasses)
        .set({ titlePt: `Turma editada ${runId}` })
        .where(eq(liveClasses.id, cohortId));
      for (const statement of statements) {
        await pool.query(statement);
      }
      const rows = await db.select().from(liveClasses).where(eq(liveClasses.id, cohortId));
      expect(rows).toHaveLength(1);
      expect(rows[0]?.titlePt).toBe(`Turma editada ${runId}`);
    });
  },
);
