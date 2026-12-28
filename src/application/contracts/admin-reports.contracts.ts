import { z } from "zod";
import type { ReportPeriodPreset } from "@/domain/admin/report-period";

/**
 * Contratos Schema-First dos relatórios comerciais (item 11 do PO — ADR-0015).
 * Períodos (`reportPeriodSchema`), granularidade da série, Curva ABC, export CSV e a
 * listagem administrativa de assinaturas recorrentes.
 */

/** Presets de período aceitos na query string (mesma união do domínio `report-period`). */
export const reportPeriodPresetSchema = z.enum([
  "current_month",
  "previous_month",
  "last_90_days",
  "quarter",
  "month",
  "custom",
]);

/** Granularidade da série temporal (`day` ≤ 62 dias, `week` ≤ 180, `month` acima — padrão). */
export const reportGranularitySchema = z.enum(["day", "week", "month"]);

/**
 * Período do relatório: união discriminada por `preset` (`.strict()` em todas as variantes).
 * `quarter`/`year` e `month`/`year` são coagidos de string (query), `custom` exige `from`/`to`
 * em ISO 8601 com `to` estritamente depois de `from`.
 *
 * @example
 * reportPeriodSchema.parse({ preset: "quarter", quarter: "2", year: "2026" });
 * // => { preset: "quarter", quarter: 2, year: 2026 }
 */
export const reportPeriodSchema = z.discriminatedUnion("preset", [
  z.object({ preset: z.literal("current_month") }).strict(),
  z.object({ preset: z.literal("previous_month") }).strict(),
  z.object({ preset: z.literal("last_90_days") }).strict(),
  z
    .object({
      preset: z.literal("quarter"),
      quarter: z.coerce.number().int().min(1).max(4),
      year: z.coerce.number().int().min(2000).max(2100),
    })
    .strict(),
  z
    .object({
      preset: z.literal("month"),
      month: z.coerce.number().int().min(1).max(12),
      year: z.coerce.number().int().min(2000).max(2100),
    })
    .strict(),
  z
    .object({
      preset: z.literal("custom"),
      from: z.string().datetime(),
      to: z.string().datetime(),
    })
    .strict()
    .superRefine((value, ctx) => {
      if (Date.parse(value.to) <= Date.parse(value.from)) {
        ctx.addIssue({
          code: "custom",
          path: ["to"],
          message: "adminStudio.reports.errors.invalidRange",
        });
      }
    }),
]);

/** Query dos relatórios de período único (`overview`, `sales`, `subscriptions`, `coupons`). */
export const reportQuerySchema = z
  .object({
    period: reportPeriodSchema.default({ preset: "current_month" }),
    granularity: reportGranularitySchema.optional(),
  })
  .strict();

/** Query da Curva ABC: dimensão obrigatória (`customer` | `product`) + período (padrão mês atual). */
export const abcQuerySchema = z
  .object({
    dimension: z.enum(["customer", "product"]),
    period: reportPeriodSchema.default({ preset: "current_month" }),
  })
  .strict();

/** Conjuntos exportáveis em CSV (`GET /api/admin/reports/export?kind=`). */
export const reportExportKindSchema = z.enum([
  "overview",
  "sales",
  "subscriptions",
  "subscriptions-cohorts",
  "abc-customer",
  "abc-product",
  "coupons",
]);

/** Query do export CSV: `kind` obrigatório, `format` só `csv` (padrão), período e granularidade. */
export const reportExportQuerySchema = z
  .object({
    kind: reportExportKindSchema,
    format: z.literal("csv").default("csv"),
    period: reportPeriodSchema.default({ preset: "current_month" }),
    granularity: reportGranularitySchema.optional(),
  })
  .strict();

