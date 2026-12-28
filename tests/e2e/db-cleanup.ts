import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";

function resolveLocalDbUrl(): string | undefined {
  if (!process.env.DATABASE_URL && typeof process.loadEnvFile === "function") {
    for (const filename of [".env.local", ".env"]) {
      const p = resolve(process.cwd(), filename);
      if (existsSync(p)) {
        process.loadEnvFile(p);
      }
    }
  }
  return process.env.DATABASE_URL;
}

/**
 * Remove exclusivamente registros sintéticos (`*@juliapontes.test`) criados durante testes E2E,
 * evitando que dados artificiais (ex.: payloads de teste XSS) poluam o banco local de validação.
 */
export async function cleanupE2eTestUser(email: string): Promise<void> {
  if (!email.endsWith("@juliapontes.test")) return;
  const dbUrl = resolveLocalDbUrl();
  if (!dbUrl) return;

  const pool = new Pool({ connectionString: dbUrl, max: 1 });
  try {
    await pool.query(
      "DELETE FROM audit_logs WHERE actor_user_id IN (SELECT id FROM users WHERE email = $1)",
      [email],
    );
    await pool.query(
      "DELETE FROM orders WHERE user_id IN (SELECT id FROM users WHERE email = $1)",
      [email],
    );
    await pool.query(
      "DELETE FROM subscriptions WHERE user_id IN (SELECT id FROM users WHERE email = $1)",
      [email],
    );
    await pool.query("DELETE FROM users WHERE email = $1", [email]);
  } finally {
    await pool.end();
  }
}

export async function cleanupE2eContactMessage(email: string): Promise<void> {
  if (!email.endsWith("@juliapontes.test")) return;
  const dbUrl = resolveLocalDbUrl();
  if (!dbUrl) return;

  const pool = new Pool({ connectionString: dbUrl, max: 1 });
  try {
    await pool.query("DELETE FROM contact_messages WHERE email = $1", [email]);
  } finally {
    await pool.end();
  }
}

/**
 * Remove a página institucional sintética criada pelo E2E (slug exato ou variante de soft
 * delete `--del-*`), preservando o restante do conteúdo do banco local.
 */
export async function cleanupE2eInstitutionalPage(slug: string): Promise<void> {
  const dbUrl = resolveLocalDbUrl();
  if (!dbUrl) return;

  const pool = new Pool({ connectionString: dbUrl, max: 1 });
  try {
    await pool.query(
      "DELETE FROM institutional_pages WHERE slug = $1 OR slug LIKE $2 OR slug LIKE $3",
      [slug, `${slug}--del-%`, `${slug}-restaurado-%`],
    );
  } finally {
    await pool.end();
  }
}
