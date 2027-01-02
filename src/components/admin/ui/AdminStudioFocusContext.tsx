"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

export interface AdminStudioFocusContextValue {
  readonly focusMode: boolean;
  readonly setFocusMode: (next: boolean) => void;
}

const AdminStudioFocusContext = createContext<AdminStudioFocusContextValue>({
  focusMode: false,
  setFocusMode: () => {},
});

/**
 * Controla o Modo Estúdio Expandido dentro do `AdminStudioFrame`:
 * ao abrir o editor de conteúdo ou construtor de cursos, oculta o cabeçalho
 * da página (título, subtítulo e utilidades) e recolhe a barra lateral para
 * apenas ícones (`72px`), devolvendo todo o espaço vertical e horizontal ao editor.
 */
export function AdminStudioFocusProvider({ children }: { readonly children: ReactNode }) {
  const [focusMode, setFocusMode] = useState(false);
  return (
    <AdminStudioFocusContext.Provider value={{ focusMode, setFocusMode }}>
      {children}
    </AdminStudioFocusContext.Provider>
  );
}

export function useAdminStudioFocus(): AdminStudioFocusContextValue {
  return useContext(AdminStudioFocusContext);
}
