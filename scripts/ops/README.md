# scripts/ops — Operação diária (backup do PostgreSQL)

Rotina do **runbook §4** (issue `juliapontes#70`): backup diário às **03:00 UTC** do
PostgreSQL de produção, cifrado com `age` e enviado para o bucket R2 privado
`juliapontes-backups`, com ping de heartbeat ao final (falha = sem ping = alerta).

## `backup-db.sh`

Fluxo (`set -euo pipefail`, `trap` de limpeza, nenhum segredo impresso):

1. `pg_dump --format=custom --no-owner --no-acl` lendo `DATABASE_URL`.
2. `age -r "$BACKUP_AGE_RECIPIENT"` — cifra com a **chave pública** age (a privada fica
   fora da VPS, guardada pelo responsável).
3. Upload para o R2 via `rclone copyto` (remote `r2`) **ou** `aws s3 cp --endpoint-url`
   (S3-compatível), objeto `juliapontes-backups/<YYYY-MM-DD>.dump.age` (data em UTC).
4. Verifica tamanho > 0 do arquivo cifrado (e o sucesso de cada passo anterior).
5. Só depois de tudo ok: `curl` em `BACKUP_HEARTBEAT_URL` (UptimeRobot/Healthchecks.io).
6. O dump em claro é apagado do diretório temporário dentro do `trap` (também em falha).

Qualquer erro em qualquer passo → **exit != 0** e **sem ping de sucesso** (o monitor
dispara o alerta de "backup atrasado").

### Uso

```bash
# Backup completo (produção / cron)
scripts/ops/backup-db.sh

# Apenas dump + cifra local, sem upload nem heartbeat (testes/drill)
scripts/ops/backup-db.sh --local-only

# Teste local preservando o .dump.age em um diretório
BACKUP_LOCAL_DIR=/tmp/jp-backup scripts/ops/backup-db.sh --local-only
```

### Variáveis de ambiente

| Variável | Obrigatória | Default | Descrição |
| --- | --- | --- | --- |
| `DATABASE_URL` | sim | — | `postgresql://user:pass@host:5432/db` (nunca logada) |
| `BACKUP_AGE_RECIPIENT` | sim | — | Chave pública `age1...` (ou `ssh-ed25519 ...`) |
| `BACKUP_BUCKET` | não | `juliapontes-backups` | Bucket R2 privado de backups |
| `BACKUP_UPLOADER` | não | `rclone` se instalado, senão `aws` | `rclone` ou `aws` |
| `BACKUP_RCLONE_REMOTE` | não | `r2` | Nome do remote rclone (`rclone config`) |
| `R2_ENDPOINT_URL` | sim p/ `aws` | — | `https://<account>.r2.cloudflarestorage.com` |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | sim p/ `aws` | — | Token R2 restrito a **Object Read & Write** só do bucket de backups |
| `BACKUP_HEARTBEAT_URL` | sim fora de `--local-only` | — | URL de ping do UptimeRobot/Healthchecks.io |
| `BACKUP_LOCAL_DIR` | não | — | Em `--local-only`, diretório onde preservar o `.dump.age` |
| `BACKUP_DATE` | não | data UTC | Override de `YYYY-MM-DD` (testes) |

Credenciais de R2 usam **token de API restrito ao bucket `juliapontes-backups`** (não
reutilizar as chaves de mídia/produção). Nunca commitar `.env` nem escrever segredos na
linha de comando do cron — use `EnvironmentFile=` do systemd ou `chmod 600` no env file.

## `restore-drill.sh` — drill de restore mensal (issue `juliapontes#71`)

Fluxo (`set -euo pipefail`, `trap` de limpeza, nenhum segredo impresso):

1. Baixa o **último** `YYYY-MM-DD.dump.age` do bucket R2 (ou usa `--local-file <path>`
   para testar sem R2).
2. Descriptografa com `age -d -i "$BACKUP_AGE_IDENTITY"` — a chave **privada** age
   fica **fora da VPS**, guardada pelo responsável.
3. Sobe um container efêmero `pgvector/pgvector:0.8.0-pg16` (`docker run --rm -d`,
   **porta aleatória** `-p 127.0.0.1:0:5432`).
4. `pg_restore --no-owner --no-acl` em um banco dedicado (`RESTORE_DB`).
5. Roda `SELECT count(*)` em `users`, `orders`, `entitlements`, `rag_chunks` e
   imprime o resultado (registro de data + contagens).
6. Remove o container e o dump em claro SEMPRE (`trap cleanup EXIT INT TERM`).

Qualquer falha (arquivo ausente, decriptação inválida, tabela de sanidade ausente)
→ **exit != 0**. O drill deve rodar **ao menos mensalmente** (ADR 0007).

