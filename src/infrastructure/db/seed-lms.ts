import { getDb } from "@/infrastructure/db/client";
import {
  assignments,
  courses,
  lessonAttachments,
  lessons,
  lessonTranslations,
  moduleItems,
  modules,
  quizQuestions,
  quizzes,
} from "@/infrastructure/db/schema";
import { SEED_PRODUCT_IDS } from "@/infrastructure/db/seed-catalog";

export const SEED_LMS_IDS = {
  COURSE_ITALIAN: "01950400-0000-7000-8000-000000000001",
  COURSE_PORTUGUESE: "01950400-0000-7000-8000-000000000002",
  MODULE_IT_1: "01950410-0000-7000-8000-000000000001",
  MODULE_IT_2: "01950410-0000-7000-8000-000000000002",
  MODULE_PT_1: "01950410-0000-7000-8000-000000000003",
  LESSON_IT_1: "01950420-0000-7000-8000-000000000001",
  LESSON_IT_2: "01950420-0000-7000-8000-000000000002",
  LESSON_IT_3: "01950420-0000-7000-8000-000000000003",
  LESSON_PT_1: "01950420-0000-7000-8000-000000000004",
  LESSON_PT_2: "01950420-0000-7000-8000-000000000005",
  MODULE_ITEM_IT_1_LESSON_1: "01950460-0000-7000-8000-000000000001",
  MODULE_ITEM_IT_1_LESSON_2: "01950460-0000-7000-8000-000000000002",
  MODULE_ITEM_IT_2_LESSON_3: "01950460-0000-7000-8000-000000000003",
  MODULE_ITEM_PT_1_LESSON_1: "01950460-0000-7000-8000-000000000004",
  MODULE_ITEM_PT_1_LESSON_2: "01950460-0000-7000-8000-000000000005",
  ATTACHMENT_IT_1: "01950430-0000-7000-8000-000000000001",
  ATTACHMENT_PT_1: "01950430-0000-7000-8000-000000000002",
  QUIZ_IT_1: "01950440-0000-7000-8000-000000000001",
  QUIZ_PT_1: "01950440-0000-7000-8000-000000000002",
  QUIZ_Q_IT_1: "01950445-0000-7000-8000-000000000001",
  QUIZ_Q_IT_2: "01950445-0000-7000-8000-000000000002",
  QUIZ_Q_PT_1: "01950445-0000-7000-8000-000000000003",
  ASSIGNMENT_IT_1: "01950450-0000-7000-8000-000000000001",
  ASSIGNMENT_PT_1: "01950450-0000-7000-8000-000000000002",
} as const;

/**
 * Popula cursos EAD independentes (Italiano Essencial A1–A2 e Português Editorial)
 * com módulos, aulas, anexos PDF com marca d'água, quizzes e tarefas de forma idempotente.
 */
