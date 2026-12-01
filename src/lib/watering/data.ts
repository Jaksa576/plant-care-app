import type { SupabaseClient } from "@supabase/supabase-js";

import type { PlantQueryResult } from "@/lib/plants/data";
import type { WateringEventRecord } from "@/lib/plants/types";

type WateringClient = SupabaseClient;

function getWateringErrorMessage(fallback: string, error?: { message?: string } | null) {
  if (!error) {
    return fallback;
  }

  const message = error.message?.trim();
  return message ? `${fallback} ${message}` : fallback;
}

export async function getLatestWateringEventForPlant(
  supabase: WateringClient,
  userId: string,
  plantId: string,
): Promise<PlantQueryResult<WateringEventRecord | null>> {
  const { data, error } = await supabase
    .from("watering_events")
    .select("*")
    .eq("user_id", userId)
    .eq("plant_id", plantId)
    .order("watered_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    return {
      data: null,
      error: getWateringErrorMessage("We couldn't load watering state right now.", error),
    };
  }

  return {
    data: (data as WateringEventRecord | null) ?? null,
    error: null,
  };
}

export async function listWateringEventsForPlant(
  supabase: WateringClient,
  userId: string,
  plantId: string,
): Promise<PlantQueryResult<WateringEventRecord[]>> {
  const { data, error } = await supabase
    .from("watering_events")
    .select("*")
    .eq("user_id", userId)
    .eq("plant_id", plantId)
    .order("watered_at", { ascending: false });

  if (error) {
    return {
      data: null,
      error: getWateringErrorMessage("We couldn't load watering history right now.", error),
    };
  }

  return {
    data: (data ?? []) as WateringEventRecord[],
    error: null,
  };
}

export async function listWateringEventsForUser(
  supabase: WateringClient,
  userId: string,
): Promise<PlantQueryResult<WateringEventRecord[]>> {
  const { data, error } = await supabase
    .from("watering_events")
    .select("*")
    .eq("user_id", userId)
    .order("watered_at", { ascending: false });

  if (error) {
    return {
      data: null,
      error: getWateringErrorMessage("We couldn't load watering state right now.", error),
    };
  }

  return {
    data: (data ?? []) as WateringEventRecord[],
    error: null,
  };
}

export type WateringTransition = {
  event_id: string;
  kind: "recorded" | "advanced" | "kept_one_time" | "completed_one_time" | "needs_interval";
  next_date: string | null;
  watered_on: string;
  reminder_id: string | null;
  revision: number | null;
  replayed: boolean;
};

export async function recordPlantWatering(
  supabase: WateringClient,
  plantId: string,
  requestId: string,
  expectedOccurrence: string | null,
  instant: Date,
  wateredOn: string | null,
  timezone: string | null,
): Promise<PlantQueryResult<WateringTransition>> {
  const { data, error } = await supabase.rpc("record_plant_watering", {
    p_plant_id: plantId,
    p_request_id: requestId,
    p_expected_occurrence: expectedOccurrence,
    p_watered_at: instant.toISOString(),
    p_watered_on: wateredOn,
    p_timezone: timezone,
  });

  if (error || !data) {
    return { data: null, error: error?.code === "40001"
      ? "Your watering date context changed. Please try again."
      : "Could not confirm watering. Please retry." };
  }

  return { data: data as WateringTransition, error: null };
}
