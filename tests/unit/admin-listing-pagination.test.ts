import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { AdminService } from "@/application/admin/admin.service";
import {
  adminOrdersListQuerySchema,
  adminPagedListQuerySchema,
} from "@/application/contracts/admin.contracts";
import { buildPagedListUrl } from "@/components/admin/ui/useAdminPagedList";
import {
  ADMIN_DEFAULT_PAGE_SIZE,
  ADMIN_MAX_PAGE_SIZE,
  buildContainsPattern,
  escapeLikePattern,
  normalizeAdminPagination,
  normalizeSearchTerm,
} from "@/domain/admin/pagination";
import type {
  AdminAuditLogRecord,
  AdminContactMessageRecord,
  AdminOrderSummary,
  AdminPagedResult,
  AdminStudentRecord,
} from "@/domain/admin/types";
import type { AuthenticatedActor } from "@/domain/identity/types";
import type { AdminRepositoryPort } from "@/domain/ports/admin.ports";

const NOW = new Date("2026-12-27T02:00:00.000Z");
const ADMIN_ID = "01950000-0000-7000-8000-000000000011";

function makeActor(
  role: AuthenticatedActor["user"]["role"],
  twoFactorVerified = true,
): AuthenticatedActor {
  return {
    sessionId: "01950000-0000-7000-8000-000000000010",
    twoFactorEnabled: twoFactorVerified,
    twoFactorVerifiedAt: twoFactorVerified ? NOW : null,
    user: {
      id: ADMIN_ID,
      name: "Júlia Pontes",
      email: "julia@juliapontes.test",
      passwordHash: "hash",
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

function page<T>(items: readonly T[], total: number, pageNo = 1, pageSize = 10): AdminPagedResult<T> {
  return { items, total, page: pageNo, pageSize };
}

const student: AdminStudentRecord = {
  id: "01950000-0000-7000-8000-000000000101",
  name: "Aluna Antiga",
  email: "antiga@juliapontes.test",
  role: "STUDENT",
  preferredLocale: "pt",
  creditBalance: 4,
  activeEntitlements: [],
  createdAt: "2020-01-15T10:00:00.000Z",
};

const order: AdminOrderSummary = {
  id: "01950000-0000-7000-8000-000000000201",
  studentName: "Aluna Antiga",
  studentEmail: "antiga@juliapontes.test",
  productTitles: "Curso Antigo",
  status: "PAID",
  totalCents: 19900,
  paymentMethod: "PIX",
  createdAt: "2020-02-01T10:00:00.000Z",
};

const contact: AdminContactMessageRecord = {
  id: "01950000-0000-7000-8000-000000000301",
  name: "Mensagem Antiga",
  email: "antiga@juliapontes.test",
  locale: "pt",
  subject: "Dúvida antiga",
  message: "Mensagem enviada há muito tempo.",
  readAt: null,
  readByUserId: null,
  createdAt: "2020-03-01T10:00:00.000Z",
};

const auditLog: AdminAuditLogRecord = {
  id: "01950000-0000-7000-8000-000000000401",
  actorEmail: "admin@juliapontes.test",
  action: "OLD_LEGACY_ACTION",
  resourceType: "user",
  resourceId: "01950000-0000-7000-8000-000000000101",
  metadataSafe: {},
  createdAt: "2020-04-01T10:00:00.000Z",
};

describe("Paginação administrativa — helpers de domínio", () => {
  it("normaliza defaults e limita página e pageSize a faixas seguras", () => {
    expect(ADMIN_DEFAULT_PAGE_SIZE).toBe(10);
    expect(ADMIN_MAX_PAGE_SIZE).toBe(100);

    expect(normalizeAdminPagination()).toEqual({ page: 1, pageSize: 10, offset: 0 });
    expect(normalizeAdminPagination({ page: 3, pageSize: 20 })).toEqual({
      page: 3,
      pageSize: 20,
      offset: 40,
    });
    expect(normalizeAdminPagination({ page: 0, pageSize: 0 })).toEqual({
      page: 1,
      pageSize: 10,
      offset: 0,
    });
    expect(normalizeAdminPagination({ page: -5, pageSize: -1 })).toEqual({
      page: 1,
      pageSize: 10,
      offset: 0,
    });
    expect(normalizeAdminPagination({ page: Number.NaN, pageSize: Number.NaN })).toEqual({
      page: 1,
      pageSize: 10,
      offset: 0,
    });
    expect(normalizeAdminPagination({ page: 2.9, pageSize: 500 })).toEqual({
      page: 2,
      pageSize: 100,
      offset: 100,
    });
  });

  it("normaliza termo de busca e escapa curingas do LIKE/ILIKE", () => {
    expect(normalizeSearchTerm(undefined)).toBeNull();
    expect(normalizeSearchTerm("   ")).toBeNull();
    expect(normalizeSearchTerm("  Aluna Antiga  ")).toBe("Aluna Antiga");
    expect(normalizeSearchTerm("x".repeat(200))?.length).toBe(120);

    expect(escapeLikePattern("100%_teste\\ok")).toBe("100\\%\\_teste\\\\ok");
    expect(buildContainsPattern("Zuleica%Antiga")).toBe("%Zuleica\\%Antiga%");
  });
});

describe("Paginação administrativa — contratos Zod de query", () => {
  it("aplica defaults e rejeita página/pageSize fora dos limites", () => {
    const defaults = adminPagedListQuerySchema.safeParse({
      page: undefined,
      pageSize: undefined,
    });
    expect(defaults.success && defaults.data).toMatchObject({ page: 1, pageSize: 10 });

    expect(adminPagedListQuerySchema.safeParse({ page: 0 }).success).toBe(false);
    expect(adminPagedListQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
    expect(adminPagedListQuerySchema.safeParse({ page: "abc" }).success).toBe(false);
    expect(adminPagedListQuerySchema.safeParse({ desconhecido: 1 }).success).toBe(false);

    const valid = adminPagedListQuerySchema.safeParse({
      q: "  zuleica ",
      page: "2",
      pageSize: "20",
    });
    expect(valid.success && valid.data).toEqual({ q: "zuleica", page: 2, pageSize: 20 });
  });

  it("valida status de pedido contra o enum real do domínio", () => {
    for (const status of ["PENDING", "PAID", "FAILED", "REFUNDED", "CHARGEBACK", "CANCELED"]) {
      expect(adminOrdersListQuerySchema.safeParse({ status }).success).toBe(true);
    }
    expect(adminOrdersListQuerySchema.safeParse({ status: "OVERDUE" }).success).toBe(false);
    expect(adminOrdersListQuerySchema.safeParse({ status: "CANCELLED" }).success).toBe(false);
  });
});

describe("Paginação administrativa — AdminService delega ao repositório com RBAC", () => {
  function setup() {
    const listStudents = vi.fn().mockResolvedValue(page([student], 41, 2, 20));
    const listOrders = vi.fn().mockResolvedValue(page([order], 17));
    const listContactMessages = vi.fn().mockResolvedValue(page([contact], 5));
    const listAuditLogs = vi.fn().mockResolvedValue(page([auditLog], 300, 2, 15));
    const repo = {
      listStudents,
      listOrders,
      listContactMessages,
      listAuditLogs,
    } as unknown as AdminRepositoryPort;
    const service = new AdminService({
      repo,
      storage: {} as never,
      optimizer: {} as never,
      stockMedia: {} as never,
      cipher: {} as never,
      clock: { now: () => NOW },
      envMediaKeys: {},
      resendConfigured: false,
    });
    return { service, listStudents, listOrders, listContactMessages, listAuditLogs };
  }

  it("exige billing:manage_finance_settings para listar alunos, pedidos e contatos", async () => {
    const { service, listStudents, listOrders, listContactMessages } = setup();
    const editor = makeActor("EDITOR");

    const studentsForbidden = await service.listStudents(editor, "pt", { search: "ana" });
    expect(studentsForbidden.ok).toBe(false);
    if (!studentsForbidden.ok) expect(studentsForbidden.error.code).toBe("FORBIDDEN");

    expect((await service.listOrders(editor, { status: "PAID" })).ok).toBe(false);
    expect((await service.listContactMessages(editor, { search: "antiga" })).ok).toBe(false);
    expect(listStudents).not.toHaveBeenCalled();
    expect(listOrders).not.toHaveBeenCalled();
    expect(listContactMessages).not.toHaveBeenCalled();
  });

  it("propaga locale, filtros e paginação ao repositório e devolve o contrato com total", async () => {
    const { service, listStudents, listOrders, listContactMessages } = setup();
    const admin = makeActor("ADMIN");

    const studentsRes = await service.listStudents(admin, "it", {
      search: "antiga",
      page: 2,
      pageSize: 20,
    });
    expect(studentsRes.ok).toBe(true);
    if (studentsRes.ok) {
      expect(studentsRes.data.total).toBe(41);
      expect(studentsRes.data.items[0]?.id).toBe(student.id);
    }
    expect(listStudents).toHaveBeenCalledWith("it", { search: "antiga", page: 2, pageSize: 20 });

    const ordersRes = await service.listOrders(admin, { search: "antiga", status: "PAID" });
    expect(ordersRes.ok && ordersRes.data.total).toBe(17);
    expect(listOrders).toHaveBeenCalledWith({ search: "antiga", status: "PAID" });

    const contactsRes = await service.listContactMessages(admin, { search: "antiga" });
    expect(contactsRes.ok && contactsRes.data.total).toBe(5);
    expect(listContactMessages).toHaveBeenCalledWith({ search: "antiga" });
  });

  it("listAuditLogs exige audit:read_logs com 2FA e retorna página com total", async () => {
    const { service, listAuditLogs } = setup();
    const adminNo2fa = makeActor("ADMIN", false);
    const admin = makeActor("ADMIN");

    const blocked = await service.listAuditLogs(adminNo2fa, { search: "OLD" });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error.code).toBe("TWO_FACTOR_REQUIRED");
    expect(listAuditLogs).not.toHaveBeenCalled();

    const allowed = await service.listAuditLogs(admin, { search: "OLD", page: 2, pageSize: 15 });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) {
      expect(allowed.data.total).toBe(300);
      expect(allowed.data.items[0]?.action).toBe("OLD_LEGACY_ACTION");
    }
    expect(listAuditLogs).toHaveBeenCalledWith({ search: "OLD", page: 2, pageSize: 15 });
  });
});

describe("Paginação administrativa — URL da API usada pela UI", () => {
  it("monta a URL de listagem omitindo parâmetros vazios e codificando a busca", () => {
    expect(
      buildPagedListUrl("/api/admin/orders", {
        page: 2,
        pageSize: 10,
        q: "  joão & cia ",
        status: undefined,
      }),
    ).toBe("/api/admin/orders?page=2&pageSize=10&q=jo%C3%A3o+%26+cia");
    expect(buildPagedListUrl("/api/admin/contacts", { page: 1, pageSize: 10, q: "   " })).toBe(
      "/api/admin/contacts?page=1&pageSize=10",
    );
  });

  it("componentes administrativos consomem a paginação da API (sem fatiar lista local)", () => {
    const adminDir = resolve(import.meta.dirname, "../../src/components/admin");
    const contacts = readFileSync(join(adminDir, "commercial/CommercialContactsClient.tsx"), "utf8");
    const orders = readFileSync(join(adminDir, "commercial/CommercialOrdersClient.tsx"), "utf8");
    const clients = readFileSync(join(adminDir, "clients/ClientsStudioClient.tsx"), "utf8");
    const commercial = [contacts, orders].join("\n");
    const settings = readFileSync(join(adminDir, "AdminSettingsClient.tsx"), "utf8");

    expect(contacts).toContain("useAdminPagedList");
    expect(contacts).toContain("/api/admin/contacts");
    expect(orders).toContain("useAdminPagedList");
    expect(orders).toContain("/api/admin/orders");
    expect(clients).toContain("useAdminPagedList");
    expect(clients).toContain("/api/admin/clients");
    expect(commercial).not.toMatch(/const\s+pagedOrders\s*=\s*useMemo/gu);

    expect(settings).toContain("useAdminPagedList");
    expect(settings).toContain("/api/admin/audit-logs");
    expect(settings).not.toMatch(/const\s+pagedLogs\s*=\s*useMemo/gu);
  });
});

describe("Paginação administrativa — migração de índices de ordenação", () => {
  it("cria índices com IF NOT EXISTS em users(created_at), audit_logs(created_at) e orders(created_at)", () => {
    const drizzleDir = resolve(import.meta.dirname, "../../drizzle");
    const sqlFiles = readdirSync(drizzleDir).filter((name) => name.endsWith(".sql"));
    const journal = JSON.parse(readFileSync(join(drizzleDir, "meta/_journal.json"), "utf8")) as {
      readonly entries: ReadonlyArray<{ readonly tag: string; readonly idx: number }>;
    };

    const requiredIndexes: ReadonlyArray<readonly [string, string]> = [
      ["users_created_at_idx", '"users"'],
      ["audit_logs_created_at_idx", '"audit_logs"'],
      ["orders_created_at_idx", '"orders"'],
    ];

    for (const [indexName, table] of requiredIndexes) {
      const definingFile = sqlFiles.find((file) =>
        readFileSync(join(drizzleDir, file), "utf8").includes(`"${indexName}"`),
      );
      expect(definingFile, `índice ${indexName} ausente em drizzle/*.sql`).toBeDefined();
      const sqlText = readFileSync(join(drizzleDir, definingFile!), "utf8");
      const createStmt = new RegExp(
        `CREATE\\s+INDEX\\s+IF\\s+NOT\\s+EXISTS\\s+"${indexName}"[\\s\\S]*?ON\\s+${table}(?:\\s+USING\\s+btree)?\\s*\\(\\s*"created_at"`,
        "u",
      );
      expect(sqlText, `${indexName} deve ser criado com IF NOT EXISTS sobre ${table}(created_at)`).toMatch(
        createStmt,
      );
      const tag = definingFile!.replace(/\.sql$/u, "");
      const entry = journal.entries.find((e) => e.tag === tag);
      expect(entry, `migração ${tag} ausente em drizzle/meta/_journal.json`).toBeDefined();
      expect(Math.max(...journal.entries.map((e) => e.idx))).toBeGreaterThanOrEqual(11);
    }
  });
});
