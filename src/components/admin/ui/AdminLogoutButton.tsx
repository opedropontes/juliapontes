"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

export interface AdminLogoutButtonProps {
  readonly label: string;
  readonly className?: string;
}

/**
 * Botão "Sair" do Estúdio Administrativo: chama `POST /api/auth/logout`
 * (rota existente que revoga a sessão e limpa o cookie) e volta ao login do locale atual.
 */
export function AdminLogoutButton({ label, className }: AdminLogoutButtonProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function handleLogout() {
    setPending(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/entrar");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => {
        void handleLogout();
      }}
      disabled={pending}
      aria-label={label}
      title={label}
      className={
        className ??
        "inline-flex min-h-control-md w-full cursor-pointer items-center justify-center gap-1.5 rounded-control border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2 text-meta font-medium text-[var(--admin-text)] transition-colors hover:bg-[var(--admin-surface-muted)] disabled:opacity-60"
      }
    >
      <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span className="truncate">{label}</span>
    </button>
  );
}
