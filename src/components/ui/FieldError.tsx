export interface FieldErrorProps {
  /** Id único referenciado pelo `aria-describedby` do campo (obrigatório para leitores de tela). */
  readonly id: string;
  readonly message: string;
}

/**
 * Mensagem inline de erro associada a um campo `.jp-input` ou `.jp-input-group`.
 * É exibida via CSS quando o campo entra em `:user-invalid` ou `aria-invalid="true"`, e o
 * formulário deve ligar o campo ao erro com `aria-invalid` (via estado) + `aria-describedby`
 * apontando para este `id` — assim o leitor de tela anuncia o erro ao focar o campo.
 *
 * @param props `id` estável do erro (usado em `aria-describedby`) e `message` traduzida.
 * @returns Parágrafo com ícone decorativo (`aria-hidden`) e o texto do erro.
 *
 * @example
 * <input
 *   id="login-email"
 *   aria-invalid={validation.ariaInvalid("login-email")}
 *   aria-describedby={validation.describedBy("login-email", "login-email-error", "login-email-hint")}
 * />
 * <FieldError id="login-email-error" message={t("forms.validation.emailInvalid")} />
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
