/**
 * Padrão rigoroso de e-mail compatível com HTML5 `pattern` (modo Unicode `v`) e tempo linear O(n).
 * Complementa `type="email"` (que aceita `usuario@servidor` sem TLD) exigindo domínio válido
 * com ponto e extensão de 2 a 63 letras (ex.: `nome@exemplo.com`, `aluno@usp.br`).
 */
export const STRICT_EMAIL_HTML_PATTERN =
  "[a-zA-Z0-9_%+\\-]+(?:\\.[a-zA-Z0-9_%+\\-]+)*@[a-zA-Z0-9](?:[a-zA-Z0-9\\-]{0,61}[a-zA-Z0-9])?(?:\\.[a-zA-Z0-9](?:[a-zA-Z0-9\\-]{0,61}[a-zA-Z0-9])?)*\\.[a-zA-Z]{2,63}";

/**
 * Valida um formulário HTML5 na submissão sem exibir balões nativos do navegador (`noValidate`),
 * ativando os estados inline `.jp-field-error` integrados à UI e movendo o foco ao 1º campo inválido
 * (Modern Web Guidance — Forms & Accessibility).
 */
export function validateFormOnSubmit(form: HTMLFormElement): boolean {
  const valid = form.checkValidity();
  if (!valid) {
    form.setAttribute("data-submitted", "true");
    const firstInvalid = form.querySelector<HTMLElement>(":invalid");
    firstInvalid?.focus();
    return false;
  }

  form.removeAttribute("data-submitted");
  return true;
}
