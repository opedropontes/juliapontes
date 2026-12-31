// Spec: docs/specs/0016-ux-23-toast-pausa-hover-foco.md
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next-intl", async () => {
  const { default: pt } = await import("../../messages/pt.json");
  const lookup = (path: string): string => {
    let node: unknown = pt;
    for (const part of path.split(".")) {
      if (typeof node !== "object" || node === null) return path;
      node = (node as Record<string, unknown>)[part];
    }
    return typeof node === "string" ? node : path;
  };
  return {
    useTranslations:
      (namespace?: string) =>
      (key: string): string =>
        lookup(namespace ? `${namespace}.${key}` : key),
  };
});

import { AdminToastProvider } from "@/components/admin/ui/AdminToast";
import {
  ADMIN_TOAST_AUTO_DISMISS_MS,
  REDUCED_MOTION_QUERY,
  createPausableTimeout,
  shouldAutoDismissToast,
} from "@/components/admin/ui/toast-timer";

/**
 * Guarda do auto-dismiss pausável dos toasts do Estúdio (issue #150 · auditoria UX v3, §3 UX-23):
 * o countdown de 5 s vive num módulo puro (`toast-timer.ts`) com `pause()`/`resume()` que
 * preservam o saldo e `clear()`; o `AdminToastCard` pausa em `mouseenter`/`focusin` e retoma em
 * `mouseleave`/`focusout` (só quando o ponteiro não está sobre o card nem o foco segue dentro),
 * e com `prefers-reduced-motion: reduce` o toast não se auto-dispensa.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const ADMIN_TOAST_PATH = join(ROOT, "src/components/admin/ui/AdminToast.tsx");
const DESIGN_SYSTEM_PATH = join(ROOT, "docs/design/design-system.md");
const ADMIN_TOAST_SOURCE = readFileSync(ADMIN_TOAST_PATH, "utf8");

interface JsxElementInfo {
  readonly tag: string;
  readonly attrs: ReadonlyMap<string, string>;
}

/** Lê os atributos imediatos de cada elemento JSX do documento (literal → texto; expressão → fonte). */
function readJsxElements(source: string, fileName: string): JsxElementInfo[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: JsxElementInfo[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const opening = ts.isJsxElement(node) ? node.openingElement : node;
      const attrs = new Map<string, string>();
      for (const prop of opening.attributes.properties) {
        if (!ts.isJsxAttribute(prop)) continue;
        const name = prop.name.getText(sf);
        const init = prop.initializer;
        if (!init) attrs.set(name, "");
        else if (ts.isStringLiteral(init)) attrs.set(name, init.text);
        else attrs.set(name, init.getText(sf));
      }
      out.push({ tag: opening.tagName.getText(sf), attrs });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

describe("UX-23 — auto-dismiss pausável dos toasts do Estúdio", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("FR-001: constante e política de auto-dismiss", () => {
    it("FR-001: mantém a duração de 5000 ms e a media query de reduced motion", () => {
      expect(ADMIN_TOAST_AUTO_DISMISS_MS).toBe(5000);
      expect(REDUCED_MOTION_QUERY).toBe("(prefers-reduced-motion: reduce)");
    });

    it("FR-001: shouldAutoDismissToast — error nunca; success/info não com reduced motion", () => {
      expect(shouldAutoDismissToast({ tone: "success", reducedMotion: false })).toBe(true);
      expect(shouldAutoDismissToast({ tone: "info", reducedMotion: false })).toBe(true);
      expect(shouldAutoDismissToast({ tone: "error", reducedMotion: false })).toBe(false);
      expect(shouldAutoDismissToast({ tone: "success", reducedMotion: true })).toBe(false);
      expect(shouldAutoDismissToast({ tone: "info", reducedMotion: true })).toBe(false);
      expect(shouldAutoDismissToast({ tone: "error", reducedMotion: true })).toBe(false);
    });
  });

  describe("FR-001 / FR-003: createPausableTimeout com timers falsos", () => {
    it("FR-001: dispara uma única vez ao fim da duração e nunca de novo depois", () => {
      const onTimeout = vi.fn();
      createPausableTimeout(onTimeout, 5000);

      vi.advanceTimersByTime(4999);
      expect(onTimeout).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(onTimeout).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(60_000);
      expect(onTimeout).toHaveBeenCalledTimes(1);
    });

    it("FR-003: pause() inibe o disparo por 10 s e resume() completa apenas o saldo restante", () => {
      const onTimeout = vi.fn();
      const timer = createPausableTimeout(onTimeout, 5000);

      vi.advanceTimersByTime(2000); // restam 3000
      timer.pause();
      vi.advanceTimersByTime(10_000); // pausado: nada dispara
      expect(onTimeout).not.toHaveBeenCalled();

      timer.resume();
      vi.advanceTimersByTime(2999);
      expect(onTimeout).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(onTimeout).toHaveBeenCalledTimes(1);
    });

    it("FR-003: pausas e retomadas múltiplas acumulam o saldo sem reiniciar a duração", () => {
      const onTimeout = vi.fn();
      const timer = createPausableTimeout(onTimeout, 5000);

      vi.advanceTimersByTime(1000); // restam 4000
      timer.pause();
      vi.advanceTimersByTime(3000);
      timer.resume();
      vi.advanceTimersByTime(2000); // restam 2000
      timer.pause();
      vi.advanceTimersByTime(9000);
      timer.resume();
      vi.advanceTimersByTime(1999);
      expect(onTimeout).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(onTimeout).toHaveBeenCalledTimes(1);
    });

    it("FR-001 / FR-003: pause() e resume() são idempotentes (não descontam duas vezes nem reiniciam)", () => {
      const onTimeout = vi.fn();
      const timer = createPausableTimeout(onTimeout, 5000);

      vi.advanceTimersByTime(1500); // restam 3500
      timer.pause();
      timer.pause(); // no-op
      vi.advanceTimersByTime(1000);
      timer.resume();
      timer.resume(); // no-op: já correndo, não volta aos 5000
      vi.advanceTimersByTime(2000);
      expect(onTimeout).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1500);
      expect(onTimeout).toHaveBeenCalledTimes(1);
    });

    it("FR-001: clear() cancela de vez e pause()/resume() posteriores são no-op", () => {
      const onTimeout = vi.fn();
      const timer = createPausableTimeout(onTimeout, 5000);

      vi.advanceTimersByTime(1000);
      timer.clear();
      vi.advanceTimersByTime(20_000);
      expect(onTimeout).not.toHaveBeenCalled();

      timer.resume();
      timer.pause();
      vi.advanceTimersByTime(20_000);
      expect(onTimeout).not.toHaveBeenCalled();
    });

    it("FR-001: resume() depois do disparo não re-arma o callback", () => {
      const onTimeout = vi.fn();
      const timer = createPausableTimeout(onTimeout, 1000);

      vi.advanceTimersByTime(1000);
      expect(onTimeout).toHaveBeenCalledTimes(1);
      timer.resume();
      vi.advanceTimersByTime(5000);
      expect(onTimeout).toHaveBeenCalledTimes(1);
    });
  });

  describe("FR-002 / FR-003: fiação do AdminToast", () => {
    it("FR-002: o card do toast declara os quatro handlers de pausa/retomada", () => {
      const card = readJsxElements(ADMIN_TOAST_SOURCE, ADMIN_TOAST_PATH).find(
        (element) => element.attrs.get("className") === "jp-admin-toast-item",
      );
      expect(card, "AdminToastCard sem o div.jp-admin-toast-item").toBeDefined();
      for (const handler of ["onMouseEnter", "onMouseLeave", "onFocus", "onBlur"]) {
        expect(card!.attrs.get(handler), `card do toast sem ${handler}`).toBeTruthy();
      }
    });

    it("FR-002: o pushToast não agenda setTimeout; o timer vem de createPausableTimeout no card", () => {
      expect(ADMIN_TOAST_SOURCE).not.toMatch(/\bsetTimeout\s*\(/u);
      expect(ADMIN_TOAST_SOURCE).toContain("createPausableTimeout(");
      expect(ADMIN_TOAST_SOURCE).toContain("ADMIN_TOAST_AUTO_DISMISS_MS");
      expect(ADMIN_TOAST_SOURCE).toMatch(/matchMedia\(\s*REDUCED_MOTION_QUERY\s*\)/u);
      expect(ADMIN_TOAST_SOURCE).toContain("shouldAutoDismissToast(");
      expect(ADMIN_TOAST_SOURCE).toMatch(/if\s*\(!autoDismiss\)\s*return;/u);
      expect(ADMIN_TOAST_SOURCE).toMatch(/return\s*\(\)\s*=>\s*\{[\s\S]*?\.clear\(\)/u);
    });

    it("FR-002: o resume só acontece quando o ponteiro saiu (:hover) e o foco não está no card", () => {
      expect(ADMIN_TOAST_SOURCE).toContain(":hover");
      expect(ADMIN_TOAST_SOURCE).toContain("document.activeElement");
      expect(ADMIN_TOAST_SOURCE).toContain("relatedTarget");
      expect(ADMIN_TOAST_SOURCE).toMatch(/\.pause\(\)/u);
      expect(ADMIN_TOAST_SOURCE).toMatch(/\.resume\(\)/u);
    });

    it("FR-002 / FR-003: SSR da região de toasts mantém role=region nomeada, aria-live e popover", () => {
      const html = renderToStaticMarkup(
        createElement(AdminToastProvider, null, createElement("p", null, "Conteúdo")),
      );
      expect(html).toContain('role="region"');
      expect(html).toContain('aria-label="Notificações do painel"');
      expect(html).toContain('aria-live="polite"');
      expect(html).toContain('aria-atomic="true"');
      expect(html).toContain('popover="manual"');
      expect(html).toContain("jp-admin-toast-region");
    });
  });

  describe("FR-005: regra registrada no design system", () => {
    it("FR-005: DS §9 registra UX-23 (pausa em hover/focus-within, retomada e reduced motion) e cita os testes", () => {
      const ds = readFileSync(DESIGN_SYSTEM_PATH, "utf8");
      expect(ds).toContain("UX-23");
      expect(ds).toContain("focus-within");
      expect(ds).toContain("mouseleave");
      expect(ds).toContain("prefers-reduced-motion: reduce");
      expect(ds).toContain("tests/unit/ux-23-toast-pause.test.ts");
      expect(ds).toContain("tests/e2e/admin-toast-pause.spec.ts");
    });
  });
});
