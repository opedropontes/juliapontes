import { sql } from "drizzle-orm";
import { getDb } from "@/infrastructure/db/client";
import { cohorts, coupons, products, productTranslations } from "@/infrastructure/db/schema";

export const SEED_PRODUCT_IDS = {
  RECORDED_COURSE: "01950300-0000-7000-8000-000000000001",
  DIGITAL_MATERIAL: "01950300-0000-7000-8000-000000000002",
  LIVE_COHORT: "01950300-0000-7000-8000-000000000003",
  SUBSCRIPTION_PLAN: "01950300-0000-7000-8000-000000000004",
  PRIVATE_LESSON_PACK: "01950300-0000-7000-8000-000000000005",
  PORTUGUESE_COURSE: "01950300-0000-7000-8000-000000000006",
} as const;

export const SEED_COHORT_ID = "01950320-0000-7000-8000-000000000001";
export const SEED_COUPON_ID = "01950330-0000-7000-8000-000000000001";

/**
 * Popula os 5 formatos comerciais do catálogo, turma ao vivo inicial e cupom `ITALIA10`
 * de forma 100% idempotente.
 */
export async function seedInitialCatalog(databaseUrl: string): Promise<void> {
  const { db } = getDb(databaseUrl);

  await db
    .insert(products)
    .values([
      {
        id: SEED_PRODUCT_IDS.RECORDED_COURSE,
        productType: "RECORDED_COURSE",
        discipline: "ITALIAN",
        level: "A1",
        priceCents: 49_700,
        currency: "BRL",
        billingInterval: "ONE_TIME",
        maxInstallments: 6,
        creditsGranted: 0,
        includesAiTutor: true,
        coverImagePath: "/images/editorial/florence-blog.jpg",
        status: "PUBLISHED",
        position: 1,
      },
      {
        id: SEED_PRODUCT_IDS.DIGITAL_MATERIAL,
        productType: "DIGITAL_MATERIAL",
        discipline: "ITALIAN",
        level: "A2",
        priceCents: 7_900,
        currency: "BRL",
        billingInterval: "ONE_TIME",
        maxInstallments: 2,
        creditsGranted: 0,
        includesAiTutor: false,
        coverImagePath: "/images/editorial/study-corner.jpg",
        status: "PUBLISHED",
        position: 2,
      },
      {
        id: SEED_PRODUCT_IDS.LIVE_COHORT,
        productType: "LIVE_COHORT",
        discipline: "ITALIAN",
        level: "B1",
        priceCents: 68_000,
        currency: "BRL",
        billingInterval: "ONE_TIME",
        maxInstallments: 6,
        creditsGranted: 0,
        includesAiTutor: true,
        coverImagePath: "/images/editorial/florence-blog.jpg",
        status: "PUBLISHED",
        position: 3,
      },
      {
        id: SEED_PRODUCT_IDS.SUBSCRIPTION_PLAN,
        productType: "SUBSCRIPTION_PLAN",
        discipline: "ITALIAN",
        level: "ALL",
        priceCents: 8_900,
        currency: "BRL",
        billingInterval: "MONTHLY",
        maxInstallments: 1,
        creditsGranted: 0,
        includesAiTutor: true,
        coverImagePath: "/images/editorial/study-corner.jpg",
        status: "PUBLISHED",
        position: 4,
      },
      {
        id: SEED_PRODUCT_IDS.PRIVATE_LESSON_PACK,
        productType: "PRIVATE_LESSON_PACK",
        discipline: "ITALIAN",
        level: "ALL",
        priceCents: 56_000,
        currency: "BRL",
        billingInterval: "ONE_TIME",
        maxInstallments: 4,
        creditsGranted: 4,
        includesAiTutor: true,
        coverImagePath: "/images/editorial/julia-portrait.jpg",
        status: "PUBLISHED",
        position: 5,
      },
      {
        id: SEED_PRODUCT_IDS.PORTUGUESE_COURSE,
        productType: "RECORDED_COURSE",
        discipline: "PORTUGUESE",
        level: "ALL",
        priceCents: 44_700,
        currency: "BRL",
        billingInterval: "ONE_TIME",
        maxInstallments: 6,
        creditsGranted: 0,
        includesAiTutor: true,
        coverImagePath: "/images/editorial/study-corner.jpg",
        status: "PUBLISHED",
        position: 6,
      },
    ])
    .onConflictDoUpdate({
      target: products.id,
      set: {
        discipline: sql`excluded.discipline`,
      },
    });

  await db
    .insert(productTranslations)
    .values([
      {
        id: "01950310-0000-7000-8000-000000000001",
        productId: SEED_PRODUCT_IDS.RECORDED_COURSE,
        locale: "pt",
        slug: "italiano-essencial-a1-a2",
        title: "Italiano Essencial (A1–A2)",
        subtitle: "Curso gravado completo com gramática clara, literatura breve e pronúncia viva.",
        description:
          "Construa bases sólidas no italiano do zero ao diálogo cotidiano: 42 aulas gravadas, cadernos anotados em PDF, exercícios interativos, envio de redações e certificado verificável.",
        highlightsJson: [
          "42 vídeo-aulas gravadas com acesso imediato",
          "Apostilas em PDF com tabelas comparativas PT / IT",
          "Quizzes interativos, tarefas comentadas e certificado",
          "Inclui Tutor de Idiomas treinado nos materiais da Júlia",
        ],
      },
      {
        id: "01950310-0000-7000-8000-000000000002",
        productId: SEED_PRODUCT_IDS.RECORDED_COURSE,
        locale: "it",
        slug: "italiano-essenziale-a1-a2",
        title: "Italiano Essenziale (A1–A2)",
        subtitle: "Corso registrato completo con grammatica chiara, brevi letture e pronuncia viva.",
        description:
          "Costruisci basi solide dalle prime frasi alla conversazione quotidiana: 42 lezioni registrate, dispense annotate in PDF, esercizi interattivi e attestato verificabile.",
        highlightsJson: [
          "42 video-lezioni registrate con accesso immediato",
          "Dispense in PDF con confronti IT / PT",
          "Quiz interattivi, compiti corretti e attestato",
          "Include il Tutor di Lingue basato sui materiali di Júlia",
        ],
      },
      {
        id: "01950310-0000-7000-8000-000000000003",
        productId: SEED_PRODUCT_IDS.DIGITAL_MATERIAL,
        locale: "pt",
        slug: "caderno-conjugacao-e-preposicoes-italianas",
        title: "Caderno Editorial de Conjugação e Preposições",
        subtitle: "Material digital completo em PDF com 120 páginas de consulta, exemplos e áudios.",
        description:
          "Guia de mesa definitivo para destravar verbos irregulares, tempos compostos e preposições articuladas sem depender de buscas fragmentadas.",
        highlightsJson: [
          "PDF editorial de 120 páginas diagramado para tela e impressão",
          "180 frases contrastivas entre português e italiano",
          "Faixas de áudio de pronúncia gravadas pela professora",
        ],
      },
      {
        id: "01950310-0000-7000-8000-000000000004",
        productId: SEED_PRODUCT_IDS.DIGITAL_MATERIAL,
        locale: "it",
        slug: "quaderno-coniugazioni-e-preposizioni",
        title: "Quaderno Editoriale di Coniugazioni e Preposizioni",
        subtitle: "Materiale digitale in PDF da 120 pagine con esempi commentati e tracce audio.",
        description:
          "Guida da scrivania per padroneggiare verbi irregolari, tempi composti e preposizioni articolate con chiarezza.",
        highlightsJson: [
          "PDF editoriale da 120 pagine per tablet o stampa",
          "180 frasi contrastive tra italiano e portoghese",
          "Tracce audio di pronuncia incluse",
        ],
      },
      {
        id: "01950310-0000-7000-8000-000000000005",
        productId: SEED_PRODUCT_IDS.LIVE_COHORT,
        locale: "pt",
        slug: "turma-conversacao-italiana-b1",
        title: "Turma ao Vivo de Conversação Italiana (B1)",
        subtitle: "Grupo reduzido de até 12 alunos com encontros semanais ao vivo e gravações.",
        description:
          "Pratique fala fluente a partir de crônicas contemporâneas, cinema e temas culturais italianos com correção próxima da professora Júlia.",
        highlightsJson: [
          "12 encontros semanais ao vivo via Zoom (90 min)",
          "Todas as aulas ficam gravadas na Área do Aluno",
          "Turma limitada a 12 participantes para tempo real de fala",
          "Inclui Tutor de Idiomas durante toda a turma",
        ],
      },
      {
        id: "01950310-0000-7000-8000-000000000006",
        productId: SEED_PRODUCT_IDS.LIVE_COHORT,
        locale: "it",
        slug: "classe-conversazione-italiana-b1",
        title: "Classe dal Vivo di Conversazione Italiana (B1)",
        subtitle: "Piccolo gruppo fino a 12 partecipanti con incontri settimanali e registrazioni.",
        description:
          "Allena la fluidità orale partendo da cronache contemporanee, cinema e cultura italiana con la guida diretta di Júlia.",
        highlightsJson: [
          "12 incontri settimanali dal vivo su Zoom (90 min)",
          "Registrazioni disponibili nell'Area Studenti",
          "Massimo 12 posti per garantire ampio spazio di parola",
          "Include il Tutor di Lingue per tutta la durata del corso",
        ],
      },
      {
        id: "01950310-0000-7000-8000-000000000007",
        productId: SEED_PRODUCT_IDS.SUBSCRIPTION_PLAN,
        locale: "pt",
        slug: "clube-leitura-e-estudos-italiano",
        title: "Clube de Leitura e Estudos em Italiano (Assinatura Mensal)",
        subtitle: "Constância semanal com textos literários italianos comentados, cadernos mensais e Tutor de Idiomas.",
        description:
          "Para quem deseja manter o italiano vivo na rotina com leituras literárias guiadas, vocabulário em contexto e encontros mensais ao vivo.",
        highlightsJson: [
          "Novo caderno literário e gramatical de italiano todo mês",
          "Encontro mensal ao vivo de leitura comentada",
          "Acesso contínuo ao Tutor de Idiomas",
          "Cancele quando quiser sem fidelidade",
        ],
      },
      {
        id: "01950310-0000-7000-8000-000000000008",
        productId: SEED_PRODUCT_IDS.SUBSCRIPTION_PLAN,
        locale: "it",
        slug: "club-lettura-e-studio-italiano",
        title: "Club di Lettura e Studio in Italiano (Abbonamento Mensile)",
        subtitle: "Costanza settimanale con testi letterari italiani commentati, quaderni mensili e Tutor di Lingue.",
        description:
          "Pensato per mantenere vivo l'italiano con letture guidate, lessico in contesto e incontri mensili dal vivo.",
        highlightsJson: [
          "Nuovo quaderno letterario e grammaticale ogni mese",
          "Incontro mensile dal vivo di lettura commentata",
          "Accesso continuo al Tutor di Lingue",
          "Disdici quando vuoi senza vincoli",
        ],
      },
      {
        id: "01950310-0000-7000-8000-000000000009",
        productId: SEED_PRODUCT_IDS.PRIVATE_LESSON_PACK,
        locale: "pt",
        slug: "pacote-4-aulas-particulares-1a1",
        title: "Pacote 4 Aulas Particulares 1-a-1 (Online)",
        subtitle: "4 créditos de aula individual de 60 minutos com agendamento integrado.",
        description:
          "Aulas particulares individuais de Italiano (com opção de contratação separada para Português), totalmente personalizadas ao seu objetivo e nível, com escolha direta de horários na agenda integrada.",
        highlightsJson: [
          "4 créditos de 60 minutos válidos na agenda integrada",
          "Aulas via Zoom ou Google Meet",
          "Reagendamento gratuito com 24h de antecedência",
          "Plano individual e acesso ao Tutor de Idiomas",
        ],
      },
      {
        id: "01950310-0000-7000-8000-000000000010",
        productId: SEED_PRODUCT_IDS.PRIVATE_LESSON_PACK,
        locale: "it",
        slug: "pacchetto-4-lezioni-private-1a1",
        title: "Pacchetto 4 Lezioni Private 1-a-1 (Online)",
        subtitle: "4 crediti da 60 minuti con prenotazione diretta sul calendario integrato.",
        description:
          "Lezioni individuali su misura di Italiano (con percorso indipendente dedicato al Portoghese), con scelta diretta degli orari disponibili.",
        highlightsJson: [
          "4 crediti da 60 minuti prenotabili nel calendario",
          "Lezioni su Zoom o Google Meet",
          "Spostamento gratuito con 24 ore di anticipo",
          "Piano personalizzato e accesso al Tutor di Lingue",
        ],
      },
      {
        id: "01950310-0000-7000-8000-000000000011",
        productId: SEED_PRODUCT_IDS.PORTUGUESE_COURSE,
        locale: "pt",
        slug: "portugues-gramatica-leitura-e-escrita",
        title: "Português: Gramática, Leitura e Escrita Clara",
        subtitle: "Curso gravado independente de Língua Portuguesa para domínio da escrita, interpretação e norma culta.",
        description:
          "Percurso completo e independente de Português, com foco em clareza textual, sintaxe aplicada, pontuação, revisão de textos e repertório literário brasileiro.",
        highlightsJson: [
          "36 aulas gravadas focadas exclusivamente em Língua Portuguesa",
          "Cadernos práticos de reescrita, pontuação e coesão",
          "Exercícios corrigidos, envio de redações e certificado verificável",
          "Inclui Tutor de Idiomas treinado nos materiais de Português",
        ],
      },
      {
        id: "01950310-0000-7000-8000-000000000012",
        productId: SEED_PRODUCT_IDS.PORTUGUESE_COURSE,
        locale: "it",
        slug: "portoghese-grammatica-lettura-e-scrittura",
        title: "Portoghese: Grammatica, Lettura e Scrittura",
        subtitle: "Corso registrato indipendente di Lingua Portoghese (anche per italofoni) con focus su lettura e scrittura.",
        description:
          "Percorso completo e indipendente dedicato esclusivamente alla lingua portoghese: strutture essenziali, lettura critica, pronuncia brasiliana e produzione scritta.",
        highlightsJson: [
          "36 lezioni registrate dedicate esclusivamente al Portoghese",
          "Quaderni pratici di grammatica, lettura e coesione",
          "Esercizi, compiti commentati e attestato verificabile",
          "Include il Tutor di Lingue sui materiali di Portoghese",
        ],
      },
    ])
    .onConflictDoUpdate({
      target: productTranslations.id,
      set: {
        slug: sql`excluded.slug`,
        title: sql`excluded.title`,
        subtitle: sql`excluded.subtitle`,
        description: sql`excluded.description`,
        highlightsJson: sql`excluded.highlights_json`,
      },
    });

  await db
    .insert(cohorts)
    .values([
      {
        id: SEED_COHORT_ID,
        productId: SEED_PRODUCT_IDS.LIVE_COHORT,
        name: "Turma 2027.1 · Terças 19h30",
        maxSeats: 12,
        enrolledCount: 4,
        startsAt: new Date("2027-02-09T22:30:00.000Z"),
        endsAt: new Date("2027-04-27T23:59:00.000Z"),
        meetingProvider: "ZOOM",
        scheduleDescriptionPt: "Terças-feiras, das 19h30 às 21h00 (horário de Brasília)",
        scheduleDescriptionIt: "Martedì, dalle 19:30 alle 21:00 (ora di San Paolo)",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(coupons)
    .values([
      {
        id: SEED_COUPON_ID,
        code: "ITALIA10",
        discountType: "PERCENTAGE",
        discountValue: 10,
        maxUses: 500,
        currentUses: 0,
        validFrom: new Date("2026-01-01T00:00:00.000Z"),
        validUntil: new Date("2028-12-31T23:59:59.000Z"),
        applicableProductIds: null,
        isActive: true,
      },
    ])
    .onConflictDoNothing();
}
