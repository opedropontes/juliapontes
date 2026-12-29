import { describe, expect, it, vi } from "vitest";
import { TaxonomyService } from "@/application/taxonomy/taxonomy.service";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { ok } from "@/domain/shared/result";
import type { UpsertCategoryInput } from "@/domain/taxonomy/contracts";
import type { CategoryRecord } from "@/domain/taxonomy/types";
import type { PgTaxonomyRepository } from "@/infrastructure/taxonomy/pg-taxonomy.repository";

const NOW = new Date("2026-12-28T12:00:00.000Z");
const ACTOR_ID = "01950900-0000-7000-8000-000000000401";
const DISC_ID = "01950900-0000-7000-8000-000000000402";
const DISC_ID_2 = "01950900-0000-7000-8000-000000000403";
const ENTITY_ID = "01950900-0000-7000-8000-000000000404";
const ROOT_ID = "01950900-0000-7000-8000-000000000410";
const CHILD_ID = "01950900-0000-7000-8000-000000000411";
const GRANDCHILD_ID = "01950900-0000-7000-8000-000000000412";
const SIBLING_ID = "01950900-0000-7000-8000-000000000413";

/**
 * Monta um ator autenticado para os testes de autorização do TaxonomyService.
 *
 * @example
 * const admin = makeActor("ADMIN", { twoFactorVerified: true });
 */
function makeActor(
  role: "ADMIN" | "EDITOR" | "STUDENT",
  options: { readonly twoFactorVerified?: boolean } = {},
): AuthenticatedActor {
  const verified = options.twoFactorVerified ?? role === "ADMIN";
  return {
    sessionId: "01950900-0000-7000-8000-000000000461",
    twoFactorEnabled: role === "ADMIN",
    twoFactorVerifiedAt: verified ? NOW : null,
    user: {
      id: ACTOR_ID,
      name: "Ator Taxonomia",
      email: "ator@juliapontes.test",
      passwordHash: null,
      emailVerifiedAt: NOW,
      role,
      preferredLocale: "pt",
      phone: null,
      birthDate: null,
      guardianName: null,
      guardianEmail: null,
      guardianConsentAt: null,
      acceptedTermsAt: NOW,
      marketingConsentAt: null,
      anonymizedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    },
  };
}

const ADMIN = makeActor("ADMIN", { twoFactorVerified: true });
const ADMIN_NO_2FA = makeActor("ADMIN", { twoFactorVerified: false });
const EDITOR = makeActor("EDITOR");

const category = (id: string, parentId: string | null): CategoryRecord => ({
  id,
  parentId,
  disciplineId: null,
  slug: `cat-${id.slice(-3)}`,
  namePt: `Categoria ${id.slice(-3)}`,
  nameIt: `Categoria ${id.slice(-3)}`,
  descriptionPt: null,
  descriptionIt: null,
  position: 0,
});

function buildFixture() {
  const links = new Map<string, string | null>([
    [ROOT_ID, null],
    [CHILD_ID, ROOT_ID],
    [GRANDCHILD_ID, CHILD_ID],
    [SIBLING_ID, ROOT_ID],
  ]);
  const repo = {
    getCategoryParentLinks: vi.fn(async () => links),
    setCategoryParent: vi.fn(async (id: string, parentId: string | null) => ok(category(id, parentId))),
    upsertCategory: vi.fn(async (input: UpsertCategoryInput) =>
      ok(category(input.id ?? "01950900-0000-7000-8000-000000000499", input.parentId ?? null)),
    ),
    upsertDiscipline: vi.fn(async () => ok({ id: DISC_ID })),
    deleteCategory: vi.fn(async () => true),
    findOrCreateTag: vi.fn(async () => ({ id: DISC_ID })),
    setEntityDisciplines: vi.fn(async () => ok(undefined)),
    getEntityDisciplines: vi.fn(async () => [DISC_ID, DISC_ID_2]),
  };
  const service = new TaxonomyService(repo as unknown as PgTaxonomyRepository, {
    now: () => NOW,
  });
  return { repo, service };
}

describe("TaxonomyService.setCategoryParent — árvore de categorias sem ciclos (issue #109)", () => {
  it("mover categoria para descendente (filho/neto) → 422 CATEGORY_CYCLE sem tocar o repositório", async () => {
    const { repo, service } = buildFixture();

    const directChild = await service.setCategoryParent(ADMIN, ROOT_ID, CHILD_ID);
    expect(directChild.ok).toBe(false);
    if (!directChild.ok) {
      expect(directChild.error.code).toBe("VALIDATION_ERROR");
      expect(directChild.error.httpStatus).toBe(422);
      expect(directChild.error.messageKey).toBe("adminStudio.errors.categoryCycle");
    }

    const grandchild = await service.setCategoryParent(ADMIN, ROOT_ID, GRANDCHILD_ID);
    expect(grandchild.ok).toBe(false);
    if (!grandchild.ok) expect(grandchild.error.httpStatus).toBe(422);

    expect(repo.setCategoryParent).not.toHaveBeenCalled();
  });

  it("mover para si mesma → 422", async () => {
    const { repo, service } = buildFixture();
    const res = await service.setCategoryParent(ADMIN, ROOT_ID, ROOT_ID);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.httpStatus).toBe(422);
    expect(repo.setCategoryParent).not.toHaveBeenCalled();
  });

  it("mover para irmã → delega ao repositório com ator e relógio", async () => {
    const { repo, service } = buildFixture();
    const res = await service.setCategoryParent(ADMIN, CHILD_ID, SIBLING_ID);
    expect(res.ok).toBe(true);
    expect(repo.setCategoryParent).toHaveBeenCalledWith(CHILD_ID, SIBLING_ID, NOW, ACTOR_ID);
  });

  it("mover para a raiz (parentId null) não consulta o mapa de mães", async () => {
    const { repo, service } = buildFixture();
    const res = await service.setCategoryParent(ADMIN, GRANDCHILD_ID, null);
    expect(res.ok).toBe(true);
    expect(repo.getCategoryParentLinks).not.toHaveBeenCalled();
    expect(repo.setCategoryParent).toHaveBeenCalledWith(GRANDCHILD_ID, null, NOW, ACTOR_ID);
  });

  it("exige content:manage_taxonomy (EDITOR → 403; ADMIN sem 2FA → TWO_FACTOR_REQUIRED)", async () => {
    const { repo, service } = buildFixture();

    const editor = await service.setCategoryParent(EDITOR, CHILD_ID, SIBLING_ID);
    expect(editor.ok).toBe(false);
    if (!editor.ok) expect(editor.error.code).toBe("FORBIDDEN");

    const no2fa = await service.setCategoryParent(ADMIN_NO_2FA, CHILD_ID, SIBLING_ID);
    expect(no2fa.ok).toBe(false);
    if (!no2fa.ok) expect(no2fa.error.code).toBe("TWO_FACTOR_REQUIRED");

    expect(repo.setCategoryParent).not.toHaveBeenCalled();
  });
});

