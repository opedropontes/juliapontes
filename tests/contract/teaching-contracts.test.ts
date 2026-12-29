import { describe, expect, it } from "vitest";
import {
  addPrerequisiteSchema,
  contentLinkChildTypeSchema,
  contentLinkParentTypeSchema,
  contentLinksQuerySchema,
  formationActionSchema,
  linkContentSchema,
  linkModuleLessonSchema,
  moduleActionSchema,
  prerequisitesQuerySchema,
  teachingContentStatusSchema,
  teachingEntityTypeSchema,
  upsertFormationSchema,
  upsertModuleSchema,
} from "@/application/contracts/teaching.contracts";

const UUID_A = "01950900-0000-7000-8000-000000000101";
const UUID_B = "01950900-0000-7000-8000-000000000102";

describe("Contratos Zod de Ensino (Estúdio IA v2, M2 — #115)", () => {
  it("enums espelham os enums do banco (teaching_entity_type, content_link_parent/child, content_status)", () => {
    expect(teachingEntityTypeSchema.options).toEqual([
      "SUPPORT_MATERIAL",
      "LESSON",
      "QUESTION",
      "ASSESSMENT",
      "MODULE",
      "COURSE",
      "FORMATION",
    ]);
    expect(contentLinkParentTypeSchema.options).toEqual(["LESSON", "MODULE", "COURSE", "FORMATION"]);
    expect(contentLinkChildTypeSchema.options).toEqual(["SUPPORT_MATERIAL", "ASSESSMENT"]);
    expect(teachingContentStatusSchema.options).toEqual(["DRAFT", "PUBLISHED", "ARCHIVED"]);
  });

  it("upsertFormationSchema exige slug válido e ao menos uma tradução (pt ou it), sem campos extras", () => {
    const okPt = upsertFormationSchema.safeParse({
      slug: "formacao-italiano-a1",
      pt: { title: "Formação A1", summary: "Do zero ao A1 em 6 meses." },
    });
    expect(okPt.success).toBe(true);
    if (okPt.success) {
      expect(okPt.data.position).toBe(0);
      expect(okPt.data.pt?.description).toBe("");
    }

    expect(upsertFormationSchema.safeParse({ slug: "formacao-sem-traducao" }).success).toBe(false);
    expect(
      upsertFormationSchema.safeParse({
        slug: "Slug Inválido",
        pt: { title: "Formação", summary: "Resumo válido." },
      }).success,
    ).toBe(false);
    expect(
      upsertFormationSchema.safeParse({
        slug: "formacao-x",
        pt: { title: "Formação", summary: "Resumo válido." },
        status: "PUBLISHED",
      }).success,
    ).toBe(false);
  });

  it("formationActionSchema cobre publish, add_course, remove_course e reorder_courses", () => {
    expect(formationActionSchema.safeParse({ action: "publish" }).success).toBe(true);
    expect(
      formationActionSchema.safeParse({ action: "add_course", courseId: UUID_A, position: 2 }).success,
    ).toBe(true);
    expect(formationActionSchema.safeParse({ action: "remove_course", courseId: UUID_A }).success).toBe(
      true,
    );
    expect(
      formationActionSchema.safeParse({ action: "reorder_courses", courseIds: [UUID_A, UUID_B] })
        .success,
    ).toBe(true);
    expect(formationActionSchema.safeParse({ action: "reorder_courses", courseIds: [] }).success).toBe(
      false,
    );
    expect(formationActionSchema.safeParse({ action: "add_course", courseId: "nao-uuid" }).success).toBe(
      false,
    );
    expect(formationActionSchema.safeParse({ action: "delete_all" }).success).toBe(false);
  });

  it("upsertModuleSchema: título PT/IT obrigatório, status default DRAFT, slug opcional", () => {
    const ok = upsertModuleSchema.safeParse({ titlePt: "Módulo 1", titleIt: "Modulo 1" });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.status).toBe("DRAFT");
      expect(ok.data.position).toBe(1);
      expect(ok.data.slug).toBeUndefined();
    }
    expect(upsertModuleSchema.safeParse({ titlePt: "Módulo 1" }).success).toBe(false);
    expect(
      upsertModuleSchema.safeParse({ titlePt: "Módulo 1", titleIt: "Modulo 1", status: "LIVE" })
        .success,
    ).toBe(false);
    expect(
      upsertModuleSchema.safeParse({ titlePt: "Módulo 1", titleIt: "Modulo 1", slug: "modulo-1" })
        .success,
    ).toBe(true);
  });

  it("moduleActionSchema e linkModuleLessonSchema validam UUIDs", () => {
    expect(moduleActionSchema.safeParse({ action: "link_course", courseId: UUID_A }).success).toBe(true);
    expect(moduleActionSchema.safeParse({ action: "unlink_course", courseId: UUID_A }).success).toBe(
      true,
    );
    expect(moduleActionSchema.safeParse({ action: "link_course", courseId: "x" }).success).toBe(false);
    expect(linkModuleLessonSchema.safeParse({ lessonId: UUID_B, position: 3 }).success).toBe(true);
    expect(linkModuleLessonSchema.safeParse({ lessonId: "x" }).success).toBe(false);
  });

  it("linkContentSchema valida pai (LESSON|MODULE|COURSE|FORMATION) e filho (SUPPORT_MATERIAL|ASSESSMENT)", () => {
    const ok = linkContentSchema.safeParse({
      parentType: "COURSE",
      parentId: UUID_A,
      childType: "SUPPORT_MATERIAL",
      childId: UUID_B,
    });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.position).toBe(1);

    expect(
      linkContentSchema.safeParse({
        parentType: "ASSESSMENT",
        parentId: UUID_A,
        childType: "SUPPORT_MATERIAL",
        childId: UUID_B,
      }).success,
    ).toBe(false);
    expect(
      linkContentSchema.safeParse({
        parentType: "LESSON",
        parentId: UUID_A,
        childType: "LESSON",
        childId: UUID_B,
      }).success,
    ).toBe(false);
    expect(contentLinksQuerySchema.safeParse({ parentType: "MODULE", parentId: UUID_A }).success).toBe(
      true,
    );
    expect(contentLinksQuerySchema.safeParse({ parentType: "MODULE" }).success).toBe(false);
  });

  it("addPrerequisiteSchema: blocksAccess default false e enums estritos", () => {
    const ok = addPrerequisiteSchema.safeParse({
      entityType: "LESSON",
      entityId: UUID_A,
      prerequisiteType: "ASSESSMENT",
      prerequisiteId: UUID_B,
    });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.blocksAccess).toBe(false);

    const blocking = addPrerequisiteSchema.safeParse({
      entityType: "LESSON",
      entityId: UUID_A,
      prerequisiteType: "LESSON",
      prerequisiteId: UUID_B,
      blocksAccess: true,
    });
    expect(blocking.success).toBe(true);
    expect(
      addPrerequisiteSchema.safeParse({
        entityType: "LESSON",
        entityId: UUID_A,
        prerequisiteType: "BLOG_POST",
        prerequisiteId: UUID_B,
      }).success,
    ).toBe(false);
    expect(prerequisitesQuerySchema.safeParse({ entityType: "COURSE", entityId: UUID_A }).success).toBe(
      true,
    );
    expect(prerequisitesQuerySchema.safeParse({ entityType: "COURSE" }).success).toBe(false);
  });
});
