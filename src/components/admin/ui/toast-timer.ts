// Esqueleto RED (UX-23): mantém o comportamento atual — timer sem pausa e sem reduced motion;
// a implementação vem no commit feat.

/**
 * Temporização do auto-dismiss dos toasts do Estúdio Administrativo (issue #150 · UX-23):
 * countdown pausável (hover/foco do card) e política de auto-dismiss (erros e
 * `prefers-reduced-motion: reduce` ficam visíveis até o fechamento explícito).
 */

/** Duração do auto-dismiss dos toasts com `tone` `success`/`info` (ms). */
export const ADMIN_TOAST_AUTO_DISMISS_MS = 5000;

/** Media query de `prefers-reduced-motion` consultada pelo `AdminToastProvider`. */
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Tom do toast considerado pela política de auto-dismiss. */
export type ToastAutoDismissTone = "success" | "error" | "info";

/** Entrada da política de auto-dismiss de um toast. */
export interface ToastAutoDismissInput {
  /** Tom do toast (`error` nunca se auto-dispensa). */
  readonly tone: ToastAutoDismissTone;
  /** `true` quando o usuário prefere movimento reduzido (`prefers-reduced-motion: reduce`). */
  readonly reducedMotion: boolean;
}

/** Countdown pausável criado por {@link createPausableTimeout}. */
export interface PausableTimeout {
  /** Congela o tempo restante (idempotente). */
  pause(): void;
  /** Retoma a contagem com o saldo restante (idempotente). */
  resume(): void;
  /** Cancela de vez: o callback nunca dispara e as chamadas seguintes são no-op. */
  clear(): void;
}

/**
 * Decide se um toast pode se auto-dispensar após `ADMIN_TOAST_AUTO_DISMISS_MS`.
 *
 * @param input Tom do toast e se o usuário prefere movimento reduzido.
 * @returns `true` quando o toast pode se auto-dispensar; `false` para erros ou reduced motion.
 * @throws Nunca lança.
 * @example
 * shouldAutoDismissToast({ tone: "success", reducedMotion: false }); // => true
 * shouldAutoDismissToast({ tone: "error", reducedMotion: false }); // => false
 */
export function shouldAutoDismissToast({ tone }: ToastAutoDismissInput): boolean {
  return tone !== "error";
}

/**
 * Agenda `onTimeout` para daqui a `durationMs`, com contagem que pode ser pausada e retomada
 * sem reiniciar o saldo.
 *
 * @param onTimeout Callback disparado uma única vez ao fim do saldo.
 * @param durationMs Duração total do countdown em milissegundos.
 * @returns Controles `pause()`, `resume()` e `clear()` do countdown.
 * @throws Nunca lança.
 * @example
 * const timer = createPausableTimeout(() => dismissToast(id), 5000);
 * timer.pause(); // hover/foco no card
 * timer.resume(); // saiu do card
 */
export function createPausableTimeout(onTimeout: () => void, durationMs: number): PausableTimeout {
  const handle = setTimeout(onTimeout, durationMs);
  return {
    pause: () => undefined,
    resume: () => undefined,
    clear: () => clearTimeout(handle),
  };
}
