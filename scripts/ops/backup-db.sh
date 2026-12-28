#!/usr/bin/env bash
# ==============================================================================
# Backup diário do PostgreSQL — pg_dump --format=custom + age + upload R2 + ping
# ==============================================================================
# Runbook §4 (rotina diária 03:00 UTC) · issue juliapontes#70.
#
# Fluxo:
#   1. pg_dump --format=custom --no-owner --no-acl  (lê DATABASE_URL)
#   2. age -r "$BACKUP_AGE_RECIPIENT"               (cifra com chave pública)
#   3. upload para o bucket R2 privado (rclone OU aws CLI S3-compatível)
#      chave: <BACKUP_BUCKET>/<YYYY-MM-DD>.dump.age (data em UTC)
#   4. checa tamanho > 0 do arquivo cifrado
#   5. curl no BACKUP_HEARTBEAT_URL (UptimeRobot/Healthchecks.io) SÓ se tudo acima passou
#
# Qualquer falha interrompe o script (set -euo pipefail) com exit != 0 e SEM ping.
# Segredos (DATABASE_URL, chaves R2, URL do heartbeat) nunca são impressos.
#
# Uso:
#   scripts/ops/backup-db.sh              # backup completo + upload + ping
#   scripts/ops/backup-db.sh --local-only # dump + cifra local apenas (sem upload/ping)
#   scripts/ops/backup-db.sh --help
#
# Variáveis (ver scripts/ops/README.md):
#   DATABASE_URL             obrigatória — postgresql://user:pass@host:5432/db
#   BACKUP_AGE_RECIPIENT     obrigatória — chave pública age (age1...) ou ssh-ed25519
#   BACKUP_BUCKET            default: juliapontes-backups
#   R2_ENDPOINT_URL          obrigatória p/ aws CLI (ex.: https://<account>.r2.cloudflarestorage.com)
#   R2_ACCESS_KEY_ID         credencial R2 restrita (aws CLI)
#   R2_SECRET_ACCESS_KEY     credencial R2 restrita (aws CLI)
#   BACKUP_RCLONE_REMOTE     default: r2 (remote rclone configurado com as credenciais)
#   BACKUP_UPLOADER          rclone|aws (default: rclone se instalado, senão aws)
#   BACKUP_HEARTBEAT_URL     obrigatória fora de --local-only (URL do ping de sucesso)
#   BACKUP_LOCAL_DIR         diretório de saída em --local-only (default: mktemp)
#   BACKUP_DATE              override da data UTC (YYYY-MM-DD; útil p/ testes)
# ==============================================================================
set -euo pipefail

readonly SCRIPT_NAME="${0##*/}"

usage() {
  sed -n '2,38p' "$0" | sed 's/^# \{0,1\}//'
}

log() {
  printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2
}

die() {
  log "ERRO: $*"
  exit 1
}

LOCAL_ONLY=false
for arg in "$@"; do
  case "$arg" in
    --local-only|--dry-run)
      LOCAL_ONLY=true
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      die "argumento desconhecido: $arg (use --help)"
      ;;
  esac
done

# --- Pré-requisitos e validação de variáveis --------------------------------

command -v pg_dump >/dev/null 2>&1 || die "pg_dump não encontrado no PATH"
command -v age >/dev/null 2>&1 || die "age não encontrado no PATH"

[[ -n "${DATABASE_URL:-}" ]] || die "DATABASE_URL não definida"

BACKUP_AGE_RECIPIENT="${BACKUP_AGE_RECIPIENT:-}"
[[ -n "$BACKUP_AGE_RECIPIENT" ]] || die "BACKUP_AGE_RECIPIENT não definida (chave pública age)"

