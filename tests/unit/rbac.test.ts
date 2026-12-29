import { describe, expect, it } from "vitest";
import {
  assertPermission,
  hasPermission,
  listPermissionsForRole,
  type PermissionAction,
} from "@/domain/identity/rbac";
import type { AuthenticatedActor, UserRole } from "@/domain/identity/types";

function makeActor(
  role: UserRole,
  options: { readonly twoFactorVerified?: boolean; readonly anonymized?: boolean } = {},
): AuthenticatedActor {
  const now = new Date("2026-12-26T00:00:00.000Z");
  return {
    sessionId: "session-hash",
    twoFactorEnabled: role === "ADMIN",
    twoFactorVerifiedAt: options.twoFactorVerified ? now : null,
    user: {
      id: "01950000-0000-7000-8000-000000000001",
      email: `${role.toLowerCase()}@exemplo.com`,
      name: `Usuário ${role}`,
      passwordHash: "hash",
      role,
      preferredLocale: "pt",
      emailVerifiedAt: now,
      phone: null,
      birthDate: null,
      guardianName: null,
      guardianEmail: null,
      guardianConsentAt: null,
      acceptedTermsAt: now,
      marketingConsentAt: null,
      anonymizedAt: options.anonymized ? now : null,
      createdAt: now,
      updatedAt: now,
    },
  };
}

describe("Matriz RBAC e exigência de 2FA para ADMIN (STRIDE §1.1)", () => {
  const adminOnlyActions: readonly PermissionAction[] = [
    "lms:manage_courses",
    "lms:grade_assignments",
    "billing:manage_coupons",
    "billing:grant_manual_enrollment",
    "billing:manage_finance_settings",
    "users:manage_roles_and_delete",
    "audit:read_logs",
    "settings:manage_site",
    "integrations:manage_secrets",
    "ai_tutor:manage_knowledge",
    "booking:manage_schedule",
    "content:manage_site_ui",
    "clients:manage",
    "commercial:manage_leads",
    "users:manage_team",
    "reports:view_commercial",
    "content:manage_taxonomy",
    "content:manage_newsletter",
    "lms:manage_curriculum",
  ];

  const editorActions: readonly PermissionAction[] = [
    "admin:access_studio",
    "content:manage_blog",
    "content:manage_free_area",
    "content:manage_media",
    "content:manage_pages",
    "lms:moderate_comments",
    "lms:manage_lessons",
  ];

  it("bloqueia ator ausente ou conta anonimizada com 401 UNAUTHORIZED", () => {
    const anonResult = assertPermission(null, "account:read_self");
    expect(anonResult.ok).toBe(false);
    if (!anonResult.ok) {
      expect(anonResult.error.code).toBe("UNAUTHORIZED");
      expect(anonResult.error.httpStatus).toBe(401);
    }

    const scrubbed = assertPermission(
      makeActor("STUDENT", { anonymized: true }),
      "account:read_self",
    );
    expect(scrubbed.ok).toBe(false);
    if (!scrubbed.ok) {
      expect(scrubbed.error.code).toBe("UNAUTHORIZED");
    }
  });

  it("restringe STUDENT apenas à própria conta e área de aluno", () => {
    const student = makeActor("STUDENT");
    expect(assertPermission(student, "account:read_self").ok).toBe(true);
    expect(assertPermission(student, "account:lgpd_export").ok).toBe(true);
    expect(assertPermission(student, "account:lgpd_delete").ok).toBe(true);
    expect(assertPermission(student, "student:access_workspace").ok).toBe(true);

    for (const action of [...editorActions, ...adminOnlyActions]) {
      const res = assertPermission(student, action);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe("FORBIDDEN");
        expect(res.error.httpStatus).toBe(403);
      }
    }
  });

  it("permite a EDITOR conteúdo/blog/mídia/comentários e bloqueia ações financeiras/admin", () => {
    const editor = makeActor("EDITOR");
    for (const action of editorActions) {
      expect(assertPermission(editor, action).ok).toBe(true);
    }
    for (const action of adminOnlyActions) {
      const res = assertPermission(editor, action);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe("FORBIDDEN");
      }
    }
  });

  it("bloqueia ADMIN sem 2FA ativo na sessão em todas as ações administrativas (TWO_FACTOR_REQUIRED)", () => {
    const adminNo2fa = makeActor("ADMIN", { twoFactorVerified: false });
    expect(assertPermission(adminNo2fa, "account:read_self").ok).toBe(true);

    for (const action of [...editorActions, ...adminOnlyActions]) {
      const res = assertPermission(adminNo2fa, action);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe("TWO_FACTOR_REQUIRED");
        expect(res.error.httpStatus).toBe(403);
      }
    }
  });

  it("libera todas as ações para ADMIN com 2FA verificado na sessão", () => {
    const adminWith2fa = makeActor("ADMIN", { twoFactorVerified: true });
    expect(listPermissionsForRole("ADMIN")).toContain("content:manage_taxonomy");
    for (const action of listPermissionsForRole("ADMIN")) {
      expect(hasPermission("ADMIN", action)).toBe(true);
      expect(assertPermission(adminWith2fa, action).ok).toBe(true);
    }
  });
});
