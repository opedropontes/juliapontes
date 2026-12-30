import { describe, expect, it } from "vitest";
import { bulkContactsSchema, bulkIdsSchema } from "@/application/contracts/bulk.contracts";

const UUID_A = "01950000-0000-7000-8000-000000000001";
const UUID_B = "01950000-0000-7000-8000-000000000002";

describe("Contratos de lote (bulk.contracts)", () => {
  describe("bulkIdsSchema (POST /api/admin/<recurso>/bulk)", () => {
    it("rejeita lista de ids vazia", () => {
      const parsed = bulkIdsSchema.safeParse({ ids: [] });
      expect(parsed.success).toBe(false);
    });

    it("aceita ids uuid válidos", () => {
      const parsed = bulkIdsSchema.safeParse({ ids: [UUID_A, UUID_B] });
      expect(parsed.success).toBe(true);
      if (parsed.success) expect(parsed.data.ids).toEqual([UUID_A, UUID_B]);
    });

    it("rejeita id não-uuid e ids ausentes", () => {
      expect(bulkIdsSchema.safeParse({ ids: ["nao-e-uuid"] }).success).toBe(false);
      expect(bulkIdsSchema.safeParse({}).success).toBe(false);
    });

    it("limita o lote a 200 ids", () => {
      const duzentos = Array.from({ length: 200 }, () => UUID_A);
      const duzentosEUm = Array.from({ length: 201 }, () => UUID_A);
      expect(bulkIdsSchema.safeParse({ ids: duzentos }).success).toBe(true);
      expect(bulkIdsSchema.safeParse({ ids: duzentosEUm }).success).toBe(false);
    });
  });

  describe("bulkContactsSchema (POST /api/admin/contacts/bulk)", () => {
    it("rejeita ids vazios mesmo com action válida", () => {
      expect(bulkContactsSchema.safeParse({ ids: [], action: "mark_read" }).success).toBe(false);
    });

    it("rejeita action inválida", () => {
      const parsed = bulkContactsSchema.safeParse({ ids: [UUID_A], action: "delete_all" });
      expect(parsed.success).toBe(false);
      expect(bulkContactsSchema.safeParse({ ids: [UUID_A] }).success).toBe(false);
    });

    it("aceita action válida marcando lida e não lida", () => {
      expect(
        bulkContactsSchema.parse({ ids: [UUID_A], action: "mark_read" }),
      ).toEqual({ ids: [UUID_A], action: "mark_read" });
      expect(
        bulkContactsSchema.parse({ ids: [UUID_A, UUID_B], action: "mark_unread" }),
      ).toEqual({ ids: [UUID_A, UUID_B], action: "mark_unread" });
    });

    it("rejeita campos extras além de ids e action", () => {
      expect(
        bulkContactsSchema.safeParse({ ids: [UUID_A], action: "mark_read", force: true }).success,
      ).toBe(false);
    });
  });
});