BACKUP_BUCKET="${BACKUP_BUCKET:-juliapontes-backups}"
BACKUP_DATE="${BACKUP_DATE:-$(date -u +%Y-%m-%d)}"
[[ "$BACKUP_DATE" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || die "BACKUP_DATE inválida (esperado YYYY-MM-DD)"

OBJECT_KEY="${BACKUP_BUCKET}/${BACKUP_DATE}.dump.age"

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/jp-backup.XXXXXX")"
cleanup() {
  # Nunca deixar dump em claro para trás, mesmo em falha.
  rm -rf -- "$TMP_DIR" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

PLAIN="$TMP_DIR/db.dump"
ENCRYPTED="$TMP_DIR/${BACKUP_DATE}.dump.age"

# --- 1. Dump -----------------------------------------------------------------

log "iniciando pg_dump (formato custom, sem owner/acl)"
pg_dump --format=custom --no-owner --no-acl --dbname="$DATABASE_URL" --file="$PLAIN"

[[ -s "$PLAIN" ]] || die "pg_dump gerou arquivo vazio"
log "dump gerado ($(wc -c <"$PLAIN" | tr -d ' ') bytes)"

# --- 2. Cifra com age --------------------------------------------------------

log "cifrando com age"
age -r "$BACKUP_AGE_RECIPIENT" --output="$ENCRYPTED" "$PLAIN"
rm -f -- "$PLAIN"

[[ -s "$ENCRYPTED" ]] || die "arquivo cifrado vazio ou ausente"
ENC_SIZE="$(wc -c <"$ENCRYPTED" | tr -d ' ')"
(( ENC_SIZE > 0 )) || die "tamanho do backup cifrado é 0"
log "backup cifrado pronto (${ENC_SIZE} bytes)"

# --- 3. Upload para o R2 (pulado em --local-only) ----------------------------

if [[ "$LOCAL_ONLY" == true ]]; then
  log "modo --local-only: upload e heartbeat pulados"
  if [[ -n "${BACKUP_LOCAL_DIR:-}" ]]; then
    mkdir -p -- "$BACKUP_LOCAL_DIR"
    mv -- "$ENCRYPTED" "$BACKUP_LOCAL_DIR/${BACKUP_DATE}.dump.age"
    log "arquivo local: ${BACKUP_LOCAL_DIR}/${BACKUP_DATE}.dump.age"
    exit 0
  fi
  # Sem BACKUP_LOCAL_DIR o diretório temporário é preservado para inspeção
  # (o dump em claro já foi removido; só sobra o arquivo cifrado).
  trap - EXIT INT TERM
  log "arquivo local: ${ENCRYPTED}"
  exit 0
fi

UPLOADER="${BACKUP_UPLOADER:-}"
if [[ -z "$UPLOADER" ]]; then
  if command -v rclone >/dev/null 2>&1; then
    UPLOADER="rclone"
  elif command -v aws >/dev/null 2>&1; then
    UPLOADER="aws"
  else
    die "nenhum uploader disponível: instale rclone ou aws CLI"
  fi
fi

log "enviando para R2 (uploader=${UPLOADER}, destino=${OBJECT_KEY})"
case "$UPLOADER" in
  rclone)
    command -v rclone >/dev/null 2>&1 || die "BACKUP_UPLOADER=rclone, mas rclone não está no PATH"
    RCLONE_REMOTE="${BACKUP_RCLONE_REMOTE:-r2}"
    rclone copyto "$ENCRYPTED" "${RCLONE_REMOTE}:${OBJECT_KEY}"
    ;;
  aws)
    command -v aws >/dev/null 2>&1 || die "BACKUP_UPLOADER=aws, mas aws CLI não está no PATH"
    [[ -n "${R2_ENDPOINT_URL:-}" ]] || die "R2_ENDPOINT_URL não definida (necessária para o aws CLI)"
    [[ -n "${R2_ACCESS_KEY_ID:-}" ]] || die "R2_ACCESS_KEY_ID não definida"
    [[ -n "${R2_SECRET_ACCESS_KEY:-}" ]] || die "R2_SECRET_ACCESS_KEY não definida"
    AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" \
      AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" \
      AWS_DEFAULT_REGION="auto" \
      aws s3 cp "$ENCRYPTED" "s3://${OBJECT_KEY}" \
        --endpoint-url "$R2_ENDPOINT_URL" \
        --only-show-errors
    ;;
  *)
    die "BACKUP_UPLOADER inválido: $UPLOADER (use rclone ou aws)"
    ;;
esac

log "upload concluído"

# --- 4. Ping de heartbeat (só depois de sucesso) -----------------------------

[[ -n "${BACKUP_HEARTBEAT_URL:-}" ]] || die "BACKUP_HEARTBEAT_URL não definida"
command -v curl >/dev/null 2>&1 || die "curl não encontrado no PATH"

log "enviando ping de heartbeat"
curl --fail --silent --show-error --max-time 15 --retry 3 --retry-delay 5 \
  --output /dev/null "$BACKUP_HEARTBEAT_URL" \
  || die "ping de heartbeat falhou"

log "backup concluído com sucesso (${OBJECT_KEY}, ${ENC_SIZE} bytes)"
