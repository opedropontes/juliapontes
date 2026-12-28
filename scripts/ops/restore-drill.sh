#!/usr/bin/env bash
# ==============================================================================
# Drill de restore mensal — R2 -> age -d -> pgvector efêmero + sanidade
# ==============================================================================
# Runbook §4 (drill mensal obrigatório) · issue juliapontes#71.
#
# Fluxo:
#   1. baixa o último <YYYY-MM-DD>.dump.age do bucket R2 privado
#      (ou usa --local-file <path> para testar sem R2)
#   2. descriptografa com a chave PRIVADA age (BACKUP_AGE_IDENTITY), guardada
#      FORA da VPS pelo responsável
#   3. sobe um container efêmero pgvector/pgvector:0.8.0-pg16 com porta aleatória
#   4. pg_restore --no-owner --no-acl em um banco dedicado dentro do container
#   5. SELECT count(*) em users, orders, entitlements, rag_chunks e imprime o
#      resultado (registro data + contagens)
#   6. remove o container e o dump em claro SEMPRE (trap EXIT INT TERM)
#
# Qualquer falha (arquivo ausente, decriptação inválida, tabela ausente no
# restore) encerra com exit != 0 (set -euo pipefail). Segredos nunca são logados.
#
# Uso:
#   scripts/ops/restore-drill.sh                      # baixa do R2 e restaura
#   scripts/ops/restore-drill.sh --local-file <path>  # usa um .dump.age local
#   scripts/ops/restore-drill.sh --help
#
# Variáveis (ver scripts/ops/README.md):
#   BACKUP_AGE_IDENTITY          obrigatória — arquivo com a chave PRIVADA age
#   BACKUP_BUCKET                default: juliapontes-backups
#   RESTORE_OBJECT_KEY           opcional  — chave exata no bucket (default: último .dump.age)
#   RESTORE_UPLOADER             rclone|aws (default: rclone se instalado, senão aws)
#   BACKUP_RCLONE_REMOTE         default: r2
#   R2_ENDPOINT_URL              obrigatória p/ uploader=aws
#   R2_ACCESS_KEY_ID             credencial R2 restrita (aws CLI)
#   R2_SECRET_ACCESS_KEY         credencial R2 restrita (aws CLI)
#   RESTORE_PGVECTOR_IMAGE       default: pgvector/pgvector:0.8.0-pg16
#   RESTORE_DB                   default: juliapontes_restore
#   RESTORE_CONTAINER_TIMEOUT_S  default: 60 (segundos aguardando o PG aceitar conexões)
# ==============================================================================
set -euo pipefail

readonly SCRIPT_NAME="${0##*/}"
readonly SANITY_TABLES=(users orders entitlements rag_chunks)
readonly PG_USER="postgres"

usage() {
  cat >&2 <<'EOF'
restore-drill.sh — drill mensal de restore (R2 -> age -d -> pgvector efêmero)

Uso:
  scripts/ops/restore-drill.sh                      # baixa o último .dump.age do R2
  scripts/ops/restore-drill.sh --local-file <path>  # usa um .dump.age local (sem R2)
  scripts/ops/restore-drill.sh --help

Variáveis principais: BACKUP_AGE_IDENTITY (chave PRIVADA age, obrigatória),
BACKUP_BUCKET (default juliapontes-backups), RESTORE_OBJECT_KEY, RESTORE_UPLOADER,
BACKUP_RCLONE_REMOTE, R2_ENDPOINT_URL/R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY
(uploader=aws), RESTORE_PGVECTOR_IMAGE (default pgvector/pgvector:0.8.0-pg16),
RESTORE_DB. Detalhes em scripts/ops/README.md.
EOF
}

log() {
  printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2
}

say() {
  printf '%s\n' "$*"
}

die() {
  log "ERRO: $*"
  exit 1
}

# --- Argumentos --------------------------------------------------------------

