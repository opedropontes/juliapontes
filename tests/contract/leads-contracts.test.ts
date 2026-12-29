import { describe, expect, it } from "vitest";
import {
  convertLeadSchema,
  createLeadNoteSchema,
  createLeadSchema,
  createLeadStageSchema,
  reorderLeadStagesSchema,
  updateLeadSchema,
  updateLeadStageSchema,
} from "@/application/contracts/leads.contracts";
import { upsertProductContractSchema } from "@/application/contracts/admin.contracts";

const STAGE_ID = "01950700-0000-7000-8000-000000000001";
const STAGE_ID_2 = "01950700-0000-7000-8000-000000000002";
const COURSE_ID = "01950700-0000-7000-8000-0000000000c1";

const baseProduct = {
  productType: "RECORDED_COURSE" as const,
  discipline: "ITALIAN" as const,
  priceCents: 19900,
  slugPt: "curso-base",
  titlePt: "Curso Base",
  subtitlePt: "Subtítulo válido do curso.",
  slugIt: "corso-base",
  titleIt: "Corso Base",
  subtitleIt: "Sottotitolo valido del corso.",
};

describe("Contratos Zod do kanban de leads (issue #111)", () => {
  it("valida etapa: nome obrigatório, cor hex opcional e isWon/isLost exclusivos", () => {
    expect(createLeadStageSchema.safeParse({ name: "Negociação" }).success).toBe(true);
    expect(createLeadStageSchema.safeParse({ name: "" }).success).toBe(false);
    expect(
      createLeadStageSchema.safeParse({ name: "Cliente", color: "#aabbcc", isWon: true }).success,
    ).toBe(true);
    expect(createLeadStageSchema.safeParse({ name: "Cliente", color: "azul" }).success).toBe(false);
    expect(
      createLeadStageSchema.safeParse({ name: "Ambos", isWon: true, isLost: true }).success,
    ).toBe(false);
    expect(createLeadStageSchema.safeParse({ name: "X", extra: 1 }).success).toBe(false);
  });

  it("updateLeadStage exige ao menos um campo e mantém exclusividade dos marcadores", () => {
    expect(updateLeadStageSchema.safeParse({}).success).toBe(false);
    expect(updateLeadStageSchema.safeParse({ name: "Novo nome" }).success).toBe(true);
    expect(updateLeadStageSchema.safeParse({ color: null }).success).toBe(true);
    expect(updateLeadStageSchema.safeParse({ isWon: true, isLost: true }).success).toBe(false);
  });

  it("reorderLeadStages rejeita lista vazia, repetidos e ids não-UUID", () => {
    expect(reorderLeadStagesSchema.safeParse({ stageIds: [STAGE_ID, STAGE_ID_2] }).success).toBe(
      true,
    );
    expect(reorderLeadStagesSchema.safeParse({ stageIds: [] }).success).toBe(false);
    expect(
      reorderLeadStagesSchema.safeParse({ stageIds: [STAGE_ID, STAGE_ID] }).success,
    ).toBe(false);
    expect(reorderLeadStagesSchema.safeParse({ stageIds: ["abc"] }).success).toBe(false);
  });

  it("createLead aceita e-mail/telefone opcionais e locale padrão pt; rejeita strict extra", () => {
    const okParse = createLeadSchema.safeParse({ name: "Maria Interessada" });
    expect(okParse.success).toBe(true);
    if (okParse.success) expect(okParse.data.locale).toBe("pt");

    expect(
      createLeadSchema.safeParse({
        name: "Maria",
        email: "maria@x.test",
        phone: "+55 (11) 99999-0000",
        source: "Instagram",
        statusNote: "Pediu proposta",
      }).success,
    ).toBe(true);
    expect(createLeadSchema.safeParse({ name: "Maria", email: "invalido" }).success).toBe(false);
    expect(createLeadSchema.safeParse({ name: "Maria", extra: true }).success).toBe(false);
  });

  it("updateLead valida position 0-based e stageId uuid para mover/reordenar", () => {
    expect(updateLeadSchema.safeParse({ stageId: STAGE_ID, position: 0 }).success).toBe(true);
    expect(updateLeadSchema.safeParse({ position: -1 }).success).toBe(false);
    expect(updateLeadSchema.safeParse({ stageId: "nao-uuid" }).success).toBe(false);
    expect(updateLeadSchema.safeParse({ source: null, statusNote: null }).success).toBe(true);
  });

  it("nota do histórico exige corpo 1..2000 e conversão exige CPF válido", () => {
    expect(createLeadNoteSchema.safeParse({ body: "Ligação: pediu proposta." }).success).toBe(true);
    expect(createLeadNoteSchema.safeParse({ body: "   " }).success).toBe(false);
    expect(convertLeadSchema.safeParse({ cpf: "529.982.247-25" }).success).toBe(true);
    expect(convertLeadSchema.safeParse({ cpf: "111.111.111-11" }).success).toBe(false);
  });
});

describe("Contrato upsertProductContractSchema — casca comercial sellableType/sellableId (issue #111)", () => {
  it("aceita sem campos sellable (formulário legado de cursos)", () => {
    expect(upsertProductContractSchema.safeParse(baseProduct).success).toBe(true);
  });

  it("exige sellableId para tipos com entidade e proíbe para tipos configurados no produto", () => {
    expect(
      upsertProductContractSchema.safeParse({
        ...baseProduct,
        sellableType: "COURSE",
        sellableId: COURSE_ID,
      }).success,
    ).toBe(true);
    expect(
      upsertProductContractSchema.safeParse({ ...baseProduct, sellableType: "COURSE" }).success,
    ).toBe(false);
    expect(
      upsertProductContractSchema.safeParse({ ...baseProduct, sellableType: "LESSON" }).success,
    ).toBe(false);
    expect(
      upsertProductContractSchema.safeParse({
        ...baseProduct,
        sellableType: "SUBSCRIPTION_PLAN",
      }).success,
    ).toBe(true);
    expect(
      upsertProductContractSchema.safeParse({
        ...baseProduct,
        sellableType: "LESSON_PACK_101",
      }).success,
    ).toBe(true);
    expect(
      upsertProductContractSchema.safeParse({
        ...baseProduct,
        sellableType: "SUBSCRIPTION_PLAN",
        sellableId: COURSE_ID,
      }).success,
    ).toBe(false);
    expect(
      upsertProductContractSchema.safeParse({ ...baseProduct, sellableId: COURSE_ID }).success,
    ).toBe(false);
    expect(
      upsertProductContractSchema.safeParse({
        ...baseProduct,
        sellableType: "NOT_A_TYPE",
        sellableId: COURSE_ID,
      }).success,
    ).toBe(false);
    expect(
      upsertProductContractSchema.safeParse({ ...baseProduct, sellableType: null }).success,
    ).toBe(true);
  });
});
