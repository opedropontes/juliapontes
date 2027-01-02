// Spec: docs/specs/estudio-v3-fase-g-area-gratuita.md
import { describe, expect, it } from "vitest";
import {
  upsertLessonContractSchema,
  upsertLibraryLessonContractSchema,
  upsertProductContractSchema,
} from "@/application/contracts/admin.contracts";
import {
  upsertFormationSchema,
  upsertModuleSchema,
} from "@/application/contracts/teaching.contracts";
import { upsertAssessmentSchema } from "@/domain/assessments/contracts";
import {
  freeAreaTodayIso,
  isFreeAreaDateKey,
  isFreeToday,
  resolveFreeAreaFlags,
  resolveFreeAreaUntil,
} from "@/domain/content/free-area";
import { upsertSupportMaterialSchema } from "@/domain/taxonomy/contracts";

describe("Área Gratuita — regra única isFreeToday (FR-002)", () => {
  // FR-002
  it("flag desligada nunca está disponível, mesmo sem validade ou com data futura", () => {
    expect(isFreeToday({ isFreeArea: false }, "2027-01-02")).toBe(false);
    expect(isFreeToday({ isFreeArea: false, freeAreaUntil: null }, "2027-01-02")).toBe(false);
    expect(isFreeToday({ isFreeArea: false, freeAreaUntil: "2099-12-31" }, "2027-01-02")).toBe(false);
  });

  // FR-002
  it("flag ligada sem validade fica disponível em qualquer data", () => {
    expect(isFreeToday({ isFreeArea: true }, "2027-01-02")).toBe(true);
    expect(isFreeToday({ isFreeArea: true, freeAreaUntil: null }, "2027-01-02")).toBe(true);
    expect(isFreeToday({ isFreeArea: true, freeAreaUntil: "" }, "2027-01-02")).toBe(true);
  });

  // FR-002
  it("validade vencida (ontem) tira o item da Área Gratuita", () => {
    expect(isFreeToday({ isFreeArea: true, freeAreaUntil: "2027-01-01" }, "2027-01-02")).toBe(false);
    expect(isFreeToday({ isFreeArea: true, freeAreaUntil: "2026-12-31" }, "2027-01-02")).toBe(false);
  });

  // FR-002
  it("validade igual a hoje é inclusiva e data futura também aparece", () => {
    expect(isFreeToday({ isFreeArea: true, freeAreaUntil: "2027-01-02" }, "2027-01-02")).toBe(true);
    expect(isFreeToday({ isFreeArea: true, freeAreaUntil: "2027-01-03" }, "2027-01-02")).toBe(true);
  });

  // FR-002
  it("freeAreaTodayIso devolve o dia civil de São Paulo (UTC-3, sem DST)", () => {
    expect(freeAreaTodayIso(new Date("2027-01-03T02:00:00.000Z"))).toBe("2027-01-02");
    expect(freeAreaTodayIso(new Date("2027-01-03T02:59:59.999Z"))).toBe("2027-01-02");
    expect(freeAreaTodayIso(new Date("2027-01-03T03:00:00.000Z"))).toBe("2027-01-03");
  });
});

describe("Área Gratuita — validação e normalização das flags (FR-004)", () => {
  // FR-004
  it("isFreeAreaDateKey aceita YYYY-MM-DD real e rejeita calendário/formatos inválidos", () => {
    expect(isFreeAreaDateKey("2027-01-02")).toBe(true);
    expect(isFreeAreaDateKey("2028-02-29")).toBe(true);
    expect(isFreeAreaDateKey("2027-02-29")).toBe(false);
    expect(isFreeAreaDateKey("2027-13-01")).toBe(false);
    expect(isFreeAreaDateKey("2027-00-10")).toBe(false);
    expect(isFreeAreaDateKey("02/01/2027")).toBe(false);
    expect(isFreeAreaDateKey("2027-1-2")).toBe(false);
    expect(isFreeAreaDateKey("")).toBe(false);
  });

  // FR-004
  it("resolveFreeAreaUntil grava null quando a flag está desligada ou a data é vazia", () => {
    expect(resolveFreeAreaUntil({ isFreeArea: false, freeAreaUntil: "2099-12-31" })).toBeNull();
    expect(resolveFreeAreaUntil({ isFreeArea: true, freeAreaUntil: "2099-12-31" })).toBe("2099-12-31");
    expect(resolveFreeAreaUntil({ isFreeArea: true, freeAreaUntil: "" })).toBeNull();
    expect(resolveFreeAreaUntil({ isFreeArea: true, freeAreaUntil: null })).toBeNull();
    expect(resolveFreeAreaUntil({ isFreeArea: true })).toBeNull();
  });

  // FR-004
  it("resolveFreeAreaFlags devolve null quando isFreeArea não foi informado (não altera no update)", () => {
    expect(resolveFreeAreaFlags({ freeAreaUntil: "2099-12-31" })).toBeNull();
    expect(resolveFreeAreaFlags({ isFreeArea: false, freeAreaUntil: "2099-12-31" })).toEqual({
      isFreeArea: false,
      freeAreaUntil: null,
    });
    expect(resolveFreeAreaFlags({ isFreeArea: true, freeAreaUntil: "2099-12-31" })).toEqual({
      isFreeArea: true,
      freeAreaUntil: "2099-12-31",
    });
  });
});

