import { describe, expect, it } from "vitest";
import {
  createCouponContractSchema,
  importStockMediaContractSchema,
  markContactMessageReadContractSchema,
  restoreTrashEntityContractSchema,
  updateProductStatusContractSchema,
  upsertBlogPostContractSchema,
  upsertCommercialRuleContractSchema,
  upsertOfferCampaignContractSchema,
  upsertProductContractSchema,
  createAdminUserContractSchema,
  updateAdminUserContractSchema,
} from "@/application/contracts/admin.contracts";

describe("Contratos Zod `.strict()` do Estúdio Administrativo (Fase 9)", () => {
  it("exige ao menos uma tradução (PT ou IT) e rejeita chaves extras em upsertBlogPost", () => {
    const empty = upsertBlogPostContractSchema.safeParse({
      discipline: "ITALIAN",
      status: "DRAFT",
    });
    expect(empty.success).toBe(false);

    const valid = upsertBlogPostContractSchema.safeParse({
      discipline: "ITALIAN",
      status: "PUBLISHED",
      readingMinutes: 6,
      indexInTutor: true,
      pt: {
        slug: "teste-editorial",
        title: "Título de Teste",
        excerpt: "Resumo editorial válido com mais de dez caracteres.",
        content: [{ type: "paragraph", text: "Conteúdo válido." }],
      },
    });
    expect(valid.success).toBe(true);

    const hotlinkRejected = upsertBlogPostContractSchema.safeParse({
      discipline: "ITALIAN",
      status: "DRAFT",
      coverImagePath: "https://external.example/hotlink.jpg",
      pt: {
        slug: "teste-hotlink",
        title: "Título de Teste",
        excerpt: "Resumo editorial válido com mais de dez caracteres.",
        content: [{ type: "paragraph", text: "Conteúdo válido." }],
      },
    });
    expect(hotlinkRejected.success).toBe(false);
  });

  it("rejeita cupom percentual > 100 e valida importação de mídia e produto", () => {
    expect(
      createCouponContractSchema.safeParse({
        code: "INVALIDO150",
        discountType: "PERCENTAGE",
        discountValue: 150,
      }).success,
    ).toBe(false);

    const okCoupon = createCouponContractSchema.safeParse({
      code: "bemvindo15",
      discountType: "PERCENTAGE",
      discountValue: 15,
    });
    expect(okCoupon.success && okCoupon.data.code === "BEMVINDO15").toBe(true);

    expect(
      importStockMediaContractSchema.safeParse({
        provider: "UNSPLASH",
        externalId: "abc",
        downloadUrl: "https://images.unsplash.com/photo-1",
        kind: "IMAGE",
        altPt: "Caderno de estudos",
        authorName: "Ana",
        licenseLabel: "Unsplash License",
      }).success,
    ).toBe(true);

    expect(
      upsertProductContractSchema.safeParse({
        productType: "RECORDED_COURSE",
        discipline: "PORTUGUESE",
        level: "B1",
        priceCents: 19900,
        slugPt: "portugues-claro",
        titlePt: "Português Claro",
        subtitlePt: "Curso prático de escrita.",
        slugIt: "portoghese-chiaro",
        titleIt: "Portoghese Chiaro",
        subtitleIt: "Corso pratico di scrittura.",
      }).success,
    ).toBe(true);

    expect(updateProductStatusContractSchema.safeParse({ status: "DRAFT" }).success).toBe(true);
    expect(updateProductStatusContractSchema.safeParse({ status: "PUBLISHED" }).success).toBe(true);
    expect(updateProductStatusContractSchema.safeParse({ status: "ARCHIVED" }).success).toBe(true);
    expect(
      updateProductStatusContractSchema.safeParse({ status: "DELETED" }).success,
    ).toBe(false);
    expect(
      updateProductStatusContractSchema.safeParse({ status: "DRAFT", extra: true }).success,
    ).toBe(false);
  });

  it("valida contratos de Condições Comerciais, Campanhas, CEFR multiselect e Restauração de Lixeira", () => {
    expect(
      upsertCommercialRuleContractSchema.safeParse({
        name: "Parcelamento 6x",
        acceptedPaymentMethods: ["PIX", "CREDIT_CARD"],
        maxInstallments: 6,
        minInstallmentCents: 3_000,
        pixDiscountPct: 5,
      }).success,
    ).toBe(true);

    expect(
      upsertCommercialRuleContractSchema.safeParse({
        name: "Sem métodos",
        acceptedPaymentMethods: [],
        maxInstallments: 6,
        minInstallmentCents: 3_000,
        pixDiscountPct: 5,
      }).success,
    ).toBe(false);

    expect(
      upsertOfferCampaignContractSchema.safeParse({
        name: "Semana Italiana",
        discountType: "PERCENTAGE",
        discountValue: 15,
        startsAt: "2026-12-01T00:00:00.000Z",
        endsAt: "2026-12-10T00:00:00.000Z",
      }).success,
    ).toBe(true);

    expect(
      upsertOfferCampaignContractSchema.safeParse({
        name: "Datas invertidas",
        discountType: "PERCENTAGE",
        discountValue: 15,
        startsAt: "2026-12-10T00:00:00.000Z",
        endsAt: "2026-12-01T00:00:00.000Z",
      }).success,
    ).toBe(false);

    expect(
      upsertProductContractSchema.safeParse({
        productType: "RECORDED_COURSE",
        discipline: "ITALIAN",
        cefrLevels: ["A1", "A2"],
        commercialRuleId: "01950600-0000-7000-8000-000000000001",
        priceCents: 29_700,
        slugPt: "italiano-a1-a2",
        titlePt: "Italiano A1–A2",
        subtitlePt: "Curso completo.",
        slugIt: "italiano-a1-a2-it",
        titleIt: "Italiano A1–A2",
        subtitleIt: "Corso completo.",
      }).success,
    ).toBe(true);

    const stackableCoupon = createCouponContractSchema.safeParse({
      code: "EXTRA10",
      discountType: "PERCENTAGE",
      discountValue: 10,
      stackableWithCampaign: true,
    });
    expect(stackableCoupon.success && stackableCoupon.data.stackableWithCampaign === true).toBe(true);

    expect(
      restoreTrashEntityContractSchema.safeParse({
        entityType: "PRODUCT",
        id: "01950300-0000-7000-8000-000000000001",
      }).success,
    ).toBe(true);
    expect(
      restoreTrashEntityContractSchema.safeParse({
        entityType: "INVALID_TYPE",
        id: "01950300-0000-7000-8000-000000000001",
      }).success,
    ).toBe(false);
  });
});