### Uso

```bash
# Drill completo: baixa o último .dump.age do R2 e restaura
BACKUP_AGE_IDENTITY=/caminho/age-key.txt scripts/ops/restore-drill.sh

# Teste local a partir de um .dump.age já baixado (sem R2)
BACKUP_AGE_IDENTITY=/caminho/age-key.txt scripts/ops/restore-drill.sh --local-file ./2026-12-30.dump.age
```

### Variáveis de ambiente (`restore-drill.sh`)

| Variável | Obrigatória | Default | Descrição |
| --- | --- | --- | --- |
| `BACKUP_AGE_IDENTITY` | sim | — | Arquivo com a chave **privada** age (`AGE-SECRET-KEY-1...`); nunca na VPS |
| `BACKUP_BUCKET` | não | `juliapontes-backups` | Bucket R2 privado |
| `RESTORE_OBJECT_KEY` | não | último `.dump.age` | Chave exata do objeto no bucket |
| `RESTORE_UPLOADER` | não | `rclone` se instalado, senão `aws` | `rclone` ou `aws` |
| `BACKUP_RCLONE_REMOTE` | não | `r2` | Nome do remote rclone |
| `R2_ENDPOINT_URL` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | sim p/ `aws` | — | Endpoint e token R2 restrito |
| `RESTORE_PGVECTOR_IMAGE` | não | `pgvector/pgvector:0.8.0-pg16` | Imagem do container efêmero |
| `RESTORE_DB` | não | `juliapontes_restore` | Banco de destino dentro do container |
| `RESTORE_CONTAINER_TIMEOUT_S` | não | `60` | Segundos aguardando o PostgreSQL aceitar conexões |

### Restaurar manualmente (referência)

```bash
# Baixar do R2 e decifrar com a chave privada age (guardada fora da VPS)
rclone copyto r2:juliapontes-backups/2026-12-30.dump.age ./2026-12-30.dump.age
age -d -i /caminho/age-key.txt -o ./2026-12-30.dump ./2026-12-30.dump.age
pg_restore --clean --if-exists --no-owner --no-acl -d "$RESTORE_DATABASE_URL" ./2026-12-30.dump
```

## Agendamento — 03:00 UTC diário

### systemd timer (recomendado na VPS OCI ARM64)

`/etc/systemd/system/juliapontes-backup.service`:

```ini
[Unit]
Description=Backup diário PostgreSQL (juliapontes)
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=oneshot
User=backup
WorkingDirectory=/opt/juliapontes
EnvironmentFile=/etc/juliapontes/backup.env
ExecStart=/opt/juliapontes/scripts/ops/backup-db.sh
```

`/etc/systemd/system/juliapontes-backup.timer`:

```ini
[Unit]
Description=Backup diário PostgreSQL 03:00 UTC

[Timer]
OnCalendar=*-*-* 03:00:00 UTC
Persistent=true
RandomizedDelaySec=120

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now juliapontes-backup.timer
systemctl list-timers juliapontes-backup.timer
journalctl -u juliapontes-backup.service -n 50
```

`Persistent=true` roda o backup no boot se a VPS estava desligada na hora marcada.

### cron (alternativa)

```cron
# 03:00 UTC diário — backup PostgreSQL -> age -> R2 + heartbeat
0 3 * * * backup /opt/juliapontes/scripts/ops/backup-db.sh >> /var/log/juliapontes-backup.log 2>&1
```

`/etc/juliapontes/backup.env` (dono `root:backup`, `chmod 640`) contém as variáveis acima.

## Retenção GFS (lifecycle do bucket R2)

A retenção é feita pelas **regras de lifecycle** do R2 (não pelo script):

- **7 diários** — `juliapontes-backups/YYYY-MM-DD.dump.age`
- **4 semanais** — cópia/regra do domingo (ou `BACKUP_DATASET` distinto no cron de domingo)
- **6 mensais** — cópia do dia 1º de cada mês

Configure no bucket `juliapontes-backups` (Cloudflare R2 → Bucket → Settings → Object
lifecycle rules), por prefixo/exceção, de modo que objetos mais antigos que:

- 7 dias (prefixo diário) → delete/expira;
- 4 semanas (prefixo semanal) → expira;
- 6 meses (prefixo mensal) → expira.

Exemplo de política (aplicar na API/Cloudflare, ajustando os prefixos se usar cópias):

```json
[
  { "id": "expire-daily",   "filter": { "prefix": "daily/" },   "expiration": { "days": 7 } },
  { "id": "expire-weekly",  "filter": { "prefix": "weekly/" },  "expiration": { "days": 28 } },
  { "id": "expire-monthly", "filter": { "prefix": "monthly/" }, "expiration": { "days": 186 } }
]
```

