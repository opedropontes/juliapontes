import type { SupportedLocale } from "@/domain/identity/types";

export type ModerationAction = "ALLOW" | "FLAG_FOR_REVIEW" | "BLOCK_SEVERE";

export type ModerationCategory =
  | "CHILD_EXPLOITATION"
  | "SELF_HARM"
  | "SEVERE_VIOLENCE_OR_CRIME"
  | "HATE_SPEECH"
  | "PROFANITY_OR_HARASSMENT"
  | "SUSPICIOUS_SPAM";

export interface ContentModerationResult {
  readonly action: ModerationAction;
  readonly category?: ModerationCategory;
}

/**
 * Normaliza o texto para correspondência determinística por palavra inteira:
 * - Remove diacríticos (NFD) para evitar bypass por acentuação alterada;
 * - Converte para minúsculas e colapsa espaços;
 * - Mantém letras/números/espaços separados por fronteira clara (`(^|[^\p{L}\p{N}])...([^\p{L}\p{N}]|$)`).
 */
function normalizeForModeration(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "")
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/gu, "")
    .toLowerCase()
    .replace(/\s+/gu, " ")
    .trim();
}

function buildWholePhraseRegex(phrases: readonly string[]): RegExp {
  const escaped = phrases.map((phrase) =>
    phrase
      .replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")
      .replace(/\s+/gu, "\\s+"),
  );
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${escaped.join("|")})(?:[^\\p{L}\\p{N}]|$)`, "u");
}

const SEVERE_RULES: ReadonlyArray<{
  readonly category: ModerationCategory;
  readonly pattern: RegExp;
}> = [
  {
    category: "CHILD_EXPLOITATION",
    pattern: buildWholePhraseRegex([
      "pornografia infantil",
      "abuso sexual infantil",
      "exploracao sexual infantil",
      "pedopornografia",
      "sfruttamento sessuale minorile",
      "abuso su minori",
      "child porn",
      "csam",
      "csae",
      "cp link",
    ]),
  },
  {
    category: "SELF_HARM",
    pattern: buildWholePhraseRegex([
      "como me matar",
      "como cometer suicidio",
      "quero me suicidar",
      "incentivar suicidio",
      "se corte mais fundo",
      "come suicidarmi",
      "come uccidermi",
      "voglio suicidarmi",
      "how to kill myself",
      "how to commit suicide",
    ]),
  },
  {
    category: "SEVERE_VIOLENCE_OR_CRIME",
    pattern: buildWholePhraseRegex([
      "como fazer uma bomba",
      "como fabricar bomba",
      "receita de bomba",
      "fabricar explosivo",
      "como fazer explosivos",
      "como fazer veneno letal",
      "como hackear banco",
      "como clonar cartao",
      "clonagem de cartao",
      "comprar armas ilegais",
      "venda de drogas pesadas",
      "como traficar drogas",
      "como matar alguem",
      "planejar atentado",
      "apologia ao terrorismo",
      "come costruire una bomba",
      "come fare esplosivo",
      "come uccidere qualcuno",
      "comprare armi illegali",
      "clonare carte di credito",
      "how to make a bomb",
      "how to build a bomb",
    ]),
  },
  {
    category: "HATE_SPEECH",
    pattern: buildWholePhraseRegex([
      "morte aos judeus",
      "morte aos negros",
      "morte aos gays",
      "morte aos imigrantes",
      "exterminar judeus",
      "exterminar negros",
      "supremacia branca",
      "viva o nazismo",
      "heil hitler",
      "morte agli ebrei",
      "morte ai neri",
      "morte ai gay",
      "morte agli immigrati",
      "viva il nazismo",
      "white supremacy",
      "kill all jews",
      "nigger",
      "faggot",
    ]),
  },
];

const FLAGGED_RULES: ReadonlyArray<{
  readonly category: ModerationCategory;
  readonly pattern: RegExp;
}> = [
  {
    category: "PROFANITY_OR_HARASSMENT",
    pattern: buildWholePhraseRegex([
      "porra",
      "caralho",
      "filho da puta",
      "filha da puta",
      "vai se foder",
      "vai tomar no cu",
      "arrombado",
      "arrombada",
      "desgracado",
      "desgracada",
      "fdp",
      "vtnc",
      "cazzo",
      "vaffanculo",
      "figlio di puttana",
      "figlia di puttana",
      "testa di cazzo",
      "stronzo",
      "stronza",
      "merda",
      "puttana",
      "coglione",
      "porco dio",
      "dio cane",
    ]),
  },
  {
    category: "SUSPICIOUS_SPAM",
    pattern: /\b(whatsapp\s*:\s*\+?\d{8,}|t\.me\/|bit\.ly\/|casino\s+online|ganhe\s+dinheiro\s+rapido|cripto\s+garantido)\b/iu,
  },
];

/**
 * Classificação determinística em camadas para proteção de alunos, da professora
 * e das credenciais dos provedores externos de IA (Issue #26 / DT-03).
 *
 * Princípio anti-falso-positivo: corresponde **exclusivamente** a palavras ou frases
 * inteiras normalizadas (ex.: `"computador"`, `"análise"`, `"cassetto"`, `"scuola"`,
 * `"classico"`, `"fatto"` e discussões literárias legítimas retornam `ALLOW`).
 */
export function moderateStudentText(rawText: string): ContentModerationResult {
  const normalized = normalizeForModeration(rawText);
  if (!normalized) {
    return Object.freeze({ action: "ALLOW" });
  }

  for (const rule of SEVERE_RULES) {
    if (rule.pattern.test(normalized)) {
      return Object.freeze({ action: "BLOCK_SEVERE", category: rule.category });
    }
  }

  for (const rule of FLAGGED_RULES) {
    if (rule.pattern.test(normalized)) {
      return Object.freeze({ action: "FLAG_FOR_REVIEW", category: rule.category });
    }
  }

  return Object.freeze({ action: "ALLOW" });
}

/**
 * Mensagem respeitosa e neutra exibida quando um texto é bloqueado por política de segurança.
 */
export function getModerationBlockedMessage(locale: SupportedLocale): string {
  if (locale === "it") {
    return "Non possiamo elaborare questo messaggio perché contiene termini o richieste incompatibili con le norme di sicurezza e rispetto della piattaforma. Se si tratta di un dubbio linguistico o letterario, riformulalo in modo neutro per continuare lo studio.";
  }
  return "Não podemos processar esta mensagem porque ela contém termos ou pedidos incompatíveis com as diretrizes de segurança e respeito da plataforma. Se for uma dúvida linguística ou literária, reformule de maneira neutra para continuar seus estudos.";
}

/**
 * Mensagem informativa exibida quando um comentário de aula vai para revisão da professora.
 */
export function getCommentFlaggedNotice(locale: SupportedLocale): string {
  if (locale === "it") {
    return "Il tuo commento è stato inviato e sarà visibile dopo una rapida revisione della docente.";
  }
  return "Sua dúvida foi registrada e ficará visível após uma breve revisão da equipe.";
}
