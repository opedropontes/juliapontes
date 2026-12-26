/**
 * Dimensão fixa adotada no `pgvector` (`vector(768)` — ADR-0004 & ADR-0009).
 * Suportada nativamente por `gemini-embedding-001` (MRL), OpenAI `text-embedding-3-small`
 * (`dimensions: 768`) e OpenRouter `/api/v1/embeddings` (`dimensions: 768`).
 */
export const EMBEDDING_DIMENSIONS = 768;

/**
 * Normalização L2 obrigatória para vetores truncados por MRL (`gemini-embedding-001` 768d)
 * garantindo precisão na métrica `vector_cosine_ops` (`<=>`).
 */
export function normalizeL2(values: readonly number[]): readonly number[] {
  if (values.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(`Esperado vetor de ${EMBEDDING_DIMENSIONS} dimensões, recebido ${values.length}`);
  }

  let sumSq = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i] ?? 0;
    if (!Number.isFinite(v)) {
      throw new Error("Vetor de embedding contém valor não finito");
    }
    sumSq += v * v;
  }

  const norm = Math.sqrt(sumSq);
  if (norm === 0) {
    return Object.freeze(new Array<number>(EMBEDDING_DIMENSIONS).fill(0));
  }

  const normalized = new Array<number>(EMBEDDING_DIMENSIONS);
  for (let i = 0; i < values.length; i++) {
    normalized[i] = (values[i] ?? 0) / norm;
  }
  return Object.freeze(normalized);
}

/**
 * Similaridade de cosseno pura (entre -1 e 1) para testes unitários e ranking determinístico.
 */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function fnv1a32(input: string, seed = 0x811c9dc5): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

const STOPWORDS = new Set([
  "a", "o", "as", "os", "de", "do", "da", "dos", "das", "em", "no", "na", "nos", "nas",
  "um", "uma", "uns", "umas", "e", "ou", "que", "se", "por", "para", "com", "sem", "ao",
  "il", "lo", "la", "i", "gli", "le", "di", "del", "della", "dello", "dei", "degli", "delle",
  "in", "nel", "nella", "nello", "nei", "negli", "nelle", "al", "allo", "alla", "ai", "agli",
  "alle", "dal", "dallo", "dalla", "dai", "dagli", "dalle", "un", "una", "che", "per", "con",
  "su", "sul", "sullo", "sulla", "sui", "sugli", "sulle", "non", "piu", "come",
  "qual", "quais", "quando", "onde", "como", "sobre", "meu", "minha", "seu", "sua",
  "significa", "significano", "funcionam", "funciona", "explica", "explique", "diferenca",
  "entre", "usar", "devo", "curso", "aula", "material", "italiano", "portugues", "italiana",
]);

function normalizeTextForLocalVector(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

/**
 * Calcula a proporção de termos de conteúdo da pergunta (`>= 4` caracteres fora de stopwords)
 * efetivamente presentes no trecho candidato. Evita falsos positivos por palavras funcionais
 * curtas (ex.: "al" em "in bocca al lupo" casando com preposições articuladas) no modo local.
 */
export function computeLexicalOverlapRatio(question: string, candidateText: string): number {
  const qTokens = [
    ...new Set(
      normalizeTextForLocalVector(question)
        .split(" ")
        .filter((token) => token.length >= 4 && !STOPWORDS.has(token)),
    ),
  ];
  if (qTokens.length === 0) return 0;

  const candidateNormalized = normalizeTextForLocalVector(candidateText);
  const candidateTokenSet = new Set(candidateNormalized.split(" "));

  let matched = 0;
  for (const token of qTokens) {
    const stem = token.length >= 5 ? token.slice(0, 5) : token;
    if (
      candidateTokenSet.has(token) ||
      candidateNormalized.includes(token) ||
      (stem.length >= 5 && candidateNormalized.includes(stem))
    ) {
      matched += 1;
    }
  }

  return matched / qTokens.length;
}

/**
 * Gera vetor 768d determinístico normalizado por L2 para desenvolvimento local e testes
 * automatizados (sem custo de API externa). Combina termos, raízes (prefixos) e bigramas
 * em português e italiano para recuperação fiel nos testes com `pgvector` HNSW.
 */
export function computeDeterministicLocalEmbedding(text: string): readonly number[] {
  const vec = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const clean = normalizeTextForLocalVector(text);
  if (!clean) {
    vec[0] = 1;
    return Object.freeze(vec);
  }

  const tokens = clean.split(" ").filter((token) => token.length >= 2);
  const addFeature = (feature: string, weight: number): void => {
    const h1 = fnv1a32(feature, 0x811c9dc5);
    const h2 = fnv1a32(feature, 0x9e3779b1);
    const idx = h1 % EMBEDDING_DIMENSIONS;
    const sign = (h2 & 1) === 0 ? 1 : -1;
    vec[idx] = (vec[idx] ?? 0) + sign * weight;
  };

  const meaningful: string[] = [];
  for (const token of tokens) {
    if (STOPWORDS.has(token)) continue;
    meaningful.push(token);
    addFeature(`w:${token}`, 3.0);
    if (token.length >= 5) {
      addFeature(`p:${token.slice(0, 5)}`, 1.5);
    }
    if (token.length >= 4) {
      for (let i = 0; i <= token.length - 3; i++) {
        addFeature(`c:${token.slice(i, i + 3)}`, 0.35);
      }
    }
  }

  for (let i = 0; i < meaningful.length - 1; i++) {
    addFeature(`b:${meaningful[i]}_${meaningful[i + 1]}`, 2.0);
  }

  // Caso todos os tokens fossem stopwords, usa tokens brutos para evitar vetor nulo
  if (meaningful.length === 0) {
    for (const token of tokens) {
      addFeature(`w:${token}`, 1.0);
    }
  }

  return normalizeL2(vec);
}

/**
 * Serializa vetor 768d para o formato literal aceito pelo operador `::vector` do `pgvector`.
 */
export function formatPgVectorLiteral(embedding: readonly number[]): string {
  const normalized = normalizeL2(embedding);
  return `[${normalized.map((v) => v.toFixed(6)).join(",")}]`;
}
