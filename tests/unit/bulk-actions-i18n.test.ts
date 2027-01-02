// Spec: docs/specs/0018-estudio-v3-fase-h-acoes-em-lote.md
import { describe, expect, it } from "vitest";
import itMessages from "../../messages/it.json";
import ptMessages from "../../messages/pt.json";

type StudioMessages = {
  readonly bulk: Record<string, string>;
  readonly bulkActions: Record<string, string>;
};

const ptStudio = (ptMessages as { adminStudio: StudioMessages }).adminStudio;
const itStudio = (itMessages as { adminStudio: StudioMessages }).adminStudio;

const EXPECTED_KEYS = [
  "confirmDelete",
  "confirmLabel",
  "confirmTrash",
  "delete",
  "deletedCount",
  "partial",
  "publish",
  "publishedCount",
  "restore",
  "restoredCount",
  "selectColumn",
  "trash",
  "trashedCount",
  "unpublish",
  "unpublishedCount",
  "unsubscribe",
  "unsubscribedCount",
] as const;

describe("i18n das ações em lote de conteúdo/site (FR-010)", () => {
  // FR-010
  it("adminStudio.bulkActions existe em pt e it com exatamente as mesmas chaves, todas preenchidas", () => {
    expect(Object.keys(ptStudio.bulkActions).sort()).toEqual([...EXPECTED_KEYS].sort());
    expect(Object.keys(itStudio.bulkActions).sort()).toEqual([...EXPECTED_KEYS].sort());
    for (const messages of [ptStudio, itStudio]) {
      for (const key of EXPECTED_KEYS) {
        expect((messages.bulkActions[key] ?? "").trim().length, key).toBeGreaterThan(0);
      }
    }
  });

  // FR-010
  it("mantém os placeholders {count} (e {failed} em partial) nos dois idiomas", () => {
    const countKeys = [
      "publishedCount",
      "unpublishedCount",
      "trashedCount",
      "restoredCount",
      "deletedCount",
      "unsubscribedCount",
    ] as const;
    for (const messages of [ptStudio, itStudio]) {
      for (const key of countKeys) {
        expect(messages.bulkActions[key], key).toContain("{count}");
      }
      expect(messages.bulkActions.partial).toContain("{count}");
      expect(messages.bulkActions.partial).toContain("{failed}");
    }
  });

  // FR-010
  it("não altera o conjunto de chaves do kit adminStudio.bulk (continua com as 5 originais)", () => {
    const kitKeys = ["clear", "region", "selectAll", "selectRow", "selectedCount"];
    expect(Object.keys(ptStudio.bulk).sort()).toEqual(kitKeys);
    expect(Object.keys(itStudio.bulk).sort()).toEqual(kitKeys);
  });
});
