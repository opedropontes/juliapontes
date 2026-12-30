import { describe, expect, it } from "vitest";
import {
  createCouponContractSchema,
  generalSettingsContractSchema,
  importStockMediaContractSchema,
  markContactMessageReadContractSchema,
  restoreTrashEntityContractSchema,
  updateProductStatusContractSchema,
  upsertBlogPostContractSchema,
  upsertCommercialRuleContractSchema,
  upsertInstitutionalPageContractSchema,
  upsertOfferCampaignContractSchema,
  upsertProductContractSchema,
  createAdminUserContractSchema,
  updateAdminUserContractSchema,
  updateSiteTextsContractSchema,
  upsertNavigationItemContractSchema,
  adminSiteTextsQuerySchema,
  adminClientsListQuerySchema,
  createClientContractSchema,
  upsertLessonContractSchema,
  upsertLibraryLessonContractSchema,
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

describe("Contrato de páginas institucionais — item 2 do PO", () => {
  const richDoc = {
    type: "doc" as const,
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Texto institucional válido." }] },
    ],
  };

  it("aceita PT ou IT, aplica status default DRAFT e preserva richContent/SEO", () => {
    const ptOnly = upsertInstitutionalPageContractSchema.safeParse({
      slug: "imprensa",
      pt: { title: "Imprensa", summary: "Materiais e contatos para jornalistas." },
    });
    expect(ptOnly.success).toBe(true);
    if (ptOnly.success) {
      expect(ptOnly.data.status).toBe("DRAFT");
      expect(ptOnly.data.pt?.richContent ?? null).toBeNull();
      expect(ptOnly.data.it).toBeUndefined();
    }

    const both = upsertInstitutionalPageContractSchema.safeParse({
      id: "01950300-0000-7000-8000-000000000010",
      slug: "imprensa",
      status: "PUBLISHED",
      pt: {
        title: "Imprensa",
        summary: "Materiais e contatos para jornalistas.",
        richContent: richDoc,
        seoTitle: "Imprensa — Júlia Pontes",
        seoDescription: "Fale com a assessoria e baixe materiais de imprensa.",
      },
      it: {
        title: "Stampa",
        summary: "Materiali e contatti per i giornalisti.",
        richContent: richDoc,
      },
    });
    expect(both.success).toBe(true);
    if (both.success) {
      expect(both.data.status).toBe("PUBLISHED");
      expect(both.data.pt?.richContent?.type).toBe("doc");
      expect(both.data.it?.seoTitle ?? null).toBeNull();
    }
  });

  it("rejeita payload sem tradução, slug com maiúscula/barra e chaves extras", () => {
    expect(
      upsertInstitutionalPageContractSchema.safeParse({ slug: "imprensa" }).success,
    ).toBe(false);
    expect(
      upsertInstitutionalPageContractSchema.safeParse({
        slug: "Imprensa",
        pt: { title: "Imprensa", summary: "Resumo com mais de dez caracteres." },
      }).success,
    ).toBe(false);
    expect(
      upsertInstitutionalPageContractSchema.safeParse({
        slug: "imprensa/brasil",
        pt: { title: "Imprensa", summary: "Resumo com mais de dez caracteres." },
      }).success,
    ).toBe(false);
    expect(
      upsertInstitutionalPageContractSchema.safeParse({
        slug: "imprensa",
        status: "DELETED",
        pt: { title: "Imprensa", summary: "Resumo com mais de dez caracteres." },
      }).success,
    ).toBe(false);
    expect(
      upsertInstitutionalPageContractSchema.safeParse({
        slug: "imprensa",
        pt: { title: "Imprensa", summary: "Resumo com mais de dez caracteres." },
        extra: true,
      }).success,
    ).toBe(false);
    expect(
      upsertInstitutionalPageContractSchema.safeParse({
        slug: "imprensa",
        pt: { title: "Imprensa", summary: "Resumo com mais de dez caracteres.", extra: 1 },
      }).success,
    ).toBe(false);
    expect(
      upsertInstitutionalPageContractSchema.safeParse({
        slug: "imprensa",
        pt: { title: "I", summary: "Resumo com mais de dez caracteres." },
      }).success,
    ).toBe(false);
    expect(
      upsertInstitutionalPageContractSchema.safeParse({
        slug: "imprensa",
        pt: { title: "Imprensa", summary: "curto" },
      }).success,
    ).toBe(false);
  });

  it("valida limites de SEO e rejeita richContent fora da allowlist do editor", () => {
    expect(
      upsertInstitutionalPageContractSchema.safeParse({
        slug: "imprensa",
        pt: {
          title: "Imprensa",
          summary: "Resumo com mais de dez caracteres.",
          seoTitle: "x".repeat(181),
        },
      }).success,
    ).toBe(false);
    expect(
      upsertInstitutionalPageContractSchema.safeParse({
        slug: "imprensa",
        pt: {
          title: "Imprensa",
          summary: "Resumo com mais de dez caracteres.",
          seoDescription: "x".repeat(321),
        },
      }).success,
    ).toBe(false);
    expect(
      upsertInstitutionalPageContractSchema.safeParse({
        slug: "imprensa",
        pt: {
          title: "Imprensa",
          summary: "Resumo com mais de dez caracteres.",
          richContent: { type: "doc", content: [{ type: "script", text: "alert(1)" }] },
        },
      }).success,
    ).toBe(false);
    expect(
      upsertInstitutionalPageContractSchema.safeParse({
        slug: "imprensa",
        pt: {
          title: "Imprensa",
          summary: "Resumo com mais de dez caracteres.",
          richContent: { type: "html", content: [] },
        },
      }).success,
    ).toBe(false);
  });
});

