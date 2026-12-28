# Checklist de Go-Live — Lançamento Público (Fase 10)

- **Fase:** Fase 10 — Hardening Tier 3 & Go-Live ([issue #11](https://github.com/opedropontes/juliapontes/issues/11) · Etapa 4, issues `#63`–`#78`).
- **Escopo:** controles que precisam estar verificados antes de abrir a plataforma ao público, cada item com **dono**, **como verificar** e **evidência esperada**.
- **Documento público-seguro:** não contém hostnames internos, IPs, e-mails nem segredos. Os comandos usam os placeholders abaixo; os valores reais ficam no Coolify, na VPS e no cofre de senhas.

## Como usar

- Marque `[x]` **somente** depois de anexar a evidência (saída de comando, ID do run, artifact ou print) na issue do go-live. Sem evidência, o item fica aberto.
- **Dono** é o papel que executa e anexa a evidência; a aprovação final do go-live é do **PO (mantenedor)**.
- Papéis: `PO` (mantenedor/produto) · `@infra` (infraestrutura e operação) · `@sec` (AppSec/segurança) · `@dev` (aplicação) · `@documentador` (documentação).
- Placeholders: `<SITE_URL>` = origem pública sem barra final (ex.: `https://<dominio>`); `<sha>` = SHA completo (40 hex) do commit aprovado na `main`; `<run-id>` = ID numérico de um run do GitHub Actions.
- Os comandos rodam da raiz do repositório, **exceto** os marcados **(VPS)**, que rodam no host de produção (SSH via Cloudflare Access/Tailscale).
- Item que falha vira issue filha (ou `DT-nn` em [`dividas-tecnicas.md`](../planning/dividas-tecnicas.md), com gatilho = go-live) e **não** é marcado.
- Evidência nunca inclui valor de segredo, token, cookie de sessão nem dado pessoal de titular.

## Visão geral dos blocos

| # | Bloco | Itens | Dono principal | Fontes no repositório |
| :-: | :--- | :-: | :--- | :--- |
| 0 | Pré-requisito — commit aprovado e CI verde | 3 | `PO` · `@infra` | [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) |
| 1 | Deploy GHCR → Coolify (tag imutável) | 7 | `@infra` | [`.github/workflows/release.yml`](../../.github/workflows/release.yml) · [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml) |
| 2 | Saúde profunda — `/api/health` 200 com worker `up` | 6 | `@dev` · `@infra` | `src/app/api/health/route.ts` · [contrato §2.1](../architecture/contratos-schema-first.md) |
| 3 | UptimeRobot — 4 monitores | 6 | `@infra` | [`scripts/ops/uptimerobot-setup.mjs`](../../scripts/ops/uptimerobot-setup.mjs) |
| 4 | Backup diário + drill de restore | 7 | `@infra` | [`scripts/ops/backup-db.sh`](../../scripts/ops/backup-db.sh) · [`scripts/ops/restore-drill.sh`](../../scripts/ops/restore-drill.sh) |
| 5 | Observabilidade — Prometheus, Loki, Grafana via Cloudflare Access | 10 | `@infra` | [`docker-compose.prod.yml`](../../docker-compose.prod.yml) (perfil `observability`) · [`docker/observability/prometheus.yml`](../../docker/observability/prometheus.yml) |
| 6 | DAST (OWASP ZAP) e Lighthouse CI | 6 | `@sec` · `@dev` | [`.github/workflows/dast.yml`](../../.github/workflows/dast.yml) · [`.github/workflows/lighthouse.yml`](../../.github/workflows/lighthouse.yml) · [`lighthouserc.json`](../../lighthouserc.json) |
| 7 | Borda — WAF, rate limits e Turnstile | 7 | `@sec` | [`public-rate-limits.ts`](../../src/application/security/public-rate-limits.ts) · `next.config.ts` · `src/infrastructure/security/csp.ts` |
| 8 | Rotação de segredos | 5 | `@sec` · `PO` | [`.env.example`](../../.env.example) · `src/application/env.ts` |
| 9 | LGPD — consentimento, retenção e DPA | 8 | `PO` · `@sec` | [`retention-policy.ts`](../../src/domain/identity/retention-policy.ts) · `src/domain/content/consent.ts` |

---

## 0. Pré-requisito — commit aprovado e CI verde

- [ ] **0.1 CI verde no commit aprovado (`<sha>`)**
  - **Dono:** `PO`
  - **Como verificar:** `gh run list --workflow ci.yml --branch main --limit 1 --json databaseId,headSha,conclusion` → `conclusion: success` e `headSha` = `<sha>`; `gh run view <run-id> --json jobs --jq '.jobs[] | "\(.name): \(.conclusion)"'` → os 6 jobs e o `Gate (resultado agregado dos jobs)` em `success`.
  - **Evidência esperada:** `<run-id>` + a tabela com os 7 `success` (Lint/Typecheck/Unit & Contract, Integration, E2E, Gitleaks, Semgrep, Trivy + Docker ARM64, Gate).

- [ ] **0.2 Ruleset da `main` ativo com os 7 checks obrigatórios** (`DT-04` em [`dividas-tecnicas.md`](../planning/dividas-tecnicas.md))
  - **Dono:** `PO`
  - **Como verificar:** `gh api repos/opedropontes/juliapontes/rulesets --jq '.[] | "\(.name) — \(.enforcement)"'` → ruleset `main protegida — checks obrigatórios do CI` com `enforcement: active`.
  - **Evidência esperada:** saída do comando; PR com check vermelho bloqueado pelo GitHub.

- [ ] **0.3 Workflows de go-live presentes na `main` e ações pinadas por SHA**
  - **Dono:** `@infra`
  - **Como verificar:** `ls .github/workflows/` → `ci.yml`, `release.yml`, `deploy.yml`, `dast.yml`, `lighthouse.yml`; `grep -nP "uses: [^@\s]+@(?!([0-9a-f]{40}))" .github/workflows/*.yml` → sem ocorrências (34 `uses:` pinadas); `npx vitest run tests/unit/release-workflow-guard.test.ts tests/unit/deploy-workflow-guard.test.ts tests/unit/dast-workflow-guard.test.ts tests/unit/lighthouse-workflow-guard.test.ts tests/unit/next-image-formats-guard.test.ts` → 5 arquivos / 48 testes verdes.
  - **Evidência esperada:** grep vazio + saída do `vitest`.

---

## 1. Deploy GHCR → Coolify (tag imutável)

Fontes: [`.github/workflows/release.yml`](../../.github/workflows/release.yml) · [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml) · [`docker-compose.prod.yml`](../../docker-compose.prod.yml) · [ADR-0007](../adr/0007-infraestrutura-oci-arm64-coolify-cloudflare-uptimerobot.md) §1.

- [ ] **1.1 Imagens `app` e `worker` (`linux/arm64`) publicadas no GHCR com tag = `<sha>`**
  - **Dono:** `@infra`
  - **Como verificar:** `gh run list --workflow release.yml --branch main --limit 1 --json databaseId,headSha,conclusion` → `success` e `headSha` = `<sha>`; `gh run view <run-id>` → steps `Build & push app image` e `Build & push worker image` ok.
  - **Evidência esperada:** `<run-id>` + as linhas do job summary `ghcr.io/opedropontes/juliapontes:<sha>` e `ghcr.io/opedropontes/juliapontes-worker:<sha>` com os digests `sha256:…`.

- [ ] **1.2 Imagem imutável e atestada (provenance + SBOM), nunca `:latest`**
  - **Dono:** `@infra`
  - **Como verificar:** `docker buildx imagetools inspect ghcr.io/opedropontes/juliapontes:<sha>` → `Platform: linux/arm64` e atestações (`provenance: mode=max`, `sbom`) listadas; repetir para `...-worker:<sha>`; `grep -nE '^[[:space:]]*tags:' .github/workflows/release.yml` → 2 linhas, ambas terminando em `${{ github.sha }}` (nunca `:latest`).
  - **Evidência esperada:** saída do `imagetools inspect` (plataforma + digest) e o grep vazio.

- [ ] **1.3 Environment `production` configurado (secrets e vars por nome, nunca valor)**
  - **Dono:** `@infra`
  - **Como verificar:** `gh secret list --env production` → `COOLIFY_WEBHOOK_URL` **ou** `COOLIFY_API_TOKEN` + `COOLIFY_APP_ID`; `gh variable list --env production` → `SITE_URL` e (no caminho de API) `COOLIFY_BASE_URL`.
  - **Evidência esperada:** listas de **nomes** + a linha `Configuração OK · sha=<sha> · site=<SITE_URL>` da etapa `Validar input e configuração`.

- [ ] **1.4 Deploy disparado e verificado por `/api/health`**
  - **Dono:** `@infra`
  - **Como verificar:** `gh workflow run deploy.yml -f sha=<sha>`; `gh run list --workflow deploy.yml --limit 1 --json databaseId,conclusion` → `success`; o job summary traz `### ✅ Deploy verificado` com o SHA e `HTTP 200 "status":"ok"`.
  - **Evidência esperada:** `<run-id>` do deploy + job summary (SHA, nº de tentativas, health 200).

- [ ] **1.5 Containers de produção na tag aprovada (não `latest`, não build local)**
  - **Dono:** `@infra`
  - **Como verificar:** **(VPS)** `docker ps --format '{{.Names}}  {{.Image}}' | grep juliapontes` → `ghcr.io/opedropontes/juliapontes:<sha>` e `ghcr.io/opedropontes/juliapontes-worker:<sha>`.
  - **Evidência esperada:** saída do `docker ps` com a tag = `<sha>` nos dois containers.

- [ ] **1.6 Rollback < 3 min ensaiado**
  - **Dono:** `@infra`
  - **Como verificar:** no Coolify, `Redeploy` da tag anterior (`<sha-anterior>`) **ou** `gh workflow run deploy.yml -f sha=<sha-anterior>`; confirmar `GET /api/health` 200 `"status":"ok"` e o monitor do UptimeRobot de volta a `Up`; então reimplantar `<sha>`.
  - **Evidência esperada:** registro com data/hora, `<sha-anterior>`, tempo do rollback em minutos e health 200; nenhuma tag é reescrita.

- [ ] **1.7 Nenhuma porta publicada no host — a borda é o `cloudflared`**
  - **Dono:** `@infra`
  - **Como verificar:** `grep -nE '^[[:space:]]+ports:' docker-compose.prod.yml` → vazio (os serviços usam `expose:`); **(VPS)** `docker compose -f docker-compose.prod.yml ps` → sem mapeamento `0.0.0.0:`; **(VPS)** `ss -tlnp | grep -E ':(5432|9090|3100|9464)\b'` → vazio.
  - **Evidência esperada:** saída dos três comandos.

---

## 2. `/api/health` 200 com worker `up`

Contrato: [`contratos-schema-first.md`](../architecture/contratos-schema-first.md) §2.1. Código: `src/app/api/health/route.ts` e `src/application/health/check-health.ts`; healthchecks: `Dockerfile` (targets `runner` e `worker`) e [`docker/worker-healthcheck.mjs`](../../docker/worker-healthcheck.mjs).

- [ ] **2.1 `GET <SITE_URL>/api/health` → 200 com `status: "ok"`, `database: "up"` e `workerHeartbeat: "up"`**
  - **Dono:** `@dev`
  - **Como verificar:** `curl -fsS <SITE_URL>/api/health` → `{"status":"ok","checks":{"database":"up","workerHeartbeat":"up"},"timestamp":"…Z"}`; `curl -sS -o /dev/null -w '%{http_code}\n' <SITE_URL>/api/health` → `200`; `curl -sS -D - -o /dev/null <SITE_URL>/api/health | grep -i '^cache-control'` → `no-store`.
  - **Evidência esperada:** corpo JSON colado (o endpoint não expõe erro de banco nem versão) + status 200 + `Cache-Control: no-store`.

- [ ] **2.2 Negativo — worker parado → 503 `degraded` (`workerHeartbeat: "down"`)**
  - **Dono:** `@infra`
  - **Como verificar:** **(VPS)** `docker compose -f docker-compose.prod.yml stop worker`; aguardar mais que `WORKER_HEARTBEAT_MAX_AGE_MS` (padrão 60 s); `curl -sS -i <SITE_URL>/api/health` → `503` com `status: "degraded"` e `workerHeartbeat: "down"`; **(VPS)** `docker compose -f docker-compose.prod.yml start worker` → `200` de novo em ≤ 60 s.
  - **Evidência esperada:** os dois status/corpos (503 e 200) e o horário do teste.

- [ ] **2.3 Negativo — banco parado → 503 (`database: "down"`)**
  - **Dono:** `@infra`
  - **Como verificar:** **(VPS)** em janela de manutenção, `docker compose -f docker-compose.prod.yml stop postgres`; `curl -sS -i <SITE_URL>/api/health` → `503` com `database: "down"`; `… start postgres` → `200`.
  - **Evidência esperada:** status/corpo das duas respostas.

- [ ] **2.4 Containers `healthy` (app e worker)**
  - **Dono:** `@infra`
  - **Como verificar:** **(VPS)** `docker compose -f docker-compose.prod.yml ps` → `app` e `worker` com status `healthy`; `docker inspect --format '{{.State.Health.Status}}' <container-do-app>` → `healthy` (o `HEALTHCHECK` do `Dockerfile` consulta `/api/health` a cada 30 s; o do worker lê o arquivo de liveness).
  - **Evidência esperada:** saída do `ps` (coluna de status) para `app`, `worker`, `postgres` e `cloudflared`.

- [ ] **2.5 `system_heartbeats` com `background-worker` recente**
  - **Dono:** `@dev`
  - **Como verificar:** **(VPS)** `docker compose -f docker-compose.prod.yml exec -T postgres psql -U juliapontes -d juliapontes -tAc "SELECT service_name, status, now() - last_seen_at AS age FROM system_heartbeats WHERE service_name = 'background-worker';"` → `age` < 60 s e `status = up`.
  - **Evidência esperada:** saída da query.

- [ ] **2.6 Testes do contrato de saúde verdes**
  - **Dono:** `@dev`
  - **Como verificar:** `npx vitest run tests/unit/health-route.test.ts tests/unit/check-health.test.ts` → 2 arquivos / 12 testes verdes.
  - **Evidência esperada:** saída do `vitest`.

---

## 3. UptimeRobot — 4 monitores

Fonte: [`scripts/ops/README.md`](../../scripts/ops/README.md) § `uptimerobot-setup.mjs` · [`scripts/ops/uptimerobot-setup.mjs`](../../scripts/ops/uptimerobot-setup.mjs).

| # | `friendly_name` | Tipo | Alvo | Intervalo |
| :-: | :--- | :--- | :--- | :---: |
| 1 | `JP · Home (keyword)` | Keyword (existe) | `GET <SITE_URL>/pt` com `Júlia Pontes` | 5 min |
| 2 | `JP · /api/health` | Keyword (existe) | `GET <SITE_URL>/api/health` com `"status":"ok"` | 5 min |
| 3 | `JP · SSL & domínio` | HTTP(s) | `<SITE_URL>` | 1 h |
| 4 | `JP · Backup diário (heartbeat)` | Heartbeat (push) | sem URL — o `backup-db.sh` pinga após o backup | 24 h (alerta ~26 h sem ping) |

- [ ] **3.1 Plano dos 4 monitores sem credenciais (`--dry-run`, exit 0)**
  - **Dono:** `@infra`
  - **Como verificar:** `node scripts/ops/uptimerobot-setup.mjs --dry-run; echo "exit=$?"` → lista os 4 monitores e `exit=0`, sem chamar a API e sem imprimir segredo.
  - **Evidência esperada:** saída do plano + exit 0.

- [ ] **3.2 Provisionamento idempotente (`UPTIMEROBOT_API_KEY` + `SITE_URL`)**
  - **Dono:** `@infra`
  - **Como verificar:** `UPTIMEROBOT_API_KEY=<sua-api-key> SITE_URL=https://<dominio> node scripts/ops/uptimerobot-setup.mjs` (1ª execução cria o que falta e atualiza o que existe); rodar de novo → `0` criados e `4` atualizados.
  - **Evidência esperada:** saídas da 1ª e da 2ª execução (ação por monitor) — a API key nunca aparece no log.

- [ ] **3.3 Os 4 monitores existem com nome e intervalo esperados**
  - **Dono:** `@infra`
  - **Como verificar:** painel do UptimeRobot (ou `getMonitors` pela API) → os 4 monitores da tabela acima existem, com o intervalo esperado, em `Up`.
  - **Evidência esperada:** print/export da lista com os 4 nomes e status `Up`.

- [ ] **3.4 Heartbeat do backup ligado ao monitor 4**
  - **Dono:** `@infra`
  - **Como verificar:** `BACKUP_HEARTBEAT_URL` no ambiente do `backup-db.sh` é a URL de push exibida para `JP · Backup diário (heartbeat)`; após um backup completo o monitor mostra ping recente e status `Up`. Se `BACKUP_HEARTBEAT_URL` apontar para provedor externo (ex.: Healthchecks.io), o monitor 4 sai do plano — o script imprime aviso e o plano fica com 3.
  - **Evidência esperada:** monitor `Up` com o instante do último ping = ao do último backup.

- [ ] **3.5 Alertas: contato configurado + SSL/domínio 30/14/7 dias**
  - **Dono:** `@infra`
  - **Como verificar:** UptimeRobot → *alert contacts* → contato ativo e confirmado; alertas de expiração de SSL/domínio em 30/14/7 dias habilitados (pertencem ao monitor HTTPS da conta); disparar a notificação de teste do contato.
  - **Evidência esperada:** print da configuração do contato + registro de que a notificação de teste chegou.

- [ ] **3.6 Fail-closed sem credencial e `--self-test` 7/7**
  - **Dono:** `@infra`
  - **Como verificar:** `node scripts/ops/uptimerobot-setup.mjs; echo "exit=$?"` → `exit=2` (sem `UPTIMEROBOT_API_KEY` e sem `--dry-run`); `node scripts/ops/uptimerobot-setup.mjs --self-test` → `7/7 ok`; `npx vitest run tests/unit/uptimerobot-setup-guard.test.ts` → 1 arquivo / 22 testes verdes.
  - **Evidência esperada:** saídas dos três comandos.

---

## 4. Backup diário + drill de restore

Fontes: [`scripts/ops/README.md`](../../scripts/ops/README.md) · [`scripts/ops/backup-db.sh`](../../scripts/ops/backup-db.sh) · [`scripts/ops/restore-drill.sh`](../../scripts/ops/restore-drill.sh).

- [ ] **4.1 Rotina diária agendada para 03:00 UTC (timer ou cron)**
  - **Dono:** `@infra`
  - **Como verificar:** **(VPS)** `systemctl list-timers juliapontes-backup.timer` → próximo disparo às 03:00 UTC; `journalctl -u juliapontes-backup.service -n 30` → última execução sem erro. Alternativa cron: `crontab -l | grep backup-db.sh`.
  - **Evidência esperada:** saída do `list-timers` + log da última execução ok.

- [ ] **4.2 Último backup no R2 com tamanho > 0**
  - **Dono:** `@infra`
  - **Como verificar:** **(VPS)** `rclone ls r2:juliapontes-backups` (ou `aws s3 ls s3://juliapontes-backups/ --endpoint-url "$R2_ENDPOINT_URL"`) → objeto `<YYYY-MM-DD>.dump.age` da data UTC corrente com tamanho > 0.
  - **Evidência esperada:** listagem com data e tamanho do último objeto.

- [ ] **4.3 Heartbeat pingou após o backup**
  - **Dono:** `@infra`
  - **Como verificar:** monitor `JP · Backup diário (heartbeat)` `Up` com último ping = última execução do backup; manualmente: `curl -fsS -o /dev/null -w '%{http_code}\n' "$BACKUP_HEARTBEAT_URL"` → `200`.
  - **Evidência esperada:** monitor `Up` (timestamp) + status 200 do ping.

- [ ] **4.4 Falha em qualquer passo → exit != 0 e sem ping**
  - **Dono:** `@infra`
  - **Como verificar:** `DATABASE_URL=postgresql://invalid:invalid@localhost:1/none BACKUP_AGE_RECIPIENT=<chave-publica-age> BACKUP_HEARTBEAT_URL=https://example.invalid/ping scripts/ops/backup-db.sh --local-only; echo "exit=$?"` → `exit != 0`; `npx vitest run tests/unit/backup-db-script-guard.test.ts` → verde.
  - **Evidência esperada:** exit code diferente de 0 + a suíte-guarda verde.

- [ ] **4.5 Retenção GFS configurada no bucket (7 diários · 4 semanais · 6 mensais)**
  - **Dono:** `@infra`
  - **Como verificar:** Cloudflare → R2 → bucket `juliapontes-backups` → Settings → Object lifecycle rules → regras ativas cobrindo expiração diária (7 d), semanal (4 semanas) e mensal (6 meses), conforme a política descrita em [`scripts/ops/README.md`](../../scripts/ops/README.md) § Retenção GFS.
  - **Evidência esperada:** print das regras ativas + confirmação de que ao menos um backup mensal permanece verificável.

- [ ] **4.6 Drill mensal de restore com contagens de sanidade**
  - **Dono:** `@infra`
  - **Como verificar:** `BACKUP_AGE_IDENTITY=<arquivo-da-chave-privada> scripts/ops/restore-drill.sh` (ou `--local-file ./<YYYY-MM-DD>.dump.age` para testar sem R2) → `pg_restore --no-owner --no-acl` em container efêmero `pgvector/pgvector:0.8.0-pg16`, contagens impressas de `users`, `orders`, `entitlements` e `rag_chunks`, container removido pelo `trap`; `npx vitest run tests/unit/restore-drill-script-guard.test.ts` → verde.
  - **Evidência esperada:** log do drill com data, contagens das 4 tabelas e exit 0 (rodar ao menos mensalmente).

- [ ] **4.7 Segredos do backup protegidos (chave privada `age` fora da VPS; token R2 restrito)**
  - **Dono:** `PO` · `@infra`
  - **Como verificar:** a chave privada `age` (`BACKUP_AGE_IDENTITY`) não existe na VPS nem no environment de produção — fica no cofre de senhas; o token R2 de backup tem permissão restrita ao bucket `juliapontes-backups` (Cloudflare → R2 → API tokens), separado do token de mídia/assets.
  - **Evidência esperada:** registro de onde a chave está guardada (cofre) + print do escopo do token R2 (sem o valor).

---

## 5. Observabilidade — Prometheus, Loki e Grafana via Cloudflare Access

Fontes: [`docker-compose.prod.yml`](../../docker-compose.prod.yml) (perfil `observability`) · [`docker/observability/prometheus.yml`](../../docker/observability/prometheus.yml) · [`docker/observability/rules/alerts.yml`](../../docker/observability/rules/alerts.yml) · [`docker/observability/loki-config.yml`](../../docker/observability/loki-config.yml) · [`docker/observability/otel-collector.yml`](../../docker/observability/otel-collector.yml) · `docker/observability/grafana/provisioning/` · [contrato §2.12](../architecture/contratos-schema-first.md).

- [ ] **5.1 Topologia de produção válida**
  - **Dono:** `@infra`
  - **Como verificar:** `docker compose -f docker-compose.prod.yml config -q` → exit 0; `docker compose -f docker-compose.prod.yml --profile observability config -q` → exit 0.
  - **Evidência esperada:** exit 0 nos dois comandos.

- [ ] **5.2 `METRICS_TOKEN` definido e arquivo de scrape gravado (mesmo valor, sem imprimir)**
  - **Dono:** `@infra`
  - **Como verificar:** **(VPS)** `ls -l docker/observability/secrets/metrics_token` → `-rw-------` (chmod 600); `git check-ignore docker/observability/secrets/metrics_token` → imprime o caminho (ignorado pelo Git); confirmar que o arquivo tem o mesmo valor de `METRICS_TOKEN` do Coolify sem imprimir nenhum dos dois.
  - **Evidência esperada:** `ls -l` + saída do `git check-ignore` + confirmação "mesmo valor".

- [ ] **5.3 Stack de observabilidade no ar**
  - **Dono:** `@infra`
  - **Como verificar:** **(VPS)** `docker compose -f docker-compose.prod.yml --profile observability up -d` e `… ps` → `prometheus`, `loki`, `grafana`, `otel-collector`, `cadvisor`, `node-exporter` em `Up` (somados ~2 GB de `mem_limit`, conforme o compose).
  - **Evidência esperada:** saída do `ps`.

- [ ] **5.4 `/api/metrics` (app) e `/metrics` (worker) exigem `METRICS_TOKEN` — 401 sem token (fail closed)**
  - **Dono:** `@dev`
  - **Como verificar:** `curl -sS -D - -o /dev/null <SITE_URL>/api/metrics` → `401` + `WWW-Authenticate: Bearer realm="metrics"` (ou `403`/`404` se a borda bloquear antes — ver §7.3); **(VPS)** `docker compose -f docker-compose.prod.yml exec -T worker node -e "fetch('http://localhost:9464/metrics').then(r=>console.log(r.status))"` → `401`; com token, a resposta traz as séries `http_requests_total`, `http_request_duration_seconds`, `outbox_jobs`, `worker_heartbeat_age_seconds`, `health_status` e `metrics_collection_errors_total` (`text/plain; version=0.0.4; charset=utf-8`).
  - **Evidência esperada:** status 401 sem token + saída com as séries (nunca colar o token).

- [ ] **5.5 Prometheus: config e regras válidas, targets `UP`**
  - **Dono:** `@infra`
  - **Como verificar:** **(VPS)** `docker compose -f docker-compose.prod.yml exec prometheus promtool check config /etc/prometheus/prometheus.yml` → `SUCCESS`; `… exec prometheus promtool check rules /etc/prometheus/rules/alerts.yml` → `SUCCESS`; no Grafana → Explore → Prometheus → query `up` → `1` para `app`, `worker`, `node-exporter`, `cadvisor`, `otel-collector` e `prometheus`.
  - **Evidência esperada:** saídas do `promtool` + resultado da query `up`.

- [ ] **5.6 Regras de alerta do runbook §2 provisionadas (7)**
  - **Dono:** `@infra`
  - **Como verificar:** [`docker/observability/rules/alerts.yml`](../../docker/observability/rules/alerts.yml) → `HostDiskUsageHigh` (disco > 80% por 5 min), `HostMemoryUsageHigh` (RAM > 80% por 10 min), `Http5xxRateHigh` (5xx > 1% por 5 min), `AsaasWebhookFailures` (5xx em `/api/webhooks/asaas`), `OutboxDeadLetter` (`outbox_jobs{status="DEAD_LETTER"} > 0`), `WorkerHeartbeatStale` (`worker_heartbeat_age_seconds > 60`), `AppHealthDown` (`health_status{check="overall"} == 0`); todas avaliadas pelo Prometheus (ver 5.5).
  - **Evidência esperada:** as 7 regras listadas em avaliação no Prometheus/Grafana + saída do `promtool check rules`.

- [ ] **5.7 Alerta testado ponta a ponta (FIRING + notificação)**
  - **Dono:** `@infra`
  - **Como verificar:** provocar uma condição real (ex.: o worker parado de 2.2 faz `AppHealthDown`/`WorkerHeartbeatStale` disparar após o `for` de 2 min) → alerta em `FIRING` no Prometheus/Grafana; confirmar que o canal de notificação definido pela operação recebeu o aviso; normalizar e ver o alerta voltar a `OK`.
  - **Evidência esperada:** print do alerta `FIRING` + registro da notificação recebida (data/hora).

- [ ] **5.8 Grafana provisionado: datasources, dashboard e acesso**
  - **Dono:** `@infra`
  - **Como verificar:** `docker/observability/grafana/provisioning/` → datasources `Prometheus` e `Loki` (`editable: false`) e o dashboard `Júlia Pontes — Visão Geral`; no Grafana, `GF_USERS_ALLOW_SIGN_UP: "false"`, senha de admin em `GRAFANA_ADMIN_PASSWORD` (Coolify) e dashboard abrindo com dados.
  - **Evidência esperada:** print do dashboard carregado + das configurações de login/signup.

- [ ] **5.9 Acesso só via Cloudflare Access; nenhuma porta de observabilidade exposta**
  - **Dono:** `@sec` · `@infra`
  - **Como verificar:** Cloudflare Zero Trust → Access → Applications → aplicação com política restrita ao host do Grafana; **(VPS)** `ss -tlnp | grep -E ':(9090|3100|9464)\b'` → vazio; `grep -nE '^[[:space:]]+ports:' docker-compose.prod.yml` → vazio.
  - **Evidência esperada:** print da política de Access + comandos vazios.

- [ ] **5.10 Logs estruturados JSON + retenções (15 d / 30 d)**
  - **Dono:** `@dev`
  - **Como verificar:** **(VPS)** `docker compose -f docker-compose.prod.yml logs --tail 5 app` e `… worker` → linhas JSON de uma linha com `level`, `time`, `msg` e `context` (segredos redigidos como `[REDACTED]`); `docker/observability/loki-config.yml` → `retention_period: 720h` (30 dias) com `compactor.retention_enabled: true`; `docker-compose.prod.yml` → `--storage.tsdb.retention.time=15d` no Prometheus; o OTel Collector recebe OTLP (4317/4318) e exporta para o Loki; `npx vitest run tests/unit/logger.test.ts tests/unit/no-console-guard.test.ts` → 2 arquivos / 20 testes verdes.
  - **Evidência esperada:** amostra de logs JSON (sem dado pessoal) + trechos de configuração de retenção + `vitest` verde.

---

## 6. DAST (OWASP ZAP) e Lighthouse CI

Fontes: [`.github/workflows/dast.yml`](../../.github/workflows/dast.yml) · [`.github/workflows/lighthouse.yml`](../../.github/workflows/lighthouse.yml) · [`lighthouserc.json`](../../lighthouserc.json) · [`dast-zap-triagem.md`](../security/dast-zap-triagem.md).

- [ ] **6.1 DAST executado no `<sha>` (semanal ou sob demanda)**
  - **Dono:** `@sec`
  - **Como verificar:** `gh run list --workflow dast.yml --branch main --limit 1 --json databaseId,headSha,conclusion` → `success` e `headSha` = `<sha>` (cron semanal, segunda 06:00 UTC + `workflow_dispatch`; alvo é o app local com PostgreSQL 16, não staging externo).
  - **Evidência esperada:** `<run-id>` + `conclusion: success`.

- [ ] **6.2 Gate do DAST aprovado (0 alertas ALTO) e relatório como artifact**
  - **Dono:** `@sec`
  - **Como verificar:** `node scripts/ops/dast-gate.mjs dast-reports/report_json.json` → resumo com `ALTO: 0` e exit 0 (qualquer `riskcode ≥ 3` reprova; relatório ausente/inválido falha fechado); o run publica o artifact `dast-zap-report` (retenção 14 dias).
  - **Evidência esperada:** saída do gate + nome do artifact do run.

- [ ] **6.3 Achados MÉDIO/BAIXO triados e nenhum ALTO aberto**
  - **Dono:** `@sec`
  - **Como verificar:** [`dast-zap-triagem.md`](../security/dast-zap-triagem.md) → 2 MÉDIO (`10038` → `DT-06`; `10055` → `DT-07`), 3 BAIXO com risco aceito (`10010`, `90004`, `10116`), 0 ALTO; nenhuma `DT` com gatilho de go-live vencido em [`dividas-tecnicas.md`](../planning/dividas-tecnicas.md).
  - **Evidência esperada:** link/commit da triagem + conferência das DTs.

- [ ] **6.4 Lighthouse CI executado no `<sha>` com budgets aprovados**
  - **Dono:** `@dev`
  - **Como verificar:** `gh run list --workflow lighthouse.yml --branch main --limit 1 --json databaseId,headSha,conclusion` → `success`; [`lighthouserc.json`](../../lighthouserc.json) → `performance ≥ 0.85`, `accessibility ≥ 0.95`, `best-practices ≥ 0.90`, `seo ≥ 0.90` nas rotas `/pt`, `/pt/cursos`, `/pt/blog` e `/pt/entrar`, cada rota medida 3× (`numberOfRuns: 3`) com o budget aplicado pela **mediana** (`aggregationMethod: "median"`); o run publica o artifact `lighthouse-report` (retenção 14 dias, `include-hidden-files: true` para incluir `.lighthouseci/`).
  - **Evidência esperada:** `<run-id>` + a tabela do resumo com os scores por rota dentro dos limites.

- [ ] **6.5 Resumo do Lighthouse processado (sem coleta vazia)**
  - **Dono:** `@dev`
  - **Como verificar:** no run, o step `Publish Lighthouse summary` roda `node scripts/ops/lighthouse-summary.mjs .lighthouseci` (falha fechado se a coleta não gerou relatório) e publica a tabela no job summary; localmente `node scripts/ops/lighthouse-summary.mjs --self-test` → ok.
  - **Evidência esperada:** tabela do job summary + `--self-test`.

- [ ] **6.6 A11y funcional pelo `axe-core` verde no CI**
  - **Dono:** `@dev`
  - **Como verificar:** `tests/e2e/a11y.spec.ts` roda no job `E2E Tests (Playwright + Chromium + PostgreSQL 16)` do `ci.yml`; no `<run-id>` do CI (item 0.1) esse job está `success`.
  - **Evidência esperada:** job E2E `success` no run do `<sha>`.

---

## 7. Borda — WAF, rate limits e Turnstile

Fontes: [`public-rate-limits.ts`](../../src/application/security/public-rate-limits.ts) · `src/infrastructure/security/cloudflare-turnstile.adapter.ts` · `src/application/identity/identity.service.ts` · `next.config.ts` · `src/infrastructure/security/csp.ts` · [contrato §2.12](../architecture/contratos-schema-first.md) · [ADR-0007](../adr/0007-infraestrutura-oci-arm64-coolify-cloudflare-uptimerobot.md) §2–3.

- [ ] **7.1 Cloudflare como borda: proxy ativo, TLS `Full (strict)`, `Always Use HTTPS`**
  - **Dono:** `@sec`
  - **Como verificar:** Cloudflare → DNS → todos os registros públicos com proxy (nuvem laranja); SSL/TLS → encryption mode `Full (strict)`; SSL/TLS → Edge Certificates → `Always Use HTTPS` ativo.
  - **Evidência esperada:** prints das três telas.

- [ ] **7.2 Túnel como única entrada + firewall da VPS fechado**
  - **Dono:** `@infra`
  - **Como verificar:** **(VPS)** `docker compose -f docker-compose.prod.yml ps` → `cloudflared` `Up`; `ufw status` → entrada negada por padrão (só SSH restrito e túnel); `ss -tlnp | grep -E ':(5432|9090|3100)\b'` → vazio; regras da VCN sem `0.0.0.0/0` nas portas internas (nem `5432`, nem `22` aberto a `/0`); `systemctl is-active unattended-upgrades` → `active`.
  - **Evidência esperada:** saídas dos comandos + print das regras de firewall.

- [ ] **7.3 WAF: regras gerenciadas + rate limiting por IP na borda, `/api/metrics` bloqueado**
  - **Dono:** `@sec`
  - **Como verificar:** Cloudflare → WAF → Managed Rules ativo; Security → Rate limiting rules cobrindo `/api/auth/*`, `/api/checkout/*`, `/api/ai-tutor/*` e as rotas de download (`/api/free-resources/*`, `/api/lms/attachments/*`); regra que bloqueia `/api/metrics` na borda (Cloudflare Access/WAF) — o scrape é interno ao compose ([contrato §2.12](../architecture/contratos-schema-first.md)).
  - **Evidência esperada:** prints das regras ativas (limiar + janela + ação por regra).

- [ ] **7.4 Teste real do rate limit de borda**
  - **Dono:** `@sec`
  - **Como verificar:** `for i in $(seq 1 30); do curl -sS -o /dev/null -w '%{http_code}\n' -X POST <SITE_URL>/api/auth/login -H 'content-type: application/json' -d '{"email":"probe@example.com","password": "***"}'; done | sort | uniq -c` → aparece `429` (Cloudflare ou aplicação) dentro da janela configurada em 7.3; registrar qual camada respondeu. O bloqueio por IP dura o lockout configurado — usar janela curta.
  - **Evidência esperada:** histograma de status + o limiar configurado que o produziu.

- [ ] **7.5 Rate limits de aplicação ativos (além da borda)**
  - **Dono:** `@dev`
  - **Como verificar:** [`public-rate-limits.ts`](../../src/application/security/public-rate-limits.ts) → 7 regras: `checkout-preview` 30/10 min, `assessment-start-daily` 20/24 h, `assessment-submit-daily` 20/24 h, `certificate-verify` 30/min, `free-resource-download` 30/15 min, `public-media` 240/min, `privacy-consent` 20/15 min; no login, 5 tentativas/15 min por e-mail e 20/15 min por IP (`identity.service.ts`); **(VPS)** `docker compose -f docker-compose.prod.yml exec -T postgres psql -U juliapontes -d juliapontes -tAc "SELECT count(*) FROM auth_rate_limits;"` → > 0 depois do teste 7.4; `npx vitest run tests/unit/public-rate-limits.test.ts tests/unit/public-rate-limit-coverage.test.ts` → 2 arquivos / 9 testes verdes.
  - **Evidência esperada:** saída da query + `vitest` verde + resposta `429` com `Retry-After` quando o limite da aplicação é excedido.

- [ ] **7.6 Turnstile ativo nas telas de entrada (fail closed)**
  - **Dono:** `@sec`
  - **Como verificar:** `NEXT_PUBLIC_TURNSTILE_SITE_KEY` e `CLOUDFLARE_TURNSTILE_SECRET_KEY` definidos no Coolify; widget presente em `/pt/entrar`, `/pt/cadastro`, `/pt/redefinir-senha` e `/pt/contato`; sem token, `curl -sS -o - -w '\nHTTP %{http_code}\n' -X POST <SITE_URL>/api/auth/login -H 'content-type: application/json' -d '{"email":"probe@example.com","password": "***"}'` → `403` com código `BOT_CHECK_FAILED` (em produção HTTPS, sem o secret qualquer verificação recebe o mesmo `403`).
  - **Evidência esperada:** resposta 403 `BOT_CHECK_FAILED` + print do widget nas 4 telas.

- [ ] **7.7 Cabeçalhos de segurança presentes na resposta pública**
  - **Dono:** `@dev`
  - **Como verificar:** `curl -sS -D - -o /dev/null <SITE_URL>/pt | grep -iE '^(content-security-policy|strict-transport-security|x-content-type-options|x-frame-options|referrer-policy|permissions-policy|cross-origin-opener-policy|cross-origin-resource-policy)'` → CSP por requisição com `script-src 'self' 'nonce-…' 'strict-dynamic' …`, `object-src 'none'`, `frame-ancestors 'none'`; `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`; `X-Content-Type-Options: nosniff`; `X-Frame-Options: DENY`; `Referrer-Policy: strict-origin-when-cross-origin`; `Permissions-Policy: camera=(), geolocation=(), microphone=(self)`; `Cross-Origin-Opener-Policy: same-origin-allow-popups`; `Cross-Origin-Resource-Policy: same-origin`; `npx vitest run tests/unit/csp.test.ts tests/unit/next-config-security.test.ts` → 2 arquivos / 10 testes verdes.
  - **Evidência esperada:** saída do `curl -D` + `vitest` verde.

---

## 8. Rotação de segredos

Fontes: [`.env.example`](../../.env.example) · `src/application/env.ts` (`resolveCryptoSecrets`) · `docker/observability/secrets/README.md` · `src/infrastructure/security/aes-secret-cipher.adapter.ts`.

- [ ] **8.1 Inventário de segredos fechado e nenhum valor real no repositório**
  - **Dono:** `@sec`
  - **Como verificar:** conferir os grupos abaixo contra o Coolify (environment `production`) e o cofre; `gh run view <run-id-do-ci> --json jobs --jq '.jobs[] | select(.name|test("Gitleaks")) | .conclusion'` → `success` no `<sha>`; `git grep -nE "(SESSION_SECRET|ENCRYPTION_KEY|ASAAS_API_KEY|ASAAS_WEBHOOK_TOKEN|RESEND_API_KEY|METRICS_TOKEN)=[A-Za-z0-9+/_-]{16,}" -- . ':!*.md'` → vazio. Grupos:
    - **Aplicação:** `SESSION_SECRET`, `ENCRYPTION_KEY`, `POSTGRES_PASSWORD` (e `DATABASE_URL` derivada), `METRICS_TOKEN`, `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`, `RESEND_API_KEY`, `CLOUDFLARE_TURNSTILE_SECRET_KEY`, `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` (assets), `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_CALENDAR_REFRESH_TOKEN`, `ZOOM_ACCOUNT_ID` / `ZOOM_CLIENT_ID` / `ZOOM_CLIENT_SECRET`, `GEMINI_API_KEY` (e `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY` se ativos), `UNSPLASH_ACCESS_KEY` / `PEXELS_API_KEY` / `PIXABAY_API_KEY`.
    - **Operação (fora do app):** `UPTIMEROBOT_API_KEY`, `BACKUP_AGE_RECIPIENT` (chave pública) e a chave privada `age` correspondente (cofre, fora da VPS), credencial R2 restrita ao bucket de backups, `GRAFANA_ADMIN_PASSWORD`, `TUNNEL_TOKEN`, secrets `COOLIFY_*` do environment `production`.
  - **Evidência esperada:** checklist de **nomes** (sem valores) + job Gitleaks `success` + grep vazio.

- [ ] **8.2 Segredos de produção ficam no environment do Coolify — nunca na imagem nem no Git**
  - **Dono:** `@infra`
  - **Como verificar:** `gh secret list --env production` (nomes) contra o environment do Coolify; `docker history --no-trunc <imagem>` não contém segredo; `git ls-files | grep -E '^\.env'` → só `.env.example`.
  - **Evidência esperada:** listas de nomes + saída do `git ls-files`.

- [ ] **8.3 `SESSION_SECRET` e `ENCRYPTION_KEY` fortes e boot de produção fechado sem eles**
  - **Dono:** `@dev`
  - **Como verificar:** **(VPS)** `for k in SESSION_SECRET ENCRYPTION_KEY; do v=$(docker compose -f docker-compose.prod.yml exec -T app printenv "$k"); echo "$k len=${#v}"; done` → ambos ≥ 32 e sem prefixo `dev_only_` (imprime só o tamanho, nunca o valor); `npx vitest run tests/unit/env.test.ts` → 1 arquivo / 8 testes verdes (cobre `resolveCryptoSecrets` fail-closed em produção HTTPS).
  - **Evidência esperada:** tamanhos + `vitest` verde.

- [ ] **8.4 Rotação ensaiada ponta a ponta com um segredo de baixo risco**
  - **Dono:** `@infra`
  - **Como verificar:** rotacionar `METRICS_TOKEN` (Coolify + `docker/observability/secrets/metrics_token` + restart de `app`, `worker` e `prometheus`) e confirmar `/api/health` 200 e targets `UP` (5.5); registrar data, responsável e o que foi rotacionado (nunca o valor). Periodicidade: semestral, ou imediata em suspeita de vazamento.
  - **Evidência esperada:** registro da rotação (data, responsável, segredo, health 200, targets `UP`).

- [ ] **8.5 Efeito colateral documentado: `ENCRYPTION_KEY` nova exige regravar as integrações**
  - **Dono:** `@dev`
  - **Como verificar:** as chaves de integração ficam cifradas em repouso com AES-256-GCM + HKDF derivados de `ENCRYPTION_KEY` (`api_key_encrypted`/`secret_encrypted`); após rotacionar, regravar os provedores em `/admin/integracoes` e confirmar uma chamada real do Tutor IA e um e-mail transacional.
  - **Evidência esperada:** registro de que as integrações foram regravadas + teste funcional ok.

---

## 9. LGPD — consentimento, retenção e DPA

Fontes: `src/domain/content/consent.ts` · `src/app/api/privacy/consent/route.ts` · [`retention-policy.ts`](../../src/domain/identity/retention-policy.ts) · `src/worker/index.ts` (`runRetentionPurge`) · [contrato §2.2](../architecture/contratos-schema-first.md) · políticas em `/pt/privacidade`, `/pt/termos` e `/pt/cookies`.

- [ ] **9.1 Banner de cookies com bloqueio prévio e revogação**
  - **Dono:** `@dev`
  - **Como verificar:** em janela anônima, `GET <SITE_URL>/pt` → nenhum script/iframe não essencial antes do consentimento; aceitar/recusar grava o cookie `jp_consent` (`SameSite=Lax`, `Secure` em HTTPS, `Max-Age` de 180 dias — 15.552.000 s) e `POST /api/privacy/consent` devolve `200`; a opção `Alterar minhas preferências de cookies` (rodapé) permite mudar a escolha.
  - **Evidência esperada:** print do banner + do cookie (sem valor de sessão) + resposta 200 do endpoint.

- [ ] **9.2 `consent_records` recebendo provas de consentimento**
  - **Dono:** `@dev`
  - **Como verificar:** após qualquer aceite/recusa no banner (autenticado grava `user_id`; anônimo grava `consent_token_hash`), **(VPS)** `docker compose -f docker-compose.prod.yml exec -T postgres psql -U juliapontes -d juliapontes -tAc "SELECT policy_version, count(*) FROM consent_records GROUP BY 1;"` → linha na versão vigente (`2026-01`).
  - **Evidência esperada:** saída da query.

- [ ] **9.3 Políticas publicadas e vigentes**
  - **Dono:** `@documentador` · `PO`
  - **Como verificar:** `curl -sS -o /dev/null -w '%{http_code} %{url_effective}\n' <SITE_URL>/pt/privacidade <SITE_URL>/pt/termos <SITE_URL>/pt/cookies` → `200` nas três (repetir para `/it/...`); o texto mostra `Versão 2026-01` / última atualização coerente com a `COOKIE_CONSENT_POLICY_VERSION`.
  - **Evidência esperada:** status 200 + trecho com versão/data.

- [ ] **9.4 Expurgo de retenção do worker rodando**
  - **Dono:** `@dev`
  - **Como verificar:** **(VPS)** `docker compose -f docker-compose.prod.yml logs worker | grep retention` → eventos `worker.retention_purge_completed` quando houver remoção; **(VPS)** `docker compose -f docker-compose.prod.yml exec -T postgres psql -U juliapontes -d juliapontes -tAc "SELECT (SELECT count(*) FROM sessions WHERE expires_at < now() - interval '30 days' OR revoked_at < now() - interval '30 days') AS sessions_vencidas, (SELECT count(*) FROM audit_logs WHERE created_at < now() - interval '180 days') AS audit_vencidos;"` → `0|0`; `npx vitest run tests/unit/retention-purge.test.ts` → 1 arquivo / 4 testes verdes. O worker roda o job no startup e a cada `WORKER_RETENTION_INTERVAL_MS` (padrão 1 h).
  - **Evidência esperada:** saída da query (`0|0`) + amostra do log do expurgo.

- [ ] **9.5 Direitos do titular: exportação e encerramento com anonimização**
  - **Dono:** `@dev`
  - **Como verificar:** com conta de teste autenticada, `POST /api/account/lgpd/export` → JSON com os dados pessoais do titular (`Content-Disposition: attachment`); `POST /api/account/lgpd/delete` (com reautenticação) → conta anonimizada preservando registros fiscais; `audit_logs` recebe `LGPD_DATA_EXPORTED` e `LGPD_ACCOUNT_ANONYMIZED`.
  - **Evidência esperada:** print do JSON de exportação (conta de teste) + linhas de auditoria.

- [ ] **9.6 Age gate (LGPD art. 14): `<13` bloqueado, `13–17` exige responsável**
  - **Dono:** `@dev`
  - **Como verificar:** `npx vitest run tests/unit/age-gate.test.ts` → 1 arquivo / 6 testes verdes; contrato §2.2 (`assessRegistrationAge`): cadastro com menos de 13 anos → `400 VALIDATION_ERROR`; 13–17 sem o bloco de responsável → `400 VALIDATION_ERROR`.
  - **Evidência esperada:** `vitest` verde + resposta 400 nos cadastros de teste.

- [ ] **9.7 DPA/subprocessadores: operadores mapeados e contratos arquivados**
  - **Dono:** `PO` · `@sec`
  - **Como verificar:** conferir a lista de subprocessadores que tratam dados em produção — Asaas (pagamentos), Resend (e-mail), Google (OAuth, Calendar, Gemini), Zoom (vídeo), Cloudflare (R2, WAF, Turnstile, Tunnel, Access), UptimeRobot (monitoramento/Heartbeat), OCI (hospedagem) e os provedores de IA ativados (`OPENAI`/`OPENROUTER`/`ANTHROPIC`, se configurados) — cada um com os termos/DPA arquivados no acervo interno/cofre, com responsável e data.
  - **Evidência esperada:** registro do acervo (fora do repositório) com operador, documento e data de vigência.

- [ ] **9.8 Sessões e trilha de auditoria protegidas**
  - **Dono:** `@dev`
  - **Como verificar:** login de conta de teste (manual no navegador ou via `POST /api/auth/login` com token Turnstile válido) → `Set-Cookie` do cookie de sessão com `HttpOnly`, `Secure`, `SameSite=Lax` (mascarar o valor do token); `audit_logs` sem expurgo antes de 180 dias (ver 9.4).
  - **Evidência esperada:** header `Set-Cookie` com os atributos e o valor mascarado + query de 9.4.

---

## Encerramento e registro do go-live

O go-live só é aprovado quando os **65 itens** dos blocos 0–9 estiverem marcados com a evidência anexada na issue. Preencher o registro abaixo (na issue do go-live — nunca valores de segredos):

| Campo | Valor |
| :--- | :--- |
| Data/hora da aprovação (UTC) | |
| SHA implantado (`<sha>`) | |
| Aprovador (PO) | |
| Itens marcados / total (65) | |
| Evidências anexadas (issue/link) | |
| Pendências abertas (DT/issues) | |
| Plano de rollback conferido (item 1.6) | sim / não |

---

## Suítes-guarda dos controles de go-live

Os artefatos acima são travados por testes de guarda; rodar em conjunto antes de fechar o checklist:

```bash
npx vitest run \
  tests/unit/backup-db-script-guard.test.ts tests/unit/restore-drill-script-guard.test.ts \
  tests/unit/dockerfile-worker-guard.test.ts tests/unit/dockerignore-guard.test.ts \
  tests/unit/docker-compose-prod-guard.test.ts tests/unit/observability-stack-guard.test.ts \
  tests/unit/release-workflow-guard.test.ts tests/unit/deploy-workflow-guard.test.ts \
  tests/unit/dast-workflow-guard.test.ts tests/unit/lighthouse-workflow-guard.test.ts \
  tests/unit/uptimerobot-setup-guard.test.ts tests/unit/worker-metrics-guard.test.ts \
  tests/unit/worker-healthcheck.test.ts tests/unit/app-metrics.test.ts \
  tests/unit/metrics-auth.test.ts tests/unit/metrics-route.test.ts \
  tests/unit/logger.test.ts tests/unit/no-console-guard.test.ts \
  tests/unit/public-rate-limit-coverage.test.ts tests/unit/csp.test.ts \
  tests/unit/next-config-security.test.ts tests/unit/next-image-formats-guard.test.ts
```

Resultado esperado: **22 arquivos / 197 testes verdes**.

## Referências

- [Índice da documentação viva](../README.md) · [Roadmap de fases](../planning/roadmap-fases.md) · [Dívidas técnicas](../planning/dividas-tecnicas.md)
- [Contratos Schema-First e erros](../architecture/contratos-schema-first.md) — §2.1 `/api/health`, §2.2 identidade/LGPD, §2.12 `/api/metrics`
- [ADR-0007 — Infra OCI ARM64 + Coolify + Cloudflare + UptimeRobot](../adr/0007-infraestrutura-oci-arm64-coolify-cloudflare-uptimerobot.md)
- [Triagem OWASP ZAP Baseline](../security/dast-zap-triagem.md) — `DT-06` e `DT-07`
- [`scripts/ops/README.md`](../../scripts/ops/README.md) — backup, restore drill, UptimeRobot e agendamento
- [Handoff da Fase 09](../handoffs/fase-09-estudio-administrativo-e-moderacao.md) §3 — pendências pré-go-live herdadas da Fase 9
- Issues: [#11 — Fase 10](https://github.com/opedropontes/juliapontes/issues/11) · [#78 — este checklist](https://github.com/opedropontes/juliapontes/issues/78)

> Documentos internos (threat model STRIDE/LGPD e runbook de operação Dia 2) ficam no acervo interno, fora deste repositório público. Este checklist é a versão público-segura dos controles de go-live.
