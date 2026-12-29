import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";
import type { AuthenticatedActor, UserRole } from "./types";

/**
 * Catálogo explícito de ações protegidas pela matriz RBAC da plataforma
 * (docs/architecture/contratos-schema-first.md §2.8 & STRIDE §1.1).
 */
export type PermissionAction =
  | "account:read_self"
  | "account:lgpd_export"
  | "account:lgpd_delete"
  | "student:access_workspace"
  | "admin:access_studio"
  | "content:manage_blog"
  | "content:manage_free_area"
  | "content:manage_media"
  | "content:manage_pages"
  | "content:manage_site_ui"
  | "content:manage_taxonomy"
  | "content:manage_newsletter"
  | "clients:manage"
  | "commercial:manage_leads"
  | "users:manage_team"
  | "reports:view_commercial"
  | "lms:moderate_comments"
  | "lms:manage_lessons"
  | "lms:manage_courses"
  | "lms:manage_curriculum"
  | "lms:grade_assignments"
  | "billing:manage_coupons"
  | "billing:grant_manual_enrollment"
  | "billing:manage_finance_settings"
  | "users:manage_roles_and_delete"
  | "audit:read_logs"
  | "settings:manage_site"
  | "integrations:manage_secrets"
  | "ai_tutor:manage_knowledge"
  | "booking:manage_schedule";

/**
 * Ações restritas à área administrativa que exigem 2FA ativo na sessão para `ADMIN`.
 */
const ADMIN_2FA_ENFORCED_ACTIONS: ReadonlySet<PermissionAction> = new Set<PermissionAction>([
  "admin:access_studio",
  "content:manage_blog",
  "content:manage_free_area",
  "content:manage_media",
  "content:manage_pages",
  "content:manage_site_ui",
  "content:manage_taxonomy",
  "content:manage_newsletter",
  "clients:manage",
  "commercial:manage_leads",
  "users:manage_team",
  "reports:view_commercial",
  "lms:moderate_comments",
  "lms:manage_lessons",
  "lms:manage_courses",
  "lms:manage_curriculum",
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
]);

/**
 * Matriz explícita de permissões `(UserRole × PermissionAction)`.
 * `EDITOR` gerencia blog, área gratuita, mídia e moderação de comentários;
 * somente `ADMIN` acessa finanças, cupons, matrículas cortesia, exclusão de usuários, auditoria e configurações.
 */
const ROLE_PERMISSIONS: Readonly<Record<UserRole, ReadonlySet<PermissionAction>>> = Object.freeze({
  STUDENT: new Set<PermissionAction>([
    "account:read_self",
    "account:lgpd_export",
    "account:lgpd_delete",
    "student:access_workspace",
  ]),
  EDITOR: new Set<PermissionAction>([
    "account:read_self",
    "account:lgpd_export",
    "account:lgpd_delete",
    "student:access_workspace",
    "admin:access_studio",
    "content:manage_blog",
    "content:manage_free_area",
    "content:manage_media",
    "content:manage_pages",
    "lms:moderate_comments",
    "lms:manage_lessons",
  ]),
  ADMIN: new Set<PermissionAction>([
    "account:read_self",
    "account:lgpd_export",
    "account:lgpd_delete",
    "student:access_workspace",
    "admin:access_studio",
    "content:manage_blog",
    "content:manage_free_area",
    "content:manage_media",
    "content:manage_pages",
    "content:manage_site_ui",
    "content:manage_taxonomy",
    "content:manage_newsletter",
    "clients:manage",
    "commercial:manage_leads",
    "users:manage_team",
    "reports:view_commercial",
    "lms:moderate_comments",
    "lms:manage_lessons",
    "lms:manage_courses",
    "lms:manage_curriculum",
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
  ]),
});

/**
 * Verifica se um papel possui permissão para determinada ação.
 */
export function hasPermission(role: UserRole, action: PermissionAction): boolean {
  return ROLE_PERMISSIONS[role].has(action);
}

/**
 * Política central de autorização chamada obrigatoriamente nos casos de uso
 * (`src/application/`), garantindo defesa em profundidade contra bypass de middleware.
 *
 * Regras:
 * 1. Ator ausente ou conta anonimizada → `401 UNAUTHORIZED`;
 * 2. Papel sem permissão na matriz → `403 FORBIDDEN`;
 * 3. Papel `ADMIN` em ação administrativa sem verificação 2FA ativa na sessão → `403 TWO_FACTOR_REQUIRED`.
 */
export function assertPermission(
  actor: AuthenticatedActor | null,
  action: PermissionAction,
): Result<AuthenticatedActor, AppError> {
  if (
    !actor ||
    actor.user.anonymizedAt !== null ||
    (actor.user.disabledAt ?? null) !== null
  ) {
    return err(createAppError("UNAUTHORIZED", 401, "auth.errors.unauthenticated"));
  }

  if (!hasPermission(actor.user.role, action)) {
    return err(createAppError("FORBIDDEN", 403, "auth.errors.forbidden"));
  }

  if (
    actor.user.role === "ADMIN" &&
    ADMIN_2FA_ENFORCED_ACTIONS.has(action) &&
    actor.twoFactorVerifiedAt === null
  ) {
    return err(createAppError("TWO_FACTOR_REQUIRED", 403, "auth.errors.twoFactorRequired"));
  }

  return ok(actor);
}

/**
 * Retorna todas as ações permitidas para um papel (útil para auditoria e testes).
 */
export function listPermissionsForRole(role: UserRole): readonly PermissionAction[] {
  return Object.freeze([...ROLE_PERMISSIONS[role]]);
}