describe("Contrato de mensagens de contato — marcar como lida (item 10 do PO)", () => {
  it("aceita { read: boolean } e rejeita corpo vazio, tipo errado ou chaves extras", () => {
    expect(markContactMessageReadContractSchema.safeParse({ read: true }).success).toBe(true);
    expect(markContactMessageReadContractSchema.safeParse({ read: false }).success).toBe(true);
    expect(markContactMessageReadContractSchema.safeParse({}).success).toBe(false);
    expect(markContactMessageReadContractSchema.safeParse({ read: "true" }).success).toBe(false);
    expect(markContactMessageReadContractSchema.safeParse({ read: true, extra: 1 }).success).toBe(false);
  });
});

describe("Contrato de cupom — uso único por pessoa (item 12 do PO)", () => {
  it("default singleUsePerPerson=false, aceita true e rejeita tipo inválido", () => {
    const base = { code: "UNICO10", discountType: "PERCENTAGE" as const, discountValue: 10 };
    const dflt = createCouponContractSchema.safeParse(base);
    expect(dflt.success && dflt.data.singleUsePerPerson === false).toBe(true);
    const single = createCouponContractSchema.safeParse({ ...base, singleUsePerPerson: true });
    expect(single.success && single.data.singleUsePerPerson === true).toBe(true);
    expect(createCouponContractSchema.safeParse({ ...base, singleUsePerPerson: "yes" }).success).toBe(false);
  });
});

describe("Contratos de usuários do admin — item 5 do PO", () => {
  it("createAdminUserContractSchema: exige nome/e-mail/papel válido e aplica locale default pt", () => {
    const base = { name: "Ana Souza", email: "ana@juliapontes.com.br", role: "EDITOR" as const };
    const ok = createAdminUserContractSchema.safeParse(base);
    expect(ok.success && ok.data.locale === "pt").toBe(true);
    expect(createAdminUserContractSchema.safeParse({ ...base, role: "ADMIN", locale: "it" }).success).toBe(true);
    expect(createAdminUserContractSchema.safeParse({ ...base, role: "STUDENT" }).success).toBe(false);
    expect(createAdminUserContractSchema.safeParse({ ...base, email: "invalido" }).success).toBe(false);
    expect(createAdminUserContractSchema.safeParse({ ...base, name: "A" }).success).toBe(false);
    expect(createAdminUserContractSchema.safeParse({ ...base, extra: true }).success).toBe(false);
  });

  it("updateAdminUserContractSchema: aceita campos parciais e rejeita papel/valores inválidos", () => {
    expect(updateAdminUserContractSchema.safeParse({ disabled: true }).success).toBe(true);
    expect(updateAdminUserContractSchema.safeParse({ role: "ADMIN" }).success).toBe(true);
    expect(updateAdminUserContractSchema.safeParse({ name: "Nome Novo", role: "EDITOR", disabled: false }).success).toBe(true);
    expect(updateAdminUserContractSchema.safeParse({ role: "STUDENT" }).success).toBe(false);
    expect(updateAdminUserContractSchema.safeParse({ name: "A" }).success).toBe(false);
    expect(updateAdminUserContractSchema.safeParse({ unknown: 1 }).success).toBe(false);
  });
});
