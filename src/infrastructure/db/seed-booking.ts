import { getDb } from "@/infrastructure/db/client";
import { availabilityRules, siteSettings } from "@/infrastructure/db/schema";

export const SEED_AVAILABILITY_RULE_IDS = {
  MON_MORNING: "01950600-0000-7000-8000-000000000001",
  TUE_AFTERNOON: "01950600-0000-7000-8000-000000000002",
  WED_MORNING: "01950600-0000-7000-8000-000000000003",
  THU_AFTERNOON: "01950600-0000-7000-8000-000000000004",
  FRI_MORNING: "01950600-0000-7000-8000-000000000005",
} as const;

/**
 * Popula a grade semanal inicial de aulas particulares 1-a-1 e política padrão (24h, Zoom)
 * de forma 100% idempotente.
 */
export async function seedInitialBookingSchedule(databaseUrl: string): Promise<void> {
  const { db } = getDb(databaseUrl);

  await db
    .insert(availabilityRules)
    .values([
      {
        id: SEED_AVAILABILITY_RULE_IDS.MON_MORNING,
        weekday: 1,
        startTimeLocal: "09:00",
        endTimeLocal: "12:00",
        timezone: "America/Sao_Paulo",
        slotDurationMinutes: 60,
        bufferMinutes: 15,
        isActive: true,
      },
      {
        id: SEED_AVAILABILITY_RULE_IDS.TUE_AFTERNOON,
        weekday: 2,
        startTimeLocal: "14:00",
        endTimeLocal: "18:00",
        timezone: "America/Sao_Paulo",
        slotDurationMinutes: 60,
        bufferMinutes: 15,
        isActive: true,
      },
      {
        id: SEED_AVAILABILITY_RULE_IDS.WED_MORNING,
        weekday: 3,
        startTimeLocal: "09:00",
        endTimeLocal: "12:00",
        timezone: "America/Sao_Paulo",
        slotDurationMinutes: 60,
        bufferMinutes: 15,
        isActive: true,
      },
      {
        id: SEED_AVAILABILITY_RULE_IDS.THU_AFTERNOON,
        weekday: 4,
        startTimeLocal: "14:00",
        endTimeLocal: "18:00",
        timezone: "America/Sao_Paulo",
        slotDurationMinutes: 60,
        bufferMinutes: 15,
        isActive: true,
      },
      {
        id: SEED_AVAILABILITY_RULE_IDS.FRI_MORNING,
        weekday: 5,
        startTimeLocal: "09:00",
        endTimeLocal: "12:00",
        timezone: "America/Sao_Paulo",
        slotDurationMinutes: 60,
        bufferMinutes: 15,
        isActive: true,
      },
    ])
    .onConflictDoNothing();

  await db
    .insert(siteSettings)
    .values({
      key: "booking_policy",
      valueJson: {
        defaultMeetingProvider: "ZOOM",
        rescheduleMinHours: 24,
        minLeadHours: 6,
        fallbackMeetingUrl: null,
      },
    })
    .onConflictDoNothing();
}
