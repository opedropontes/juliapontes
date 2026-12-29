import { z } from "zod";
import { isValidCpfOrCnpj } from "@/domain/billing/cpf-cnpj";

const leadStageNameSchema = z.string().trim().min(1).max(80);
const leadEmailSchema = z.string().trim().email().max(180);
const leadPhoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{8,20}$/u);
const leadNameSchema = z.string().trim().min(2).max(140);
const leadSourceSchema = z.string().trim().max(160);
const leadStatusNoteSchema = z.string().trim().max(1000);

/**
 * Contrato de criação de etapa do funil de leads (`POST /api/admin/lead-stages`).
 * `isWon` (cliente convertido) e `isLost` (lead perdido) são mutuamente exclusivos.
 *
 * @example
 * createLeadStageSchema.parse({ name: "Negociação", isWon: false, isLost: false });
 * // => { name: "Negociação", isWon: false, isLost: false }
 */
export const createLeadStageSchema = z
  .object({
    name: leadStageNameSchema,
    color: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/u)
      .optional()
      .nullable(),
    isWon: z.boolean().default(false),
    isLost: z.boolean().default(false),
  })
  .strict()
  .refine((value) => !(value.isWon && value.isLost), {
    message: "isWon e isLost são mutuamente exclusivos.",
    path: ["isLost"],
  });

/** Entrada validada de criação de etapa do funil. */
export type CreateLeadStageInput = z.infer<typeof createLeadStageSchema>;

/**
 * Contrato de atualização de etapa do funil (`PATCH /api/admin/lead-stages/[stageId]`):
 * ao menos um campo; `isWon: true` limpa `isLost` (e vice-versa) no serviço.
 *
 * @example
 * updateLeadStageSchema.parse({ name: "Proposta enviada" }); // => { name: "Proposta enviada" }
 */
export const updateLeadStageSchema = z
  .object({
    name: leadStageNameSchema.optional(),
    color: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/u)
      .optional()
      .nullable(),
    isWon: z.boolean().optional(),
    isLost: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.name !== undefined ||
      value.color !== undefined ||
      value.isWon !== undefined ||
      value.isLost !== undefined,
    { message: "Informe ao menos um campo para atualizar." },
  )
  .refine((value) => !(value.isWon === true && value.isLost === true), {
    message: "isWon e isLost são mutuamente exclusivos.",
    path: ["isLost"],
  });

/** Entrada validada de atualização de etapa do funil. */
export type UpdateLeadStageInput = z.infer<typeof updateLeadStageSchema>;

/**
 * Contrato de reordenação das colunas do kanban (`POST /api/admin/lead-stages/reorder`):
 * a lista precisa ser uma permutação exata de todas as etapas existentes.
 *
 * @example
 * reorderLeadStagesSchema.parse({ stageIds: ["<uuid-1>", "<uuid-2>"] });
 */
export const reorderLeadStagesSchema = z
  .object({
    stageIds: z.array(z.string().uuid()).min(1).max(100),
  })
  .strict()
  .refine((value) => new Set(value.stageIds).size === value.stageIds.length, {
    message: "stageIds contém ids repetidos.",
    path: ["stageIds"],
  });

/** Entrada validada de reordenação das etapas do funil. */
export type ReorderLeadStagesInput = z.infer<typeof reorderLeadStagesSchema>;

/**
 * Contrato de criação de lead (`POST /api/admin/leads`). Sem `stageId`, entra na primeira
 * etapa por `position`; a posição é sempre o fim da etapa (calculada no servidor).
 *
 * @example
 * createLeadSchema.parse({ name: "Maria Interessada", email: "maria@x.test", source: "Instagram" });
 */
export const createLeadSchema = z
  .object({
    name: leadNameSchema,
    email: leadEmailSchema.optional().nullable(),
    phone: leadPhoneSchema.optional().nullable(),
    locale: z.enum(["pt", "it"]).default("pt"),
    source: leadSourceSchema.optional().nullable(),
    statusNote: leadStatusNoteSchema.optional().nullable(),
    stageId: z.string().uuid().optional().nullable(),
  })
  .strict();

/** Entrada validada de criação de lead. */
export type CreateLeadInput = z.infer<typeof createLeadSchema>;

/**
 * Contrato de atualização/movimentação de lead (`PATCH /api/admin/leads/[leadId]`).
 * `stageId` + `position` movem o card (índice 0-based na etapa de destino; `stageId` sem
 * `position` anexa ao fim). Campos pessoais restantes são opcionais.
 *
 * @example
 * updateLeadSchema.parse({ stageId: "<uuid-etapa>", position: 0 });
 */
export const updateLeadSchema = z
  .object({
    name: leadNameSchema.optional(),
    email: leadEmailSchema.optional().nullable(),
    phone: leadPhoneSchema.optional().nullable(),
    locale: z.enum(["pt", "it"]).optional(),
    source: leadSourceSchema.optional().nullable(),
    statusNote: leadStatusNoteSchema.optional().nullable(),
    stageId: z.string().uuid().optional(),
    position: z.coerce.number().int().min(0).max(10_000).optional(),
  })
  .strict();

/** Entrada validada de atualização/movimentação de lead. */
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;

/**
 * Contrato de nova anotação no histórico do lead (`POST /api/admin/leads/[leadId]/notes`).
 *
 * @example
 * createLeadNoteSchema.parse({ body: "Ligação: pediu proposta para o curso A1–A2." });
 */
export const createLeadNoteSchema = z
  .object({
    body: z.string().trim().min(1).max(2000),
  })
  .strict();

/** Entrada validada de anotação do histórico do lead. */
export type CreateLeadNoteInput = z.infer<typeof createLeadNoteSchema>;

/**
 * Contrato de conversão de lead em cliente/aluno (`POST /api/admin/leads/[leadId]/convert`):
 * o CPF é obrigatório porque a criação usa o fluxo de Clientes (`clients:manage`).
 *
 * @example
 * convertLeadSchema.parse({ cpf: "529.982.247-25" });
 */
export const convertLeadSchema = z
  .object({
    cpf: z
      .string()
      .trim()
      .min(11)
      .max(14)
      .refine((value) => isValidCpfOrCnpj(value), { message: "auth.errors.cpfInvalid" }),
  })
  .strict();

/** Entrada validada de conversão de lead em cliente. */
export type ConvertLeadInput = z.infer<typeof convertLeadSchema>;
