/**
 * Temporização do auto-dismiss dos toasts do Estúdio Administrativo (issue #150 · UX-23):
 * countdown **pausável** (hover/foco do card) e política de auto-dismiss (erros e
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
  /** Congela o tempo restante (idempotente: pausar de novo não altera o saldo). */
  pause(): void;
  /** Retoma a contagem com o saldo restante (idempotente: já correndo é no-op). */
  resume(): void;
  /** Cancela de vez: o callback nunca dispara e as chamadas seguintes são no-op. */
  clear(): void;
}

/**
 * Decide se um toast pode se auto-dispensar após `ADMIN_TOAST_AUTO_DISMISS_MS`.
 *
 * Erros (`error`) nunca se auto-dispensam — precisam de leitura e ação do usuário. Com
 * `prefers-reduced-motion: reduce` o toast também permanece até o fechamento explícito: sem a
 * transição de saída (desligada no CSS), o sumiço abrupto é desorientador.
 *
 * @param input Tom do toast e se o usuário prefere movimento reduzido.
 * @returns `true` para `success`/`info` com movimento normal; `false` para `error` ou reduced motion.
 * @throws Nunca lança.
 * @example
 * shouldAutoDismissToast({ tone: "success", reducedMotion: false }); // => true
 * shouldAutoDismissToast({ tone: "error", reducedMotion: false }); // => false
 * shouldAutoDismissToast({ tone: "info", reducedMotion: true }); // => false
 */
export function shouldAutoDismissToast({
  tone,
  reducedMotion,
}: ToastAutoDismissInput): boolean {
  return tone !== "error" && !reducedMotion;
}

/**
 * Agenda `onTimeout` para daqui a `durationMs`, com contagem que pode ser pausada e retomada
 * sem reiniciar o saldo.
 *
 * `pause()` cancela o `setTimeout` e desconta só o tempo decorrido; `resume()` re-arma com o
 * saldo restante; `clear()` cancela em definitivo. O callback dispara no máximo uma vez.
 *
 * @param onTimeout Callback disparado uma única vez ao fim do saldo.
 * @param durationMs Duração total do countdown em milissegundos (valores negativos viram 0).
 * @returns Controles `pause()`, `resume()` e `clear()` do countdown.
 * @throws Nunca lança.
 * @example
 * const timer = createPausableTimeout(() => dismissToast(id), 5000);
 * timer.pause();  // mouseenter/focusin no card
 * timer.resume(); // mouseleave/focusout
 * timer.clear();  // unmount ou fechamento manual
 */
export function createPausableTimeout(
  onTimeout: () => void,
  durationMs: number,
): PausableTimeout {
  let remainingMs = Math.max(0, durationMs);
  let startedAt: number | null = null;
  let handle: ReturnType<typeof setTimeout> | null = null;
  let finished = false;

  const arm = (): void => {
    startedAt = Date.now();
    handle = setTimeout(() => {
      handle = null;
      startedAt = null;
      finished = true;
      remainingMs = 0;
      onTimeout();
    }, remainingMs);
  };

  const pause = (): void => {
    if (finished || startedAt === null) return;
    if (handle !== null) {
      clearTimeout(handle);
      handle = null;
    }
    remainingMs = Math.max(0, remainingMs - (Date.now() - startedAt));
    startedAt = null;
  };

  const resume = (): void => {
    if (finished || startedAt !== null) return;
    arm();
  };

  const clear = (): void => {
    finished = true;
    remainingMs = 0;
    startedAt = null;
    if (handle !== null) {
      clearTimeout(handle);
      handle = null;
    }
  };

  arm();

  return { pause, resume, clear };
}
