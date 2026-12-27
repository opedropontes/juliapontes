"use client";

import { useTranslations } from "next-intl";
import { useState, type Dispatch, type SetStateAction } from "react";
import {
  AdminActionButton,
  AdminListToolbar,
  AdminPagination,
  EmptyStateCard,
  SegmentedControl,
  useAdminToast,
} from "@/components/admin/ui";
import { Check, EyeOff, MessageSquare } from "lucide-react";
import type { AdminCommentModerationItem } from "@/domain/admin/types";
import type { SupportedLocale } from "@/domain/identity/types";
import { useMemo } from "react";

type CommentFilter = "ALL" | "FLAGGED" | "VISIBLE" | "HIDDEN";

export interface CoursesCommentsPanelProps {
  readonly locale: SupportedLocale;
  readonly comments: readonly AdminCommentModerationItem[];
  readonly setComments: Dispatch<SetStateAction<readonly AdminCommentModerationItem[]>>;
}

/**
 * Aba "Moderação de Dúvidas" de `/admin/cursos`: busca, filtro segmentado por status,
 * paginação e ações de moderar (ocultar/publicar) com resposta opcional.
 *
 * @param props Comentários + setter e locale.
 * @returns Seção com toolbar, filtro segmentado, lista de dúvidas e paginação.
 * @throws Nunca lança — erros de API viram toasts.
 * @example
 * <CoursesCommentsPanel locale={locale} comments={comments} setComments={setComments} />
 */
