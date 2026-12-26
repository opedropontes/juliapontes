import { computeDocumentContentHash } from "@/domain/ai-tutor/chunking";
import { LOCAL_DEV_EMBEDDING_SIGNATURE } from "@/domain/ai-tutor/types";
import { getDb } from "@/infrastructure/db/client";
import { ragDocuments } from "@/infrastructure/db/schema";
import { SEED_PRODUCT_IDS } from "@/infrastructure/db/seed-catalog";

export const SEED_AI_TUTOR_DOC_IDS = {
  GLOBAL_ITALIAN_METHOD: "01950500-0000-7000-8000-000000000001",
  COURSE_ITALIAN_A1_PREPOSITIONS: "01950500-0000-7000-8000-000000000002",
  COURSE_PORTUGUESE_COMMA_COHESION: "01950500-0000-7000-8000-000000000003",
  COHORT_ITALIAN_B1_IDIOMS: "01950500-0000-7000-8000-000000000004",
} as const;

const DOC_GLOBAL_ITALIAN = `## Consoantes duplas (doppie consonanti) e ritmo
No italiano falado, a duração das consoantes duplas altera o significado das palavras. Pares clássicos trabalhados pela professora Júlia: casa (moradia) vs cassa (caixa), pala (pá) vs palla (bola), note (notas) vs notte (noite), nono (nono lugar) vs nonno (avô). Ao ler em voz alta, segure o som da consoante dupla por uma fração de segundo antes de soltar a vogal seguinte.

## Tratamento formal com Lei e cumprimentos
Para dirigir-se formalmente a uma pessoa na Itália (seja homem ou mulher), usa-se o pronome Lei conjugado na terceira pessoa do singular: «Come sta, signor Rossi?», «Di dov'è Lei?», «Arrivederci, signora!». O pronome tu é reservado a amigos, familiares e colegas próximos.

## Introdução ao congiuntivo em verbos de opinião
Diferentemente do português cotidiano, o italiano culto e natural emprega o congiuntivo após verbos de opinião como pensare, credere e ritenere: «Penso che lei abiti a Roma», «Credo che tu abbia ragione».`;

const DOC_ITALIAN_A1 = `## Verbos essenciais: essere e avere no cotidiano
No curso Italiano Essencial (A1–A2), usamos essere para identidade, origem, profissão e estados («Io sono brasiliano», «Noi siamo a San Paolo») e avere para posse, idade e expressões físicas como fome, sede e pressa («Ho trent'anni», «Ho fame», «Abbiamo fretta»).

## Preposições articuladas (del, al, nel, sul)
As preposições simples di, a, da, in e su fundem-se obrigatoriamente ao artigo definido seguinte: di + il = del, a + la = alla, in + il = nel, su + il = sul, da + lo = dallo. Exemplo prático da apostila A1–A2: «Il libro è sul tavolo della cucina» e «Vado al mercato ogni sabato».`;

const DOC_PORTUGUESE = `## Lógica sintática da vírgula sem decoreba
No curso Português: Gramática, Leitura e Escrita Clara, a regra de ouro é jamais separar sujeito e verbo nem verbo e complemento direto por uma única vírgula. Usa-se vírgula para marcar termos deslocados (como adjuntos adverbiais longos no início da frase), apostos explicativos e enumerações.

## Coesão referencial e conectivos concessivos
Para construir parágrafos argumentativos fluidos em português, substitua repetições excessivas por retomadas pronominais ou hiperônimos. Conectivos concessivos como «embora», «ainda que» e «conquanto» introduzem uma ressalva que não anula a tese principal e pedem verbo no modo subjuntivo: «Embora o texto seja breve, apresenta argumentação sólida».`;

const DOC_COHORT_B1 = `## Roteiro exclusivo da Turma B1 — Expressões idiomáticas italianas
Material reservado exclusivamente à Turma ao Vivo de Conversação Italiana (B1). Expressões de fluência trabalhadas nos encontros: «in bocca al lupo» (boa sorte; responde-se «crepi il lupo» ou «viva il lupo»), «acqua in bocca» (segredo absoluto), «costare un occhio della testa» (custar muito caro) e «prendere due piccioni con una fava» (resolver duas coisas de uma só vez).

## Conectivos de opinião e debate (nível B1)
Para estruturar argumentos em conversação intermediária: «a mio avviso» (a meu ver), «tuttavia» (contudo), «nonostante ciò» (apesar disso) e «per quanto riguarda» (no que diz respeito a).`;

/**
 * Popula os documentos didáticos iniciais curados pela Júlia (separando Italiano e Português
 * e isolando materiais exclusivos por produto) de forma 100% idempotente.
 */
export async function seedInitialAiTutorKnowledge(databaseUrl: string): Promise<void> {
  const { db } = getDb(databaseUrl);

  const items = [
    {
      id: SEED_AI_TUTOR_DOC_IDS.GLOBAL_ITALIAN_METHOD,
      title: "Guia Geral de Fonética, Cortesia e Congiuntivo — Método Júlia Pontes",
      discipline: "ITALIAN" as const,
      locale: "pt" as const,
      scopeType: "GLOBAL_PAID" as const,
      productId: null,
      sourceType: "MANUAL_NOTE" as const,
      rawContent: DOC_GLOBAL_ITALIAN,
    },
    {
      id: SEED_AI_TUTOR_DOC_IDS.COURSE_ITALIAN_A1_PREPOSITIONS,
      title: "Apostila Exclusiva · Italiano Essencial (A1–A2): Essere, Avere e Preposições",
      discipline: "ITALIAN" as const,
      locale: "pt" as const,
      scopeType: "PRODUCT_SPECIFIC" as const,
      productId: SEED_PRODUCT_IDS.RECORDED_COURSE,
      sourceType: "LESSON_CONTENT" as const,
      rawContent: DOC_ITALIAN_A1,
    },
    {
      id: SEED_AI_TUTOR_DOC_IDS.COURSE_PORTUGUESE_COMMA_COHESION,
      title: "Caderno Exclusivo · Português Editorial: Vírgula, Sintaxe e Coesão",
      discipline: "PORTUGUESE" as const,
      locale: "pt" as const,
      scopeType: "PRODUCT_SPECIFIC" as const,
      productId: SEED_PRODUCT_IDS.PORTUGUESE_COURSE,
      sourceType: "LESSON_CONTENT" as const,
      rawContent: DOC_PORTUGUESE,
    },
    {
      id: SEED_AI_TUTOR_DOC_IDS.COHORT_ITALIAN_B1_IDIOMS,
      title: "Roteiro Exclusivo · Turma de Conversação B1: Expressões Idiomáticas",
      discipline: "ITALIAN" as const,
      locale: "pt" as const,
      scopeType: "PRODUCT_SPECIFIC" as const,
      productId: SEED_PRODUCT_IDS.LIVE_COHORT,
      sourceType: "MANUAL_NOTE" as const,
      rawContent: DOC_COHORT_B1,
    },
  ];

  await db
    .insert(ragDocuments)
    .values(
      items.map((item) => ({
        ...item,
        sourceRefId: null,
        r2ObjectKey: null,
        indexStatus: "PENDING" as const,
        embeddingSignature: LOCAL_DEV_EMBEDDING_SIGNATURE,
        contentHash: computeDocumentContentHash(item.rawContent),
        isEnabled: true,
      })),
    )
    .onConflictDoNothing();
}
