import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../..");
const RELEASE = readFileSync(resolve(ROOT, ".github/workflows/release.yml"), "utf8");

/** Remove linhas de comentário (`#`) preservando a estrutura do YAML. */
function stripComments(source: string): string {
  return source
    .split(/\r?\n/u)
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
}

/**
 * Guarda do CD (runbook §5 · juliapontes#68).
 * Trava contra drift: a publicação só roda em `main`/dispatch, usa tags imutáveis
 * por SHA (nunca `latest`), atesta provenance + SBOM, e mantém TODAS as actions
 * pinadas por SHA de 40 hex — como no `ci.yml`. Os gates de CI continuam sendo o
 * `ci.yml`; este workflow não roda testes, só publica.
 */
describe(".github/workflows/release.yml — CD imutável no GHCR (juliapontes#68)", () => {
  const code = stripComments(RELEASE);

  it("publica apenas em push na `main` ou por `workflow_dispatch`", () => {
    expect(RELEASE).toMatch(/^name: Release$/mu);
    expect(code).toMatch(/^on:\n/mu);
    expect(code).toMatch(/push:\n\s+branches: \[main\]/u);
    expect(code).toMatch(/^ {2}workflow_dispatch:$/mu);
    // Nem PR nem branches de feature publicam imagem.
    expect(code).not.toMatch(/pull_request/u);
  });

  it("declara o menor privilégio exigido (contents read · packages write · id-token write)", () => {
    expect(code).toMatch(/permissions:\n\s+contents: read\n\s+packages: write\n\s+id-token: write/u);
  });

  it("autentica no GHCR com o token efêmero do workflow (nenhum segredo hardcoded)", () => {
    expect(code).toContain("registry: ghcr.io");
    expect(code).toContain("username: ${{ github.actor }}");
    expect(code).toContain("password: ${{ secrets.GITHUB_TOKEN }}");
    // Nenhum valor secreto literal (tokens PAT, senhas, chaves).
    expect(code).not.toMatch(/ghp_[A-Za-z0-9]{20,}/u);
    expect(code).not.toMatch(/password:\s*['"]?[A-Za-z0-9]{16,}/u);
  });

  it("publica as DUAS imagens linux/arm64 (app + worker) com push habilitado", () => {
    const pushes = code.match(/push: true/gu) ?? [];
    expect(pushes).toHaveLength(2);
    expect(code).not.toMatch(/push: false/u);
    const platforms = code.match(/platforms: linux\/arm64/gu) ?? [];
    expect(platforms).toHaveLength(2);
    expect(code).toContain("target: runner");
    expect(code).toContain("target: worker");
    expect(code).toMatch(/context: \./u);
    expect(code).toContain("file: ./Dockerfile");
  });

  it("usa tag IMUTÁVEL = git-sha em ambas as imagens e NUNCA `latest`", () => {
    expect(code).toContain("tags: ghcr.io/${{ github.repository }}:${{ github.sha }}");
    expect(code).toContain("tags: ghcr.io/${{ github.repository }}-worker:${{ github.sha }}");
    // A tag é o SHA completo; nada de `:latest`, `:main` ou `:edge`.
    // (checa o YAML sem comentários: a doc acima cita `latest` de propósito)
    expect(code).not.toMatch(/:latest\b/iu);
    expect(code).not.toMatch(/:\$\{\{ github\.ref_name \}\}/u);
  });

  it("atesta provenance (mode=max) e SBOM nas duas publicações", () => {
    expect(code.match(/provenance: mode=max/gu) ?? []).toHaveLength(2);
    expect(code.match(/sbom: true/gu) ?? []).toHaveLength(2);
  });

  it("pina TODAS as actions por SHA de 40 hex (padrão do ci.yml)", () => {
    const uses = code.match(/^\s*(?:- )?uses: .+$/gmu) ?? [];
    expect(uses.length).toBeGreaterThanOrEqual(5);
    for (const line of uses) {
      expect(line, `action sem pin por SHA: ${line.trim()}`).toMatch(
        /uses: [\w.-]+\/[\w.-]+@[0-9a-f]{40} # v\d+/u,
      );
    }
    // As actions de build/login são exatamente as já pinadas no ci.yml.
    expect(code).toContain("actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7");
    expect(code).toContain("docker/setup-qemu-action@99012661954931238ded8c8b007157a8430204e1 # v4");
    expect(code).toContain("docker/setup-buildx-action@f87e5991a6d7451dcb8d9637bfbc97413f497069 # v4");
    expect(code).toContain("docker/build-push-action@c3c9e263c25d99ce0380d002d59b67737d91b0dc # v7");
    expect(code).toContain("docker/login-action@8aa5831fb8d48d8f76594c7ddde61ae58019f550 # v4");
  });

  it("registra os digests publicados no resumo do run (rastro de auditoria)", () => {
    expect(code).toContain("steps.build-app.outputs.digest");
    expect(code).toContain("steps.build-worker.outputs.digest");
    expect(code).toContain("$GITHUB_STEP_SUMMARY");
  });
});
