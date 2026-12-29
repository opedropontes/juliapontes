import { describe, expect, it } from "vitest";
import { upsertProductContractSchema } from "@/application/contracts/admin.contracts";

const ID_A = "01950000-0000-7000-8000-000000000001";
const ID_B = "01950000-0000-7000-8000-000000000002";

const baseProduct = {
  productType: "RECORDED_COURSE" as const,
  discipline: "ITALIAN" as const,
  priceCents: 19900,
  slugPt: "italiano-a1",
  titlePt: "Italiano A1",
  subtitlePt: "Curso completo de italiano.",
  slugIt: "italiano-a1-it",
  titleIt: "Italiano A1",
  subtitleIt: "Corso completo di italiano.",
};

/**
 * Contrato de taxonomia N-N no upsert de curso/produto (Estúdio IA v2, fase 6b — `juliapontes#117`):
 * `categoryIds[]`, `disciplineIds[]` e `tagIds[]` são opcionais — ausentes mantêm os vínculos atuais
 * (o formulário comercial de produtos não envia taxonomia), presentes substituem o conjunto.
 */
describe("upsertProductContractSchema — taxonomia N-N do curso (issue #117)", () => {
  it("aceita categoryIds/disciplineIds/tagIds válidos e preserva os arrays", () => {
    const parsed = upsertProductContractSchema.safeParse({
      ...baseProduct,
      categoryIds: [ID_A, ID_B],
      disciplineIds: [ID_A],
      tagIds: [ID_A, ID_B],
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.categoryIds).toEqual([ID_A, ID_B]);
    expect(parsed.data.disciplineIds).toEqual([ID_A]);
    expect(parsed.data.tagIds).toEqual([ID_A, ID_B]);
  });

  it("omite a taxonomia quando os campos não são enviados (não limpa vínculos existentes)", () => {
    const parsed = upsertProductContractSchema.safeParse(baseProduct);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.categoryIds).toBeUndefined();
    expect(parsed.data.disciplineIds).toBeUndefined();
    expect(parsed.data.tagIds).toBeUndefined();
  });

  it("aceita arrays vazios (limpar vínculos) e rejeita id que não é UUID", () => {
    const cleared = upsertProductContractSchema.safeParse({
      ...baseProduct,
      categoryIds: [],
      disciplineIds: [],
      tagIds: [],
    });
    expect(cleared.success).toBe(true);

    for (const field of ["categoryIds", "disciplineIds", "tagIds"] as const) {
      expect(
        upsertProductContractSchema.safeParse({ ...baseProduct, [field]: ["nao-e-uuid"] }).success,
        `${field} deve rejeitar id inválido`,
      ).toBe(false);
    }
  });

  it("rejeita excesso de itens por lista (20 categorias, 30 disciplinas, 30 palavras-chave)", () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, index) => generateUuidLike(index));
    const cases = [
      ["categoryIds", many(21)],
      ["disciplineIds", many(31)],
      ["tagIds", many(31)],
    ] as const;
    for (const [field, ids] of cases) {
      expect(
        upsertProductContractSchema.safeParse({ ...baseProduct, [field]: ids }).success,
        `${field} deve limitar a ${ids.length - 1}`,
      ).toBe(false);
    }
  });
});

/** Gera UUIDs sintaticamente válidos distintos para o teste de limite. */
function generateUuidLike(index: number): string {
  return `01950000-0000-7000-8000-${String(index + 1).padStart(12, "0")}`;
}
