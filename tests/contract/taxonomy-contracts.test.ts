import { describe, expect, it } from "vitest";
import {
  createTagSchema,
  upsertCategorySchema,
  upsertDisciplineSchema,
  upsertSupportMaterialSchema,
} from "../../src/domain/taxonomy/contracts";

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
});
