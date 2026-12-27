"use client";

const THEME_INIT_CODE =
  "(function(){try{var t=localStorage.getItem('jp-theme');if(t==='claro'||t==='sepia'||t==='escuro'){document.documentElement.setAttribute('data-theme',t);var m=document.querySelector('meta[name=\"color-scheme\"]');if(m){m.content=t==='escuro'?'dark':'light';}}}catch(e){}})();";

export interface ThemeInitScriptProps {
  /** Nonce da CSP da requisição (sem ele o navegador bloqueia o script inline). */
  readonly nonce?: string;
}

/**
 * Script inline executado de forma síncrona durante o parse inicial do HTML
 * para aplicar o tema salvo (`claro`, `sepia` ou `escuro`) antes da primeira
 * pintura (zero FOUC).
 *
 * No servidor emite `type="text/javascript"`; no cliente emite `type="text/plain"`
 * (padrão oficial do Next.js 16 / React 19 para evitar avisos de `<script>`
 * durante hidratação e navegações client-side).
 *
 * @param props.nonce Nonce da CSP gerada por requisição no proxy.
 * @returns Elemento `<script>` inline com o nonce da requisição.
 * @throws Nunca lança.
 *
 * @example
 * <ThemeInitScript nonce={(await headers()).get("x-nonce") ?? undefined} />
 */
export function ThemeInitScript({ nonce }: ThemeInitScriptProps) {
  return (
    <script
      nonce={nonce}
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: THEME_INIT_CODE }}
    />
  );
}
