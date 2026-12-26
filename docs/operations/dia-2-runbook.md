# Runbook de Operação Dia 2 — OCI Always Free (ARM64) + Coolify + Cloudflare + UptimeRobot

Este runbook define os controles operacionais obrigatórios em produção para garantir **disponibilidade, segurança, recuperação de desastres (DR), performance e conformidade LGPD** na plataforma **Júlia Pontes**.

---

## 1. Inventário de Infraestrutura & Limites de Recursos

- **Host:** Oracle Cloud Infrastructure (OCI) — **Always Free (`VM.Standard.A1.Flex`)**
  - **CPU:** 4 núcleos **Ampere ARM64 (`linux/arm64`)**
  - **RAM:** 24 GB
  - **Disco:** 200 GB Block Volume
  - **Orquestração:** **Coolify** (Traefik, variáveis de ambiente por estágio, rolling deploys com healthcheck)
- **Recomendação Crítica OCI:** habilitar upgrade da conta Oracle para **Pay-As-You-Go** mantendo o consumo 100% dentro dos limites Always Free (4 OCPUs, 24 GB RAM, 200 GB = **R\$ 0/mês**) + alerta de orçamento em **US\$ 1** para eliminar o risco de reclamação automática de instâncias ociosas pela OCI.

### Alocação Planejada de Memória (`mem_limit` no Coolify / Docker Compose)

| Serviço | Imagem / Arquitetura | Limite RAM Sugerido | Notas |
| :--- | :--- | :---: | :--- |
| `app` (Next.js LTS) | Build custom `linux/arm64` (non-root) | `2 GB` (reserva `512 MB`) | Páginas RSC + APIs + download/watermark (PDF ≤ 25 MB) |
| `worker` (Jobs/RAG/Cron) | Mesma imagem `linux/arm64` (entrypoint worker) | `1.5 GB` | Fila `outbox_jobs`, chunking/embeddings, reconciliação Asaas |
| `postgres` (`pgvector`) | `pgvector/pgvector:pg16` (versão LTS pinada `arm64`) | `4 GB` | `shared_buffers=1GB`, `effective_cache_size=3GB`, rede interna privada |
| `cloudflared` | `cloudflare/cloudflared:<versão-pinada>` | `128 MB` | Túnel seguro Cloudflare → Traefik Coolify |
| Stack Observabilidade (Grafana + Loki + Prometheus + cAdvisor + Node Exporter + OTel) | Imagens oficiais pinadas `arm64` | `2 GB` total | Retenção 30d Loki / 15d Prometheus; acesso somente via Cloudflare Access |
| Coolify + Traefik + SO + Folga | — | `~14 GB` livres | Margem confortável para builds locais ou SonarQube opcional |

### Rotação Obrigatória de Logs Docker (Proteção do Disco de 200 GB)
Em todos os containers gerenciados no Coolify/Compose:
```yaml
logging:
  driver: "json-file"
  options:
    max-size: "10m"
    max-file: "3"
```

---

## 2. Monitoramento em Duas Camadas & Alertas Acionáveis

### Camada 1 — Sentinela Externa: **UptimeRobot** (Fora da OCI)
Se a VPS OCI travar ou perder conectividade, somente um monitor externo consegue avisar:
1. **Monitor Web Principal (Keyword):** `GET https://<dominio>/pt` — intervalo `5 min` (ou `1 min` no plano pago), validando presença de palavra-chave estrutural (ex.: `Júlia Pontes`).
2. **Monitor Healthcheck Profundo:** `GET https://<dominio>/api/health` — valida `HTTP 200` + `"status":"ok"` (verifica App + PostgreSQL + heartbeat do Worker).
3. **Monitor SSL & Expiração de Domínio:** alertas com 30, 14 e 7 dias de antecedência.
4. **Dead Man's Switch do Backup Diário:** ao concluir o upload do backup criptografado para o Cloudflare R2, o script dispara um ping para o **Heartbeat do UptimeRobot** (ou **Healthchecks.io gratuito**). Se o backup não sinalizar sucesso em **26 horas**, dispara alerta imediato.

### Camada 2 — Observabilidade Interna (OpenTelemetry + Prometheus + Loki + Grafana)
- **Acesso:** **nunca** exposto na internet pública — protegido por **Cloudflare Access (Zero Trust)** ou **Tailscale**.
- **Alertas sem fadiga (só o que exige ação humana):**
  - Disco raiz / volume PostgreSQL `> 80%`;
  - Uso de RAM do host `> 80%` sustentado por 10 min;
  - Taxa de respostas HTTP `5xx` `> 1%` por 5 min;
  - Qualquer job na tabela `outbox_jobs` com status `DEAD_LETTER` (ex.: falha ao gerar link Zoom/Meet ou e-mail);
  - Falha no webhook `/api/webhooks/asaas` (`4xx`/`5xx` anômalo);
  - Alerta de faturamento externo no **Google Cloud Billing** (Gemini API).

---

## 3. Estratégia de Rede e Hardening ("Zero Portas Abertas")

1. **Borda Cloudflare:**
   - Proxy ativado em todos os registros DNS públicos (IP real da VPS oculto);
   - Regras WAF: rate limit em `/api/auth/**` (ex.: 10 req/min por IP), `/api/checkout/**` (10 req/min), `/api/ai-tutor/**` (20 req/min) e `/api/files/**`;
   - **Cloudflare Turnstile** ativo em cadastro, login, recuperação de senha e formulário de contato.
