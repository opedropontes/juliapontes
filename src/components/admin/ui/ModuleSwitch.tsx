"use client";

export interface ModuleSwitchProps {
  readonly checked: boolean;
  readonly onChange: (nextChecked: boolean) => void;
  readonly label: string;
  readonly statusText?: string;
  readonly disabled?: boolean;
}

/**
 * Interruptor tátil acessível (`role="switch"`) para ligar/desligar módulos
 * e integrações com área de toque >= 44px.
 */
export function ModuleSwitch({
  checked,
  onChange,
  label,
  statusText,
  disabled = false,
}: ModuleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onChange(!checked);
      }}
      className="group inline-flex min-h-control-lg cursor-pointer items-center gap-2.5 rounded-pill pr-1 text-meta font-medium text-[var(--admin-text-muted)] transition-colors disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-pill border transition-colors ${
          checked
            ? "border-[var(--admin-positive)] bg-[var(--admin-positive)]"
            : "border-[var(--admin-border-strong)] bg-[var(--admin-surface-muted)] group-hover:border-[var(--admin-text-muted)]"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-pill shadow-sm transition-transform ${
            checked
              ? "translate-x-5 bg-[var(--admin-on-accent)]"
              : "translate-x-1 bg-[var(--admin-text-muted)]"
          }`}
        />
      </span>
      {statusText ? (
        <span
          className={
            checked
              ? "font-semibold text-[var(--admin-positive)]"
              : "text-[var(--admin-text-muted)]"
          }
        >
          {statusText}
        </span>
      ) : null}
    </button>
  );
}
