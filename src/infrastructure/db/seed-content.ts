import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { EditorialBlock } from "@/domain/content/types";
import { closeDb, getDb } from "@/infrastructure/db/client";
import { seedInitialAiTutorKnowledge } from "@/infrastructure/db/seed-ai-tutor";
import { seedInitialBookingSchedule } from "@/infrastructure/db/seed-booking";
import { seedInitialCatalog } from "@/infrastructure/db/seed-catalog";
import { seedInitialLms } from "@/infrastructure/db/seed-lms";
import {
  blogPosts,
  blogPostTranslations,
  freeResources,
  freeResourceTranslations,
  siteSettings,
} from "@/infrastructure/db/schema";

if (typeof process.loadEnvFile === "function") {
  for (const filename of [".env.local", ".env"]) {
    const filePath = resolve(process.cwd(), filename);
    if (existsSync(filePath)) {
      process.loadEnvFile(filePath);
    }
  }
}

const POST_CONGIUNTIVO_ID = "01950100-0000-7000-8000-000000000001";
const POST_FALSOS_COGNATOS_ID = "01950100-0000-7000-8000-000000000002";
const POST_CRONICA_PT_ONLY_ID = "01950100-0000-7000-8000-000000000003";

const RES_VIDEO_PRONUNCIA_ID = "01950200-0000-7000-8000-000000000001";
const RES_PDF_PREPOSICOES_ID = "01950200-0000-7000-8000-000000000002";
const RES_SHEET_CONGIUNTIVO_ID = "01950200-0000-7000-8000-000000000003";

const congiuntivoBlocksPt: readonly EditorialBlock[] = [
  {
    type: "paragraph",
    text: "Para falantes de português, o congiuntivo italiano costuma soar familiar à primeira vista — afinal, compartilhamos o modo subjuntivo herdado do latim. Na conversa real em Florença ou Milão, porém, o italiano emprega o congiuntivo em contextos onde o português brasileiro já prefere o indicativo.",
    marginalNote: {
      label: "Nota gramatical",
      text: "Em italiano, verbos de opinião como pensare, credere e ritenere quase sempre pedem congiuntivo: «Penso che tu abbia ragione».",
    },
  },
  {
    type: "heading",
    level: 2,
    text: "Três situações em que o ouvido brasileiro hesita",
  },
  {
    type: "paragraph",
    text: "Quando expressamos opinião pessoal no Brasil, dizemos naturalmente «Acho que ele vem amanhã». Em italiano culto e cotidiano, a escolha elegante e precisa é «Penso che lui venga domani». Esse pequeno deslocamento muda completamente a percepção de fluência.",
  },
  {
    type: "comparisonTable",
    caption: "Comparação direta entre Português e Italiano",
    leftHeader: "Português (uso cotidiano)",
    rightHeader: "Italiano (registro natural)",
    rows: [
      {
        left: "Acho que ela mora em Roma.",
        right: "Penso che lei abiti a Roma.",
        note: "Verbo de opinião → congiuntivo presente",
      },
      {
        left: "Acredito que eles já chegaram.",
        right: "Credo che siano già arrivati.",
        note: "Passado → congiuntivo passato",
      },
      {
        left: "Embora esteja chovendo, vamos caminhar.",
        right: "Benché piova, andiamo a fare una passeggiata.",
        note: "Conjunção concessiva",
      },
    ],
  },
  {
    type: "callout",
    tone: "culture",
    title: "Na literatura italiana",
    text: "Ler contos breves de Natalia Ginzburg ou Italo Calvino em voz alta é uma das formas mais eficazes de internalizar o ritmo do congiuntivo sem decorar tabelas isoladas.",
  },
  {
    type: "quote",
    text: "La lingua non è soltanto un elenco di regole: è la musica con cui ordiniamo il pensiero.",
    attribution: "Caderno de aulas — Circolo Italiano San Paolo",
  },
];

