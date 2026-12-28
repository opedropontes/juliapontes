import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const DEPLOY = readFileSync(resolve(ROOT, ".github/workflows/deploy.yml"), "utf8");

/** Remove linhas de comentário (`#`) preservando a estrutura do YAML. */
function stripComments(source: string): string {
  return source
    .split(/\r?\n/u)
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
}

/**
 * Guarda do deploy em produção (runbook §5 · juliapontes#69).
 * Trava contra drift: disparo só manual (`workflow_dispatch` com input `sha`),
 * environment `production`, Coolify por webhook OU api (falha clara sem secret),
 * polling de `/api/health` até 200 `status:ok` e ZERO URL/token hardcoded.
 */
describe(".github/workflows/deploy.yml — CD manual no Coolify (juliapontes#69)", () => {
  const code = stripComments(DEPLOY);

  it("dispara apenas por `workflow_dispatch` com input `sha` obrigatório", () => {
    expect(DEPLOY).toMatch(/^name: Deploy$/mu);
    expect(code).toMatch(/^on:\n {2}workflow_dispatch:\n/um);
    expect(code).toMatch(/^ {6}sha:\n/um);
    expect(code).toMatch(/required: true/u);
    expect(code).toContain("type: string");
    // Nem push nem PR disparam deploy automaticamente.
    expect(code).not.toMatch(/pull_request/u);
    expect(code).not.toMatch(/^ {2}push:/mu);
  });

  it("roda no environment `production` com menor privilégio", () => {
    expect(code).toMatch(/^ {4}environment: production$/mu);
    expect(code).toMatch(/permissions:\n {2}contents: read/u);
  });

  it("valida o SHA (40 hex) e falha com mensagem clara se faltar configuração", () => {
    expect(code).toContain("^[0-9a-f]{40}$");
    // Falha explícita quando não há caminho de deploy configurado.
    expect(code).toMatch(/COOLIFY_WEBHOOK_URL[\s\S]*?COOLIFY_API_TOKEN[\s\S]*?COOLIFY_APP_ID/u);
    expect(code).toContain(
      "Defina o secret 'COOLIFY_WEBHOOK_URL' OU o par 'COOLIFY_API_TOKEN' + 'COOLIFY_APP_ID'",
    );
    expect(code).toContain("::error::");
  });

  it("dispara o deploy no Coolify por webhook OU api (sempre enviando o SHA)", () => {
    // Caminho (a): webhook de deploy.
    expect(code).toContain("-X POST \"${COOLIFY_WEBHOOK_URL}\"");
    expect(code).toContain('"image_tag":"%s"');
    // Caminho (b): API do Coolify com token Bearer e app id.
    expect(code).toContain("/api/v1/deploy?uuid=${COOLIFY_APP_ID}");
    expect(code).toContain("Authorization: Bearer ${COOLIFY_API_TOKEN}");
    // Reprova deploy recusado pelo Coolify.
    expect(code).toMatch(/Coolify recusou o deploy/u);
  });

  it("faz polling de /api/health até 200 com status ok (timeout ~5 min)", () => {
    expect(code).toContain("/api/health");
    expect(code).toContain('"status"[[:space:]]*:[[:space:]]*"ok"');
    // Timeout default de 300 s, configurável por var.
    expect(code).toContain("HEALTH_TIMEOUT_S:-300");
    expect(code).toContain("HTTP 200 status=ok");
    // Falha o job se a saúde não confirmar no prazo.
    expect(code).toMatch(/não respondeu 200 status=ok/u);
  });

  it("consome secrets/vars (nenhum segredo ou URL hardcoded)", () => {
    for (const ref of [
      "${{ inputs.sha }}",
      "${{ vars.SITE_URL }}",
      "${{ vars.COOLIFY_BASE_URL }}",
      "${{ secrets.COOLIFY_WEBHOOK_URL }}",
      "${{ secrets.COOLIFY_API_TOKEN }}",
      "${{ secrets.COOLIFY_APP_ID }}",
    ]) {
      expect(code, `referência ausente: ${ref}`).toContain(ref);
    }
    // Nenhum literal de URL/host nem token no código do workflow.
    expect(code).not.toMatch(/https?:\/\//u);
    expect(code).not.toMatch(/ghp_[A-Za-z0-9]{20,}/u);
    expect(code).not.toMatch(/Bearer [A-Za-z0-9._-]{16,}/u);
  });

  it("pina todas as actions por SHA de 40 hex (padrão do ci.yml)", () => {
    const uses = code.match(/^\s*(?:- )?uses: .+$/gmu) ?? [];
    expect(uses.length).toBeGreaterThanOrEqual(1);
    for (const line of uses) {
      expect(line, `action sem pin por SHA: ${line.trim()}`).toMatch(
        /uses: [\w.-]+\/[\w.-]+@[0-9a-f]{40} # v\d+/u,
      );
    }
    expect(code).toContain("actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7");
  });

  it("documenta secrets, como rodar e o procedimento de rollback", () => {
    expect(DEPLOY).toContain("COOLIFY_WEBHOOK_URL");
    expect(DEPLOY).toContain("COOLIFY_API_TOKEN");
    expect(DEPLOY).toContain("COOLIFY_APP_ID");
    expect(DEPLOY).toContain("gh workflow run deploy.yml -f sha=<sha-de-40-hex>");
    // Rollback manual por redeploy da tag anterior no Coolify.
    expect(DEPLOY).toContain("Redeploy");
    expect(DEPLOY).toMatch(/[Rr]ollback/u);
    // O aviso de rollback também é emitido pelo próprio job em caso de falha.
    expect(code).toMatch(/Rollback manual \(Coolify\)/u);
  });
});