describe("Contratos de textos da UI e menus — item 3 do PO", () => {
  it("updateSiteTextsContractSchema: aceita lote com override e reset (null), rejeita lote vazio e chave curta", () => {
    const ok = updateSiteTextsContractSchema.safeParse({
      updates: [
        { key: "nav.catalog", locale: "pt", value: "Cursos e Materiais" },
        { key: "nav.catalog", locale: "it", value: null },
      ],
    });
    expect(ok.success).toBe(true);

    expect(updateSiteTextsContractSchema.safeParse({ updates: [] }).success).toBe(false);
    expect(
      updateSiteTextsContractSchema.safeParse({
        updates: [{ key: "a", locale: "pt", value: "x" }],
      }).success,
    ).toBe(false);
    expect(
      updateSiteTextsContractSchema.safeParse({
        updates: [{ key: "nav.catalog", locale: "es", value: "x" }],
      }).success,
    ).toBe(false);
    expect(
      updateSiteTextsContractSchema.safeParse({
        updates: [{ key: "nav.catalog", locale: "pt", value: "x", extra: 1 }],
      }).success,
    ).toBe(false);
    const tooMany = Array.from({ length: 201 }, (_, i) => ({
      key: `nav.k${i}`,
      locale: "pt",
      value: "x",
    }));
    expect(updateSiteTextsContractSchema.safeParse({ updates: tooMany }).success).toBe(false);
  });

  it("upsertNavigationItemContractSchema: valida href seguro, flags Cabeçalho/Rodapé, rótulos e defaults", () => {
    const base = {
      showInHeader: true,
      showInFooter: false,
      href: "/cursos",
      labelPt: "Cursos",
      labelIt: "Corsi",
      position: 1,
    };
    const ok = upsertNavigationItemContractSchema.safeParse(base);
    expect(ok.success && ok.data.isVisible === true).toBe(true);
    expect(upsertNavigationItemContractSchema.safeParse({ ...base, href: "https://exemplo.test/guia" }).success).toBe(true);
    expect(
      upsertNavigationItemContractSchema.safeParse({
        ...base,
        id: "01950600-0000-7000-8000-000000000001",
        showInHeader: false,
        showInFooter: true,
        isVisible: false,
      }).success,
    ).toBe(true);
    expect(
      upsertNavigationItemContractSchema.safeParse({
        ...base,
        showInHeader: true,
        showInFooter: true,
      }).success,
    ).toBe(true);

    for (const badHref of ["javascript:alert(1)", "//evil.test", "ftp://x", "/com espaço", "texto"]) {
      expect(
        upsertNavigationItemContractSchema.safeParse({ ...base, href: badHref }).success,
        `href deveria ser rejeitado: ${badHref}`,
      ).toBe(false);
    }
    // Flags: ambas desmarcadas → refine rejeita no campo da flag; `area` legada vira chave desconhecida.
    const bothOff = upsertNavigationItemContractSchema.safeParse({
      ...base,
      showInHeader: false,
      showInFooter: false,
    });
    expect(bothOff.success).toBe(false);
    if (!bothOff.success) {
      expect(bothOff.error.issues.some((issue) => issue.path.includes("showInHeader"))).toBe(true);
    }
    expect(upsertNavigationItemContractSchema.safeParse({ ...base, area: "HEADER" }).success).toBe(false);
    expect(upsertNavigationItemContractSchema.safeParse({ ...base, showInHeader: undefined }).success).toBe(false);
    expect(upsertNavigationItemContractSchema.safeParse({ ...base, labelPt: "" }).success).toBe(false);
    expect(upsertNavigationItemContractSchema.safeParse({ ...base, labelIt: "" }).success).toBe(false);
    expect(upsertNavigationItemContractSchema.safeParse({ ...base, position: 0 }).success).toBe(false);
    expect(upsertNavigationItemContractSchema.safeParse({ ...base, position: 1000 }).success).toBe(false);
    expect(upsertNavigationItemContractSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
  });

  it("adminClientsListQuerySchema: aplica defaults ALL/page 1/pageSize 20 e rejeita tipo/valores inválidos", () => {
    expect(adminClientsListQuerySchema.parse({})).toEqual({ type: "ALL", page: 1, pageSize: 20 });
    expect(
      adminClientsListQuerySchema.parse({ q: " zuleica ", type: "FREE", page: "2", pageSize: "50" }),
    ).toEqual({ q: "zuleica", type: "FREE", page: 2, pageSize: 50 });
    expect(adminClientsListQuerySchema.safeParse({ type: "STUDENT" }).success).toBe(true);
    expect(adminClientsListQuerySchema.safeParse({ type: "PAID" }).success).toBe(false);
    expect(adminClientsListQuerySchema.safeParse({ page: 0 }).success).toBe(false);
    expect(adminClientsListQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
    expect(adminClientsListQuerySchema.safeParse({ q: "a".repeat(121) }).success).toBe(false);
    expect(adminClientsListQuerySchema.safeParse({ extra: 1 }).success).toBe(false);
  });

  it("createClientContractSchema: exige CPF válido, e-mail válido, locale default pt e rejeita chaves extras", () => {
    const base = { name: "Cliente Novo", email: "cliente@x.test", cpf: "529.982.247-25" };
    const ok = createClientContractSchema.parse(base);
    expect(ok.locale).toBe("pt");
    expect(ok.phone).toBeUndefined();
    expect(
      createClientContractSchema.safeParse({ ...base, cpf: "52998224725", phone: "+55 (11) 99999-0000", locale: "it" })
        .success,
    ).toBe(true);
    expect(createClientContractSchema.safeParse({ ...base, phone: null }).success).toBe(true);
    expect(createClientContractSchema.safeParse({ ...base, cpf: "111.111.111-11" }).success).toBe(false);
    expect(createClientContractSchema.safeParse({ ...base, cpf: "123" }).success).toBe(false);
    expect(createClientContractSchema.safeParse({ name: base.name, email: base.email }).success).toBe(false);
    expect(createClientContractSchema.safeParse({ ...base, email: "invalido" }).success).toBe(false);
    expect(createClientContractSchema.safeParse({ ...base, name: "A" }).success).toBe(false);
    expect(createClientContractSchema.safeParse({ ...base, phone: "abc" }).success).toBe(false);
    expect(createClientContractSchema.safeParse({ ...base, locale: "es" }).success).toBe(false);
    expect(createClientContractSchema.safeParse({ ...base, extra: true }).success).toBe(false);
  });

  it("queries de textos aceitam filtros opcionais e rejeitam parâmetros desconhecidos", () => {
    expect(adminSiteTextsQuerySchema.safeParse({}).success).toBe(true);
    expect(adminSiteTextsQuerySchema.safeParse({ namespace: "nav", q: "cursos" }).success).toBe(true);
    expect(adminSiteTextsQuerySchema.safeParse({ area: "HEADER" }).success).toBe(false);
  });
});

describe("Contrato da biblioteca de aulas — item 9 do PO", () => {
  const base = {
    titlePt: "Aula de Vogais",
    titleIt: "Lezione di Vocali",
    summaryPt: "Resumo da aula",
    summaryIt: "Riassunto della lezione",
    contentNotesPt: "Notas da aula",
    contentNotesIt: "Note della lezione",
  };

  it("upsertLibraryLessonContractSchema: aplica defaults, aceita vídeo opcional e rejeita moduleId/chaves extras", () => {
    const parsed = upsertLibraryLessonContractSchema.parse(base);
    expect(parsed).toEqual({
      ...base,
      durationSeconds: 600,
      isFreePreview: false,
      indexInTutor: false,
      categoryIds: [],
      tagIds: [],
      disciplineIds: [],
    });
    expect(
      upsertLibraryLessonContractSchema.safeParse({
        ...base,
        id: "01950600-0000-7000-8000-000000000101",
        videoProvider: "YOUTUBE",
        videoExternalId: "M7lc1UVf-VE",
        durationSeconds: "900",
        isFreePreview: true,
      }).success,
    ).toBe(true);
    expect(
      upsertLibraryLessonContractSchema.safeParse({ ...base, moduleId: "01950600-0000-7000-8000-000000000102" })
        .success,
    ).toBe(false);
    expect(upsertLibraryLessonContractSchema.safeParse({ ...base, titlePt: "A" }).success).toBe(false);
    expect(upsertLibraryLessonContractSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
  });

  it("generalSettingsContractSchema: correctionDeadlineDays inteiro em 1..90, .strict() rejeita chaves extras", () => {
    expect(generalSettingsContractSchema.safeParse({ correctionDeadlineDays: 1 }).success).toBe(true);
    expect(generalSettingsContractSchema.safeParse({ correctionDeadlineDays: 7 }).success).toBe(true);
    expect(generalSettingsContractSchema.safeParse({ correctionDeadlineDays: 90 }).success).toBe(true);

    expect(generalSettingsContractSchema.safeParse({ correctionDeadlineDays: 0 }).success).toBe(false);
    expect(generalSettingsContractSchema.safeParse({ correctionDeadlineDays: 91 }).success).toBe(false);
    expect(generalSettingsContractSchema.safeParse({ correctionDeadlineDays: 1.5 }).success).toBe(false);
    expect(generalSettingsContractSchema.safeParse({ correctionDeadlineDays: "7" }).success).toBe(false);
    expect(generalSettingsContractSchema.safeParse({}).success).toBe(false);
    expect(
      generalSettingsContractSchema.safeParse({ correctionDeadlineDays: 7, extra: true }).success,
    ).toBe(false);
  });

  it("upsertLessonContractSchema: moduleId passa a ser opcional/nullable (legado) mantendo position", () => {
    const withoutModule = upsertLessonContractSchema.parse(base);
    expect(withoutModule.moduleId).toBeUndefined();
    expect(withoutModule.position).toBe(1);
    const withNull = upsertLessonContractSchema.parse({ ...base, moduleId: null, position: "3" });
    expect(withNull.moduleId).toBeNull();
    expect(withNull.position).toBe(3);
    expect(
      upsertLessonContractSchema.safeParse({ ...base, moduleId: "01950600-0000-7000-8000-000000000102" })
        .success,
    ).toBe(true);
    expect(upsertLessonContractSchema.safeParse({ ...base, moduleId: "nao-uuid" }).success).toBe(false);
  });
});
