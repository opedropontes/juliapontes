"use client";

import { ArrowLeft, RotateCcw, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { AdminActionButton } from "./AdminActionButton";

export interface AdminTrashToggleProps {
  readonly showingTrash: boolean;
  readonly onToggle: () => void;
  readonly trashCount?: number;
  readonly loading?: boolean;
}

/**
 * Alternador padronizado de Lixeira (Soft Delete) para listas do Admin Studio.
 */
export function AdminTrashToggle({
  showingTrash,
  onToggle,
  trashCount,
  loading = false,
}: AdminTrashToggleProps) {
  const t = useTranslations("adminStudio.trash");
  const label = showingTrash
    ? t("backToActiveCta")
    : typeof trashCount === "number" && trashCount > 0
      ? `${t("viewTrashCta")} (${trashCount})`
      : t("viewTrashCta");

  return (
    <AdminActionButton
      icon={
        showingTrash ? (
          <ArrowLeft className="h-3.5 w-3.5" />
        ) : (
          <Trash2 className="h-3.5 w-3.5" />
        )
      }
      label={label}
      tooltip={showingTrash ? t("backToActiveTooltip") : t("viewTrashTooltip")}
      variant={showingTrash ? "primary" : "outline"}
      disabled={loading}
      onClick={onToggle}
    />
  );
}

export interface AdminRestoreButtonProps {
  readonly itemLabel?: string;
  readonly loading?: boolean;
  readonly onRestore: () => void;
}

/**
 * Botão padronizado de restauração de item excluído (Lixeira).
 */
export function AdminRestoreButton({
  itemLabel,
  loading = false,
  onRestore,
}: AdminRestoreButtonProps) {
  const t = useTranslations("adminStudio.trash");
  const tooltip = itemLabel ? `${t("restoreCta")}: ${itemLabel}` : t("restoreTooltip");
  return (
    <AdminActionButton
      icon={<RotateCcw className="h-3.5 w-3.5" />}
      label={t("restoreCta")}
      tooltip={tooltip}
      variant="primary"
      disabled={loading}
      onClick={onRestore}
    />
  );
}
