import type { PlantRecord, WateringEventRecord, WateringReminderRecord } from "@/lib/plants/types";
import { calendarDayDifference, formatCalendarDate } from "@/lib/watering/dates";
import { getEffectiveReminderDate, getReminderAwareWateringScheduleState } from "@/lib/watering/schedule";

export function getReminderSummary(
  reminder: WateringReminderRecord | null,
  plant: Pick<PlantRecord, "watering_interval_days" | "archived_at">,
  latestWateringEvent: WateringEventRecord | null,
  today: string,
  timezone: string | null,
) {
  const mode = reminder?.reminder_mode ?? "after_watering";
  const completedOneTime = mode === "fixed_schedule" && Boolean(reminder?.occurrence_completed_at);
  const effectiveDate = getEffectiveReminderDate(plant, reminder);
  const originalDate = reminder?.original_due_date ?? reminder?.next_reminder_date;
  const derivedDate = getReminderAwareWateringScheduleState(plant, latestWateringEvent, null, today, timezone).nextWateringDate;
  const savedDate = originalDate ? formatCalendarDate(originalDate, true) : null;
  const dateInputValue = completedOneTime ? "" : originalDate ?? (derivedDate && derivedDate >= today ? derivedDate : "");
  const previewText = mode === "fixed_schedule"
    ? "Early watering keeps the date. Watering on or after the original due date completes it."
    : "Each watering starts the next reminder from the recorded watering date and your care interval.";

  if (!reminder) {
    return { mode, dateInputValue, previewText, label: "No reminder set", helperText: "Choose a date to set a watering reminder." };
  }
  if (!reminder.enabled) {
    return { mode, dateInputValue, previewText, label: "Reminder off", helperText: savedDate
      ? `Saved date: ${savedDate}. Review the date before turning the reminder on.`
      : "Choose a date to turn the reminder on." };
  }
  if (completedOneTime) {
    return { mode, dateInputValue, previewText, label: "One-time reminder completed", helperText: savedDate
      ? `Original due date: ${savedDate}. Choose a new date or switch to recurring.`
      : "Choose a new date or switch to recurring." };
  }
  if (mode === "after_watering" && !plant.watering_interval_days) {
    return { mode, dateInputValue, previewText, label: "Reminder needs a watering interval", helperText: savedDate
      ? `Saved date: ${savedDate}. Add a care interval or schedule a one-time reminder.`
      : "Add a care interval or schedule a one-time reminder." };
  }
  if (!effectiveDate) {
    return { mode, dateInputValue, previewText, label: "Choose a date", helperText: "Choose the next date for this watering reminder." };
  }
  const relativeDate = calendarDayDifference(today, effectiveDate);
  const label = relativeDate === 0 ? "Today" : relativeDate === 1 ? "Tomorrow" : formatCalendarDate(effectiveDate, true);
  return {
    mode, dateInputValue, previewText,
    label: `${savedDate && effectiveDate !== originalDate ? "Snoozed until" : "Next reminder:"} ${label}`,
    helperText: savedDate ? `Original due date: ${savedDate}.` : "",
  };
}
