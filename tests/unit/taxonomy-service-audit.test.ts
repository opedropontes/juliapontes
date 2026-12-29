import { describe, expect, it, vi } from "vitest";
import { TaxonomyService } from "@/application/taxonomy/taxonomy.service";
import type { AuthenticatedActor } from "@/domain/identity/types";
import { ok } from "@/domain/shared/result";
import type { UpsertSupportMaterialInput } from "@/domain/taxonomy/contracts";
import type { PgTaxonomyRepository } from "@/infrastructure/taxonomy/pg-taxonomy.repository";

const NOW = new Date("2026-12-27T12:00:00.000Z");
const ACTOR_ID = "01950900-0000-7000-8000-000000000031";
const DISCIPLINE_ID = "01950900-0000-7000-8000-000000000101";
const CATEGORY_ID = "01950900-0000-7000-8000-000000000102";
const TAG_ID = "01950900-0000-7000-8000-000000000103";
const MATERIAL_ID = "01950900-0000-7000-8000-000000000104";

function makeActor(role: "ADMIN" | "EDITOR" | "STUDENT"): AuthenticatedActor {
  return {
    sessionId: "01950900-0000-7000-8000-000000000061",
    twoFactorEnabled: role === "ADMIN",
    twoFactorVerifiedAt: role === "ADMIN" ? NOW : null,
    user: {
      id: ACTOR_ID,
      name: "Ator Auditoria",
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

const ADMIN = makeActor("ADMIN");
const EDITOR = makeActor("EDITOR");
const STUDENT = makeActor("STUDENT");

const DISCIPLINE_INPUT = {
  slug: "disciplina-auditoria",
  namePt: "Disciplina Auditoria",
  nameIt: "Disciplina Auditoria",
  position: 0,
  isActive: true,
};

const CATEGORY_INPUT = {
  disciplineId: DISCIPLINE_ID,
  slug: "categoria-auditoria",
  namePt: "Categoria Auditoria",
  nameIt: "Categoria Auditoria",
  position: 0,
};

const TAG_INPUT = {
  slug: "tag-auditoria",
  namePt: "Tag Auditoria",
  nameIt: "Tag Auditoria",
};

const MATERIAL_INPUT: UpsertSupportMaterialInput = {
  legacyDiscipline: "ITALIAN",
  levelLabel: "A1",
  resourceType: "PDF_GUIDE",
  isFreeArea: true,
  freeAccessGate: "PUBLIC",
  status: "PUBLISHED",
  categoryIds: [CATEGORY_ID],
  tagIds: [TAG_ID],
  disciplineIds: [],
  pt: { title: "Material de auditoria", summary: "Resumo do material de auditoria." },
};

function buildFixture() {
  const repo = {
    upsertDiscipline: vi.fn(async () => ok({ id: DISCIPLINE_ID })),
    deleteDiscipline: vi.fn(async () => true),
    restoreDiscipline: vi.fn(async () => true),
    upsertCategory: vi.fn(async () => ok({ id: CATEGORY_ID })),
    deleteCategory: vi.fn(async () => true),
    restoreCategory: vi.fn(async () => true),
    findOrCreateTag: vi.fn(async () => ({ id: TAG_ID })),
    updateTag: vi.fn(async () => ok({ id: TAG_ID })),
    deleteTag: vi.fn(async () => true),
    restoreTag: vi.fn(async () => true),
    upsertSupportMaterial: vi.fn(async () => ok({ id: MATERIAL_ID })),
    deleteSupportMaterial: vi.fn(async () => true),
    restoreSupportMaterial: vi.fn(async () => true),
    setEntityTaxonomy: vi.fn(async () => undefined),
  };
  const service = new TaxonomyService(repo as unknown as PgTaxonomyRepository, {
    now: () => NOW,
  });
  return { repo, service };
}

describe("TaxonomyService — actor_user_id propagado a cada mutação para audit_logs (issue #36)", () => {
  it("disciplinas: cria, exclui e restaura repassando o ator", async () => {
    const { repo, service } = buildFixture();

    expect((await service.upsertDiscipline(ADMIN, DISCIPLINE_INPUT)).ok).toBe(true);
    expect(repo.upsertDiscipline).toHaveBeenCalledWith(DISCIPLINE_INPUT, NOW, ACTOR_ID);

    expect((await service.deleteDiscipline(ADMIN, DISCIPLINE_ID)).ok).toBe(true);
    expect(repo.deleteDiscipline).toHaveBeenCalledWith(DISCIPLINE_ID, ACTOR_ID);

    expect((await service.restoreDiscipline(ADMIN, DISCIPLINE_ID)).ok).toBe(true);
    expect(repo.restoreDiscipline).toHaveBeenCalledWith(DISCIPLINE_ID, ACTOR_ID);
  });

  it("categorias: cria, exclui e restaura repassando o ator", async () => {
    const { repo, service } = buildFixture();

    expect((await service.upsertCategory(ADMIN, CATEGORY_INPUT)).ok).toBe(true);
    expect(repo.upsertCategory).toHaveBeenCalledWith(CATEGORY_INPUT, NOW, ACTOR_ID);

    expect((await service.deleteCategory(ADMIN, CATEGORY_ID)).ok).toBe(true);
    expect(repo.deleteCategory).toHaveBeenCalledWith(CATEGORY_ID, ACTOR_ID);

    expect((await service.restoreCategory(ADMIN, CATEGORY_ID)).ok).toBe(true);
    expect(repo.restoreCategory).toHaveBeenCalledWith(CATEGORY_ID, ACTOR_ID);
  });

  it("tags: cria, atualiza, exclui e restaura repassando o ator", async () => {
    const { repo, service } = buildFixture();

    expect((await service.createTag(ADMIN, TAG_INPUT)).ok).toBe(true);
    expect(repo.findOrCreateTag).toHaveBeenCalledWith(TAG_INPUT, NOW, ACTOR_ID);

    expect((await service.updateTag(ADMIN, TAG_ID, TAG_INPUT)).ok).toBe(true);
    expect(repo.updateTag).toHaveBeenCalledWith(TAG_ID, TAG_INPUT, ACTOR_ID);

    expect((await service.deleteTag(ADMIN, TAG_ID)).ok).toBe(true);
    expect(repo.deleteTag).toHaveBeenCalledWith(TAG_ID, ACTOR_ID);

    expect((await service.restoreTag(ADMIN, TAG_ID)).ok).toBe(true);
    expect(repo.restoreTag).toHaveBeenCalledWith(TAG_ID, ACTOR_ID);
  });

  it("materiais de apoio: cria, exclui e restaura repassando o ator", async () => {
    const { repo, service } = buildFixture();

    expect((await service.upsertSupportMaterial(EDITOR, MATERIAL_INPUT)).ok).toBe(true);
    expect(repo.upsertSupportMaterial).toHaveBeenCalledWith(MATERIAL_INPUT, NOW, ACTOR_ID);

    expect((await service.deleteSupportMaterial(EDITOR, MATERIAL_ID)).ok).toBe(true);
    expect(repo.deleteSupportMaterial).toHaveBeenCalledWith(MATERIAL_ID, ACTOR_ID);

    expect((await service.restoreSupportMaterial(EDITOR, MATERIAL_ID)).ok).toBe(true);
    expect(repo.restoreSupportMaterial).toHaveBeenCalledWith(MATERIAL_ID, ACTOR_ID);
  });

  it("vínculos de taxonomia por entidade: exige permissão e repassa o ator", async () => {
    const { repo, service } = buildFixture();

    expect(
      (await service.setEntityTaxonomy(EDITOR, "PRODUCT", "01950900-0000-7000-8000-000000000099", [CATEGORY_ID], [TAG_ID])).ok,
    ).toBe(true);
    expect(repo.setEntityTaxonomy).toHaveBeenCalledWith(
      "PRODUCT",
      "01950900-0000-7000-8000-000000000099",
      [CATEGORY_ID],
      [TAG_ID],
      ACTOR_ID,
    );
  });

  it("nega mutação sem permissão (STUDENT) sem chamar o repositório", async () => {
    const { repo, service } = buildFixture();

    const res = await service.upsertDiscipline(STUDENT, DISCIPLINE_INPUT);

    expect(res.ok).toBe(false);
    expect(repo.upsertDiscipline).not.toHaveBeenCalled();
  });
});