export function CoursesCommentsPanel({
  locale,
  comments,
  setComments,
}: CoursesCommentsPanelProps) {
  const t = useTranslations();
  const { pushToast } = useAdminToast();

  const flaggedCommentsCount = comments.filter((c) => c.status === "FLAGGED").length;
  const [commentFilter, setCommentFilter] = useState<CommentFilter>("ALL");
  const [commentSearch, setCommentSearch] = useState("");
  const [commentPage, setCommentPage] = useState(1);
  const [commentPageSize, setCommentPageSize] = useState(10);
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});

  const filteredComments = useMemo(() => {
    const q = commentSearch.trim().toLowerCase();
    return comments.filter((c) => {
      if (commentFilter !== "ALL" && c.status !== commentFilter) return false;
      if (q) {
        const hay = `${c.authorName} ${c.courseTitle} ${c.lessonTitle} ${c.body}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [comments, commentFilter, commentSearch]);

  const pagedComments = useMemo(() => {
    const safePage = Math.min(commentPage, Math.max(1, Math.ceil(filteredComments.length / commentPageSize)));
    return filteredComments.slice((safePage - 1) * commentPageSize, safePage * commentPageSize);
  }, [filteredComments, commentPage, commentPageSize]);

  async function handleModerateComment(commentId: string, status: "VISIBLE" | "HIDDEN") {
    const replyBody = (replyMap[commentId] ?? "").trim();
    const res = await fetch(`/api/admin/comments/${commentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        ...(replyBody ? { replyBody } : {}),
      }),
    });
    if (!res.ok) {
      pushToast({ tone: "error", title: t("errors.generic") });
      return;
    }
    const listRes = await fetch(`/api/admin/comments?locale=${locale}`, { cache: "no-store" });
    if (listRes.ok) {
      const listData = (await listRes.json()) as {
        readonly comments?: readonly AdminCommentModerationItem[];
      };
      setComments(listData.comments ?? []);
    }
    setReplyMap((prev) => ({ ...prev, [commentId]: "" }));
    pushToast({ tone: "success", title: t("adminStudio.savedSuccess") });
  }

  return (
        <section className="jp-bento-card overflow-hidden">
          <AdminListToolbar
            searchValue={commentSearch}
            onSearchChange={(val) => {
              setCommentSearch(val);
              setCommentPage(1);
            }}
            searchPlaceholder={t("adminStudio.toolbar.searchPlaceholder")}
            totalCount={filteredComments.length}
            filters={
              <SegmentedControl<CommentFilter>
                label={t("adminStudio.tabComments")}
                value={commentFilter}
                onChange={(next) => {
                  setCommentFilter(next);
                  setCommentPage(1);
                }}
                options={[
                  { value: "ALL", label: t("adminStudio.filterCommentsAll"), badge: comments.length },
                  {
                    value: "FLAGGED",
                    label: t("adminStudio.filterCommentsFlagged"),
                    badge: flaggedCommentsCount,
                  },
                  {
                    value: "VISIBLE",
                    label: t("adminStudio.filterCommentsVisible"),
                    badge: comments.filter((c) => c.status === "VISIBLE").length,
                  },
                  {
                    value: "HIDDEN",
                    label: t("adminStudio.filterCommentsHidden"),
                    badge: comments.filter((c) => c.status === "HIDDEN").length,
                  },
                ]}
              />
            }
          />

          {filteredComments.length === 0 ? (
            <EmptyStateCard
              icon={<MessageSquare className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
              title={t("adminStudio.commentsEmpty")}
              description={t("adminStudio.dashboard.attentionCommentsZero")}
            />
          ) : (
            <>
              <ul className="divide-y divide-[var(--color-hairline)]">
                {pagedComments.map((item) => (
                  <li key={item.id} className="flex flex-col gap-4 p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <p className="text-meta font-semibold uppercase tracking-[0.07em] text-[var(--color-brand-secondary)]">
                          {item.courseTitle}
                        </p>
                        <h2 className="text-block font-semibold text-[var(--color-primary)]">
                          {item.authorName} · {item.lessonTitle}
                        </h2>
                      </div>
                      <span
                        className={`rounded-pill px-2.5 py-0.5 text-meta font-semibold ${
                          item.status === "FLAGGED"
                            ? "bg-[var(--color-warning-bg)] text-[var(--color-warning-text)]"
                            : item.status === "HIDDEN"
                              ? "bg-[var(--color-danger-bg)] text-[var(--color-danger-text)]"
                              : "bg-[var(--color-success-bg)] text-[var(--color-success-text)]"
                        }`}
                      >
                        {item.status === "FLAGGED"
                          ? t("adminStudio.commentStatusFlagged")
                          : item.status === "HIDDEN"
                            ? t("adminStudio.commentStatusHidden")
                            : t("adminStudio.commentStatusVisible")}
                      </span>
                    </div>

                    <blockquote className="max-w-[70ch] border-l-2 border-[var(--admin-border)] bg-[var(--admin-surface-muted)]/55 py-2 pl-4 pr-3 text-body leading-relaxed text-[var(--admin-text)]">
                      {item.body}
                    </blockquote>

                    <div className="flex flex-col gap-1">
                      <label htmlFor={`reply-${item.id}`} className="visually-hidden">
                        {t("adminStudio.replyPlaceholder")}
                      </label>
                      <input
                        id={`reply-${item.id}`}
                        type="text"
                        placeholder={t("adminStudio.replyPlaceholder")}
                        value={replyMap[item.id] ?? ""}
                        onChange={(e) => setReplyMap((p) => ({ ...p, [item.id]: e.target.value }))}
                        className="jp-input"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <AdminActionButton
                        icon={<Check className="h-3.5 w-3.5" />}
                        label={t("adminStudio.approveCommentCta")}
                        tooltip={t("adminStudio.approveCommentCta")}
                        variant="primary"
                        onClick={() => void handleModerateComment(item.id, "VISIBLE")}
                      />
                      <AdminActionButton
                        icon={<EyeOff className="h-3.5 w-3.5" />}
                        label={t("adminStudio.hideCommentCta")}
                        tooltip={t("adminStudio.hideCommentCta")}
                        onClick={() => void handleModerateComment(item.id, "HIDDEN")}
                      />
                    </div>
                  </li>
                ))}
              </ul>
              <AdminPagination
                totalItems={filteredComments.length}
                page={commentPage}
                pageSize={commentPageSize}
                onPageChange={setCommentPage}
                onPageSizeChange={setCommentPageSize}
              />
            </>
          )}
        </section>
  );
}