describe("Contratos das 7 entidades de Ensino aceitam isFreeArea + freeAreaUntil (FR-004)", () => {
  const formationPayload = {
    slug: "formacao-a1",
    pt: { title: "Formação A1", summary: "Do zero ao A1." },
  };
  const modulePayload = { titlePt: "Módulo 1", titleIt: "Modulo 1" };
  const productPayload = {
    productType: "RECORDED_COURSE",
    discipline: "ITALIAN",
    priceCents: 0,
    slugPt: "curso-a1",
    titlePt: "Curso A1",
    subtitlePt: "Curso de italiano A1",
    slugIt: "corso-a1",
    titleIt: "Corso A1",
    subtitleIt: "Corso di italiano A1",
  };
  const lessonPayload = {
    titlePt: "Aula 1",
    titleIt: "Lezione 1",
    summaryPt: "Resumo da aula",
    summaryIt: "Riassunto della lezione",
    contentNotesPt: "Notas da aula",
    contentNotesIt: "Note della lezione",
  };
  const materialPayload = {
    resourceType: "PDF_GUIDE",
    pt: { title: "Guia de estudo", summary: "Resumo do guia." },
  };
  const assessmentPayload = { kind: "EXERCISE_LIST", titlePt: "Revisão A1" };

  const contracts = [
    ["Formação", upsertFormationSchema, formationPayload],
    ["Módulo", upsertModuleSchema, modulePayload],
    ["Curso", upsertProductContractSchema, productPayload],
    ["Aula (construtor)", upsertLessonContractSchema, lessonPayload],
    ["Aula (biblioteca)", upsertLibraryLessonContractSchema, lessonPayload],
    ["Material de Apoio", upsertSupportMaterialSchema, materialPayload],
    ["Lista/Quiz", upsertAssessmentSchema, assessmentPayload],
  ] as const;

  // FR-004
  it("aceita isFreeArea e freeAreaUntil YYYY-MM-DD em todas as entidades", () => {
    for (const [label, schema, base] of contracts) {
      const withDate = schema.safeParse({
        ...base,
        isFreeArea: true,
        freeAreaUntil: "2027-12-31",
      });
      expect(withDate.success, `${label} deveria aceitar freeAreaUntil válido`).toBe(true);
      if (withDate.success) {
        const data = withDate.data as { isFreeArea?: boolean; freeAreaUntil?: string | null };
        expect(data.isFreeArea, `${label}.isFreeArea`).toBe(true);
        expect(data.freeAreaUntil, `${label}.freeAreaUntil`).toBe("2027-12-31");
      }

      const withoutDate = schema.safeParse({ ...base, isFreeArea: true, freeAreaUntil: null });
      expect(withoutDate.success, `${label} deveria aceitar freeAreaUntil null`).toBe(true);
    }
  });

  // FR-004
  it("rejeita freeAreaUntil com data inexistente ou fora de YYYY-MM-DD (400 no contrato)", () => {
    for (const [label, schema, base] of contracts) {
      for (const invalid of ["2027-02-30", "2027-13-01", "31/12/2027", "amanha"]) {
        const parsed = schema.safeParse({ ...base, isFreeArea: true, freeAreaUntil: invalid });
        expect(parsed.success, `${label} deveria rejeitar freeAreaUntil=${invalid}`).toBe(false);
      }
    }
  });

  // FR-004
  it("aceita freeAreaUntil vazio (input date sem valor) como sem prazo", () => {
    for (const [label, schema, base] of contracts) {
      const parsed = schema.safeParse({ ...base, isFreeArea: true, freeAreaUntil: "" });
      expect(parsed.success, `${label} deveria aceitar freeAreaUntil=""`).toBe(true);
    }
  });
});
