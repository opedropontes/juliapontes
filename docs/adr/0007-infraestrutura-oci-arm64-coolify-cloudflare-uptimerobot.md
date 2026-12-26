# ADR-0007 — Infraestrutura OCI Always Free (ARM64) + Coolify + Cloudflare + UptimeRobot

- **Status:** Aceita
- **Data:** 2026-12-25

## Contexto

A plataforma será hospedada na VPS do mantenedor: **Oracle Cloud Infrastructure (OCI) Always Free Tier** (`VM.Standard.A1.Flex` — **4 núcleos Ampere ARM64**, **24 GB de RAM**, **200 GB de disco**, custo fixo R\$ 0/mês), com administração de projetos via **Coolify**. O projeto exige segurança máxima, alta velocidade no Brasil/exterior, proteção contra perda de dados (especialmente por tratar-se de tier gratuito) e observabilidade de Dia 2.

## Decisão

1. **Orquestração & Deploy via Coolify (`linux/arm64`):**
   - Imagens Docker baseadas em **Node.js LTS slim/alpine** fixadas por versão explícita (nunca `:latest`), executando como usuário **non-root** (`USER nextjs`), construídas explicitamente para **`linux/arm64`** (via GitHub Actions ou build nativo no Coolify ARM64);
   - Deploy com zero-downtime validado pelo endpoint `/api/health`, variáveis e segredos gerenciados por ambiente no Coolify, e limites explícitos de CPU/RAM (`mem_limit`) por container;
   - Rotação obrigatória de logs Docker (`max-size: "10m"`, `max-file: "3"`) para impedir esgotamento silencioso do disco de 200 GB.
2. **Borda, Rede e Armazenamento na Cloudflare:**
   - **DNS + CDN + WAF + Turnstile:** proteção contra DDoS, bots e força bruta (rate limiting em `/api/auth`, `/api/checkout`, `/api/ai-tutor`) e cabeçalhos HTTP rígidos (`CSP`, `HSTS`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`);
   - **Cloudflare Tunnel (`cloudflared`)** recomendado entre a borda Cloudflare e o proxy do Coolify (Traefik), eliminando exposição direta do IP da VPS e mantendo portas públicas fechadas nas VCN Security Lists / `ufw` da OCI;
   - **Cloudflare R2 (2 buckets privados separados):**
     - `juliapontes-assets`: materiais de cursos, PDFs pagos, áudios, uploads de tarefas/redações e mídia editorial (acesso privado via URLs assinadas de curta duração ou proxy autenticado);
     - `juliapontes-backups`: **backups diários criptografados (`age`/GPG) do PostgreSQL fora da OCI**, protegidos com retenção escalonada.
3. **Monitoramento em Duas Camadas:**
   - **Externo (fora da OCI): UptimeRobot** — monitor HTTP + Keyword na Home (`/pt`), monitor em `/api/health` (App + DB + Worker), alerta de SSL/domínio e *Dead Man's Switch* (Heartbeat do UptimeRobot ou Healthchecks.io) confirmando execução diária do backup no R2;
   - **Interno (na VPS, aproveitando os 24 GB RAM com limites rígidos): OpenTelemetry + Prometheus + cAdvisor + Loki + Grafana** — acessível exclusivamente via **Cloudflare Access (Zero Trust)** ou VPN/Tailscale, nunca aberto na internet pública.
4. **Resiliência da Conta OCI:** recomendar upgrade da conta Oracle para *Pay-As-You-Go* mantendo o consumo 100% dentro dos limites Always Free (R\$ 0/mês + alerta de US\$ 1) para eliminar o risco de reclamação automática da VM por ociosidade.

## Alternativas Consideradas

| Alternativa | Curto Prazo | Médio / Longo Prazo | Por que não escolhida |
| :--- | :--- | :--- | :--- |
| **PaaS gerenciado (Vercel + Neon)** | Zero gestão de servidor. | Custos imprevisíveis com tráfego/banco e limitações serverless para PDF/workers/cron. | Mantenedor já opera VPS OCI Always Free robusta (24 GB RAM) com Coolify a custo zero. |
| **Monitoramento apenas interno (só Grafana na VPS)** | Menos uma conta externa. | Ponto único de falha: se a VPS cair, nenhum alerta é enviado. | Combinado obrigatoriamente com **UptimeRobot** externo. |

## Consequências

- **Positivas:** Custo fixo mensal praticamente zero (apenas domínio e uso variável mínimo de APIs conforme vendas/IA), excelente folga de CPU/RAM (4 vCPUs / 24 GB) para app + `pgvector` + observabilidade completa, e alta segurança de rede.
- **Atenções:** Garantir compatibilidade `linux/arm64` de **todas** as dependências nativas (`argon2`, `sharp`, `pgvector`, imagens Docker de observabilidade) e testar o restore real dos backups do R2 mensalmente.
