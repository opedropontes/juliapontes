import { z } from "zod";
import { createAppError, err, ok, type AppError, type Result } from "@/domain/shared/result";

/**
 * Contrato Schema-First das variáveis de ambiente da aplicação.
 * Valida fronteiras externas de configuração antes de iniciar conexões.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  DATABASE_URL: z
    .string()
    .min(1)
    .refine(
      (value) => value.startsWith("postgres://") || value.startsWith("postgresql://"),
      "DATABASE_URL deve usar o protocolo postgres:// ou postgresql://",
    )
    .optional(),
  WORKER_HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(1000).max(300_000).default(15_000),
  WORKER_HEARTBEAT_MAX_AGE_MS: z.coerce.number().int().min(5000).max(600_000).default(60_000),
});

/**
 * Tipo imutável inferido do esquema de ambiente validado.
 */
export type AppEnv = Readonly<z.infer<typeof envSchema>>;

/**
 * Valida explicitamente um mapa de variáveis de ambiente retornando `Result`.
 */
export function parseEnv(
  raw: Readonly<Record<string, string | undefined>>,
): Result<AppEnv, AppError> {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    return err(
      createAppError("VALIDATION_ERROR", 500, "errors.invalidEnv", {
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      }),
    );
  }

  return ok(Object.freeze(parsed.data));
}