/** Query da listagem administrativa de assinaturas (`GET /api/admin/subscriptions`). */
export const adminSubscriptionsListQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    status: z.enum(["TRIALING", "ACTIVE", "PAST_DUE", "CANCELED", "EXPIRED"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type ReportPeriodContractInput = z.infer<typeof reportPeriodSchema>;
export type ReportQueryInput = z.infer<typeof reportQuerySchema>;
export type AbcQueryInput = z.infer<typeof abcQuerySchema>;
export type ReportExportKind = z.infer<typeof reportExportKindSchema>;
export type ReportExportQueryInput = z.infer<typeof reportExportQuerySchema>;
export type AdminSubscriptionsListQueryInput = z.infer<
  typeof adminSubscriptionsListQuerySchema
>;

/** Leitura mínima de query string (`URLSearchParams` ou stub de teste). */
export interface ReportSearchParamsReader {
  get(name: string): string | null;
}

/**
 * Monta o objeto bruto de `period` a partir dos parâmetros de query conforme o `preset`
 * (padrão `current_month`). Parâmetros de outros presets são ignorados; a validação fica
 * a cargo de `reportPeriodSchema` (rejeita faixa/datetime inválidos).
 *
 * @param sp Leitor de query string (`request.nextUrl.searchParams`).
 * @returns Objeto candidato a `ReportPeriodContractInput`.
 * @throws Nunca lança.
 * @example
 * reportPeriodFromSearchParams({ get: (k) => (k === "preset" ? "quarter" : k === "quarter" ? "2" : k === "year" ? "2026" : null) });
 * // => { preset: "quarter", quarter: "2", year: "2026" }
 */
function reportPeriodFromSearchParams(
  sp: ReportSearchParamsReader,
): Record<string, unknown> {
  const preset = sp.get("preset") ?? "current_month";
  switch (preset) {
    case "quarter":
      return {
        preset,
        quarter: sp.get("quarter") ?? undefined,
        year: sp.get("year") ?? undefined,
      };
    case "month":
      return {
        preset,
        month: sp.get("month") ?? undefined,
        year: sp.get("year") ?? undefined,
      };
    case "custom":
      return { preset, from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined };
    default:
      return { preset };
  }
}

/**
 * Valida a query string dos relatórios de período (`?preset=…&granularity=…`) contra
 * `reportQuerySchema` — nunca há cast de string de query para união/enum.
 *
 * @param sp Leitor de query string.
 * @returns Resultado `safeParse` de `reportQuerySchema` (padrão `current_month`).
 * @throws Nunca lança.
 * @example
 * const parsed = parseReportQueryFromSearchParams(request.nextUrl.searchParams);
 * if (!parsed.success) return errorToJsonResponse(createAppError("VALIDATION_ERROR", 400, "auth.errors.validationFailed"));
 */
export function parseReportQueryFromSearchParams(sp: ReportSearchParamsReader) {
  const granularity = sp.get("granularity");
  return reportQuerySchema.safeParse({
    period: reportPeriodFromSearchParams(sp),
    ...(granularity === null ? {} : { granularity }),
  });
}

/**
 * Valida a query string da Curva ABC (`?dimension=customer|product&preset=…`).
 *
 * @param sp Leitor de query string.
 * @returns Resultado `safeParse` de `abcQuerySchema`.
 * @throws Nunca lança.
 * @example
 * parseAbcQueryFromSearchParams(new URLSearchParams("dimension=product&preset=previous_month")); // { success: true, data: { dimension: "product", period: { preset: "previous_month" } } }
 */
export function parseAbcQueryFromSearchParams(sp: ReportSearchParamsReader) {
  return abcQuerySchema.safeParse({
    dimension: sp.get("dimension") ?? undefined,
    period: reportPeriodFromSearchParams(sp),
  });
}

/**
 * Valida a query string do export CSV (`?kind=…&format=csv&preset=…`).
 *
 * @param sp Leitor de query string.
 * @returns Resultado `safeParse` de `reportExportQuerySchema`.
 * @throws Nunca lança.
 * @example
 * parseReportExportQueryFromSearchParams(new URLSearchParams("kind=sales&preset=last_90_days")); // { success: true, data: { kind: "sales", format: "csv", period: { preset: "last_90_days" } } }
 */
export function parseReportExportQueryFromSearchParams(sp: ReportSearchParamsReader) {
  const granularity = sp.get("granularity");
  return reportExportQuerySchema.safeParse({
    kind: sp.get("kind") ?? undefined,
    format: sp.get("format") ?? undefined,
    period: reportPeriodFromSearchParams(sp),
    ...(granularity === null ? {} : { granularity }),
  });
}

/** Lista imutável de presets suportados (para documentação/testes). */
export const REPORT_PERIOD_PRESETS: readonly ReportPeriodPreset[] = Object.freeze(
  reportPeriodPresetSchema.options,
);
