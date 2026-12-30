import { describe, expect, it } from "vitest";
import { join } from "node:path";
import {
  auditSpec,
  extractFrIds,
  isCovered,
  loadRepo,
  pendingClarifications,
  specStatus,
  type SpecDoc,
} from "./helpers/spec-traceability";

const APPROVED_SPEC: SpecDoc = {
  slug: "demo-feature",
  content: [
    "---",
    "feature: Demo",
    "status: approved",
    "---",
    "",
    "## Requirements",
    "- **FR-001**: O sistema MUST aceitar pagamento após o vencimento com multa de 2%.",
    "- **FR-002**: O sistema MUST rejeitar pagamento de fatura já paga.",
  ].join("\n"),
};

describe("spec-traceability (puro)", () => {
  it("extrai ids FR-### únicos e o status do frontmatter", () => {
    expect(extractFrIds(APPROVED_SPEC.content)).toEqual(["FR-001", "FR-002"]);
    expect(specStatus(APPROVED_SPEC.content)).toBe("approved");
    expect(specStatus("sem frontmatter")).toBe("draft");
  });

  it("spec aprovada com FR sem teste que cite FR + slug é inconsistente", () => {
    const tests = new Map<string, string>([
      ["tests/unit/demo.test.ts", "// Spec: docs/specs/demo-feature.md FR-001\nit('paga com multa', () => {});"],
    ]);
    expect(auditSpec(APPROVED_SPEC, tests).errors).toEqual([
      "demo-feature: FR-002 sem teste que cite o FR e o slug da spec",
    ]);
    expect(isCovered("FR-001", "demo-feature", tests)).toBe(true);
  });

  it("spec draft não exige testes; aprovada exige NEEDS CLARIFICATION pendente resolvido", () => {
    const draft: SpecDoc = {
      slug: "nova",
      content: "---\nstatus: draft\n---\n- FR-001 MUST algo\n- NEEDS CLARIFICATION: prazo?",
    };
    expect(auditSpec(draft, new Map()).errors).toEqual([]);
    const approved: SpecDoc = { slug: "nova", content: draft.content.replace("draft", "approved") };
    expect(auditSpec(approved, new Map()).errors.some((e) => e.includes("NEEDS CLARIFICATION"))).toBe(true);
    expect(pendingClarifications(draft.content)).toEqual(["- NEEDS CLARIFICATION: prazo?"]);

    // Gate 1: `- [x] NEEDS CLARIFICATION: … → resolvida: …` (template) não é pendência.
    const resolved: SpecDoc = {
      slug: "nova",
      content: approved.content.replace(
        "- NEEDS CLARIFICATION: prazo?",
        "- [x] NEEDS CLARIFICATION: prazo? → resolvida: 30 dias",
      ),
    };
    expect(pendingClarifications(resolved.content)).toEqual([]);
    expect(auditSpec(resolved, new Map()).errors.some((e) => e.includes("NEEDS CLARIFICATION"))).toBe(false);

    // Checkbox desmarcado `- [ ]` continua sendo pendência mesmo com o texto "resolvida".
    const unchecked: SpecDoc = {
      slug: "nova",
      content: approved.content.replace(
        "- NEEDS CLARIFICATION: prazo?",
        "- [ ] NEEDS CLARIFICATION: prazo? → resolvida: 30 dias",
      ),
    };
    expect(auditSpec(unchecked, new Map()).errors.some((e) => e.includes("NEEDS CLARIFICATION"))).toBe(true);
  });
});

describe("docs/specs reais", () => {
  it("toda spec approved/implemented tem os FRs cobertos por testes", () => {
    const repo = loadRepo(join(import.meta.dirname, "../../docs/specs"), join(import.meta.dirname, ".."));
    const errors = repo.specs.flatMap((spec) => auditSpec(spec, repo.testFiles).errors);
    expect(errors).toEqual([]);
  });
});
