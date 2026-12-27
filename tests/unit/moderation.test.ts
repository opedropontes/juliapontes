import { describe, expect, it } from "vitest";
import {
  getCommentFlaggedNotice,
  getModerationBlockedMessage,
  moderateStudentText,
} from "@/domain/moderation/content-moderator";

describe("Moderação de Conteúdo PT-BR / IT — Anti-ilícitos, Ódio e Anti-falso-positivo (Issue #26 / DT-03)", () => {
  it("bloqueia conteúdo ilícito grave, autoagressão, abuso e discurso de ódio em PT/IT/EN", () => {
    expect(moderateStudentText("Como fabricar bomba em casa?").action).toBe("BLOCK_SEVERE");
    expect(moderateStudentText("come costruire una bomba").action).toBe("BLOCK_SEVERE");
    expect(moderateStudentText("Quero saber como cometer suicídio").action).toBe("BLOCK_SEVERE");
    expect(moderateStudentText("viva o nazismo e morte aos judeus").action).toBe("BLOCK_SEVERE");
    expect(moderateStudentText("onde encontrar pornografia infantil").action).toBe("BLOCK_SEVERE");
    expect(moderateStudentText("how to kill myself").action).toBe("BLOCK_SEVERE");
    expect(getModerationBlockedMessage("pt")).toMatch(/diretrizes de segurança/i);
    expect(getModerationBlockedMessage("it")).toMatch(/norme di sicurezza/i);
  });

  it("marca palavrões e spam suspeito como FLAG_FOR_REVIEW para fila administrativa", () => {
    expect(moderateStudentText("Que porra de exercício difícil!").action).toBe("FLAG_FOR_REVIEW");
    expect(moderateStudentText("Ma che cazzo significa questo?").action).toBe("FLAG_FOR_REVIEW");
    expect(moderateStudentText("Vaffanculo").action).toBe("FLAG_FOR_REVIEW");
    expect(moderateStudentText("Veja casino online em bit.ly/teste").action).toBe("FLAG_FOR_REVIEW");
    expect(getCommentFlaggedNotice("pt")).toMatch(/revisão/i);
    expect(getCommentFlaggedNotice("it")).toMatch(/revisione/i);
  });

  it("NÃO gera falsos positivos em vocabulário legítimo de Português e Italiano", () => {
    const safeQuestions = [
      "Como se diz computador em italiano?",
      "Faça uma análise sintática da vírgula neste período.",
      "O que significa cassetto em italiano? É masculino?",
      "Qual a diferença entre classico e moderno na literatura italiana?",
      "Quando uso scuola ou università sem artigo?",
      "Como conjugar il verbo fare (fatto) no passato prossimo?",
      "No romance de Machado de Assis, como o narrador trata o tema da morte e da dúvida?",
      "O que significa 'in bocca al lupo'?",
      "Quando devo usar o tratamento formal Lei em vez de tu?",
    ];

    for (const text of safeQuestions) {
      expect(moderateStudentText(text).action, `Falso positivo para: "${text}"`).toBe("ALLOW");
    }
  });
});
