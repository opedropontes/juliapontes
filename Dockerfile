# ==============================================================================
# Júlia Pontes — Dockerfile Multi-Stage (linux/arm64 & multi-arch · Coolify)
# Imagem base Node.js 24 LTS pinada + execução non-root (Pilar 6 / Dia 2)
# ==============================================================================

FROM node:24.24.0-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Dependências completas (devDependencies inclusive: next build, esbuild do worker).
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# Dependências apenas de produção — base do alvo `worker` (sem tsx/eslint/vitest/typescript).
FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NODE_ENV=production
RUN npm run build

# Target 1 (padrão): Aplicação Web Next.js Standalone (non-root)
FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]

# Bundle do worker em JS único (issue #66): esbuild resolve os paths `@/` do tsconfig,
# embute só o código do projeto e mantém os pacotes de runtime externos (vêm de prod-deps).
FROM deps AS worker-builder
COPY tsconfig.json ./
COPY src ./src
RUN npm run build:worker

# Target 2: Background Worker (outbox_jobs, embeddings pgvector, reconciliação)
FROM base AS worker
ENV NODE_ENV=production

RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs worker

# Enxuto (issue #66): apenas node_modules de produção (npm ci --omit=dev) + bundle
# compilado — sem devDependencies, sem tsx e sem TypeScript em runtime.
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=worker-builder --chown=worker:nodejs /app/dist/worker.js ./dist/worker.js
COPY --chown=worker:nodejs package.json ./
COPY --chown=worker:nodejs docker/worker-healthcheck.mjs ./docker/worker-healthcheck.mjs

USER worker

# Liveness local: o worker grava /tmp/juliapontes-worker-liveness após cada
# heartbeat confirmado em `system_heartbeats`; o script sai 1 se o arquivo
# sumir ou ficar mais velho que WORKER_HEARTBEAT_MAX_AGE_MS (padrão 60s).
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "docker/worker-healthcheck.mjs"]

CMD ["node", "dist/worker.js"]