LOCAL_FILE=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --local-file)
      [[ $# -ge 2 ]] || die "--local-file exige um caminho"
      LOCAL_FILE="$2"
      shift 2
      ;;
    --local-file=*)
      LOCAL_FILE="${1#*=}"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      die "argumento desconhecido: $1 (use --help)"
      ;;
  esac
done

# --- Pré-requisitos e validação de variáveis --------------------------------

command -v docker >/dev/null 2>&1 || die "docker não encontrado no PATH"
command -v age >/dev/null 2>&1 || die "age não encontrado no PATH"

[[ -n "${BACKUP_AGE_IDENTITY:-}" ]] || die "BACKUP_AGE_IDENTITY não definida (chave privada age)"
[[ -f "$BACKUP_AGE_IDENTITY" ]] || die "BACKUP_AGE_IDENTITY não aponta para um arquivo: $BACKUP_AGE_IDENTITY"

IMAGE="${RESTORE_PGVECTOR_IMAGE:-pgvector/pgvector:0.8.0-pg16}"
RESTORE_DB="${RESTORE_DB:-juliapontes_restore}"
BUCKET="${BACKUP_BUCKET:-juliapontes-backups}"
TIMEOUT_S="${RESTORE_CONTAINER_TIMEOUT_S:-60}"

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/jp-restore-drill.XXXXXX")"
CONTAINER="jp-restore-drill-$$-$((RANDOM))"
PLAIN="$TMP_DIR/restore.dump"
ENCRYPTED="$TMP_DIR/backup.dump.age"

cleanup() {
  # O container efêmero e o dump em claro NUNCA ficam para trás, mesmo em falha.
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  rm -rf -- "$TMP_DIR" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

# --- 1. Obter o .dump.age (R2 ou arquivo local) -----------------------------

download_from_r2() {
  local dest="$1"
  local uploader="${RESTORE_UPLOADER:-}"
  if [[ -z "$uploader" ]]; then
    if command -v rclone >/dev/null 2>&1; then
      uploader="rclone"
    elif command -v aws >/dev/null 2>&1; then
      uploader="aws"
    else
      die "nenhum uploader disponível: instale rclone ou aws CLI"
    fi
  fi

  local key="${RESTORE_OBJECT_KEY:-}"

  case "$uploader" in
    rclone)
      command -v rclone >/dev/null 2>&1 || die "RESTORE_UPLOADER=rclone, mas rclone não está no PATH"
      local remote="${BACKUP_RCLONE_REMOTE:-r2}"
      if [[ -z "$key" ]]; then
        log "descobrindo o último backup em ${remote}:${BUCKET}"
        key="$(rclone lsf "${remote}:${BUCKET}" --files-only 2>/dev/null | grep -E '\.dump\.age$' | sort | tail -n1 || true)"
      fi
      [[ -n "$key" ]] || die "nenhum .dump.age encontrado em ${remote}:${BUCKET}"
      log "baixando ${remote}:${BUCKET}/${key}"
      rclone copyto "${remote}:${BUCKET}/${key}" "$dest"
      ;;
    aws)
      command -v aws >/dev/null 2>&1 || die "RESTORE_UPLOADER=aws, mas aws CLI não está no PATH"
      [[ -n "${R2_ENDPOINT_URL:-}" ]] || die "R2_ENDPOINT_URL não definida (necessária para o aws CLI)"
      [[ -n "${R2_ACCESS_KEY_ID:-}" ]] || die "R2_ACCESS_KEY_ID não definida"
      [[ -n "${R2_SECRET_ACCESS_KEY:-}" ]] || die "R2_SECRET_ACCESS_KEY não definida"
      if [[ -z "$key" ]]; then
        log "descobrindo o último backup em s3://${BUCKET}/"
        key="$(AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" \
               AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" \
               AWS_DEFAULT_REGION="auto" \
               aws s3 ls "s3://${BUCKET}/" --endpoint-url "$R2_ENDPOINT_URL" 2>/dev/null \
               | awk '{print $4}' | grep -E '\.dump\.age$' | sort | tail -n1 || true)"
      fi
      [[ -n "$key" ]] || die "nenhum .dump.age encontrado em s3://${BUCKET}/"
      log "baixando s3://${BUCKET}/${key}"
      AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" \
        AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" \
        AWS_DEFAULT_REGION="auto" \
        aws s3 cp "s3://${BUCKET}/${key}" "$dest" \
          --endpoint-url "$R2_ENDPOINT_URL" \
          --only-show-errors
      ;;
    *)
      die "RESTORE_UPLOADER inválido: $uploader (use rclone ou aws)"
      ;;
  esac
}

