import { describe, expect, it } from "vitest";
import {
  createTagSchema,
  setCategoryParentSchema,
  setEntityDisciplinesSchema,
  taxonomyEntityTypeSchema,
  upsertCategorySchema,
  upsertDisciplineSchema,
  upsertSupportMaterialSchema,
} from "../../src/domain/taxonomy/contracts";

const UUID_A = "01950900-0000-7000-8000-000000000201";
const UUID_B = "01950900-0000-7000-8000-000000000202";

describe("Contratos de Taxonomia Compartilhada e Materiais de Apoio (Marco 9A)", () => {
  it("valida disciplina bilíngue e categoria global ou por disciplina", () => {
    expect(
      upsertDisciplineSchema.safeParse({
        namePt: "Literatura Italiana",
        nameIt: "Letteratura Italiana",
      }).success,
    ).toBe(true);

    expect(
      upsertCategorySchema.safeParse({
        namePt: "Gramática",
        nameIt: "Grammatica",
        disciplineId: null,
      }).success,
    ).toBe(true);

    expect(createTagSchema.safeParse({ namePt: "congiuntivo" }).success).toBe(true);
  });

  it("exige apenas 1 idioma preenchido em Materiais de Apoio e suporta flag Área Gratuita", () => {
    const validPtOnly = upsertSupportMaterialSchema.safeParse({
      resourceType: "AUDIO",
      isFreeArea: true,
      freeAccessGate: "PUBLIC",
      cefrLevel: "A2",
      pt: { title: "Diálogo no café", summary: "Áudio curto com transcrição." },
    });
    expect(validPtOnly.success).toBe(true);

    const missingBoth = upsertSupportMaterialSchema.safeParse({
      resourceType: "PDF_GUIDE",
      isFreeArea: true,
    });
    expect(missingBoth.success).toBe(false);
  });

  it("categoria aceita parentId (árvore) e rejeita parentId fora de UUID", () => {
    expect(
      upsertCategorySchema.safeParse({
        namePt: "Gramática",
        nameIt: "Grammatica",
        parentId: UUID_A,
      }).success,
    ).toBe(true);
    expect(
      upsertCategorySchema.safeParse({
        namePt: "Gramática",
        nameIt: "Grammatica",
        parentId: null,
      }).success,
    ).toBe(true);
    expect(
      upsertCategorySchema.safeParse({
        namePt: "Gramática",
        nameIt: "Grammatica",
        parentId: "nao-e-uuid",
      }).success,
    ).toBe(false);
  });

  it("setCategoryParentSchema exige parentId uuid ou null e recusa campos extras", () => {
    expect(setCategoryParentSchema.safeParse({ parentId: null }).success).toBe(true);
    expect(setCategoryParentSchema.safeParse({ parentId: UUID_A }).success).toBe(true);
    expect(setCategoryParentSchema.safeParse({ parentId: "x" }).success).toBe(false);
    expect(setCategoryParentSchema.safeParse({}).success).toBe(false);
    expect(setCategoryParentSchema.safeParse({ parentId: null, extra: true }).success).toBe(false);
  });

  it("enum de taxonomia cobre entidades de Ensino e setEntityDisciplinesSchema valida o payload N-N", () => {
    for (const entityType of ["LESSON", "MODULE", "COURSE", "FORMATION"]) {
      expect(taxonomyEntityTypeSchema.safeParse(entityType).success).toBe(true);
      expect(
        setEntityDisciplinesSchema.safeParse({
          entityType,
          entityId: UUID_A,
          disciplineIds: [UUID_B],
        }).success,
      ).toBe(true);
    }
    expect(taxonomyEntityTypeSchema.safeParse("UNKNOWN").success).toBe(false);
    expect(
      setEntityDisciplinesSchema.safeParse({
        entityType: "LESSON",
        entityId: "x",
        disciplineIds: [],
      }).success,
    ).toBe(false);
    expect(
      setEntityDisciplinesSchema.safeParse({
        entityType: "LESSON",
        entityId: UUID_A,
        disciplineIds: ["x"],
      }).success,
    ).toBe(false);
    expect(
      setEntityDisciplinesSchema.safeParse({
        entityType: "LESSON",
        entityId: UUID_A,
        disciplineIds: [],
        extra: 1,
      }).success,
    ).toBe(false);
  });
});
