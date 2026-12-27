"use client";

import { useTranslations } from "next-intl";
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { EditorialCallout } from "@/components/ui/EditorialCallout";
import { FieldError } from "@/components/ui/FieldError";
import { useFieldValidation } from "@/components/ui/use-field-validation";
import type {
  AiConversationSummary,
  AiMessageRecord,
  ChatTurnResult,
  StudentTutorOverview,
} from "@/domain/ai-tutor/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { Link } from "@/i18n/navigation";

export interface StudentTutorClientProps {
  readonly locale: SupportedLocale;
  readonly initialOverview: StudentTutorOverview;
  readonly initialProductId?: string | null;
}

/**
 * Renderiza marcação editorial simples (`**negrito**` e `*itálico*`) em elementos React puros
 * (100% seguro contra XSS, sem `dangerouslySetInnerHTML`), ideal para termos em italiano e citações.
 */
function renderSafeEditorialText(text: string): ReactNode {
  const tokenRegex = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/gu;
  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--color-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

export function StudentTutorClient({
  locale,
  initialOverview,
  initialProductId,
}: StudentTutorClientProps) {
  const t = useTranslations();
  const validation = useFieldValidation();

  const validInitialProduct =
    initialProductId &&
    initialOverview.eligibleProducts.some((p) => p.productId === initialProductId)
      ? initialProductId
      : "";

  const [selectedProductId, setSelectedProductId] = useState<string>(validInitialProduct);
  const [conversations, setConversations] = useState<readonly AiConversationSummary[]>(
    initialOverview.conversations,
  );
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<readonly AiMessageRecord[]>([]);
  const [loadingConversation, setLoadingConversation] = useState(false);

  const [question, setQuestion] = useState("");
  const [formKey, setFormKey] = useState(0);
  const [sending, setSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [remainingToday, setRemainingToday] = useState(initialOverview.remainingToday);
  const [dailyLimit, setDailyLimit] = useState(initialOverview.dailyLimit);
  const [localDemoMode, setLocalDemoMode] = useState(initialOverview.localDemoMode);

  const latestMessageRef = useRef<HTMLLIElement | null>(null);

  useEffect(() => {
    if (messages.length > 0 && latestMessageRef.current) {
      latestMessageRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [messages.length]);

  const translateKey = (key: string): string => {
    try {
      return t(key as never);
    } catch {
      return t("errors.generic");
    }
  };

  if (!initialOverview.eligible) {
    return (
      <section className="flex flex-col items-start gap-4 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-8">
        <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)]">
          {t("aiTutor.notEligibleTitle")}
        </h2>
        <p className="max-w-[60ch] text-sm leading-6 text-[var(--color-secondary)]">
          {t("aiTutor.notEligibleBody")}
        </p>
        <Link
          href="/cursos"
          className="rounded-[var(--radius-sm)] bg-[var(--color-brand-primary)] px-4 py-2.5 text-sm font-medium text-[var(--color-onbrand)] hover:bg-[var(--color-brand-primary-hover)]"
        >
          {t("aiTutor.exploreCoursesCta")} →
        </Link>
      </section>
    );
  }

  const hasItalian = initialOverview.eligibleProducts.some(
    (p) => p.discipline === "ITALIAN" || p.discipline === "BOTH",
  );
  const hasPortuguese = initialOverview.eligibleProducts.some(
    (p) => p.discipline === "PORTUGUESE" || p.discipline === "BOTH",
  );

  const suggestions: string[] = [];
  if (hasItalian) {
    suggestions.push(
      t("aiTutor.suggestionItalian1"),
      t("aiTutor.suggestionItalian2"),
      t("aiTutor.suggestionItalian3"),
    );
  }
  if (hasPortuguese) {
    suggestions.push(t("aiTutor.suggestionPortuguese1"), t("aiTutor.suggestionPortuguese2"));
  }

  async function handleSelectConversation(conv: AiConversationSummary) {
    setActiveConversationId(conv.id);
    setErrorMessage(null);
    setLoadingConversation(true);
    try {
      const response = await fetch(`/api/ai-tutor/conversations/${conv.id}`);
      const data = (await response.json()) as {
        readonly messages?: readonly AiMessageRecord[];
        readonly error?: { readonly messageKey?: string };
      };
      if (!response.ok || !data.messages) {
        setErrorMessage(translateKey(data.error?.messageKey ?? "errors.generic"));
        return;
      }
      setMessages(data.messages);
    } catch {
      setErrorMessage(t("errors.generic"));
    } finally {
      setLoadingConversation(false);
    }
  }

  function handleStartNewConversation() {
    setActiveConversationId(null);
    setMessages([]);
    setErrorMessage(null);
  }

  async function submitQuestionText(rawText: string, formEl?: HTMLFormElement) {
    const clean = rawText.trim();
    if (clean.length < 2) return;

    setSending(true);
    setErrorMessage(null);
    try {
      const response = await fetch("/api/ai-tutor/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(activeConversationId ? { conversationId: activeConversationId } : {}),
          ...(selectedProductId ? { productId: selectedProductId } : {}),
          message: clean,
          locale,
        }),
      });

      const data = (await response.json()) as ChatTurnResult & {
        readonly error?: { readonly messageKey?: string };
      };

      if (!response.ok) {
        setErrorMessage(translateKey(data.error?.messageKey ?? "errors.generic"));
        return;
      }

      setActiveConversationId(data.conversationId);
      setMessages((prev) => [...prev, data.userMessage, data.assistantMessage]);
      setRemainingToday(data.remainingQuotaToday);
      setDailyLimit(data.dailyLimit);
      setLocalDemoMode(data.localDemoMode);

      setConversations((prev) => {
        const exists = prev.some((c) => c.id === data.conversationId);
        const updatedItem: AiConversationSummary = {
          id: data.conversationId,
          productId: selectedProductId || null,
          discipline:
            initialOverview.eligibleProducts.find((p) => p.productId === selectedProductId)
              ?.discipline ?? "ITALIAN",
          locale,
          title: data.conversationTitle,
          updatedAt: new Date().toISOString(),
        };
        if (exists) {
          return [updatedItem, ...prev.filter((c) => c.id !== data.conversationId)];
        }
        return [updatedItem, ...prev];
      });

      formEl?.reset();
      setQuestion("");
      setFormKey((prev) => prev + 1);
    } catch {
      setErrorMessage(t("errors.generic"));
    } finally {
      setSending(false);
    }
  }

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!validation.validateSubmit(form)) return;
    await submitQuestionText(question, form);
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Faixa de status, contexto de curso e cota */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label
            htmlFor="tutor-course-filter"
            className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]"
          >
            {t("aiTutor.filterLabel")}
          </label>
          <select
            id="tutor-course-filter"
            value={selectedProductId}
            onChange={(e) => setSelectedProductId(e.target.value)}
            className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--color-primary)]"
          >
            <option value="">{t("aiTutor.allMyCourses")}</option>
            {initialOverview.eligibleProducts.map((prod) => (
              <option key={prod.productId} value={prod.productId}>
                {prod.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {localDemoMode ? (
            <span className="rounded-full bg-[var(--color-warning-bg)] px-3 py-1 text-xs font-medium text-[var(--color-warning-text)]">
              {t("aiTutor.localDemoBadge")}
            </span>
          ) : null}
          <span
            data-testid="tutor-quota-badge"
            className="rounded-full bg-[var(--color-subtle)] px-3.5 py-1 text-xs font-medium text-[var(--color-primary)] tabular-nums"
          >
            {t("aiTutor.quotaRemaining", { remaining: remainingToday, limit: dailyLimit })}
          </span>
        </div>
      </div>

      {!initialOverview.tutorAvailable ? (
        <EditorialCallout tone="warning">{t("aiTutor.unavailableNotice")}</EditorialCallout>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* Coluna lateral: Conversas */}
        <aside className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--color-secondary)]">
              {t("aiTutor.conversationsTitle")}
            </h2>
            <button
              type="button"
              onClick={handleStartNewConversation}
              className="rounded-[var(--radius-sm)] bg-[var(--color-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-hairline)]"
            >
              + {t("aiTutor.newConversation")}
            </button>
          </div>

          {conversations.length === 0 ? (
            <p className="text-xs text-[var(--color-secondary)]">{t("aiTutor.noConversationsYet")}</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {conversations.map((conv) => (
                <li key={conv.id}>
                  <button
                    type="button"
                    onClick={() => void handleSelectConversation(conv)}
                    className={`w-full rounded-[var(--radius-sm)] px-3 py-2 text-left text-xs transition-colors ${
                      activeConversationId === conv.id
                        ? "bg-[var(--color-subtle)] font-semibold text-[var(--color-brand-primary)]"
                        : "text-[var(--color-primary)] hover:bg-[var(--color-canvas)]"
                    }`}
                  >
                    <span className="line-clamp-2">{conv.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {/* Área principal da conversa */}
        <section className="flex min-h-[520px] flex-col justify-between gap-6 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-surface)] p-6">
          <div
            aria-live="polite"
            className="flex max-h-[540px] flex-1 flex-col gap-5 overflow-y-auto pr-1"
          >
            {loadingConversation ? (
              <div className="flex flex-col gap-4 py-4" aria-busy="true">
                <div className="jp-skeleton h-16 w-3/4 rounded-[var(--radius-md)]" />
                <div className="jp-skeleton h-28 w-11/12 rounded-[var(--radius-md)]" />
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col gap-5 py-4">
                <div>
                  <h2 className="font-[family-name:var(--font-serif)] text-2xl font-medium text-[var(--color-primary)]">
                    {t("aiTutor.emptyTitle")}
                  </h2>
                  <p className="mt-2 max-w-[64ch] text-sm leading-6 text-[var(--color-secondary)]">
                    {t("aiTutor.emptyBody")}
                  </p>
                </div>

                {suggestions.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]">
                      {t("aiTutor.suggestionsLabel")}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {suggestions.map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          disabled={sending || !initialOverview.tutorAvailable}
                          onClick={() => void submitQuestionText(suggestion)}
                          className="rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] px-3 py-2 text-left text-xs leading-5 text-[var(--color-primary)] hover:border-[var(--color-brand-primary)] hover:text-[var(--color-brand-primary)] disabled:opacity-50"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <ol className="flex flex-col gap-5">
                {messages.map((msg, index) => {
                  const isLatest = index === messages.length - 1;
                  const isUser = msg.role === "USER";
                  return (
                    <li
                      key={msg.id}
                      ref={isLatest ? latestMessageRef : null}
                      tabIndex={isLatest ? -1 : undefined}
                      className={`flex flex-col gap-2 ${isLatest ? "jp-scroll-latest" : ""} ${
                        isUser ? "items-end" : "items-start"
                      }`}
                    >
                      <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--color-secondary)]">
                        {isUser ? t("aiTutor.studentSpeaker") : t("aiTutor.tutorSpeaker")}
                      </span>

                      <div
                        className={`max-w-[70ch] whitespace-pre-wrap rounded-[var(--radius-md)] px-4 py-3 text-sm leading-6 ${
                          isUser
                            ? "bg-[var(--color-brand-primary)] text-[var(--color-onbrand)]"
                            : "border border-[var(--color-hairline)] bg-[var(--color-canvas)] text-[var(--color-primary)]"
                        }`}
                      >
                        {isUser ? msg.content : renderSafeEditorialText(msg.content)}
                      </div>

                      {!isUser && msg.citations.length > 0 ? (
                        <div className="mt-1 flex max-w-[70ch] flex-col gap-1.5 rounded-[var(--radius-sm)] border border-[var(--color-hairline)] bg-[var(--color-subtle)]/50 px-3.5 py-2.5">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--color-brand-secondary)]">
                            {t("aiTutor.sourcesTitle")}
                          </p>
                          <ul className="flex flex-col gap-1 text-xs text-[var(--color-secondary)]">
                            {msg.citations.map((cit, idx) => (
                              <li key={`${cit.documentId}-${cit.sectionLabel}-${idx}`}>
                                <strong className="font-medium text-[var(--color-primary)]">
                                  [{idx + 1}] {cit.documentTitle}
                                </strong>{" "}
                                — {cit.sectionLabel}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {!isUser && !msg.grounded ? (
                        <p className="max-w-[70ch] text-xs text-[var(--color-secondary)]">
                          {t("aiTutor.outsideBaseHint")}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            )}

            {sending ? (
              <div
                aria-busy="true"
                className="flex max-w-[70ch] flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-4"
              >
                <p className="text-xs font-medium text-[var(--color-secondary)]">
                  {t("aiTutor.thinkingLabel")}
                </p>
                <div className="jp-skeleton h-3.5 w-11/12 rounded" />
                <div className="jp-skeleton h-3.5 w-4/5 rounded" />
              </div>
            ) : null}
          </div>

          {errorMessage ? (
            <EditorialCallout tone="danger" role="alert">
              {errorMessage}
            </EditorialCallout>
          ) : null}

          <form
            key={formKey}
            {...validation.formProps}
            noValidate
            onSubmit={(event) => void handleFormSubmit(event)}
            className="flex flex-col gap-2 border-t border-[var(--color-hairline)] pt-4"
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="tutor-question-input"
                className="text-xs font-semibold text-[var(--color-primary)]"
              >
                {t("aiTutor.inputLabel")}
              </label>
              <span className="text-[11px] text-[var(--color-secondary)] tabular-nums">
                {question.length} / 1500
              </span>
            </div>

            <textarea
              id="tutor-question-input"
              rows={3}
              required
              minLength={2}
              maxLength={1500}
              disabled={sending || !initialOverview.tutorAvailable}
              placeholder={t("aiTutor.inputPlaceholder")}
              aria-invalid={validation.ariaInvalid("tutor-question-input")}
              aria-describedby={validation.describedBy(
                "tutor-question-input",
                "tutor-question-error",
              )}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="jp-input"
            />
            <FieldError id="tutor-question-error" message={t("aiTutor.inputValidationError")} />

            <div className="mt-1 flex justify-end">
              <Button
                type="submit"
                disabled={sending || !initialOverview.tutorAvailable || remainingToday <= 0}
              >
                {sending ? t("aiTutor.sendingCta") : t("aiTutor.sendCta")}
              </Button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
