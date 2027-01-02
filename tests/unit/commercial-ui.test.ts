import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AdminProductCourseSummary, AdminSellableOptions } from "@/domain/admin/types";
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
    AdminInlineFormPanel: function StubInlineForm(props: {
      readonly title?: string;
      readonly submitLabel?: string;
      readonly cancelLabel?: string;
      readonly children?: unknown;
    }) {
      return React.createElement(
        "form",
        null,
        React.createElement("h2", null, props.title ?? ""),
        props.children as never,
        React.createElement("button", { type: "submit" }, props.submitLabel ?? ""),
        React.createElement("button", { type: "button" }, props.cancelLabel ?? ""),
      );
    },
    CommercialRuleSelectField: function StubRuleSelect(props: {
      readonly label?: string;
      readonly value?: string;
    }) {
      return React.createElement("select", {
        "aria-label": props.label,
        defaultValue: props.value ?? "",
      });
    },
    handleBrlDecimalKeyDown: () => undefined,
    handleIntegerKeyDown: () => undefined,
    sanitizeBrlDecimalInput: (value: string) => value,
    sanitizeIntegerInput: (value: string) => value,
    resolveInitialCommercialRuleId: () => "rule-default",
  };
});

import { LeadsBoard } from "@/components/admin/commercial/leads/LeadsBoard";
import { ProductForm } from "@/components/admin/commercial/products/ProductForm";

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

function lead(overrides: Partial<LeadRecord>): LeadRecord {
  return {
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
    ...overrides,
  };
}

const noop = (): void => undefined;

describe("LeadsBoard — kanban de leads (issue #111)", () => {
  it("renderiza as colunas (etapas), os cards ordenados e os controles acessíveis de mover/reordenar", () => {
    const leads = [
      lead({ id: "lead-1", name: "Maria", position: 0 }),
      lead({ id: "lead-2", name: "João", position: 1 }),
      lead({
        id: "lead-3",
        name: "Ana",
        stageId: stages[1]!.id,
        position: 0,
        convertedUserId: "user-1",
      }),
    ];
    const html = renderToStaticMarkup(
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
    expect(html).toContain('aria-label="adminStudio.leads.boardAriaLabel"');
    expect(html).toContain('aria-label="Novo"');
    expect(html).toContain('aria-label="Cliente"');
    expect(html).toContain("Maria");
    expect(html).toContain("João");
    expect(html).toContain("Ana");
    expect(html).toContain("adminStudio.leads.openLeadLabel");
    expect(html).toContain("adminStudio.leads.moveStageSelectLabel");
    expect(html).toContain("adminStudio.leads.moveUpLabel");
    expect(html).toContain("adminStudio.leads.moveDownLabel");
    expect(html).toContain("adminStudio.leads.convertedBadge");
    expect(html).toContain("adminStudio.leads.deleteStageCta");
    // A coluna do topo desabilita subir e a última desabilita descer.
    expect(html).toMatch(/aria-label="adminStudio\.leads\.moveUpLabel"[^>]*disabled/);
    expect(html).toContain('aria-label="adminStudio.leads.moveStageLeft: Novo"');
  });

  it("mostra estado vazio orientado quando não há etapas", () => {
    const html = renderToStaticMarkup(
      createElement(LeadsBoard, {
        stages: [],
        leads: [],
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
    expect(html).toContain("adminStudio.leads.emptyBoard");
  });
});

describe("ProductForm — casca comercial do produto (issue #111)", () => {
  const sellableOptions: AdminSellableOptions = {
    courses: [{ id: "course-1", labelPt: "Curso A1", labelIt: "Corso A1" }],
    materials: [{ id: "mat-1", labelPt: "Material A1", labelIt: "Materiale A1" }],
    lessons: [],
  };
  const boundProduct: AdminProductCourseSummary = {
    id: "product-1",
    productType: "RECORDED_COURSE",
    sellableType: "COURSE",
    sellableId: "course-1",
    discipline: "ITALIAN",
    level: "ALL",
    cefrLevels: [],
    commercialRuleId: null,
    priceCents: 19900,
    billingInterval: "ONE_TIME",
    maxInstallments: 3,
    creditsGranted: 0,
    includesAiTutor: false,
    status: "PUBLISHED",
    coverImagePath: null,
    slugPt: "curso-a1",
    titlePt: "Curso A1",
    subtitlePt: "Subtítulo do curso",
    slugIt: "corso-a1",
    titleIt: "Corso A1",
    subtitleIt: "Sottotitolo",
    courseId: "course-1",
    workloadHours: 10,
    certificateEnabled: true,
    isFreeArea: false,
    freeAreaUntil: null,
    modules: [],
    cohorts: [],
    categoryIds: [],
    disciplineIds: [],
    tagIds: [],
    deletedAt: null,
  };

  it("oferece os tipos vendáveis (em breve para FORMATION/LIVE_CLASS) e marca entidades já vinculadas", () => {
    const html = renderToStaticMarkup(
      createElement(ProductForm, {
        product: null,
        sellableOptions,
        products: [boundProduct],
        commercialRules: [],
        saving: false,
        onSubmit: noop,
        onCancel: noop,
      }),
    );
    expect(html).toContain("adminStudio.products.formNewTitle");
    expect(html).toContain("adminStudio.products.sellableNoneOption");
    expect(html).toContain("adminStudio.enums.productSellable.COURSE");
    expect(html).toContain("adminStudio.enums.productSellable.MATERIAL");
    expect(html).toContain("adminStudio.products.sellablePendingOption");
    expect(html).toMatch(/value="FORMATION"[^>]*disabled/);
    expect(html).toContain("adminStudio.priceBrlLabel");
    expect(html).toContain("adminStudio.coursesLifecycle.maxInstallmentsLabel");
    expect(html).toContain("adminStudio.coursesLifecycle.creditsGrantedLabel");
    expect(html).toContain("adminStudio.coursesLifecycle.statusLabel");
    expect(html).toContain("adminStudio.saveCta");
  });

  it("em edição, preenche os campos do produto e preserva a entidade vinculada", () => {
    const html = renderToStaticMarkup(
      createElement(ProductForm, {
        product: boundProduct,
        sellableOptions,
        products: [boundProduct],
        commercialRules: [],
        saving: false,
        onSubmit: noop,
        onCancel: noop,
      }),
    );
    expect(html).toContain("adminStudio.coursesLifecycle.editTitle");
    expect(html).toContain("Curso A1");
    expect(html).toContain("199,00");
    expect(html).toContain('value="COURSE"');
  });
});