2. **Cloudflare Tunnel (`cloudflared`) + Firewall OCI em Duas Camadas:**
   - Tráfego web entra exclusivamente via `cloudflared` → Traefik/Coolify;
   - **VCN Security Lists (OCI)** + **`ufw` no Linux**: negar todo tráfego de entrada público desnecessário; **jamais** abrir porta `5432` (PostgreSQL) ou portas internas de observabilidade;
   - Acesso SSH e painel Coolify restritos a **Cloudflare Access** ou **Tailscale** (porta `22` fechada para `0.0.0.0/0`).
3. **Sistema Operacional:** `unattended-upgrades` ativo para atualizações críticas de segurança do Ubuntu/Oracle Linux ARM64.

---

## 4. Backup Off-Site Criptografado & Teste Real de Restore

### Rotina Diária Automatizada (03:00 UTC / 00:00 BRT)
1. Executa `pg_dump --format=custom --no-owner --no-acl` do PostgreSQL (`juliapontes`).
2. Criptografa o artefato localmente com **`age`** (chave pública na VPS; chave privada guardada **fora** da VPS, em cofre de senhas seguro!).
3. Envia para o bucket privado dedicado **`juliapontes-backups`** no **Cloudflare R2** via `rclone` ou AWS CLI S3-compatível com credencial R2 de escopo restrito (`write-only` se possível para impedir que um atacante na VPS apague backups antigos!).
4. Política de retenção GFS configurada via lifecycle do bucket R2: **7 diários + 4 semanais + 6 mensais**.
5. Em caso de sucesso completo (dump + criptografia + upload + checagem de tamanho > 0), envia ping ao **Heartbeat** (UptimeRobot / Healthchecks.io).

### Drill Mensal de Restore (Obrigatório)
- Todo primeiro domingo do mês, executar script de verificação que:
  1. Baixa o último arquivo `.dump.age` do Cloudflare R2;
  2. Descriptografa em ambiente isolado usando a chave de teste/cofre;
  3. Restaura em um container `pgvector/pgvector:pg16` efêmero (`--rm`);
  4. Executa queries de sanidade (`SELECT count(*) FROM users, orders, entitlements, rag_chunks;`) e descarta o container efêmero;
  5. Registra data e resultado no log operacional.

---

## 5. Deploy Seguro no Coolify, Migrações e Rollback em 3 Minutos

### Pipeline de Deploy (GitHub Actions → GHCR → Coolify)
1. PR para `main` só passa com **CI bloqueante**: `lint`, `typecheck`, `test` (unitários + integração + contrato), `i18n-check`, `Semgrep`, `Trivy`, `Gitleaks` e `npm audit`.
2. Merge em `main` gera imagem imutável `ghcr.io/opedropontes/juliapontes:<git-sha>` compilada para **`linux/arm64`** (nunca usar tag mutável `:latest` em produção).
3. Coolify recebe webhook de deploy, sobe novo container com a tag `<git-sha>`, valida `GET /api/health` e só então vira o tráfego no Traefik (zero-downtime).

### Regra de Migrações (*Expand-and-Contract*)
- **Fase Expand (Deploy N):** adiciona novas colunas/tabelas compatíveis com o código antigo (`nullable` ou com `DEFAULT`), faz backfill se necessário;
- **Fase Contract (Deploy N+1, após validação estável):** remove colunas antigas apenas quando nenhum container anterior depender delas.

### Procedimento Determinístico de Rollback (< 3 min)
1. No painel do **Coolify**, selecionar o deploy/tag imutável anterior (`<git-sha-anterior>`) e clicar em **Redeploy / Rollback**.
2. Confirmar `GET /api/health` retornando `200 OK` e verificar no **UptimeRobot** a retomada do status `Up`.
3. Como as migrações seguem *Expand-and-Contract*, **não é necessário** rodar `DROP` destrutivo no banco para estabilizar o rollback.
4. Registrar causa raiz e correção em Issue no GitHub e atualizar `docs/handoffs/` se envolver decisão estrutural.

---

## 6. Reconciliação, Rotação de Segredos e Resposta a Incidentes

- **Reconciliação Asaas:** job diário no Worker verifica todas as `orders` em estado `PENDING` há mais de 15 minutos e `subscriptions` próximas do vencimento diretamente na API do Asaas, corrigindo qualquer webhook perdido.
- **Rotação de Segredos (semestral ou imediata em suspeita de vazamento):**
  - `SESSION_SECRET` / chave de criptografia de colunas (suporte a rotação com chave ativa + chave anterior durante transição);
  - `ASAAS_API_KEY` e `ASAAS_WEBHOOK_TOKEN`;
  - Credenciais **Cloudflare R2** (assets e backups separados);
  - `GEMINI_API_KEY`, `RESEND_API_KEY`, OAuth **Google** (Login + Calendar) e **Zoom** Server-to-Server;
  - Senha do PostgreSQL (atualizada coordenadamente no banco e no Coolify).
- **Se houver incidente de segurança ou queda crítica:**
  1. Conter imediatamente (revogar sessões/chaves comprometidas, ativar *Under Attack Mode* no Cloudflare se DDoS, ou pausar cota global de IA em `site_settings`);
  2. Diagnosticar via Grafana/Loki + logs do Coolify sem apagar evidências de `audit_logs`;
  3. Restaurar serviço (rollback ou restore do R2) e comunicar transparência aos afetados conforme prazos da **LGPD (ANPD)** se houver incidente envolvendo PII.
