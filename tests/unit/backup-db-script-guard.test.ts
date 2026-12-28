import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const SCRIPT_PATH = resolve(ROOT, "scripts/ops/backup-db.sh");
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
 * Guarda do backup diário (runbook §4 · juliapontes#70).
 * Trava contra drift: pg_dump custom sem owner/acl -> age -> upload R2
 * (rclone ou aws S3-compatível) -> checagem de tamanho -> ping de heartbeat só
 * no fim; --local-only sem upload/ping; falha nunca pings; zero segredo logado.
 */
describe("scripts/ops/backup-db.sh — backup diário pg_dump + age + R2 + heartbeat (juliapontes#70)", () => {
  const code = stripComments(SCRIPT);

  it("é executável, usa bash estrito e trap de limpeza", () => {
    expect(SCRIPT.startsWith("#!/usr/bin/env bash\n")).toBe(true);
    // O bit de execução não é representado no filesystem do Windows (NTFS);
    // nos demais SOs o script precisa estar executável.
    if (process.platform !== "win32") {
      expect(statSync(SCRIPT_PATH).mode & 0o111).toBeGreaterThan(0);
    }
    expect(code).toMatch(/^set -euo pipefail$/mu);
    expect(code).toMatch(/trap cleanup EXIT INT TERM/u);
    // O arquivo em claro nunca é deixado para trás.
    expect(code).toMatch(/rm -rf -- "\$TMP_DIR"/u);
    expect(code).toMatch(/rm -f -- "\$PLAIN"/u);
  });

  it("faz pg_dump --format=custom --no-owner --no-acl a partir de DATABASE_URL", () => {
    expect(code).toContain(
      'pg_dump --format=custom --no-owner --no-acl --dbname="$DATABASE_URL"',
    );
    expect(code).toContain('[[ -n "${DATABASE_URL:-}" ]]');
  });

  it("cifra com age usando a chave pública BACKUP_AGE_RECIPIENT", () => {
    expect(code).toContain('command -v age >/dev/null 2>&1');
    expect(code).toContain('BACKUP_AGE_RECIPIENT="${BACKUP_AGE_RECIPIENT:-}"');
    expect(code).toContain('age -r "$BACKUP_AGE_RECIPIENT" --output="$ENCRYPTED" "$PLAIN"');
  });

  it("verifica tamanho > 0 antes de continuar", () => {
    expect(code).toContain('[[ -s "$PLAIN" ]]');
    expect(code).toContain('[[ -s "$ENCRYPTED" ]]');
    expect(code).toMatch(/ENC_SIZE=.*wc -c/u);
    expect(code).toContain("(( ENC_SIZE > 0 ))");
  });

  it("faz upload para R2 via rclone copyto OU aws s3 cp --endpoint-url", () => {
    expect(code).toContain('OBJECT_KEY="${BACKUP_BUCKET}/${BACKUP_DATE}.dump.age"');
    expect(code).toContain('BACKUP_BUCKET="${BACKUP_BUCKET:-juliapontes-backups}"');
    expect(code).toContain('rclone copyto "$ENCRYPTED" "${RCLONE_REMOTE}:${OBJECT_KEY}"');
    expect(code).toContain('aws s3 cp "$ENCRYPTED" "s3://${OBJECT_KEY}"');
    expect(code).toContain('--endpoint-url "$R2_ENDPOINT_URL"');
    expect(code).toContain("R2_ACCESS_KEY_ID");
    expect(code).toContain("R2_SECRET_ACCESS_KEY");
  });

  it("só faz o ping do heartbeat DEPOIS do upload", () => {
    const uploadIdx = code.indexOf("rclone copyto");
    const awsIdx = code.indexOf("aws s3 cp");
    const pingIdx = code.indexOf('--output /dev/null "$BACKUP_HEARTBEAT_URL"');
    expect(uploadIdx).toBeGreaterThan(-1);
    expect(awsIdx).toBeGreaterThan(-1);
    expect(pingIdx).toBeGreaterThan(uploadIdx);
    expect(pingIdx).toBeGreaterThan(awsIdx);
    expect(code).toContain("curl --fail --silent --show-error");
    expect(code).toContain('command -v curl >/dev/null 2>&1');
    // Falha do ping derruba o script (exit != 0).
    expect(code).toMatch(/|| die "ping de heartbeat falhou"/u);
  });

  it("suporta --local-only sem upload e sem ping", () => {
    expect(code).toMatch(/--local-only\|--dry-run/u);
    expect(code).toMatch(/LOCAL_ONLY=true/u);
    const localBranch = code.slice(
      code.indexOf('if [[ "$LOCAL_ONLY" == true ]]'),
      code.indexOf("UPLOADER="),
    );
    expect(localBranch).toContain("exit 0");
    expect(localBranch).not.toContain("rclone copyto");
    expect(localBranch).not.toContain("BACKUP_HEARTBEAT_URL");
  });

  it("falha cedo se faltar dependência/variável obrigatória", () => {
    for (const dep of ["pg_dump", "age"]) {
      expect(code).toContain(`command -v ${dep} >/dev/null 2>&1`);
    }
    expect(code).toMatch(/|| die "BACKUP_AGE_RECIPIENT não definida/u);
    expect(code).toMatch(/|| die "BACKUP_HEARTBEAT_URL não definida"/u);
    expect(code).toMatch(/nenhum uploader disponível/u);
  });

  it("nunca imprime segredos (DATABASE_URL, chaves R2, URL do heartbeat)", () => {
    const logLines = code
      .split(/\r?\n/u)
      .filter((line) => /^\s*(log|die|printf|echo)\s+/u.test(line));
    expect(logLines.length).toBeGreaterThan(0);
    for (const line of logLines) {
      expect(line, `possível log de segredo: ${line.trim()}`).not.toMatch(
        /\$\{?(DATABASE_URL|R2_SECRET_ACCESS_KEY|R2_ACCESS_KEY_ID|BACKUP_HEARTBEAT_URL)\b/u,
      );
    }
    // Nenhum segredo hardcoded (somente no código executável, sem comentários).
    expect(code).not.toMatch(/https?:\/\/[^\s"']*\.r2\.cloudflarestorage\.com/u);
    expect(code).not.toMatch(/age1[0-9a-z]{20,}/u);
    expect(code).not.toMatch(/[A-Za-z0-9/+]{40,}=/u);
  });
});

describe("scripts/ops/README.md — documentação do backup diário", () => {
  it("documenta as variáveis, o cron/systemd 03:00 UTC e a retenção GFS", () => {
    for (const v of [
      "DATABASE_URL",
      "BACKUP_AGE_RECIPIENT",
      "BACKUP_BUCKET",
      "R2_ENDPOINT_URL",
      "R2_ACCESS_KEY_ID",
      "R2_SECRET_ACCESS_KEY",
      "BACKUP_HEARTBEAT_URL",
    ]) {
      expect(README).toContain(v);
    }
    expect(README).toContain("--local-only");
    expect(README).toContain("03:00 UTC");
    expect(README).toContain("OnCalendar=*-*-* 03:00:00 UTC");
    expect(README).toContain("0 3 * * *");
    // Retenção GFS: 7 diários, 4 semanais, 6 mensais.
    expect(README).toMatch(/7 di[aá]rios/u);
    expect(README).toMatch(/4 semanais/u);
    expect(README).toMatch(/6 mensais/u);
    // Drill de restore documentado.
    expect(README).toContain("age -d -i");
    expect(README).toContain("pg_restore");
  });
});
