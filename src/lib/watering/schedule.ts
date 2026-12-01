import type { PlantRecord, WateringEventRecord, WateringReminderRecord } from "@/lib/plants/types";
import { addCalendarDays, calendarDate, calendarDayDifference, formatCalendarDate, recordedWateringDate } from "@/lib/watering/dates";

type WateringPlant = Pick<PlantRecord, "watering_interval_days" | "archived_at">;
type WateringEventDate = Pick<WateringEventRecord, "watered_at" | "watered_on">;

export type WateringScheduleState = {
  lastWateredOn: string | null;
  lastWateredLabel: string;
  nextWateringDate: string | null;
  nextWateringLabel: string;
  status: "no-interval" | "not-watered" | "upcoming" | "due-today" | "overdue";
  helperText: string;
};

export function getOpenOccurrenceId(reminder: WateringReminderRecord | null) {
  return reminder?.enabled && !reminder.occurrence_completed_at ? reminder.occurrence_id : null;
}

export function getEffectiveReminderDate(plant: WateringPlant, reminder: WateringReminderRecord | null) {
  if (plant.archived_at || !reminder || !getOpenOccurrenceId(reminder)) return null;
  if (reminder.reminder_mode === "after_watering" && !plant.watering_interval_days) return null;
  return reminder.next_reminder_date;
}

/** Schedule eligibility only. Future delivery must also check push consent and device binding. */
export function isWateringReminderDueForPush(
  plant: WateringPlant,
  reminder: WateringReminderRecord | null,
  timezone: string | null,
  now = new Date(),
) {
  const effectiveDate = getEffectiveReminderDate(plant, reminder);
  return Boolean(timezone && effectiveDate && effectiveDate <= calendarDate(now, timezone));
}

export function formatWateringHistoryDate(event: WateringEventDate, timezone?: string | null) {
  return formatCalendarDate(recordedWateringDate(event, timezone), true);
}

function formatLastWateredLabel(wateredOn: string | null, today: string) {
  if (!wateredOn) return "Not watered yet";
  const daysAgo = calendarDayDifference(wateredOn, today);
  if (daysAgo === 0) return "Watered today";
  if (daysAgo === 1) return "Watered yesterday";
  if (daysAgo > 1 && daysAgo < 7) return `Watered ${daysAgo} days ago`;
  return `Watered ${formatCalendarDate(wateredOn)}`;
}

export function getReminderAwareWateringScheduleState(
  plant: WateringPlant,
  latestWateringEvent: WateringEventDate | null,
  reminder: WateringReminderRecord | null,
  today = calendarDate(),
  timezone?: string | null,
): WateringScheduleState {
  const lastWateredOn = latestWateringEvent ? recordedWateringDate(latestWateringEvent, timezone) : null;
  const lastWateredLabel = formatLastWateredLabel(lastWateredOn, today);
  const effectiveDate = getEffectiveReminderDate(plant, reminder);
  const interval = plant.watering_interval_days;
  const nextWateringDate = effectiveDate ?? (lastWateredOn && interval ? addCalendarDays(lastWateredOn, interval) : null);
  const base = { lastWateredOn, lastWateredLabel, nextWateringDate };

  if (!nextWateringDate) {
    return interval
      ? { ...base, status: "not-watered", nextWateringLabel: "No watering recorded yet", helperText: `Record watering to start using your ${interval}-day care interval.` }
      : { ...base, status: "no-interval", nextWateringLabel: "No watering interval set yet", helperText: "You can still record watering or schedule a one-time reminder." };
  }

  const helperText = effectiveDate
    ? reminder?.reminder_mode === "fixed_schedule" ? "One-time watering reminder." : "Recurring watering reminder."
    : `Care guidance based on your ${interval}-day interval.`;
  const daysUntil = calendarDayDifference(today, nextWateringDate);
  if (daysUntil < 0) {
    const overdueDays = Math.abs(daysUntil);
    return { ...base, helperText, status: "overdue", nextWateringLabel: `Overdue by ${overdueDays} day${overdueDays === 1 ? "" : "s"}` };
  }
  if (daysUntil === 0) {
    return { ...base, helperText, status: "due-today", nextWateringLabel: "Due today" };
  }

  const snoozed = effectiveDate && reminder?.original_due_date && effectiveDate > reminder.original_due_date;
  return {
    ...base, helperText, status: "upcoming",
    nextWateringLabel: snoozed
      ? `Snoozed until ${formatCalendarDate(effectiveDate)}`
      : daysUntil === 1 ? "Due tomorrow" : `Due in ${daysUntil} days`,
  };
}
