import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";

export interface AdminBreadcrumbItem {
  readonly label: string;
  readonly href?: string;
}

export interface AdminBreadcrumbProps {
  readonly ariaLabel: string;
  readonly items: readonly AdminBreadcrumbItem[];
  readonly className?: string;
}

/**
 * Trilha de navegação leve do Estúdio Administrativo.
 */
export function AdminBreadcrumb({
  ariaLabel,
  items,
  className = "",
}: AdminBreadcrumbProps) {
  return (
    <nav aria-label={ariaLabel} className={className}>
      <ol className="flex flex-wrap items-center gap-1 text-meta font-medium text-[var(--admin-text-muted)]">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="inline-flex items-center gap-1">
              {index > 0 ? (
                <ChevronRight
                  className="h-3.5 w-3.5 text-[var(--admin-text-muted)]/70"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              ) : null}
              {!isLast && item.href ? (
                <Link
                  href={item.href}
                  className="inline-flex min-h-control-sm items-center rounded-control px-1 hover:bg-[var(--admin-surface-muted)] hover:text-[var(--admin-text)]"
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-current={isLast ? "page" : undefined}
                  className="inline-flex min-h-control-sm items-center px-1 font-medium text-[var(--admin-text)]"
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