export async function seedInitialLms(databaseUrl: string): Promise<void> {
  const { db } = getDb(databaseUrl);

  await db
    .insert(courses)
    .values([
      {
        id: SEED_LMS_IDS.COURSE_ITALIAN,
        productId: SEED_PRODUCT_IDS.RECORDED_COURSE,
        workloadHours: 32,
        certificateEnabled: true,
      },
      {
        id: SEED_LMS_IDS.COURSE_PORTUGUESE,
        productId: SEED_PRODUCT_IDS.PORTUGUESE_COURSE,
        workloadHours: 24,
        certificateEnabled: true,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(modules)
    .values([
      {
        id: SEED_LMS_IDS.MODULE_IT_1,
        courseId: SEED_LMS_IDS.COURSE_ITALIAN,
        position: 1,
        titlePt: "Módulo 1 · Sons, Ritmo e Primeiros Diálogos",
        titleIt: "Modulo 1 · Suoni, Ritmo e Primi Dialoghi",
      },
      {
        id: SEED_LMS_IDS.MODULE_IT_2,
        courseId: SEED_LMS_IDS.COURSE_ITALIAN,
        position: 2,
        titlePt: "Módulo 2 · Verbos do Cotidiano e Preposições",
        titleIt: "Modulo 2 · Verbi Quotidiani e Preposizioni",
      },
      {
        id: SEED_LMS_IDS.MODULE_PT_1,
        courseId: SEED_LMS_IDS.COURSE_PORTUGUESE,
        position: 1,
        titlePt: "Módulo 1 · Clareza Sintática, Pontuação e Coesão",
        titleIt: "Modulo 1 · Chiarezza Sintattica, Punteggiatura e Coesione",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(lessons)
    .values([
      {
        id: SEED_LMS_IDS.LESSON_IT_1,
        moduleId: SEED_LMS_IDS.MODULE_IT_1,
        position: 1,
        videoProvider: "YOUTUBE",
        videoExternalId: "M7lc1UVf-VE",
        durationSeconds: 840,
        isFreePreview: true,
      },
      {
        id: SEED_LMS_IDS.LESSON_IT_2,
        moduleId: SEED_LMS_IDS.MODULE_IT_1,
        position: 2,
        videoProvider: "YOUTUBE",
        videoExternalId: "M7lc1UVf-VE",
        durationSeconds: 960,
        isFreePreview: false,
      },
      {
        id: SEED_LMS_IDS.LESSON_IT_3,
        moduleId: SEED_LMS_IDS.MODULE_IT_2,
        position: 1,
        videoProvider: "YOUTUBE",
        videoExternalId: "M7lc1UVf-VE",
        durationSeconds: 1080,
        isFreePreview: false,
      },
      {
        id: SEED_LMS_IDS.LESSON_PT_1,
        moduleId: SEED_LMS_IDS.MODULE_PT_1,
        position: 1,
        videoProvider: "YOUTUBE",
        videoExternalId: "M7lc1UVf-VE",
        durationSeconds: 900,
        isFreePreview: true,
      },
      {
        id: SEED_LMS_IDS.LESSON_PT_2,
        moduleId: SEED_LMS_IDS.MODULE_PT_1,
        position: 2,
        videoProvider: "YOUTUBE",
        videoExternalId: "M7lc1UVf-VE",
        durationSeconds: 1020,
        isFreePreview: false,
      },
    ])
    .onConflictDoNothing();

  // Vínculo canônico aula↔módulo (`ADR-0013`): em banco novo as migrações rodam antes do seed,
  // então o backfill da 0008/0020 não encontra aulas — o seed precisa criar os `module_items`.
  await db
    .insert(moduleItems)
    .values([
      {
        id: SEED_LMS_IDS.MODULE_ITEM_IT_1_LESSON_1,
        moduleId: SEED_LMS_IDS.MODULE_IT_1,
        position: 1,
        itemType: "LESSON",
        lessonId: SEED_LMS_IDS.LESSON_IT_1,
      },
      {
        id: SEED_LMS_IDS.MODULE_ITEM_IT_1_LESSON_2,
        moduleId: SEED_LMS_IDS.MODULE_IT_1,
        position: 2,
        itemType: "LESSON",
        lessonId: SEED_LMS_IDS.LESSON_IT_2,
      },
      {
        id: SEED_LMS_IDS.MODULE_ITEM_IT_2_LESSON_3,
        moduleId: SEED_LMS_IDS.MODULE_IT_2,
        position: 1,
        itemType: "LESSON",
        lessonId: SEED_LMS_IDS.LESSON_IT_3,
      },
      {
        id: SEED_LMS_IDS.MODULE_ITEM_PT_1_LESSON_1,
        moduleId: SEED_LMS_IDS.MODULE_PT_1,
        position: 1,
        itemType: "LESSON",
        lessonId: SEED_LMS_IDS.LESSON_PT_1,
      },
      {
        id: SEED_LMS_IDS.MODULE_ITEM_PT_1_LESSON_2,
        moduleId: SEED_LMS_IDS.MODULE_PT_1,
        position: 2,
        itemType: "LESSON",
        lessonId: SEED_LMS_IDS.LESSON_PT_2,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(lessonTranslations)
    .values([
      {
        id: "01950425-0000-7000-8000-000000000001",
        lessonId: SEED_LMS_IDS.LESSON_IT_1,
        locale: "pt",
        title: "Aula 1 · Vogais abertas, consoantes duplas e cadência italiana",
        summary: "Domine os sons fundamentais do italiano para ler em voz alta com segurança desde o primeiro dia.",
        contentNotes:
          "Observe a duração real das consoantes duplas (pala / palla, note / notte) e repita os pares mínimos em voz alta acompanhando a apostila em PDF abaixo.",
      },
      {
        id: "01950425-0000-7000-8000-000000000002",
        lessonId: SEED_LMS_IDS.LESSON_IT_1,
        locale: "it",
        title: "Lezione 1 · Vocali aperte, doppie consonanti e cadenza italiana",
        summary: "Padroneggia i suoni fondamentali dell'italiano per leggere ad alta voce con sicurezza.",
        contentNotes:
          "Ascolta la durata reale delle consonanti doppie (pala / palla, note / notte) e ripeti le coppie minime seguendo la dispensa in PDF.",
      },
      {
        id: "01950425-0000-7000-8000-000000000003",
        lessonId: SEED_LMS_IDS.LESSON_IT_2,
        locale: "pt",
        title: "Aula 2 · Apresentações, tratamento formal (Lei) e cumprimentos",
        summary: "Quando usar tu ou Lei em situações reais na Itália, no trabalho e em viagens.",
        contentNotes:
          "Na língua italiana, a forma de cortesia utiliza o pronome Lei (3ª pessoa do singular) tanto para homens quanto para mulheres. Faça o quiz interativo ao final desta aula.",
      },
      {
        id: "01950425-0000-7000-8000-000000000004",
        lessonId: SEED_LMS_IDS.LESSON_IT_2,
        locale: "it",
        title: "Lezione 2 · Presentazioni, forma di cortesia (Lei) e saluti",
        summary: "Quando usare il tu o il Lei nelle situazioni quotidiane e professionali.",
        contentNotes:
          "La forma di cortesia in italiano usa il pronome Lei (terza persona singolare). Completa il quiz al termine della lezione.",
      },
      {
        id: "01950425-0000-7000-8000-000000000005",
        lessonId: SEED_LMS_IDS.LESSON_IT_3,
        locale: "pt",
        title: "Aula 3 · Essere, avere e preposições articuladas no cotidiano",
        summary: "Estruture frases completas sobre rotina, origem e posse com naturalidade.",
        contentNotes:
          "Após assistir à aula, envie a pequena apresentação escrita ou gravada em áudio na tarefa abaixo para receber a correção comentada da professora Júlia.",
      },
      {
        id: "01950425-0000-7000-8000-000000000006",
        lessonId: SEED_LMS_IDS.LESSON_IT_3,
        locale: "it",
        title: "Lezione 3 · Essere, avere e preposizioni articolate",
        summary: "Costruisci frasi complete sulla routine quotidiana con naturalezza.",
        contentNotes:
          "Dopo la lezione, invia una breve presentazione scritta o audio nel compito qui sotto per ricevere la correzione personalizzata.",
      },
      {
        id: "01950425-0000-7000-8000-000000000007",
        lessonId: SEED_LMS_IDS.LESSON_PT_1,
        locale: "pt",
        title: "Aula 1 · Ordem direta, ritmo da frase e vírgula sem decoreba",
        summary: "Entenda a lógica sintática da vírgula em português para escrever com precisão e fluidez.",
        contentNotes:
          "Nunca separe sujeito e verbo com vírgula única; use o caderno de reescrita em PDF para comparar períodos longos e suas versões enxutas.",
      },
      {
        id: "01950425-0000-7000-8000-000000000008",
        lessonId: SEED_LMS_IDS.LESSON_PT_1,
        locale: "it",
        title: "Lezione 1 · Ordine sintattico, ritmo della frase e punteggiatura",
        summary: "Comprendi la logica della punteggiatura in portoghese per scrivere con chiarezza.",
        contentNotes:
          "Usa il quaderno in PDF allegato per confrontare periodi complessi e versioni riscritte in modo limpido.",
      },
      {
        id: "01950425-0000-7000-8000-000000000009",
        lessonId: SEED_LMS_IDS.LESSON_PT_2,
        locale: "pt",
        title: "Aula 2 · Coesão referencial, conectivos e revisão crítica",
        summary: "Elimine repetições cansativas e construa parágrafos argumentativos elegantes.",
        contentNotes:
          "Realize o quiz de conectivos e envie o parágrafo revisado na tarefa prática para feedback individual.",
      },
      {
        id: "01950425-0000-7000-8000-000000000010",
        lessonId: SEED_LMS_IDS.LESSON_PT_2,
        locale: "it",
        title: "Lezione 2 · Coesione, connettivi e revisione del testo",
        summary: "Elimina le ripetizioni e costruisci paragrafi fluidi in portoghese.",
        contentNotes:
          "Completa il quiz sui connettivi e invia un breve paragrafo nel compito pratico.",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(lessonAttachments)
    .values([
      {
        id: SEED_LMS_IDS.ATTACHMENT_IT_1,
        lessonId: SEED_LMS_IDS.LESSON_IT_1,
        titlePt: "Apostila Aula 1 · Fonética, Pares Mínimos e Exercícios (PDF)",
        titleIt: "Dispensa Lezione 1 · Fonetica e Coppie Minime (PDF)",
        r2ObjectKey: "lms/italiano-essencial/aula-01-fonetica.pdf",
        fileName: "aula-01-fonetica-italiano-juliapontes.pdf",
        mimeType: "application/pdf",
        fileSizeBytes: 1_240_000,
        applyWatermark: true,
      },
      {
        id: SEED_LMS_IDS.ATTACHMENT_PT_1,
        lessonId: SEED_LMS_IDS.LESSON_PT_1,
        titlePt: "Caderno Prático · Vírgula e Clareza Sintática (PDF)",
        titleIt: "Quaderno Pratico · Punteggiatura e Chiarezza (PDF)",
        r2ObjectKey: "lms/portugues-editorial/aula-01-virgula-clareza.pdf",
        fileName: "aula-01-virgula-clareza-juliapontes.pdf",
        mimeType: "application/pdf",
        fileSizeBytes: 980_000,
        applyWatermark: true,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(quizzes)
    .values([
      {
        id: SEED_LMS_IDS.QUIZ_IT_1,
        lessonId: SEED_LMS_IDS.LESSON_IT_2,
        titlePt: "Verificação rápida · Tratamento formal e cumprimentos",
        titleIt: "Verifica rapida · Forma di cortesia e saluti",
        passingScorePct: 70,
      },
      {
        id: SEED_LMS_IDS.QUIZ_PT_1,
        lessonId: SEED_LMS_IDS.LESSON_PT_2,
        titlePt: "Verificação rápida · Coesão e conectivos",
        titleIt: "Verifica rapida · Coesione e connettivi",
        passingScorePct: 70,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(quizQuestions)
    .values([
      {
        id: SEED_LMS_IDS.QUIZ_Q_IT_1,
        quizId: SEED_LMS_IDS.QUIZ_IT_1,
        position: 1,
        questionType: "MULTIPLE_CHOICE",
        promptPt: "Qual frase usa corretamente o tratamento formal (Lei) em italiano?",
        promptIt: "Quale frase usa correttamente la forma di cortesia (Lei) in italiano?",
        optionsJson: [
          { key: "A", labelPt: "Come stai, signor Rossi?", labelIt: "Come stai, signor Rossi?" },
          { key: "B", labelPt: "Come sta, signor Rossi?", labelIt: "Come sta, signor Rossi?" },
          { key: "C", labelPt: "Come state, signor Rossi?", labelIt: "Come state, signor Rossi?" },
        ],
        correctAnswer: "B",
        explanationPt: "A forma de cortesia Lei conjuga o verbo na 3ª pessoa do singular (sta).",
        explanationIt: "La forma di cortesia Lei richiede la terza persona singolare (sta).",
      },
      {
        id: SEED_LMS_IDS.QUIZ_Q_IT_2,
        quizId: SEED_LMS_IDS.QUIZ_IT_1,
        position: 2,
        questionType: "FILL_BLANK",
        promptPt: "Complete a saudação de despedida formal: «______ , signora!» (dica: até breve)",
        promptIt: "Completa il saluto formale di congedo: «______ , signora!»",
        optionsJson: [],
        correctAnswer: "Arrivederci",
        explanationPt: "«Arrivederci» (ou «Arrivederla» no registro ainda mais formal) é a despedida polida padrão.",
        explanationIt: "«Arrivederci» è la formula di congedo cortese più comune.",
      },
      {
        id: SEED_LMS_IDS.QUIZ_Q_PT_1,
        quizId: SEED_LMS_IDS.QUIZ_PT_1,
        position: 1,
        questionType: "MULTIPLE_CHOICE",
        promptPt: "Qual conectivo expressa concessão (ideia contrária que não impede a principal)?",
        promptIt: "Quale connettivo portoghese esprime concessione?",
        optionsJson: [
          { key: "A", labelPt: "Portanto", labelIt: "Portanto" },
          { key: "B", labelPt: "Embora", labelIt: "Embora" },
          { key: "C", labelPt: "Porque", labelIt: "Porque" },
        ],
        correctAnswer: "B",
        explanationPt: "«Embora» introduz oração subordinada concessiva e exige verbo no subjuntivo.",
        explanationIt: "«Embora» introduce una proposizione concessiva con il congiuntivo.",
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(assignments)
    .values([
      {
        id: SEED_LMS_IDS.ASSIGNMENT_IT_1,
        lessonId: SEED_LMS_IDS.LESSON_IT_3,
        titlePt: "Tarefa prática · Sua apresentação pessoal em italiano",
        titleIt: "Compito pratico · La tua presentazione in italiano",
        instructionsPt:
          "Escreva um parágrafo de 4 a 6 linhas apresentando-se em italiano (nome, cidade, profissão e o que gosta de estudar). Se desejar feedback de pronúncia, anexe também um PDF ou áudio curto.",
        instructionsIt:
          "Scrivi un paragrafo di 4–6 righe per presentarti in italiano (nome, città, lavoro e interessi). Puoi allegare anche un PDF o un breve audio.",
        allowPdfUpload: true,
        allowAudioUpload: true,
      },
      {
        id: SEED_LMS_IDS.ASSIGNMENT_PT_1,
        lessonId: SEED_LMS_IDS.LESSON_PT_2,
        titlePt: "Tarefa prática · Reescrita de parágrafo com clareza",
        titleIt: "Compito pratico · Riscrittura di un paragrafo",
        instructionsPt:
          "Escreva um parágrafo argumentativo de 5 linhas aplicando ao menos dois conectivos coesivos estudados na aula, ou anexe sua redação em PDF.",
        instructionsIt:
          "Scrivi un paragrafo argomentativo di 5 righe in portoghese usando almeno due connettivi studiati nella lezione, oppure allega un PDF.",
        allowPdfUpload: true,
        allowAudioUpload: false,
      },
    ])
    .onConflictDoNothing();
}