if [[ -n "$LOCAL_FILE" ]]; then
  [[ -f "$LOCAL_FILE" ]] || die "arquivo local não encontrado: $LOCAL_FILE"
  [[ -s "$LOCAL_FILE" ]] || die "arquivo local vazio: $LOCAL_FILE"
  log "usando arquivo local: $LOCAL_FILE"
  cp -- "$LOCAL_FILE" "$ENCRYPTED"
else
  download_from_r2 "$ENCRYPTED"
fi

[[ -s "$ENCRYPTED" ]] || die "arquivo cifrado ausente ou vazio após a obtenção"

# --- 2. Descriptografar (chave privada fora da VPS) -------------------------

log "descriptografando com age (-d -i BACKUP_AGE_IDENTITY)"
age -d -i "$BACKUP_AGE_IDENTITY" --output="$PLAIN" "$ENCRYPTED" \
  || die "decriptação age falhou (chave privada incorreta ou arquivo corrompido?)"

[[ -s "$PLAIN" ]] || die "dump descriptografado vazio"
log "dump descriptografado ($(wc -c <"$PLAIN" | tr -d ' ') bytes)"

# --- 3. Container efêmero pgvector (porta aleatória) ------------------------

log "subindo container efêmero ${IMAGE} (${CONTAINER})"
docker run --rm -d --name "$CONTAINER" \
  -e POSTGRES_HOST_AUTH_METHOD=trust \
  -e POSTGRES_PASSWORD=drill-only \
  -p "127.0.0.1:0:5432" \
  "$IMAGE" >/dev/null

PORT="$(docker port "$CONTAINER" 5432/tcp 2>/dev/null | head -n1 || true)"
if [[ -n "$PORT" ]]; then
  log "porta aleatória publicada: $PORT"
fi

log "aguardando o PostgreSQL aceitar conexões (até ${TIMEOUT_S}s)"
READY=false
for ((i = 0; i < TIMEOUT_S; i++)); do
  if docker exec "$CONTAINER" pg_isready -U "$PG_USER" -d postgres >/dev/null 2>&1; then
    READY=true
    break
  fi
  sleep 1
done
[[ "$READY" == true ]] || die "container não ficou pronto em ${TIMEOUT_S}s"

# --- 4. pg_restore real -----------------------------------------------------

docker exec "$CONTAINER" createdb -U "$PG_USER" "$RESTORE_DB"
log "restaurando com pg_restore --no-owner --no-acl no banco ${RESTORE_DB}"
docker exec -i "$CONTAINER" pg_restore --no-owner --no-acl --dbname="$RESTORE_DB" -U "$PG_USER" < "$PLAIN"

# --- 5. Queries de sanidade -------------------------------------------------

log "rodando queries de sanidade"
say "drill de restore — $(date -u +%Y-%m-%dT%H:%M:%SZ) — $(basename -- "$CONTAINER")"
say "banco restaurado: ${RESTORE_DB} (imagem ${IMAGE})"

STATUS=0
for t in "${SANITY_TABLES[@]}"; do
  if n="$(docker exec "$CONTAINER" psql -U "$PG_USER" -d "$RESTORE_DB" -tAc "SELECT count(*) FROM \"${t}\";" 2>/dev/null)"; then
    say "$(printf '%-14s %s' "$t" "$n")"
  else
    log "FALHA: tabela '${t}' ausente ou ilegível no restore"
    STATUS=1
  fi
done

if [[ "$STATUS" -eq 0 ]]; then
  log "drill de restore concluído com sucesso"
else
  die "drill de restore falhou: tabelas de sanidade ausentes"
fi
