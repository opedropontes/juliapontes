export interface FieldErrorProps {
  readonly id?: string;
  readonly message: string;
}

/**
 * Mensagem inline de erro associada a um campo `.jp-input` ou `.jp-input-group`.
 * Exibida automaticamente via CSS quando o campo entra em `:user-invalid` ou `aria-invalid="true"`,
 * garantindo que o erro nunca dependa apenas de cor (WCAG 1.4.1 + Modern Web Guidance).
 */
export function FieldError({ id, message }: FieldErrorProps) {
  return (
    <p id={id} className="jp-field-error">
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="mt-0.5 shrink-0"
      >
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.75" />
        <path
          d="M12 8v5m0 3.25h.01"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
      <span>{message}</span>
    </p>
  );
}
