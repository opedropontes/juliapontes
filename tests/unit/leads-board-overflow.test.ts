// Spec: docs/specs/0002-ux-01-kanban-leads-overflow.md
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { LeadRecord, LeadStageRecord } from "@/domain/leads/types";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("@/components/admin/ui", async () => {
  const React = await import("react");
  return {
    AdminActionButton: function StubActionButton(props: {
      readonly label?: string;
      readonly tooltip?: string;
      readonly disabled?: boolean;
    }) {
      return React.createElement(
        "button",
        { type: "button", title: props.tooltip ?? "", disabled: props.disabled ?? false },
        props.label ?? null,
      );
    },
    ConfirmInlineAction: function StubConfirm(props: { readonly triggerLabel?: string }) {
      return React.createElement("button", { type: "button" }, props.triggerLabel ?? null);
    },
  };
});

import { LeadsBoard } from "@/components/admin/commercial/leads/LeadsBoard";

const stages: readonly LeadStageRecord[] = [
  {
    id: "01950700-0000-7000-8000-000000000001",
    name: "Novo",
    position: 0,
    isWon: false,
    isLost: false,
    color: "#336699",
    createdAt: "2026-12-29T01:00:00.000Z",
  },
  {
    id: "01950700-0000-7000-8000-000000000002",
    name: "Cliente",
    position: 1,
    isWon: true,
    isLost: false,
    color: null,
    createdAt: "2026-12-29T01:00:00.000Z",
  },
];

const leads: readonly LeadRecord[] = [
  {
    id: "01950700-0000-7000-8000-000000000101",
    stageId: stages[0]!.id,
    position: 0,
    name: "Maria",
    email: "maria@x.test",
    phone: null,
    locale: "pt",
    source: "Instagram",
    statusNote: null,
    convertedUserId: null,
    convertedAt: null,
    createdAt: "2026-12-29T01:00:00.000Z",
    updatedAt: "2026-12-29T01:00:00.000Z",
    notesCount: 0,
  },
];

const noop = (): void => undefined;

function renderBoard(): string {
  return renderToStaticMarkup(
    createElement(LeadsBoard, {
      stages,
      leads,
      busyStageId: null,
      busyLeadId: null,
      onMoveLead: noop,
      onOpenLead: noop,
      onMoveStage: noop,
      onDeleteStage: noop,
      onUpdateStage: noop,
      onNewLead: noop,
    }),
  );
}

function regionClasses(html: string): readonly string[] {
  const tag = /<div[^>]*\brole="region"[^>]*>/u.exec(html)?.[0] ?? "";
  const cls = /\bclass="([^"]*)"/u.exec(tag)?.[1] ?? "";
  return cls.split(/\s+/u).filter(Boolean);
}

function sectionClasses(html: string): readonly (readonly string[])[] {
  return [...html.matchAll(/<section\b[^>]*>/gu)].map((match) => {
    const cls = /\bclass="([^"]*)"/u.exec(match[0])?.[1] ?? "";
    return cls.split(/\s+/u).filter(Boolean);
  });
}

describe("LeadsBoard — contenção do overflow horizontal (issue #143 / UX-01)", () => {
  // FR-002
  it("isola a rolagem horizontal no quadro: região relativa, overflow-x auto e overscroll contido", () => {
    const classes = regionClasses(renderBoard());
    expect(classes).toContain("relative");
    expect(classes).toContain("overflow-x-auto");
    expect(classes).toContain("overscroll-x-contain");
  });

  // FR-002
  it("usa grade de colunas responsivas com mínimo de 240px em vez de largura fixa de 300px", () => {
    const html = renderBoard();
    const classes = regionClasses(html);
    expect(classes).toContain("grid");
    expect(classes).toContain("grid-flow-col");
    expect(classes).toContain("auto-cols-[minmax(240px,1fr)]");

    const columns = sectionClasses(html);
    expect(columns).toHaveLength(2);
    for (const column of columns) {
      expect(column).toContain("min-w-0");
      expect(column).not.toContain("w-[300px]");
      expect(column).not.toContain("shrink-0");
    }
  });

  // FR-003
  it("preserva a estrutura acessível do quadro: região rotulada, colunas e controles das etapas", () => {
    const html = renderBoard();
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="adminStudio.leads.boardAriaLabel"');
    expect(html).toContain('<section aria-label="Novo"');
    expect(html).toContain('<section aria-label="Cliente"');
    expect(html).toContain("adminStudio.leads.openLeadLabel");
    expect(html).toContain("adminStudio.leads.moveStageSelectLabel");
    expect(html).toContain("adminStudio.leads.moveUpLabel");
    expect(html).toContain("adminStudio.leads.newLeadCta");
    // O `visually-hidden` do label do select continua no card (é o que exige o contentor posicionado).
    expect(html).toContain('class="visually-hidden"');
  });
});
