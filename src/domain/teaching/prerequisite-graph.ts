/**
 * Grafo de pré-requisitos do Ensino (Estúdio IA v2 — M2, `juliapontes#115`).
 *
 * Uma aresta `entity → prerequisite` significa "para acessar `entity`, o aluno precisa
 * concluir `prerequisite`". O grafo é dirigido e não pode conter ciclos (incluindo
 * auto-laço `entity = prerequisite`): um ciclo tornaria o conteúdo inacessível para sempre.
 */

/** Aresta de pré-requisito entre duas entidades de Ensino. */
export interface PrerequisiteEdge {
  /** Tipo da entidade que exige o pré-requisito (enum `teaching_entity_type`). */
  readonly entityType: string;
  /** Id da entidade que exige o pré-requisito. */
  readonly entityId: string;
  /** Tipo da entidade pré-requisito. */
  readonly prerequisiteType: string;
  /** Id da entidade pré-requisito. */
  readonly prerequisiteId: string;
}

/** Chave única de nó no grafo: o mesmo id em tipos diferentes são nós distintos. */
function nodeKey(type: string, id: string): string {
  return `${type}:${id}`;
}

/**
 * Detecta se um grafo dirigido de pré-requisitos contém ciclo (auto-laço incluso).
 *
 * Algoritmo de Kahn (ordenação topológica em O(V + E)): nós que nunca chegam a grau de
 * entrada zero pertencem a um ciclo — inclui auto-laço, ciclos de 2+ nós e componentes
 * desconexos. Iterativo (sem recursão), seguro para grafos grandes.
 *
 * @param edges Arestas do grafo (a direção é `entity → prerequisite`).
 * @returns `true` quando existe pelo menos um ciclo; `false` para um DAG válido.
 * @throws Nunca lança.
 * @example
 * hasPrerequisiteCycle([{ entityType: "LESSON", entityId: "a", prerequisiteType: "LESSON", prerequisiteId: "b" }]); // false
 * hasPrerequisiteCycle([{ entityType: "LESSON", entityId: "a", prerequisiteType: "LESSON", prerequisiteId: "a" }]); // true
 */
export function hasPrerequisiteCycle(edges: readonly PrerequisiteEdge[]): boolean {
  const adjacency = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  const ensureNode = (key: string): void => {
    if (!adjacency.has(key)) adjacency.set(key, []);
    if (!inDegree.has(key)) inDegree.set(key, 0);
  };

  for (const edge of edges) {
    const from = nodeKey(edge.entityType, edge.entityId);
    const to = nodeKey(edge.prerequisiteType, edge.prerequisiteId);
    ensureNode(from);
    ensureNode(to);
    adjacency.get(from)?.push(to);
    inDegree.set(to, (inDegree.get(to) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const [key, degree] of inDegree) {
    if (degree === 0) queue.push(key);
  }

  let visited = 0;
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) break;
    visited += 1;
    for (const next of adjacency.get(current) ?? []) {
      const remaining = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, remaining);
      if (remaining === 0) queue.push(next);
    }
  }

  return visited < inDegree.size;
}

/**
 * Verifica se adicionar uma nova aresta criaria ciclo no grafo existente.
 *
 * @param existingEdges Arestas já persistidas (direção `entity → prerequisite`).
 * @param candidate Nova aresta a ser validada antes da gravação.
 * @returns `true` se `[...existingEdges, candidate]` contiver ciclo.
 * @throws Nunca lança.
 * @example
 * wouldCreatePrerequisiteCycle(existing, { entityType: "LESSON", entityId: "c", prerequisiteType: "LESSON", prerequisiteId: "a" });
 */
export function wouldCreatePrerequisiteCycle(
  existingEdges: readonly PrerequisiteEdge[],
  candidate: PrerequisiteEdge,
): boolean {
  return hasPrerequisiteCycle([...existingEdges, candidate]);
}
