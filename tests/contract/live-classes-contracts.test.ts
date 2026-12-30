import { describe, expect, it } from "vitest";
import {
  createLiveClassSchema,
  liveClassActionSchema,
  liveClassLinkSchema,
  liveClassLinkTypeSchema,
  liveClassMeetingProviderSchema,
} from "@/application/contracts/teaching.contracts";

const UUID_A = "01950900-0000-7000-8000-000000000401";
const UUID_B = "01950900-0000-7000-8000-000000000402";
const STARTS_AT = "2027-02-10T22:30:00.000Z";
const ENDS_AT = "2027-02-10T23:59:00.000Z";

describe("Contratos Zod de Aulas Ao Vivo (Estúdio IA v2, M5 — #119)", () => {
  it("enums espelham os enums do banco (live_class_link_type, meeting_provider)", () => {
    expect(liveClassLinkTypeSchema.options).toEqual(["COURSE", "FORMATION"]);
    expect(liveClassMeetingProviderSchema.options).toEqual(["ZOOM", "GOOGLE_MEET"]);
  });

  it("createLiveClassSchema aplica defaults (descrição vazia, ZOOM, 0 vagas, DRAFT) e aceita productId opcional", () => {
    const parsed = createLiveClassSchema.safeParse({
      titlePt: "Aula aberta: pronúncia",
      titleIt: "Lezione aperta: pronuncia",
      startsAt: STARTS_AT,
      endsAt: ENDS_AT,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.descriptionPt).toBe("");
      expect(parsed.data.descriptionIt).toBe("");
      expect(parsed.data.meetingProvider).toBe("ZOOM");
      expect(parsed.data.meetingUrl).toBeUndefined();
      expect(parsed.data.maxSeats).toBe(0);
      expect(parsed.data.status).toBe("DRAFT");
      expect(parsed.data.productId).toBeUndefined();
    }

    const withProduct = createLiveClassSchema.safeParse({
      titlePt: "Aula avulsa",
      titleIt: "Lezione singola",
      startsAt: STARTS_AT,
      endsAt: ENDS_AT,
      productId: UUID_A,
      meetingProvider: "GOOGLE_MEET",
      meetingUrl: "https://meet.google.com/abc-defg-hij",
      maxSeats: 30,
      status: "PUBLISHED",
    });
    expect(withProduct.success).toBe(true);
    if (withProduct.success) {
      expect(withProduct.data.productId).toBe(UUID_A);
      expect(withProduct.data.maxSeats).toBe(30);
      expect(withProduct.data.status).toBe("PUBLISHED");
    }

    expect(
      createLiveClassSchema.safeParse({
        titlePt: "Aula sem produto",
        titleIt: "Lezione senza prodotto",
        startsAt: STARTS_AT,
        endsAt: ENDS_AT,
        productId: null,
      }).success,
    ).toBe(true);
  });

  it("createLiveClassSchema rejeita janela inválida, URL http, vagas negativas, campos extras e títulos curtos", () => {
    const base = {
      titlePt: "Aula ao vivo",
      titleIt: "Lezione dal vivo",
      startsAt: STARTS_AT,
      endsAt: ENDS_AT,
    };
    expect(createLiveClassSchema.safeParse({ ...base, endsAt: STARTS_AT }).success).toBe(false);
    expect(createLiveClassSchema.safeParse({ ...base, endsAt: "2027-02-10T22:00:00.000Z" }).success).toBe(
      false,
    );
    expect(createLiveClassSchema.safeParse({ ...base, meetingUrl: "http://zoom.us/j/123" }).success).toBe(
      false,
    );
    expect(createLiveClassSchema.safeParse({ ...base, maxSeats: -1 }).success).toBe(false);
    expect(createLiveClassSchema.safeParse({ ...base, titlePt: "A" }).success).toBe(false);
    expect(createLiveClassSchema.safeParse({ ...base, enrolledCount: 3 }).success).toBe(false);
    expect(createLiveClassSchema.safeParse({ ...base, productId: "nao-uuid" }).success).toBe(false);
    expect(createLiveClassSchema.safeParse({ ...base, extra: true }).success).toBe(false);
  });

  it("liveClassActionSchema cobre update parcial e set_product (produto da aula ou null)", () => {
    expect(liveClassActionSchema.safeParse({ action: "update", titlePt: "Novo título" }).success).toBe(
      true,
    );
    expect(
      liveClassActionSchema.safeParse({ action: "update", maxSeats: 40, status: "ARCHIVED" }).success,
    ).toBe(true);
    expect(liveClassActionSchema.safeParse({ action: "update" }).success).toBe(false);
    expect(
      liveClassActionSchema.safeParse({ action: "update", productId: UUID_A }).success,
    ).toBe(false);
    expect(
      liveClassActionSchema.safeParse({
        action: "update",
        startsAt: STARTS_AT,
        endsAt: "2027-02-10T22:00:00.000Z",
      }).success,
    ).toBe(false);

    expect(liveClassActionSchema.safeParse({ action: "set_product", productId: UUID_A }).success).toBe(
      true,
    );
    expect(liveClassActionSchema.safeParse({ action: "set_product", productId: null }).success).toBe(
      true,
    );
    expect(liveClassActionSchema.safeParse({ action: "set_product" }).success).toBe(false);
    expect(
      liveClassActionSchema.safeParse({ action: "set_product", productId: "nao-uuid" }).success,
    ).toBe(false);
    expect(liveClassActionSchema.safeParse({ action: "publish" }).success).toBe(false);
  });

  it("liveClassLinkSchema valida o vínculo com Curso/Formação (corpo do POST e query do DELETE)", () => {
    expect(liveClassLinkSchema.safeParse({ linkType: "COURSE", linkId: UUID_A }).success).toBe(true);
    expect(liveClassLinkSchema.safeParse({ linkType: "FORMATION", linkId: UUID_B }).success).toBe(true);
    expect(liveClassLinkSchema.safeParse({ linkType: "MODULE", linkId: UUID_A }).success).toBe(false);
    expect(liveClassLinkSchema.safeParse({ linkType: "COURSE", linkId: "nao-uuid" }).success).toBe(false);
    expect(liveClassLinkSchema.safeParse({ linkType: "COURSE", linkId: UUID_A, extra: 1 }).success).toBe(
      false,
    );
  });
});
