import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok } from "@/domain/shared/result";

const mocks = vi.hoisted(() => ({
  setCategoryParent: vi.fn(),
  upsertCategory: vi.fn(),
  deleteCategory: vi.fn(),
  createTaxonomyContainer: vi.fn(),
  actor: {
    sessionId: "01950000-0000-7000-8000-000000000020",
    twoFactorEnabled: true,
    twoFactorVerifiedAt: new Date("2026-12-28T02:00:00.000Z"),
    user: {
      id: "01950000-0000-7000-8000-000000000021",
      name: "Júlia Pontes",
      email: "julia@juliapontes.test",
      role: "ADMIN",
      preferredLocale: "pt",
      anonymizedAt: null,
    },
  },
}));

vi.mock("@/infrastructure/bootstrap/taxonomy.container", () => ({
  createTaxonomyContainer: mocks.createTaxonomyContainer,
}));

vi.mock("@/infrastructure/http/auth-http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/infrastructure/http/auth-http")>();
  return {
    ...actual,
    getServerSessionActor: vi.fn(async () => ({ container: null, actor: mocks.actor })),
  };
});

import {
  DELETE,
  PATCH,
  PUT,
} from "@/app/api/admin/taxonomy/categories/[categoryId]/route";

const CATEGORY_ID = "01950900-0000-7000-8000-000000000501";
const PARENT_ID = "01950900-0000-7000-8000-000000000502";

const sampleCategory = {
  id: CATEGORY_ID,
  parentId: null,
  disciplineId: null,
  slug: "categoria-teste",
  namePt: "Categoria Teste",
  nameIt: "Categoria Teste",
  descriptionPt: null,
  descriptionIt: null,
  position: 1,
};

function jsonRequest(url: string, method: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function ctx(categoryId: string) {
  return { params: Promise.resolve({ categoryId }) };
}

describe("Rotas /api/admin/taxonomy/categories/[categoryId] — árvore de categorias (issue #109)", () => {
  beforeEach(() => {
    mocks.setCategoryParent.mockReset().mockResolvedValue(ok(sampleCategory));
    mocks.upsertCategory.mockReset().mockResolvedValue(ok(sampleCategory));
    mocks.deleteCategory.mockReset().mockResolvedValue(ok(undefined));
    mocks.createTaxonomyContainer.mockReset().mockReturnValue({
      ok: true,
      data: {
        taxonomyService: {
          setCategoryParent: mocks.setCategoryParent,
          upsertCategory: mocks.upsertCategory,
          deleteCategory: mocks.deleteCategory,
        },
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("PATCH aceita parentId null (mover para a raiz) e responde 200 { category } com no-store", async () => {
    const response = await PATCH(
      jsonRequest(`http://localhost/api/admin/taxonomy/categories/${CATEGORY_ID}`, "PATCH", {
        parentId: null,
      }),
      ctx(CATEGORY_ID),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ category: sampleCategory });
    expect(mocks.setCategoryParent).toHaveBeenCalledWith(mocks.actor, CATEGORY_ID, null);
  });

  it("PATCH aceita parentId uuid (nova categoria mãe)", async () => {
    mocks.setCategoryParent.mockResolvedValue(ok({ ...sampleCategory, parentId: PARENT_ID }));
    const response = await PATCH(
      jsonRequest(`http://localhost/api/admin/taxonomy/categories/${CATEGORY_ID}`, "PATCH", {
        parentId: PARENT_ID,
      }),
      ctx(CATEGORY_ID),
    );
    expect(response.status).toBe(200);
    expect(mocks.setCategoryParent).toHaveBeenCalledWith(mocks.actor, CATEGORY_ID, PARENT_ID);
  });

  it("PATCH propaga 422 de ciclo do serviço sem alterar o payload de erro", async () => {
    mocks.setCategoryParent.mockResolvedValue(
      err(createAppError("VALIDATION_ERROR", 422, "adminStudio.errors.categoryCycle")),
    );
    const response = await PATCH(
      jsonRequest(`http://localhost/api/admin/taxonomy/categories/${CATEGORY_ID}`, "PATCH", {
        parentId: PARENT_ID,
      }),
      ctx(CATEGORY_ID),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as { error: { code: string; messageKey: string } };
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.messageKey).toBe("adminStudio.errors.categoryCycle");
  });

  it("PATCH rejeita corpo inválido e categoryId fora de UUID com 400 sem chamar o serviço", async () => {
    const badBody = await PATCH(
      jsonRequest(`http://localhost/api/admin/taxonomy/categories/${CATEGORY_ID}`, "PATCH", {
        parentId: "nao-e-uuid",
      }),
      ctx(CATEGORY_ID),
    );
    expect(badBody.status).toBe(400);

    const missingParent = await PATCH(
      jsonRequest(`http://localhost/api/admin/taxonomy/categories/${CATEGORY_ID}`, "PATCH", {}),
      ctx(CATEGORY_ID),
    );
    expect(missingParent.status).toBe(400);

    const badId = await PATCH(
      jsonRequest("http://localhost/api/admin/taxonomy/categories/nao-e-uuid", "PATCH", {
        parentId: null,
      }),
      ctx("nao-e-uuid"),
    );
    expect(badId.status).toBe(400);
    expect(mocks.setCategoryParent).not.toHaveBeenCalled();
  });

  it("PUT continua atualizando a categoria com id do path (incluindo parentId)", async () => {
    const response = await PUT(
      jsonRequest(`http://localhost/api/admin/taxonomy/categories/${CATEGORY_ID}`, "PUT", {
        namePt: "Categoria Editada",
        nameIt: "Categoria Modificata",
        parentId: PARENT_ID,
      }),
      ctx(CATEGORY_ID),
    );
    expect(response.status).toBe(200);
    expect(mocks.upsertCategory).toHaveBeenCalledWith(
      mocks.actor,
      expect.objectContaining({ id: CATEGORY_ID, parentId: PARENT_ID, position: 0 }),
    );
  });

  it("DELETE exclui a categoria e responde { ok: true }", async () => {
    const response = await DELETE(
      new NextRequest(`http://localhost/api/admin/taxonomy/categories/${CATEGORY_ID}`, {
        method: "DELETE",
      }),
      ctx(CATEGORY_ID),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(mocks.deleteCategory).toHaveBeenCalledWith(mocks.actor, CATEGORY_ID);
  });
});
