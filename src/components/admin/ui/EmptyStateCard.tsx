import type { ReactNode } from "react";

export interface EmptyStateCardProps {
  readonly icon: ReactNode;
  readonly title: string;
  readonly description: string;
  readonly action?: ReactNode;
}

/**
 * Estado vazio acolhedor e orientativo para listas do Estúdio Administrativo.
 */
export function EmptyStateCard({
  icon,
  title,
  description,
  action,
}: EmptyStateCardProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-10 text-center">
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-pill bg-[var(--admin-surface-muted)] text-[var(--admin-accent)]">
        {icon}
      </span>
      <div className="max-w-[44ch] space-y-1">
        <p className="text-body font-semibold text-[var(--admin-text)]">{title}</p>
        <p className="text-meta leading-relaxed text-[var(--admin-text-muted)]">{description}</p>
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}
