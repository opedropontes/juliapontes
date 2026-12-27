#!/usr/bin/env node
/**
 * Sobe o servidor do build `output: "standalone"` — o mesmo artefato empacotado no
 * Docker/Coolify — para uso local e nos testes E2E do CI.
 *
 * Por que não `next start`? Com `output: "standalone"`, o Next 16.5 emite o aviso
 * `"next start" does not work with "output: standalone" configuration. Use
 * "node .next/standalone/server.js" instead.` A forma documentada (e fiel ao que roda
 * em produção) é executar o `server.js` gerado — que é o que este script faz.
 *
 * Duas preparações antes de subir (o build standalone não as faz sozinho):
 *  1. copia `public/` e `.next/static/` para dentro de `.next/standalone/` (assets
 *     estáticos que o tracing não replica);
 *  2. carrega `.env.local`/`.env` quando existirem (o standalone não inclui
 *     `.env.local`; no CI as variáveis vêm do ambiente do job).
 *
 * Porta/host vêm de `PORT` e `HOSTNAME` (padrões do server.js: 3000 / 0.0.0.0).
 */
import { cpSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const root = process.cwd();
const standaloneDir = join(root, ".next", "standalone");
const entry = join(standaloneDir, "server.js");

if (!existsSync(entry)) {
  console.error(
    `[serve-standalone] Build standalone ausente em ${entry}. Rode \`npm run build\` antes.`,
  );
  process.exit(1);
}

// 1. Variáveis de ambiente locais (ausentes no CI, que injeta via env do job).
if (typeof process.loadEnvFile === "function") {
  for (const filename of [".env.local", ".env"]) {
    const filePath = join(root, filename);
    if (existsSync(filePath)) {
      process.loadEnvFile(filePath);
    }
  }
}

// 2. Assets estáticos consumidos pelo navegador durante os testes.
for (const [from, to] of [
  [join(root, "public"), join(standaloneDir, "public")],
  [join(root, ".next", "static"), join(standaloneDir, ".next", "static")],
]) {
  if (existsSync(from)) {
    cpSync(from, to, { recursive: true });
  }
}

// 3. Sobe o servidor standalone (CJS), que já faz `chdir` para seu diretório.
createRequire(import.meta.url)(entry);
