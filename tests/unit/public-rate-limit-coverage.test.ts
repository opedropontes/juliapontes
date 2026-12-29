import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { PUBLIC_RATE_LIMITS } from "@/application/security/public-rate-limits";

const REPO_ROOT = resolve(import.meta.dirname, "../..");

/**
 * Endpoints públicos listados na issue #40 → regra de rate limit obrigatória.
 * Qualquer rota desta lista que deixe de chamar `enforcePublicRateLimit(..., { rule: PUBLIC_RATE_LIMITS.<regra> })`
 * quebra este guard estático.
 */
const EXPECTED_ROUTES: Readonly<Record<string, keyof typeof PUBLIC_RATE_LIMITS>> = {
  "src/app/api/checkout/preview/route.ts": "checkoutPreview",
  "src/app/api/assessments/[assessmentId]/start/route.ts": "assessmentStart",
  "src/app/api/assessments/[assessmentId]/submit/route.ts": "assessmentSubmit",
  "src/app/api/certificates/verify/[verificationCode]/route.ts": "certificateVerify",
  "src/app/api/free-resources/[id]/download/route.ts": "freeResourceDownload",
  "src/app/api/media/[assetId]/route.ts": "publicMedia",
  "src/app/api/privacy/consent/route.ts": "privacyConsent",
  "src/app/api/newsletter/subscribe/route.ts": "newsletterSubscribe",
  "src/app/api/newsletter/confirm/route.ts": "newsletterConfirm",
  "src/app/api/newsletter/unsubscribe/route.ts": "newsletterUnsubscribe",
};

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
}

function collectRateLimitRules(sf: ts.SourceFile): string[] {
  const rules: string[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      if (node.expression.text === "enforcePublicRateLimit") {
        const options = node.arguments[1];
        if (options && ts.isObjectLiteralExpression(options)) {
          for (const prop of options.properties) {
            if (!ts.isPropertyAssignment(prop) || !ts.isIdentifier(prop.name)) continue;
            if (prop.name.text !== "rule") continue;
            const init = prop.initializer;
            if (
              ts.isPropertyAccessExpression(init) &&
              ts.isIdentifier(init.expression) &&
              init.expression.text === "PUBLIC_RATE_LIMITS"
            ) {
              rules.push(init.name.text);
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
  return rules;
}

describe("Cobertura estática de rate limit nos endpoints públicos (juliapontes#40)", () => {
  it("cada endpoint listado na issue chama enforcePublicRateLimit com a regra correspondente", () => {
    for (const [file, ruleKey] of Object.entries(EXPECTED_ROUTES)) {
      const sf = parse(resolve(REPO_ROOT, file));
      const rules = collectRateLimitRules(sf);
      expect(rules, file).toContain(ruleKey);
    }
  });

  it("toda regra de PUBLIC_RATE_LIMITS é usada por exatamente um endpoint (sem regra órfã)", () => {
    const used = Object.values(EXPECTED_ROUTES).map(String).sort();
    expect(Object.keys(PUBLIC_RATE_LIMITS).sort()).toEqual(used);
  });

  it("media/[assetId] não usa mais Cache-Control immutable de 1 ano", () => {
    const source = readFileSync(resolve(REPO_ROOT, "src/app/api/media/[assetId]/route.ts"), "utf8");
    expect(source).not.toContain("immutable");
    expect(source).not.toContain("31536000");
    expect(source).toContain("private, max-age=");
  });
});
