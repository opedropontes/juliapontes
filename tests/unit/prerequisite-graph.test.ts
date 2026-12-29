import { describe, expect, it } from "vitest";
import {
  hasPrerequisiteCycle,
  wouldCreatePrerequisiteCycle,
  type PrerequisiteEdge,
} from "@/domain/teaching/prerequisite-graph";

const edge = (
  entityType: PrerequisiteEdge["entityType"],
  entityId: string,
  prerequisiteType: PrerequisiteEdge["prerequisiteType"],
  prerequisiteId: string,
): PrerequisiteEdge => ({ entityType, entityId, prerequisiteType, prerequisiteId });

describe("Grafo de pré-requisitos do Ensino — hasPrerequisiteCycle (Estúdio IA v2, M2 — #115)", () => {
  it("grafo vazio ou DAG válido (A→B, B→C, A→C) não tem ciclo", () => {
    expect(hasPrerequisiteCycle([])).toBe(false);
    expect(
      hasPrerequisiteCycle([
        edge("LESSON", "A", "LESSON", "B"),
        edge("LESSON", "B", "LESSON", "C"),
        edge("LESSON", "A", "LESSON", "C"),
      ]),
    ).toBe(false);
  });

  it("auto-laço (A exige A) é ciclo", () => {
    expect(hasPrerequisiteCycle([edge("LESSON", "A", "LESSON", "A")])).toBe(true);
    expect(
      hasPrerequisiteCycle([
        edge("LESSON", "A", "LESSON", "B"),
        edge("COURSE", "C", "COURSE", "C"),
      ]),
    ).toBe(true);
  });

  it("ciclo de 2 nós (A→B→A) é detectado", () => {
    expect(
      hasPrerequisiteCycle([
        edge("LESSON", "A", "LESSON", "B"),
        edge("LESSON", "B", "LESSON", "A"),
      ]),
    ).toBe(true);
  });

  it("ciclo de 3 nós com tipos mistos (LESSON→ASSESSMENT→MODULE→LESSON) é detectado", () => {
    expect(
      hasPrerequisiteCycle([
        edge("LESSON", "L1", "ASSESSMENT", "A1"),
        edge("ASSESSMENT", "A1", "MODULE", "M1"),
        edge("MODULE", "M1", "LESSON", "L1"),
      ]),
    ).toBe(true);
  });

  it("ciclo isolado em um componente desconexo também é detectado", () => {
    expect(
      hasPrerequisiteCycle([
        edge("LESSON", "A", "LESSON", "B"),
        edge("LESSON", "X", "LESSON", "Y"),
        edge("LESSON", "Y", "LESSON", "Z"),
        edge("LESSON", "Z", "LESSON", "X"),
      ]),
    ).toBe(true);
  });

  it("mesmo id em tipos diferentes são nós distintos (sem falso positivo)", () => {
    expect(
      hasPrerequisiteCycle([
        edge("LESSON", "same-id", "COURSE", "same-id"),
        edge("COURSE", "same-id", "MODULE", "same-id"),
      ]),
    ).toBe(false);
  });

  it("wouldCreatePrerequisiteCycle: aresta que fecha ciclo é rejeitada; aresta que não fecha é aceita", () => {
    const existing = [edge("LESSON", "A", "LESSON", "B"), edge("LESSON", "B", "LESSON", "C")];
    // C→A fecharia o ciclo A→B→C→A.
    expect(wouldCreatePrerequisiteCycle(existing, edge("LESSON", "C", "LESSON", "A"))).toBe(true);
    // A→C já é transitivo e não cria ciclo (DAG).
    expect(wouldCreatePrerequisiteCycle(existing, edge("LESSON", "A", "LESSON", "C"))).toBe(false);
    // Auto-laço na entidade candidata é ciclo.
    expect(wouldCreatePrerequisiteCycle(existing, edge("LESSON", "D", "LESSON", "D"))).toBe(true);
  });
});
