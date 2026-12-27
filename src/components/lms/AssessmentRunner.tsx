"use client";

import { CheckCircle2, RotateCcw, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import type {
  AssessmentStartPayload,
  AssessmentSubmitResult,
} from "@/domain/assessments/types";
import type { SupportedLocale } from "@/domain/identity/types";

export interface AssessmentRunnerProps {
  readonly assessmentId: string;
  readonly locale: SupportedLocale;
  readonly courseId?: string | null;
}

/**
 * Executor interativo reutilizável para Quizzes e Listas de Exercícios:
 * - Usado tanto em `/gratis/exercicios/[slug]` quanto em `/aluno/cursos/[courseId]`;
 * - Suporta os 4 tipos (`MULTIPLE_CHOICE`, `TRUE_FALSE`, `FILL_BLANK`, `ESSAY`);
 * - Exibe mídia vinculada (áudio com player nativo, imagem e vídeo);
 * - Corrige objetivas no servidor; dissertativas vão para a fila da Júlia (matriculados)
 *   ou exibem resposta modelo comentada para autoavaliação (Área Gratuita).
 */
export function AssessmentRunner({
  assessmentId,
  locale,
  courseId = null,
}: AssessmentRunnerProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<AssessmentStartPayload | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AssessmentSubmitResult | null>(null);

  const isIt = locale === "it";

  async function startAttempt() {
    setLoading(true);
    setError(null);
    setResult(null);
    setAnswers({});
    try {
      const res = await fetch(`/api/assessments/${assessmentId}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId }),
      });
      if (!res.ok) {
        setError(
          res.status === 401
            ? isIt
              ? "Accedi con un account gratuito per iniziare questo esercizio."
              : "Entre com uma conta gratuita para iniciar este exercício."
            : isIt
              ? "Impossibile caricare questo esercizio al momento."
              : "Não foi possível carregar este exercício agora.",
        );
        return;
      }
      setSession((await res.json()) as AssessmentStartPayload);
    } catch {
      setError(
        isIt
          ? "Errore di connessione. Riprova."
          : "Erro de conexão. Tente novamente.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const res = await fetch(`/api/assessments/${assessmentId}/start`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ courseId }),
        });
        if (!active) return;
        if (!res.ok) {
          setError(
            res.status === 401
              ? isIt
                ? "Accedi con un account gratuito per iniziare questo esercizio."
                : "Entre com uma conta gratuita para iniciar este exercício."
              : isIt
                ? "Impossibile caricare questo esercizio al momento."
                : "Não foi possível carregar este exercício agora.",
          );
          return;
        }
        setSession((await res.json()) as AssessmentStartPayload);
      } catch {
        if (!active) return;
        setError(
          isIt
            ? "Errore di connessione. Riprova."
            : "Erro de conexão. Tente novamente.",
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadInitial();
    return () => {
      active = false;
    };
  }, [assessmentId, courseId, isIt]);

  async function handleSubmit() {
    if (!session) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/assessments/${assessmentId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attemptId: session.attemptId,
          courseId,
          questionIds: session.questions.map((q) => q.id),
          answers,
        }),
      });
      if (!res.ok) {
        setError(
          isIt
            ? "Impossibile inviare le risposte ora."
            : "Não foi possível enviar as respostas agora.",
        );
        return;
      }
      setResult((await res.json()) as AssessmentSubmitResult);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
        <div className="jp-skeleton h-5 w-48 rounded" />
        <div className="jp-skeleton h-20 w-full rounded" />
      </div>
    );
  }

  if (error) {
    return (
      <EditorialCallout tone="warning" role="alert">
        {error}
      </EditorialCallout>
    );
  }

  if (!session || session.questions.length === 0) {
    return (
      <EditorialCallout tone="info">
        {isIt
          ? "Nessuna domanda disponibile in questa lista al momento."
          : "Nenhuma pergunta disponível nesta lista no momento."}
      </EditorialCallout>
    );
  }

  const resultMap = new Map((result?.results ?? []).map((r) => [r.questionId, r]));

  return (
    <div className="flex flex-col gap-6">
      {result ? (
        <EditorialCallout
          tone={
            result.objectiveScorePct === null
              ? "info"
              : result.passed
                ? "success"
                : "warning"
          }
          title={
            result.objectiveScorePct !== null
              ? isIt
                ? `Punteggio oggettivo: ${result.objectiveScorePct}% (${result.correctObjective}/${result.totalObjective})`
                : `Pontuação objetiva: ${result.objectiveScorePct}% (${result.correctObjective}/${result.totalObjective})`
              : isIt
                ? "Risposte inviate"
                : "Respostas enviadas"
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              {result.hasEssayQuestions
                ? result.essayMode === "TEACHER_QUEUE"
                  ? isIt
                    ? "Le risposte aperte sono state inviate alla professoressa Júlia per la correzione."
                    : "As respostas dissertativas foram enviadas para a fila de correção da professora Júlia."
                  : isIt
                    ? "Confronta le tue risposte aperte con il modello commentato qui sotto."
                    : "Compare suas respostas dissertativas com a resposta modelo comentada abaixo."
                : result.passed
                  ? isIt
                    ? "Ottimo lavoro!"
                    : "Excelente resultado!"
                  : isIt
                    ? "Rivedi i commenti e riprova quando vuoi."
                    : "Revise os comentários e tente novamente quando quiser."}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => void startAttempt()}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isIt ? "Nuovo tentativo" : "Nova tentativa"}</span>
            </Button>
          </div>
        </EditorialCallout>
      ) : null}

      <ol className="space-y-5">
        {session.questions.map((q, idx) => {
          const prompt = isIt ? (q.promptIt ?? q.promptPt ?? "") : (q.promptPt ?? q.promptIt ?? "");
          const graded = resultMap.get(q.id);
          const value = answers[q.id] ?? "";

          return (
            <li
              key={q.id}
              className="rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold uppercase tracking-[0.06em] text-[var(--color-brand-primary)]">
                  {isIt ? `Domanda ${idx + 1}` : `Pergunta ${idx + 1}`} · {q.cefrLevel}
                </span>
                {graded?.isObjective ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                      graded.isCorrect
                        ? "bg-[var(--color-success-bg)] text-[var(--color-success-text)]"
                        : "bg-[var(--color-danger-bg)] text-[var(--color-danger-text)]"
                    }`}
                  >
                    {graded.isCorrect ? (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {graded.isCorrect
                      ? isIt
                        ? "Corretta"
                        : "Correta"
                      : isIt
                        ? "Da rivedere"
                        : "Revisar"}
                  </span>
                ) : null}
              </div>

              <p className="mb-4 text-base font-medium leading-relaxed text-[var(--color-primary)]">
                {prompt}
              </p>

              {/* Mídia vinculada (áudio, imagem, vídeo) */}
              {q.media.length > 0 ? (
                <div className="mb-4 space-y-3">
                  {q.media.map((m) => (
                    <div key={m.id}>
                      {m.mediaKind === "AUDIO" && m.publicUrl ? (
                        <audio controls preload="metadata" src={m.publicUrl} className="w-full max-w-[460px]" />
                      ) : m.mediaKind === "IMAGE" && m.publicUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={m.publicUrl}
                          alt={m.captionPt ?? m.captionIt ?? "Imagem da pergunta"}
                          className="max-h-[320px] rounded-[var(--radius-sm)] border border-[var(--color-hairline)] object-contain"
                        />
                      ) : m.mediaKind === "VIDEO" && m.publicUrl ? (
                        <video controls preload="metadata" src={m.publicUrl} className="max-h-[340px] w-full rounded-[var(--radius-sm)] bg-black" />
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Controles por tipo */}
              {q.questionType === "MULTIPLE_CHOICE" ? (
                <div className="space-y-2">
                  {q.options.map((opt) => {
                    const label = isIt
                      ? (opt.labelIt ?? opt.labelPt ?? opt.key)
                      : (opt.labelPt ?? opt.labelIt ?? opt.key);
                    return (
                      <label
                        key={opt.key}
                        className="flex cursor-pointer items-center gap-3 rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)]/50 px-3.5 py-2.5 text-sm hover:bg-[var(--color-subtle)]"
                      >
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          disabled={Boolean(result)}
                          checked={value === opt.key}
                          onChange={() => setAnswers((p) => ({ ...p, [q.id]: opt.key }))}
                          className="h-4 w-4 accent-[var(--color-brand-primary)]"
                        />
                        <span>
                          <strong>{opt.key})</strong> {label}
                        </span>
                      </label>
                    );
                  })}
                </div>
              ) : q.questionType === "TRUE_FALSE" ? (
                <div className="flex flex-wrap gap-3">
                  {(["TRUE", "FALSE"] as const).map((tf) => (
                    <label
                      key={tf}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)]/50 px-4 py-2 text-sm font-medium hover:bg-[var(--color-subtle)]"
                    >
                      <input
                        type="radio"
                        name={`q-${q.id}`}
                        disabled={Boolean(result)}
                        checked={value === tf}
                        onChange={() => setAnswers((p) => ({ ...p, [q.id]: tf }))}
                        className="h-4 w-4 accent-[var(--color-brand-primary)]"
                      />
                      <span>
                        {tf === "TRUE"
                          ? isIt
                            ? "Vero"
                            : "Verdadeiro"
                          : isIt
                            ? "Falso"
                            : "Falso"}
                      </span>
                    </label>
                  ))}
                </div>
              ) : q.questionType === "FILL_BLANK" ? (
                <input
                  type="text"
                  disabled={Boolean(result)}
                  placeholder={isIt ? "Scrivi la parola mancante..." : "Digite a palavra que completa a lacuna..."}
                  value={value}
                  onChange={(e) => setAnswers((p) => ({ ...p, [q.id]: e.target.value }))}
                  className="jp-input max-w-[360px]"
                />
              ) : (
                <textarea
                  rows={4}
                  disabled={Boolean(result)}
                  placeholder={isIt ? "Scrivi qui la tua risposta..." : "Escreva sua resposta aqui..."}
                  value={value}
                  onChange={(e) => setAnswers((p) => ({ ...p, [q.id]: e.target.value }))}
                  className="jp-input"
                />
              )}

              {/* Feedback comentado após envio */}
              {graded ? (
                <div className="mt-4 rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-subtle)]/70 p-3.5 text-xs leading-relaxed text-[var(--color-primary)]">
                  {graded.expectedAnswer ? (
                    <p className="font-semibold">
                      {isIt ? "Risposta attesa / modello: " : "Resposta esperada / modelo: "}
                      <span className="font-normal">{graded.expectedAnswer}</span>
                    </p>
                  ) : null}
                  {graded.explanationPt || graded.explanationIt ? (
                    <p className="mt-1 text-[var(--color-secondary)]">
                      {isIt
                        ? (graded.explanationIt ?? graded.explanationPt)
                        : (graded.explanationPt ?? graded.explanationIt)}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      {!result ? (
        <div>
          <Button type="button" loading={submitting} onClick={() => void handleSubmit()}>
            {isIt ? "Invia risposte" : "Enviar respostas"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
