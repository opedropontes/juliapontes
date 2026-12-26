"use client";

const THEME_INIT_CODE =
  "(function(){try{var t=localStorage.getItem('jp-theme');if(t==='claro'||t==='sepia'||t==='escuro'){document.documentElement.setAttribute('data-theme',t);var m=document.querySelector('meta[name=\"color-scheme\"]');if(m){m.content=t==='escuro'?'dark':'light';}}}catch(e){}})();";

/**
 * Script inline executado de forma síncrona durante o parse inicial do HTML
 * para aplicar o tema salvo (`claro`, `sepia` ou `escuro`) antes da primeira
 * pintura (zero FOUC).
 *
 * No servidor emite `type="text/javascript"`; no cliente emite `type="text/plain"`
 * (padrão oficial do Next.js 16 / React 19 para evitar avisos de `<script>`
 * durante hidratação e navegações client-side).
 */
export function ThemeInitScript() {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: THEME_INIT_CODE }}
    />
  );
}