const congiuntivoBlocksIt: readonly EditorialBlock[] = [
  {
    type: "paragraph",
    text: "Per chi parla portoghese, il congiuntivo italiano sembra familiare a prima vista, grazie alla comune radice latina. Eppure, nella conversazione reale a Firenze o Milano, l'italiano usa il congiuntivo in contesti nei quali il portoghese brasiliano preferisce spesso l'indicativo.",
    marginalNote: {
      label: "Nota grammaticale",
      text: "In italiano i verbi di opinione (pensare, credere, ritenere) reggono regolarmente il congiuntivo: «Penso che tu abbia ragione».",
    },
  },
  {
    type: "heading",
    level: 2,
    text: "Tre contesti in cui l'orecchio esita",
  },
  {
    type: "paragraph",
    text: "In portoghese si dice naturalmente «Acho que ele vem amanhã», all'indicativo. In italiano curato e spontaneo la forma naturale è «Penso che lui venga domani»: un dettaglio che trasforma subito la precisione espressiva.",
  },
  {
    type: "comparisonTable",
    caption: "Confronto diretto tra Portoghese e Italiano",
    leftHeader: "Portoghese",
    rightHeader: "Italiano",
    rows: [
      {
        left: "Acho que ela mora em Roma.",
        right: "Penso che lei abiti a Roma.",
        note: "Verbo di opinione → congiuntivo presente",
      },
      {
        left: "Acredito que eles já chegaram.",
        right: "Credo che siano già arrivati.",
        note: "Azione anteriore → congiuntivo passato",
      },
      {
        left: "Embora esteja chovendo, vamos caminhar.",
        right: "Benché piova, andiamo a fare una passeggiata.",
        note: "Congiunzione concessiva",
      },
    ],
  },
  {
    type: "quote",
    text: "La lingua non è soltanto un elenco di regole: è la musica con cui ordiniamo il pensiero.",
    attribution: "Appunti di lezione — Circolo Italiano San Paolo",
  },
];

const falsosCognatosPt: readonly EditorialBlock[] = [
  {
    type: "paragraph",
    text: "A proximidade lexical entre português e italiano acelera a leitura desde a primeira semana, mas guarda armadilhas deliciosas — os chamados falsi amici. Conhecê-los evita situações constrangedoras em cafés, reuniões de trabalho e viagens.",
    marginalNote: {
      label: "Vocabulário vivo",
      text: "Em italiano, «salire» significa subir, nunca sair! Para sair, use «uscire».",
    },
  },
  {
    type: "comparisonTable",
    caption: "Falsos cognatos essenciais PT / IT",
    leftHeader: "Em Italiano",
    rightHeader: "Significado em Português",
    rows: [
      { left: "Burro", right: "Manteiga (não o animal)" },
      { left: "Salire", right: "Subir (sair = uscire)" },
      { left: "Imbarazzata", right: "Constrangida (grávida = incinta)" },
      { left: "Officina", right: "Oficina mecânica (escritório = ufficio)" },
    ],
  },
  {
    type: "callout",
    tone: "grammar",
    title: "Dica de estudo ativo",
    text: "Crie pequenas frases com situações pessoais usando cada falso amigo: a memória emocional fixa o sentido real muito mais rápido do que listas soltas.",
  },
];

const falsosCognatosIt: readonly EditorialBlock[] = [
  {
    type: "paragraph",
    text: "La vicinanza tra italiano e portoghese aiuta a leggere fin dalla prima settimana, ma nasconde piccoli tranelli: i falsi amici. Riconoscerli rende più sicura ogni conversazione tra San Paolo e l'Italia.",
    marginalNote: {
      label: "Lessico vivo",
      text: "In portoghese «exquisito» (esquisito) significa strano, non squisito!",
    },
  },
  {
    type: "comparisonTable",
    caption: "Falsi amici essenziali IT / PT",
    leftHeader: "In Portoghese",
    rightHeader: "Significato in Italiano",
    rows: [
      { left: "Esquisito", right: "Strano (squisito = delicioso)" },
      { left: "Borracha", right: "Gomma per cancellare" },
      { left: "Acordar", right: "Svegliarsi (ricordare = lembrar)" },
      { left: "Oficina", right: "Officina / laboratorio (ufficio = escritório)" },
    ],
  },
];

