import type { SupportedLocale } from "@/domain/identity/types";

export const COMMON_TIMEZONES = [
  "America/Sao_Paulo",
  "Europe/Rome",
  "Europe/Lisbon",
  "America/New_York",
  "UTC",
] as const;

export interface ZonedDateParts {
  readonly year: number;
  readonly month: number; // 1..12
  readonly day: number; // 1..31
  readonly weekday: number; // 0 = domingo ... 6 = sábado
  readonly hour: number; // 0..23
  readonly minute: number; // 0..59
}

const WEEKDAY_INDEX: Readonly<Record<string, number>> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/**
 * Valida se uma string representa um fuso horário IANA real suportado pelo runtime (`Intl`).
 */
export function isValidIanaTimeZone(timeZone: string): boolean {
  const trimmed = timeZone.trim();
  if (trimmed.length === 0 || trimmed.length > 80) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

/**
 * Extrai componentes de data/hora local e dia da semana para um instante UTC em um fuso IANA,
 * usando `Intl.DateTimeFormat` nativo (100% compatível com DST e Node/navegadores modernos).
 */
export function getZonedDateParts(date: Date, timeZone: string): ZonedDateParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }

  const rawHour = Number.parseInt(map.hour ?? "0", 10);
  return Object.freeze({
    year: Number.parseInt(map.year ?? "1970", 10),
    month: Number.parseInt(map.month ?? "1", 10),
    day: Number.parseInt(map.day ?? "1", 10),
    weekday: WEEKDAY_INDEX[map.weekday ?? "Sun"] ?? 0,
    hour: rawHour === 24 ? 0 : rawHour,
    minute: Number.parseInt(map.minute ?? "0", 10),
  });
}

function getTimeZoneOffsetMs(utcInstantMs: number, timeZone: string): number {
  const parts = getZonedDateParts(new Date(utcInstantMs), timeZone);
  const asUtcMs = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, 0, 0);
  return asUtcMs - utcInstantMs;
}

/**
 * Converte horário civil local (`YYYY-MM-DD HH:mm` em um fuso IANA específico) para instante UTC exato.
 * Executa 2 iterações de ajuste de offset para garantir precisão mesmo em transições de horário de verão (DST).
 */
export function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const offset1 = getTimeZoneOffsetMs(naiveUtcMs, timeZone);
  const guess1 = naiveUtcMs - offset1;
  const offset2 = getTimeZoneOffsetMs(guess1, timeZone);
  return new Date(naiveUtcMs - offset2);
}

/**
 * Formata uma chave `YYYY-MM-DD` a partir de componentes de calendário.
 */
export function formatDateKey(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Formata data, faixa de horário e fuso explícito para leitura humana (`PT-BR` / `IT`).
 */
export function formatBookingDateTime(
  startsAt: Date,
  endsAt: Date,
  timeZone: string,
  locale: SupportedLocale,
): {
  readonly dateKeyLocal: string;
  readonly dayLabelLocal: string;
  readonly timeRangeLocal: string;
  readonly fullLabel: string;
} {
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : "America/Sao_Paulo";
  const intlLocale = locale === "it" ? "it-IT" : "pt-BR";
  const parts = getZonedDateParts(startsAt, safeTz);

  const dayLabelLocal = new Intl.DateTimeFormat(intlLocale, {
    timeZone: safeTz,
    weekday: "long",
    day: "2-digit",
    month: "long",
  }).format(startsAt);

  const timeFormatter = new Intl.DateTimeFormat(intlLocale, {
    timeZone: safeTz,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const timeRangeLocal = `${timeFormatter.format(startsAt)} – ${timeFormatter.format(endsAt)}`;
  const fullLabel = `${dayLabelLocal}, ${timeRangeLocal} (${safeTz})`;

  return Object.freeze({
    dateKeyLocal: formatDateKey(parts.year, parts.month, parts.day),
    dayLabelLocal,
    timeRangeLocal,
    fullLabel,
  });
}

/**
 * Formata o cabeçalho compacto de uma coluna de calendário (`dia da semana` + `DD mês`)
 * no fuso horário IANA e idioma informados.
 */
export function formatCalendarDayHeader(
  startsAt: Date,
  timeZone: string,
  locale: SupportedLocale,
): {
  readonly weekdayLabel: string;
  readonly dayMonthLabel: string;
} {
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : "America/Sao_Paulo";
  const intlLocale = locale === "it" ? "it-IT" : "pt-BR";

  const weekdayLabel = new Intl.DateTimeFormat(intlLocale, {
    timeZone: safeTz,
    weekday: "long",
  }).format(startsAt);

  const shortParts = new Intl.DateTimeFormat(intlLocale, {
    timeZone: safeTz,
    day: "2-digit",
    month: "short",
  }).formatToParts(startsAt);

  const day = shortParts.find((p) => p.type === "day")?.value ?? "";
  const monthRaw = shortParts.find((p) => p.type === "month")?.value ?? "";
  const monthClean = monthRaw.replace(/\.+$/g, "").trim();

  return Object.freeze({
    weekdayLabel,
    dayMonthLabel: `${day} ${monthClean}`.trim(),
  });
}

/**
 * Converte string `"HH:mm"` para minutos desde meia-noite.
 */
export function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number.parseInt(hStr ?? "0", 10);
  const m = Number.parseInt(mStr ?? "0", 10);
  return h * 60 + m;
}
