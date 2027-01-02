// Spec: docs/specs/0018-estudio-v3-fase-h-acoes-em-lote.md
import { describe, expect, it } from "vitest";
import {
  bulkBlogSchema,
  bulkMediaSchema,
  bulkNewsletterSchema,
  bulkPagesSchema,
} from "@/application/contracts/bulk.contracts";

const UUID_A = "01950000-0000-7000-8000-000000000001";
const UUID_B = "01950000-0000-7000-8000-000000000002";

/** Contrato esperado de cada lote do bloco conteúdo/site. */
const CASES: ReadonlyArray<{
  readonly name: string;
  readonly schema: {
    safeParse(input: unknown): { success: boolean };
    parse(input: unknown): unknown;
  };
  readonly actions: readonly string[];
  readonly invalidAction: string;
}> = [
  {
    name: "bulkBlogSchema (POST /api/admin/blog/bulk)",
    schema: bulkBlogSchema,
    actions: ["publish", "unpublish", "trash"],
    invalidAction: "restore",
  },
  {
    name: "bulkPagesSchema (POST /api/admin/pages/bulk)",
    schema: bulkPagesSchema,
    actions: ["publish", "unpublish", "trash", "restore"],
    invalidAction: "delete",
  },
  {
    name: "bulkMediaSchema (POST /api/admin/media/bulk)",
    schema: bulkMediaSchema,
    actions: ["delete"],
    invalidAction: "unpublish",
  },
  {
    name: "bulkNewsletterSchema (POST /api/admin/newsletter/bulk)",
    schema: bulkNewsletterSchema,
    actions: ["unsubscribe", "delete"],
    invalidAction: "mark_read",
  },
];

describe("Fase H — contratos de lote de conteúdo/site (FR-001)", () => {
  // FR-001
  it("cada lote aceita 1..200 uuids com as ações do enum e devolve o corpo sem alterações", () => {
    for (const testCase of CASES) {
      for (const action of testCase.actions) {
        expect(
          testCase.schema.safeParse({ ids: [UUID_A, UUID_B], action }).success,
          `${testCase.name} deveria aceitar action=${action}`,
        ).toBe(true);
        expect(testCase.schema.parse({ ids: [UUID_A], action })).toEqual({
          ids: [UUID_A],
          action,
        });
      }
    }
  });

  // FR-001
  it("rejeita action desconhecida, action ausente e ids vazios", () => {
    for (const testCase of CASES) {
      expect(
        testCase.schema.safeParse({ ids: [UUID_A], action: testCase.invalidAction }).success,
        `${testCase.name} deveria rejeitar action=${testCase.invalidAction}`,
      ).toBe(false);
      expect(testCase.schema.safeParse({ ids: [UUID_A] }).success).toBe(false);
      expect(testCase.schema.safeParse({ ids: [], action: testCase.actions[0] }).success).toBe(false);
    }
  });

  // FR-001
  it("rejeita id não-uuid e lote acima de 200 ids", () => {
    const duzentos = Array.from({ length: 200 }, () => UUID_A);
    const duzentosEUm = Array.from({ length: 201 }, () => UUID_A);
    for (const testCase of CASES) {
      const action = testCase.actions[0];
      expect(testCase.schema.safeParse({ ids: ["nao-e-uuid"], action }).success).toBe(false);
      expect(testCase.schema.safeParse({ ids: duzentos, action }).success).toBe(true);
      expect(testCase.schema.safeParse({ ids: duzentosEUm, action }).success).toBe(false);
    }
  });

  // FR-001
  it("rejeita campos extras além de ids e action (contrato estrito)", () => {
    for (const testCase of CASES) {
      expect(
        testCase.schema.safeParse({ ids: [UUID_A], action: testCase.actions[0], force: true })
          .success,
      ).toBe(false);
    }
  });
});