const cronicaPtOnly: readonly EditorialBlock[] = [
  {
    type: "paragraph",
    text: "Estudar um idioma estrangeiro na vida adulta exige abandonar a pressa das fórmulas milagrosas e cultivar o hábito diário da escuta atenta, da leitura anotada e da conversa sem medo do erro.",
    marginalNote: {
      label: "Método USP",
      text: "Sessões curtas e constantes (25 a 40 minutos por dia) superam maratonas esporádicas de fim de semana.",
    },
  },
  {
    type: "paragraph",
    text: "Ao longo dos meus anos de formação em Letras na USP e de prática docente no Circolo Italiano San Paolo, observei que os alunos que mais avançam são justamente aqueles que combinam gramática clara com repertório cultural real: crônicas, cinema, canções e diálogos comentados.",
  },
];

/**
 * Popula conteúdo editorial inicial de forma 100% idempotente (pode ser rodado várias vezes).
 */
export async function seedInitialContent(databaseUrl: string): Promise<void> {
  const { db } = getDb(databaseUrl);
  const now = new Date("2026-12-20T12:00:00.000Z");

  await db
    .insert(blogPosts)
    .values([
      {
        id: POST_CONGIUNTIVO_ID,
        discipline: "ITALIAN",
        status: "PUBLISHED",
        coverImagePath: "/images/editorial/florence-blog.jpg",
        readingMinutes: 6,
        publishedAt: new Date("2026-12-18T12:00:00.000Z"),
      },
      {
        id: POST_FALSOS_COGNATOS_ID,
        discipline: "PORTUGUESE",
        status: "PUBLISHED",
        coverImagePath: "/images/editorial/study-corner.jpg",
        readingMinutes: 4,
        publishedAt: new Date("2026-12-12T12:00:00.000Z"),
      },
      {
        id: POST_CRONICA_PT_ONLY_ID,
        discipline: "CULTURE",
        status: "PUBLISHED",
        coverImagePath: "/images/editorial/florence-blog.jpg",
        readingMinutes: 5,
        publishedAt: new Date("2026-12-05T12:00:00.000Z"),
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(blogPostTranslations)
    .values([
      {
        id: "01950110-0000-7000-8000-000000000001",
        postId: POST_CONGIUNTIVO_ID,
        locale: "pt",
        slug: "como-dominar-o-congiuntivo-na-conversa",
        title: "Como dominar o congiuntivo na conversa sem travar",
        excerpt:
          "Entenda por que o italiano usa o subjuntivo onde o português prefere o indicativo — com exemplos lado a lado e notas de leitura.",
        contentJson: congiuntivoBlocksPt as unknown as readonly Record<string, unknown>[],
        seoTitle: "Congiuntivo italiano na prática — Júlia Pontes",
        seoDescription:
          "Guia editorial com comparações entre português e italiano para usar o congiuntivo com naturalidade.",
      },
      {
        id: "01950110-0000-7000-8000-000000000002",
        postId: POST_CONGIUNTIVO_ID,
        locale: "it",
        slug: "come-usare-il-congiuntivo-nella-conversazione",
        title: "Come usare il congiuntivo nella conversazione con naturalezza",
        excerpt:
          "Un confronto chiaro tra italiano e portoghese per padroneggiare il congiuntivo nella lingua parlata e scritta.",
        contentJson: congiuntivoBlocksIt as unknown as readonly Record<string, unknown>[],
        seoTitle: "Congiuntivo italiano e portoghese — Júlia Pontes",
        seoDescription:
          "Guida bilingue con esempi comparati per usare il congiuntivo in modo naturale.",
      },
      {
        id: "01950110-0000-7000-8000-000000000003",
        postId: POST_FALSOS_COGNATOS_ID,
        locale: "pt",
        slug: "falsos-cognatos-entre-italiano-e-portugues",
        title: "Falsos cognatos entre italiano e português que todo estudante encontra",
        excerpt:
          "De «burro» a «salire»: um mapa direto para evitar mal-entendidos e ganhar segurança desde as primeiras conversas.",
        contentJson: falsosCognatosPt as unknown as readonly Record<string, unknown>[],
        seoTitle: "Falsos cognatos italiano e português — Júlia Pontes",
        seoDescription:
          "Lista comentada dos principais falsos amigos entre italiano e português.",
      },
      {
        id: "01950110-0000-7000-8000-000000000004",
        postId: POST_FALSOS_COGNATOS_ID,
        locale: "it",
        slug: "falsi-amici-tra-italiano-e-portoghese",
        title: "Falsi amici tra italiano e portoghese: guida essenziale",
        excerpt:
          "Da «esquisito» ad «acordar»: le parole simili che cambiano significato tra Italia e Brasile.",
        contentJson: falsosCognatosIt as unknown as readonly Record<string, unknown>[],
        seoTitle: "Falsi amici tra italiano e portoghese — Júlia Pontes",
        seoDescription:
          "Guida chiara ai falsi amici più frequenti tra italiano e portoghese.",
      },
      {
        id: "01950110-0000-7000-8000-000000000005",
        postId: POST_CRONICA_PT_ONLY_ID,
        locale: "pt",
        slug: "o-ritmo-da-leitura-no-aprendizado-de-linguas",
        title: "O ritmo da leitura calma no aprendizado de línguas",
        excerpt:
          "Por que estudar com crônicas, caderno anotado e escuta frequente constrói fluência mais sólida do que aplicativos apressados.",
        contentJson: cronicaPtOnly as unknown as readonly Record<string, unknown>[],
        seoTitle: "Leitura calma no aprendizado de línguas — Júlia Pontes",
        seoDescription:
          "Reflexões pedagógicas sobre leitura, literatura e constância no estudo de italiano e português.",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(freeResources)
    .values([
      {
        id: RES_VIDEO_PRONUNCIA_ID,
        discipline: "ITALIAN",
        levelLabel: "A1–A2",
        resourceType: "VIDEO_LESSON",
        accessGate: "PUBLIC",
        status: "PUBLISHED",
        coverImagePath: "/images/editorial/study-corner.jpg",
        videoProvider: "YOUTUBE",
        videoExternalId: "M7lc1UVf-VE",
        durationLabel: "14 min",
        r2ObjectKey: null,
        downloadFileName: null,
        publishedAt: now,
      },
      {
        id: RES_PDF_PREPOSICOES_ID,
        discipline: "ITALIAN",
        levelLabel: "A1–B1",
        resourceType: "PDF_GUIDE",
        accessGate: "PUBLIC",
        status: "PUBLISHED",
        coverImagePath: "/images/editorial/florence-blog.jpg",
        videoProvider: null,
        videoExternalId: null,
        durationLabel: "12 páginas",
        r2ObjectKey: "free/guia-preposicoes-articuladas.pdf",
        downloadFileName: "guia-preposicoes-articuladas-juliapontes.pdf",
        publishedAt: now,
      },
      {
        id: RES_SHEET_CONGIUNTIVO_ID,
        discipline: "ITALIAN",
        levelLabel: "B1–B2",
        resourceType: "EXERCISE_SHEET",
        accessGate: "FREE_ACCOUNT",
        status: "PUBLISHED",
        coverImagePath: "/images/editorial/study-corner.jpg",
        videoProvider: null,
        videoExternalId: null,
        durationLabel: "18 exercícios + gabarito",
        r2ObjectKey: "free/caderno-pratico-congiuntivo.pdf",
        downloadFileName: "caderno-pratico-congiuntivo-juliapontes.pdf",
        publishedAt: now,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(freeResourceTranslations)
    .values([
      {
        id: "01950210-0000-7000-8000-000000000001",
        resourceId: RES_VIDEO_PRONUNCIA_ID,
        locale: "pt",
        slug: "aula-aberta-pronuncia-e-consoantes-duplas",
        title: "Aula aberta: pronúncia das consoantes duplas e ritmo da frase",
        summary:
          "Aprenda a distinguir pares como casa/cassa e pala/palla ouvindo o tempo silábico natural do italiano.",
      },
      {
        id: "01950210-0000-7000-8000-000000000002",
        resourceId: RES_VIDEO_PRONUNCIA_ID,
        locale: "it",
        slug: "lezione-aperta-pronuncia-e-doppie-consonanti",
        title: "Lezione aperta: pronuncia delle doppie consonanti e ritmo della frase",
        summary:
          "Distingui coppie minime come casa/cassa e pala/palla allenando il ritmo naturale dell'italiano.",
      },
      {
        id: "01950210-0000-7000-8000-000000000003",
        resourceId: RES_PDF_PREPOSICOES_ID,
        locale: "pt",
        slug: "guia-pdf-preposicoes-articuladas",
        title: "Guia ilustrado das preposições articuladas (del, al, nel, sul)",
        summary:
          "Tabela de consulta rápida com frases comentadas para imprimir ou consultar no tablet durante as aulas.",
      },
      {
        id: "01950210-0000-7000-8000-000000000004",
        resourceId: RES_PDF_PREPOSICOES_ID,
        locale: "it",
        slug: "guida-pdf-preposizioni-articolate",
        title: "Guida pratica alle preposizioni articolate (del, al, nel, sul)",
        summary:
          "Schema di consultazione rapida con frasi commentate da stampare o leggere sul tablet.",
      },
      {
        id: "01950210-0000-7000-8000-000000000005",
        resourceId: RES_SHEET_CONGIUNTIVO_ID,
        locale: "pt",
        slug: "caderno-exercicios-congiuntivo",
        title: "Caderno de exercícios comentados: Congiuntivo presente e passato",
        summary:
          "18 exercícios progressivos com gabarito explicado pela professora Júlia (disponível mediante conta gratuita).",
      },
      {
        id: "01950210-0000-7000-8000-000000000006",
        resourceId: RES_SHEET_CONGIUNTIVO_ID,
        locale: "it",
        slug: "quaderno-esercizi-congiuntivo",
        title: "Quaderno di esercizi commentati: Congiuntivo presente e passato",
        summary:
          "18 esercizi progressivi con soluzioni spiegate dalla professoressa Júlia (disponibile con account gratuito).",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(siteSettings)
    .values([
      { key: "whatsapp_enabled", valueJson: true },
      { key: "whatsapp_number", valueJson: "5511999990000" },
      {
        key: "whatsapp_message_pt",
        valueJson:
          "Olá, professora Júlia! Gostaria de saber mais sobre as aulas de Italiano e Português.",
      },
      {
        key: "whatsapp_message_it",
        valueJson:
          "Ciao professoressa Júlia! Vorrei informazioni sui corsi di Italiano e Portoghese.",
      },
      { key: "contact_email", valueJson: "contato@juliapontes.com.br" },
    ])
    .onConflictDoNothing();
}

const isDirectExecution =
  typeof process.argv[1] === "string" && process.argv[1].endsWith("seed-content.ts");

if (isDirectExecution) {
  const databaseUrl =
    process.env.DATABASE_URL ??
    "postgresql://juliapontes:juliapontes_dev_only@127.0.0.1:5432/juliapontes";
  seedInitialContent(databaseUrl)
    .then(() => seedInitialCatalog(databaseUrl))
    .then(() => seedInitialLms(databaseUrl))
    .then(() => seedInitialAiTutorKnowledge(databaseUrl))
    .then(() => seedInitialBookingSchedule(databaseUrl))
    .then(async () => {
      console.info(
        "[seed] Conteúdo editorial, catálogo, cursos EAD, base do Tutor e agenda 1-a-1 aplicados com sucesso.",
      );
      await closeDb();
    })
    .catch(async (error: unknown) => {
      console.error("[seed] Falha ao aplicar seed:", error);
      await closeDb();
      process.exitCode = 1;
    });
}
