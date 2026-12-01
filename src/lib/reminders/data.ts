import type { SupabaseClient } from "@supabase/supabase-js";

import type { PlantQueryResult } from "@/lib/plants/data";
import type { WateringReminderRecord } from "@/lib/plants/types";

type ReminderClient = SupabaseClient;

function getReminderErrorMessage(fallback: string, error?: { message?: string } | null) {
  if (!error) {
    return fallback;
  }

  const message = error.message?.trim();
  return message ? `${fallback} ${message}` : fallback;
}

export async function getWateringReminderForPlant(
  supabase: ReminderClient,
  userId: string,
  plantId: string,
): Promise<PlantQueryResult<WateringReminderRecord | null>> {
  const { data, error } = await supabase
    .from("watering_reminders")
    .select("*")
    .eq("user_id", userId)
    .eq("plant_id", plantId)
    .eq("reminder_type", "watering")
    .maybeSingle();

  if (error) {
    return {
      data: null,
      error: getReminderErrorMessage("We couldn't load this reminder right now.", error),
    };
  }

  return {
    data: (data as WateringReminderRecord | null) ?? null,
    error: null,
  };
}

export async function listWateringRemindersForUser(
  supabase: ReminderClient,
  userId: string,
): Promise<PlantQueryResult<WateringReminderRecord[]>> {
  const { data, error } = await supabase
    .from("watering_reminders")
    .select("*")
    .eq("user_id", userId)
    .eq("reminder_type", "watering");

  if (error) {
    return {
      data: null,
      error: getReminderErrorMessage("We couldn't load watering reminders right now.", error),
    };
  }

  return {
    data: (data as WateringReminderRecord[]) ?? [],
    error: null,
  };
}

export async function changeWateringReminderForPlant(
  supabase: ReminderClient,
  plantId: string,
  operation: "save" | "disable" | "snooze",
  revision: number | null,
  today: string,
  timezone: string | null,
  input?: { mode?: WateringReminderRecord["reminder_mode"]; dueDate?: string; snoozeDays?: number },
): Promise<PlantQueryResult<WateringReminderRecord>> {
  const { data, error } = await supabase.rpc("change_watering_reminder", {
    p_plant_id: plantId,
    p_operation: operation,
    p_expected_revision: revision,
    p_today: today,
    p_timezone: timezone,
    p_mode: input?.mode ?? null,
    p_due_date: input?.dueDate ?? null,
    p_snooze_days: input?.snoozeDays ?? null,
  }).single();

  if (error || !data) {
    const message = error?.code === "40001"
      ? "This reminder or your timezone changed. Refresh and try again."
      : error?.code === "22023"
        ? operation === "snooze"
          ? "Set an active watering reminder before snoozing."
          : "Choose today or a future date and a reminder mode that fits your care interval."
        : "Could not change this reminder. Please refresh and try again.";
    return { data: null, error: message };
  }

  return { data: data as WateringReminderRecord, error: null };
}
