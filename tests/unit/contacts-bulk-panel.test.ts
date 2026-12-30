import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";
import type { AdminPagedListHook } from "@/components/admin/ui/useAdminPagedList";
import type { AdminContactMessageRecord, AdminPagedResult } from "@/domain/admin/types";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string, values?: Record<string, unknown>) => {
    const full = namespace ? `${namespace}.${key}` : key;
    return values ? `${full}|${JSON.stringify(values)}` : full;
  },
  useLocale: () => "pt",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt/admin/mensagens",
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children }: { readonly children?: unknown }) => children ?? null,
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/pt/admin/mensagens",
}));

import { AdminToastProvider } from "@/components/admin/ui/AdminToast";
import { CommercialContactsPanel } from "@/components/admin/commercial/CommercialContactsPanel";

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const PANEL_PATH = "src/components/admin/commercial/CommercialContactsPanel.tsx";

const MSG_ALFA: AdminContactMessageRecord = {
  id: "01950700-0000-7000-8000-000000000001",
  name: "Aluna E2E",
  email: "aluna@juliapontes.test",
  locale: "pt",
  subject: "Mensagem E2E Alfa",
  message: "Corpo alfa",
  readAt: null,
  readByUserId: null,
  createdAt: "2026-12-29T12:00:00.000Z",
};

const MSG_BETA: AdminContactMessageRecord = {
  ...MSG_ALFA,
  id: "01950700-0000-7000-8000-000000000002",
  subject: "Mensagem E2E Beta",
  message: "Corpo beta",
  createdAt: "2026-12-29T12:01:00.000Z",
};

function listOf(
  items: readonly AdminContactMessageRecord[],
): AdminPagedListHook<AdminContactMessageRecord> {
  const data: AdminPagedResult<AdminContactMessageRecord> = {
    items,
    total: items.length,
    page: 1,
    pageSize: 20,
  };
  return { data, loading: false, error: false, reload: vi.fn() };
}

function renderPanel(items: readonly AdminContactMessageRecord[]): string {
  return renderToStaticMarkup(
    createElement(
      AdminToastProvider,
      null,
      createElement(CommercialContactsPanel, {
        contactsList: listOf(items),
        contactSearch: "",
        setContactSearch: () => undefined,
        contactPage: 1,
        setContactPage: () => undefined,
        contactPageSize: 20,
        setContactPageSize: () => undefined,
        locale: "pt",
      }),
    ),
  );
}

function readPanelSource(): string {
  return readFileSync(join(REPO_ROOT, PANEL_PATH), "utf8");
}

describe("Mensagens — seleção múltipla no painel (Fase C2, #123)", () => {
  it("renderiza 'selecionar todos' na toolbar e um checkbox acessível por linha", () => {
    const html = renderPanel([MSG_ALFA, MSG_BETA]);

    // 1 checkbox de "selecionar todos" + 1 checkbox por mensagem visível
    expect(html.match(/type="checkbox"/gu) ?? []).toHaveLength(3);
    expect(html).toContain('aria-label="adminStudio.bulk.selectAll"');

    const rows = html.split("<li ").slice(1);
    const alfaRow = rows.find((row) => row.includes("Mensagem E2E Alfa"));
    const betaRow = rows.find((row) => row.includes("Mensagem E2E Beta"));
    for (const [row, subject] of [
      [alfaRow, "Mensagem E2E Alfa"],
      [betaRow, "Mensagem E2E Beta"],
    ] as const) {
      expect(row, `linha de "${subject}" precisa existir`).toBeDefined();
      expect(row).toContain('type="checkbox"');
      expect(row).toContain(`aria-label="adminStudio.bulk.selectRow: ${subject}"`);
    }
  });

  it("sem mensagens visíveis não renderiza checkbox de seleção (estado vazio intacto)", () => {
    const html = renderPanel([]);

    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain("adminStudio.bulk.selectAll");
    expect(html).toContain("adminStudio.emptyContacts");
  });

  it("fonte: usa useBulkSelection(visibleIds) e 'selecionar todos' com estado indeterminado", () => {
    const source = readPanelSource();

    expect(source.trimStart().startsWith('"use client";')).toBe(true);
    expect(source).toContain("useBulkSelection");
    expect(source).toContain("visibleIds");
    expect(source).toContain("const sel = useBulkSelection(visibleIds)");
    expect(source).toContain("<BulkCheckbox");
    expect(source).toContain("checked={sel.allSelected}");
    expect(source).toContain("indeterminate={sel.count > 0 && !sel.allSelected}");
    expect(source).toContain("onChange={sel.toggleAll}");
    expect(source).toContain("checked={sel.isSelected(msg.id)}");
    expect(source).toContain("onChange={() => sel.toggle(msg.id)}");
  });

  it("fonte: BulkActionsBar chama POST /api/admin/contacts/bulk, desabilita no request, dá toast, limpa e atualiza lista + shell", () => {
    const source = readPanelSource();

    expect(source).toContain("<BulkActionsBar count={sel.count} onClear={sel.clear}>");
    expect(source).toContain('"/api/admin/contacts/bulk"');
    expect(source).toContain('method: "POST"');
    expect(source).toContain("ids: sel.selectedIds");
    expect(source).toContain('"mark_read"');
    expect(source).toContain('"mark_unread"');
    expect(source).toContain("disabled={bulkBusy}");
    // toasts reusam as keys existentes de adminStudio.contacts.*
    expect(source).toContain("adminStudio.contacts.markedRead");
    expect(source).toContain("adminStudio.contacts.markedUnread");
    expect(source).toContain("adminStudio.contacts.markRead");
    expect(source).toContain("adminStudio.contacts.markUnread");
    // pós-sucesso: limpa seleção, recarrega a lista e refresca o shell (chip de não lidas)
    expect(source).toContain("sel.clear()");
    expect(source).toContain("contactsList.reload()");
    expect(source).toContain("router.refresh()");
    expect(source).toContain('from "next/navigation"');
    expect(source).toContain("useRouter");
  });
});

describe("i18n de Mensagens — reuso de keys existentes em PT-BR e IT (Fase C2, #123)", () => {
  type Studio = {
    contacts: Record<string, string>;
    bulk: Record<string, string>;
  };
  const ptStudio = (ptMessages as { adminStudio: Studio }).adminStudio;
  const itStudio = (itMessages as { adminStudio: Studio }).adminStudio;
  const contactsKeys = ["markRead", "markUnread", "markedRead", "markedUnread", "readBadge", "unreadBadge"];
  const bulkKeys = ["clear", "region", "selectAll", "selectRow", "selectedCount"];

  it("não duplica keys: adminStudio.contacts e adminStudio.bulk mantêm exatamente o conjunto existente", () => {
    expect(Object.keys(ptStudio.contacts).sort()).toEqual(contactsKeys);
    expect(Object.keys(itStudio.contacts).sort()).toEqual(contactsKeys);
    expect(Object.keys(ptStudio.bulk).sort()).toEqual(bulkKeys);
    expect(Object.keys(itStudio.bulk).sort()).toEqual(bulkKeys);
  });

  it("as keys reusadas têm texto não vazio nos dois idiomas", () => {
    for (const lang of [ptStudio, itStudio]) {
      for (const key of ["markRead", "markUnread", "markedRead", "markedUnread"]) {
        expect(lang.contacts[key]?.trim().length ?? 0).toBeGreaterThan(0);
      }
      for (const key of ["selectAll", "selectRow", "clear", "region", "selectedCount"]) {
        expect(lang.bulk[key]?.trim().length ?? 0).toBeGreaterThan(0);
      }
    }
  });
});