> Se o bucket guardar apenas `YYYY-MM-DD.dump.age` na raiz, use o prefixo por data no
> cron (domingos e dia 1º escrevem em `weekly/` e `monthly/` via `BACKUP_BUCKET`) ou
> recorra à regra de expiração única de 7 dias + cópias semanais/mensais no prefixo
> retido. O importante: **nunca** deixe o objeto monolith crescer sem expiração e
> mantenha ao menos um backup mensal verificável.

## `uptimerobot-setup.mjs` — 4 monitores do UptimeRobot (issue `juliapontes#77`)

Camada **1 (sentinela externa)** do Runbook §2 / ADR-0007 §3: como a VPS pode cair por
completo, o alerta precisa vir de fora dela. O script provisiona de forma **idempotente** os
4 monitores a partir de `UPTIMEROBOT_API_KEY` + `SITE_URL`, usando a **API v2** do UptimeRobot
(`POST https://api.uptimerobot.com/v2/newMonitor` · `/editMonitor` · `/getMonitors`).

| # | Monitor (`friendly_name`) | Tipo | Alvo | Intervalo |
| --- | --- | --- | --- | --- |
| 1 | `JP · Home (keyword)` | Keyword (`keyword_type=1` = existe) | `GET <SITE_URL>/pt` com a palavra `Júlia Pontes` | 5 min |
| 2 | `JP · /api/health` | Keyword (`keyword_type=1`) | `GET <SITE_URL>/api/health` contendo `"status":"ok"` (200 + DB + worker) | 5 min |
| 3 | `JP · SSL & domínio` | HTTP(s) | `<SITE_URL>` | 1 h |
| 4 | `JP · Backup diário (heartbeat)` | Heartbeat (push) | sem URL — o `backup-db.sh` (#70) faz `curl` na URL de push após cada backup | 24 h (alerta ~26 h sem ping) |

- **SSL/domínio:** a UptimeRobot monitora a validade do certificado/domínio dos monitores
  HTTPS e envia alertas **30/14/7 dias** antes do vencimento (configurado no *alert contact*
  da conta, não por monitor). O monitor 3 garante que a URL seja HTTPS.
- **Dead Man's Switch:** com o monitor 4 (heartbeat) criado, copie a URL de push exibida pelo
  script (`https://heartbeat.uptimerobot.com/...`) para `BACKUP_HEARTBEAT_URL` no ambiente do
  `backup-db.sh`. Se você usar um serviço externo (ex.: Healthchecks.io) em
  `BACKUP_HEARTBEAT_URL`, o monitor 4 **não** é gerenciado pelo script (o plano fica com 3).
- **Idempotência:** a API v2 não tem upsert. O script lê `getMonitors` e casa cada monitor
  desejado pelo `friendly_name` — existente => `editMonitor` (atualiza), ausente =>
  `newMonitor` (cria). Rodar N vezes não duplica nada.
- **Segurança:** `UPTIMEROBOT_API_KEY` vai apenas no corpo da requisição e **nunca** é logada
  (nem em `--dry-run`, nem em erro); nenhum segredo é hardcoded. Erros da API são reportados
  com o endpoint, a mensagem e o parâmetro ofensor.

### Uso

```bash
# Plano dos monitores SEM credenciais e SEM tocar na API (seguro para CI/revisão)
node scripts/ops/uptimerobot-setup.mjs --dry-run

# Provisionar (cria/atualiza os 4 monitores de forma idempotente)
UPTIMEROBOT_API_KEY=... SITE_URL=https://juliapontes.com.br \
  node scripts/ops/uptimerobot-setup.mjs

# Auto-verificação do plano/idempotência/fail-closed, sem rede
node scripts/ops/uptimerobot-setup.mjs --self-test
```

### Variáveis de ambiente (`uptimerobot-setup.mjs`)

| Variável | Obrigatória | Default | Descrição |
| --- | --- | --- | --- |
| `UPTIMEROBOT_API_KEY` | sim (fora de `--dry-run`) | — | *Main API key* da conta (Integrations & API → API); nunca logada |
| `SITE_URL` | não | `https://juliapontes.com.br` | Origem pública monitorada (sem barra final) |
| `BACKUP_HEARTBEAT_URL` | não | — | Heartbeat **externo** (ex.: Healthchecks.io) — se definido num host que não é `uptimerobot.com`, o monitor 4 sai do plano |

Exit codes: `0` sucesso (inclui `--dry-run`) · `2` erro de configuração/API (fail-closed).

