import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const SCRIPT_PATH = resolve(ROOT, "scripts/ops/restore-drill.sh");
const README_PATH = resolve(ROOT, "scripts/ops/README.md");

const SCRIPT = readFileSync(SCRIPT_PATH, "utf8");
const README = readFileSync(README_PATH, "utf8");

/** Remove linhas de comentário (`#`) mantendo o código executável do script. */
function stripComments(source: string): string {
  return source
    .split(/\r?\n/u)
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
}

/**
 * Guarda do drill de restore (runbook §4 · juliapontes#71).
 * Trava contra drift: baixa o último .dump.age do R2 (ou --local-file) ->
 * age -d com a chave privada -> container efêmero pgvector (porta aleatória) ->
 * pg_restore --no-owner --no-acl -> SELECT count(*) em users/orders/entitlements/
 * rag_chunks; container e dump em claro sempre removidos pelo trap; falha = exit != 0.
 */
describe("scripts/ops/restore-drill.sh — drill de restore R2 -> age -> pgvector (juliapontes#71)", () => {
  const code = stripComments(SCRIPT);

  it("é executável, usa bash estrito e trap de limpeza do container + dump", () => {
    expect(SCRIPT.startsWith("#!/usr/bin/env bash\n")).toBe(true);
    if (process.platform !== "win32") {
      expect(statSync(SCRIPT_PATH).mode & 0o111).toBeGreaterThan(0);
    }
    expect(code).toMatch(/^set -euo pipefail$/mu);
    expect(code).toMatch(/trap cleanup EXIT INT TERM/u);
    // Container efêmero e dump em claro nunca ficam para trás.
    expect(code).toMatch(/docker rm -f "\$CONTAINER"/u);
    expect(code).toMatch(/rm -rf -- "\$TMP_DIR"/u);
  });

  it("descriptografa com age usando a chave PRIVADA BACKUP_AGE_IDENTITY", () => {
    expect(code).toContain('command -v age >/dev/null 2>&1');
    expect(code).toContain('[[ -n "${BACKUP_AGE_IDENTITY:-}" ]]');
    expect(code).toContain('[[ -f "$BACKUP_AGE_IDENTITY" ]]');
    expect(code).toContain('age -d -i "$BACKUP_AGE_IDENTITY" --output="$PLAIN" "$ENCRYPTED"');
    // Falha na decriptação derruba o script.
    expect(code).toMatch(/\|\| die "decriptação age falhou/u);
  });

  it("sobe container efêmero pgvector com porta aleatória", () => {
    expect(code).toContain('IMAGE="${RESTORE_PGVECTOR_IMAGE:-pgvector/pgvector:0.8.0-pg16}"');
    expect(code).toContain('docker run --rm -d --name "$CONTAINER"');
    expect(code).toContain('-p "127.0.0.1:0:5432"');
    // Espera o PostgreSQL aceitar conexões antes de restaurar.
    expect(code).toContain('docker exec "$CONTAINER" pg_isready');
  });

  it("faz pg_restore --no-owner --no-acl em banco dedicado", () => {
    expect(code).toContain('docker exec "$CONTAINER" createdb -U "$PG_USER" "$RESTORE_DB"');
    expect(code).toContain(
      'docker exec -i "$CONTAINER" pg_restore --no-owner --no-acl --dbname="$RESTORE_DB" -U "$PG_USER"',
    );
  });

  it("roda SELECT count(*) nas tabelas de sanidade", () => {
    expect(code).toContain("SANITY_TABLES=(users orders entitlements rag_chunks)");
    expect(code).toContain('psql -U "$PG_USER" -d "$RESTORE_DB" -tAc "SELECT count(*) FROM');
  });

  it("suporta --local-file para teste sem R2", () => {
    expect(code).toMatch(/--local-file\)/u);
    expect(code).toMatch(/--local-file=\*\)/u);
    expect(code).toContain("LOCAL_FILE=\"$2\"");
    // Arquivo ausente/vazio = falha antecipada.
    expect(code).toMatch(/\|\| die "arquivo local não encontrado/u);
    expect(code).toMatch(/\|\| die "arquivo local vazio/u);
  });

  it("baixa do R2 via rclone OU aws (uploader auto)", () => {
    expect(code).toContain('BACKUP_BUCKET:-juliapontes-backups');
    expect(code).toContain('rclone copyto "${remote}:${BUCKET}/${key}" "$dest"');
    expect(code).toContain('aws s3 cp "s3://${BUCKET}/${key}" "$dest"');
    expect(code).toContain('--endpoint-url "$R2_ENDPOINT_URL"');
    expect(code).toMatch(/nenhum uploader disponível/u);
  });

  it("falha cedo se faltar docker/age e nunca imprime segredos", () => {
    expect(code).toContain('command -v docker >/dev/null 2>&1');
    const logLines = code
      .split(/\r?\n/u)
      .filter((line) => /^\s*(log|say|die|printf|echo)\s+/u.test(line));
    expect(logLines.length).toBeGreaterThan(0);
    for (const line of logLines) {
      expect(line, `possível log de segredo: ${line.trim()}`).not.toMatch(
        /\$\{?(R2_SECRET_ACCESS_KEY|R2_ACCESS_KEY_ID)\b/u,
      );
    }
    expect(code).not.toMatch(/https?:\/\/[^\s"']*\.r2\.cloudflarestorage\.com/u);
    expect(code).not.toMatch(/AGE-SECRET-KEY-1[0-9A-Z]{10,}/u);
  });
});

describe("scripts/ops/README.md — documentação do drill de restore", () => {
  it("documenta restore-drill.sh, --local-file, variáveis e as tabelas de sanidade", () => {
    expect(README).toContain("restore-drill.sh");
    expect(README).toContain("--local-file");
    expect(README).toContain("BACKUP_AGE_IDENTITY");
    expect(README).toContain("pgvector/pgvector:0.8.0-pg16");
    expect(README).toContain("pg_restore --no-owner --no-acl");
    for (const t of ["users", "orders", "entitlements", "rag_chunks"]) {
      expect(README).toContain(t);
    }
    // Drill mensal documentado.
    expect(README).toMatch(/mensal/iu);
  });
});
