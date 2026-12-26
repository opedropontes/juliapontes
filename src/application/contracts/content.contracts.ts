import { z } from "zod";

const localeSchema = z.enum(["pt", "it"]);

/**
 * Contrato Schema-First de decisão de consentimento de cookies (ANPD / Garante).
 */
export const cookieConsentInputSchema = z
  .object({
    locale: localeSchema.default("pt"),
    externalMedia: z.boolean(),
    analytics: z.boolean().default(false),
    marketing: z.boolean().default(false),
  })
  .strict();

export type CookieConsentInputDto = z.infer<typeof cookieConsentInputSchema>;

/**
 * Contrato Schema-First do formulário público de contato (`POST /api/contact`).
 */
export const contactFormSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().min(5).max(254).email(),
    locale: localeSchema.default("pt"),
    subject: z.string().trim().min(3).max(140),
    message: z.string().trim().min(10).max(2000),
    turnstileToken: z.string().max(4096).optional(),
  })
  .strict();

export type ContactFormDto = z.infer<typeof contactFormSchema>;

/**
 * Contrato Schema-First de blocos editoriais estruturados (previne HTML/script cru).
 */
export const editorialBlockSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("paragraph"),
      text: z.string().min(1).max(5000),
      marginalNote: z
        .object({
          label: z.string().min(1).max(60),
          text: z.string().min(1).max(600),
        })
        .strict()
        .optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("heading"),
      level: z.union([z.literal(2), z.literal(3)]),
      text: z.string().min(1).max(240),
    })
    .strict(),
  z
    .object({
      type: z.literal("quote"),
      text: z.string().min(1).max(1500),
      attribution: z.string().max(180).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("callout"),
      tone: z.enum(["grammar", "culture"]),
      title: z.string().min(1).max(120),
      text: z.string().min(1).max(2000),
    })
    .strict(),
  z
    .object({
      type: z.literal("comparisonTable"),
      caption: z.string().min(1).max(200),
      leftHeader: z.string().min(1).max(80),
      rightHeader: z.string().min(1).max(80),
      rows: z
        .array(
          z
            .object({
              left: z.string().min(1).max(240),
              right: z.string().min(1).max(240),
              note: z.string().max(240).optional(),
            })
            .strict(),
        )
        .min(1)
        .max(30),
    })
    .strict(),
]);
