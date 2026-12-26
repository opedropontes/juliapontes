import { describe, expect, it } from "vitest";
import {
  createLessonCommentSchema,
  gradeAssignmentSubmissionSchema,
  submitQuizAttemptSchema,
  updateLessonProgressSchema,
} from "@/application/contracts/lms.contracts";

const VALID_UUID = "01950445-0000-7000-8000-000000000001";

describe("Contratos Schema-First do Módulo LMS (Fase 6)", () => {
  it("rejeita tentativa de injeção de nota/aprovação no payload de quiz (.strict())", () => {
    const tampered = submitQuizAttemptSchema.safeParse({
      answers: { [VALID_UUID]: "B" },
      scorePct: 100,
      passed: true,
    });
    expect(tampered.success).toBe(false);

    const valid = submitQuizAttemptSchema.safeParse({
      answers: { [VALID_UUID]: "B" },
    });
    expect(valid.success).toBe(true);
  });

  it("valida progresso, comentários e correção de tarefas rejeitando campos extras", () => {
    expect(
      updateLessonProgressSchema.safeParse({ completed: true, lastPositionSeconds: 120 }).success,
    ).toBe(true);
    expect(
      updateLessonProgressSchema.safeParse({ completed: true, extra: 1 }).success,
    ).toBe(false);

    expect(createLessonCommentSchema.safeParse({ body: "Ótima explicação!" }).success).toBe(true);
    expect(createLessonCommentSchema.safeParse({ body: "a" }).success).toBe(false);

    expect(
      gradeAssignmentSubmissionSchema.safeParse({
        status: "GRADED",
        teacherFeedbackText: "Excelente uso das preposições articuladas!",
        grade: "9,5",
      }).success,
    ).toBe(true);
    expect(
      gradeAssignmentSubmissionSchema.safeParse({
        status: "GRADED",
        teacherFeedbackText: "Ok",
      }).success,
    ).toBe(false);
  });
});