describe("TaxonomyService.upsertCategory — validação de ciclo ao salvar com parentId", () => {
  const base = { namePt: "Categoria", nameIt: "Categoria", position: 0 };

  it("atualizar categoria apontando para descendente → 422 sem chamar o repositório", async () => {
    const { repo, service } = buildFixture();
    const res = await service.upsertCategory(ADMIN, { ...base, id: ROOT_ID, parentId: GRANDCHILD_ID });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.httpStatus).toBe(422);
      expect(res.error.messageKey).toBe("adminStudio.errors.categoryCycle");
    }
    expect(repo.upsertCategory).not.toHaveBeenCalled();
  });

  it("criar categoria com mãe existente ou atualizar para irmã → delega ao repositório", async () => {
    const { repo, service } = buildFixture();
    expect((await service.upsertCategory(ADMIN, { ...base, parentId: ROOT_ID })).ok).toBe(true);
    expect((await service.upsertCategory(ADMIN, { ...base, id: CHILD_ID, parentId: SIBLING_ID })).ok).toBe(true);
    expect(repo.upsertCategory).toHaveBeenCalledTimes(2);
  });
});

describe("TaxonomyService — disciplinas N-N por entidade (issue #109)", () => {
  it("setEntityDisciplines deduplica ids e repassa o ator", async () => {
    const { repo, service } = buildFixture();
    const res = await service.setEntityDisciplines(ADMIN, "LESSON", ENTITY_ID, [DISC_ID, DISC_ID, DISC_ID_2]);
    expect(res.ok).toBe(true);
    expect(repo.setEntityDisciplines).toHaveBeenCalledWith(
      "LESSON",
      ENTITY_ID,
      [DISC_ID, DISC_ID_2],
      ACTOR_ID,
    );
  });

  it("getEntityDisciplines devolve as disciplinas da entidade", async () => {
    const { repo, service } = buildFixture();
    const res = await service.getEntityDisciplines(ADMIN, "COURSE", ENTITY_ID);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual([DISC_ID, DISC_ID_2]);
    expect(repo.getEntityDisciplines).toHaveBeenCalledWith("COURSE", ENTITY_ID);
  });

  it("nega set/get para EDITOR e STUDENT sem chamar o repositório", async () => {
    const { repo, service } = buildFixture();
    expect((await service.setEntityDisciplines(EDITOR, "LESSON", ENTITY_ID, [DISC_ID])).ok).toBe(false);
    expect((await service.getEntityDisciplines(EDITOR, "LESSON", ENTITY_ID)).ok).toBe(false);
    expect((await service.setEntityDisciplines(makeActor("STUDENT"), "LESSON", ENTITY_ID, [DISC_ID])).ok).toBe(false);
    expect(repo.setEntityDisciplines).not.toHaveBeenCalled();
    expect(repo.getEntityDisciplines).not.toHaveBeenCalled();
  });
});

describe("TaxonomyService — gestão do catálogo exige content:manage_taxonomy (ADMIN)", () => {
  it("EDITOR perde mutações do catálogo (disciplinas, categorias, tags)", async () => {
    const { repo, service } = buildFixture();
    const disc = { slug: "disc", namePt: "Disciplina", nameIt: "Disciplina", position: 0, isActive: true };
    expect((await service.upsertDiscipline(EDITOR, disc)).ok).toBe(false);
    expect((await service.deleteCategory(EDITOR, ROOT_ID)).ok).toBe(false);
    expect((await service.createTag(EDITOR, { namePt: "tag" })).ok).toBe(false);
    expect(repo.upsertDiscipline).not.toHaveBeenCalled();
    expect(repo.deleteCategory).not.toHaveBeenCalled();
    expect(repo.findOrCreateTag).not.toHaveBeenCalled();
  });

  it("ADMIN com 2FA continua autorizado", async () => {
    const { repo, service } = buildFixture();
    const disc = { slug: "disc", namePt: "Disciplina", nameIt: "Disciplina", position: 0, isActive: true };
    expect((await service.upsertDiscipline(ADMIN, disc)).ok).toBe(true);
    expect((await service.deleteCategory(ADMIN, ROOT_ID)).ok).toBe(true);
    expect((await service.createTag(ADMIN, { namePt: "tag" })).ok).toBe(true);
    expect(repo.upsertDiscipline).toHaveBeenCalled();
    expect(repo.deleteCategory).toHaveBeenCalled();
    expect(repo.findOrCreateTag).toHaveBeenCalled();
  });
});
