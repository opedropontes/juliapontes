import { z } from "zod";
import { isFreeAreaDateKey } from "@/domain/content/free-area";

/**
 * Validade opcional da Área Gratuita (`YYYY-MM-DD` real, inclusiva) compartilhada pelos contratos
 * Zod das 7 entidades de Ensino (FR-004). `null`, vazio ou ausente = sem prazo; data fora do
 * calendário gregoriano → `400 VALIDATION_ERROR` na fronteira.
 *
 * @example
 * freeAreaUntilSchema.parse("2027-12-31"); // => "2027-12-31"
 * freeAreaUntilSchema.safeParse("2027-02-30").success; // => false
 */
export const freeAreaUntilSchema = z
  .string()
  .trim()
  .refine((value) => value === "" || isFreeAreaDateKey(value), {
    message: "Informe uma data válida (AAAA-MM-DD).",
  })
  .nullable()
  .optional();

/**
 * Campos comuns de gratuidade dos contratos de Ensino: `isFreeArea` ausente = não alterar
 * (update) / `false` (create); `isFreeArea=false` grava `free_area_until = null` no serviço.
 */
export const freeAreaFlagsShape = {
  isFreeArea: z.boolean().optional(),
  freeAreaUntil: freeAreaUntilSchema,
};
