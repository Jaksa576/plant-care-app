"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { redirect } from "next/navigation";

import { getAuthState } from "@/lib/auth";
import type { MarkWateredState, WateringSubmission } from "@/lib/watering/submission";
import { getCreatedPlantHref } from "@/lib/plants/creation";
import {
  findCareProfileMatch,
  getFallbackCareProfile,
  MINIMAL_CARE_PROFILES,
} from "@/lib/care-profiles";
import { careProfileFixtureAliasRows } from "@/lib/care-profiles/fixtures";
import { listCareProfiles } from "@/lib/care-profiles/data";
import type {
  CareProfileMatchType,
  CareProfileWithAliases,
} from "@/lib/care-profiles/types";
import { getPlantNetConfig } from "@/lib/env";
import { getCommittedCalendarWarning } from "@/lib/google-calendar/status";
import {
  removeWateringReminderFromGoogleCalendar,
  syncWateringReminderToGoogleCalendar,
} from "@/lib/google-calendar/sync";
import { identifyPlantWithPlantNet } from "@/lib/plant-identification/plantnet";
import {
  genericIdentificationErrorState,
  normalizePlantIdentificationState,
  type PlantIdentificationState,
} from "@/lib/plant-identification/state";
import {
  archivePlantForUser,
  createPlantForUser,
  getPlantForUser,
  updatePlantPrimaryPhotoForUser,
  updatePlantForUser,
  updatePlantWateringBasicsForUser,
} from "@/lib/plants/data";
import { createPlantFormErrorState, parsePlantFormData } from "@/lib/plants/forms";
import {
  getPlantPhotoPath,
  getPlantPhotoValidationError,
  PLANT_PHOTO_ALLOWED_TYPES,
  PLANT_PHOTO_BUCKET,
} from "@/lib/plants/photos";
import {
  emptyPlantFormState,
  type PlantFormState,
  type PlantRecord,
  type WateringReminderRecord,
} from "@/lib/plants/types";
import { changeWateringReminderForPlant, getWateringReminderForPlant } from "@/lib/reminders/data";
import {
  createPlantRoomForUser,
  getPlantRoomForUser,
} from "@/lib/rooms/data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getUserAppPreferencesForUser } from "@/lib/user-preferences/data";
import { recordPlantWatering, type WateringTransition } from "@/lib/watering/data";
import { calendarDate, formatCalendarDate, isCalendarDate } from "@/lib/watering/dates";
import { getEffectiveReminderDate } from "@/lib/watering/schedule";

export type PlantPhotoState = {
  status: "idle" | "success" | "error";
  message: string | null;
};

export type SavePlantIdentificationState = {
  status: "idle" | "success" | "error";
  message: string | null;
  careProfilePreview?: CareProfilePreview | null;
};

export type PreviewCareProfileState = {
  status: "idle" | "success" | "error";
  message: string | null;
  careProfilePreview: CareProfilePreview | null;
};

export type ApplyCareSuggestionState = {
  status: "idle" | "success" | "error" | "needs_confirmation";
  message: string | null;
  reminderHandoff?: {
    kind: "create" | "review";
    label: string;
  } | null;
};

export type CareProfilePreview =
  | {
      status: "matched";
      matchType: CareProfileMatchType;
      displayName: string;
      cadenceDays: number;
      cadenceDaysMin: number | null;
      cadenceDaysMax: number | null;
      drynessPreference: string;
      wateringGuidance: string;
    }
  | {
      status: "ambiguous";
      matchType: CareProfileMatchType;
      matchedAlias: string;
      options: Array<{
        displayName: string;
        drynessPreference: string;
      }>;
    }
  | {
      status: "no_match";
    };

export type WateringReminderState = {
  status: "idle" | "success" | "error";
  message: string | null;
};

function createIdentificationCorrelationId() {
  return `pia_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function logIdentificationDiagnostic(
  reason: string,
  details: Record<string, string | number | boolean | null> = {},
) {
  console.error("[plant-identification]", {
    reason,
    ...details,
  });
}

function logCareProfileDiagnostic(
  reason: string,
  details: Record<string, string | number | boolean | null> = {},
) {
  console.warn("[care-profiles]", {
    reason,
    ...details,
  });
}

const fixtureProfileCount = MINIMAL_CARE_PROFILES.length;
const fixtureAliasCount = careProfileFixtureAliasRows().length;

function getCareProfileAliasCount(profiles: CareProfileWithAliases[]) {
  return profiles.reduce((total, profile) => total + profile.aliases.length, 0);
}

function getRuntimeCareProfiles(profileResult: Awaited<ReturnType<typeof listCareProfiles>>) {
  const dbProfiles = profileResult.data ?? [];
  const dbProfileCount = dbProfiles.length;
  const dbAliasCount = getCareProfileAliasCount(dbProfiles);
  const hasDatabaseProfiles = dbProfileCount > 0;
  const hasStaleDatabaseCoverage =
    hasDatabaseProfiles && (dbProfileCount < fixtureProfileCount || dbAliasCount < fixtureAliasCount);

  if (!hasDatabaseProfiles) {
    logCareProfileDiagnostic("using-validated-fixture-fallback", {
      dbProfileCount: profileResult.data?.length ?? null,
      dbAliasCount: profileResult.data ? dbAliasCount : null,
      fixtureProfileCount,
      fixtureAliasCount,
      hasDbError: Boolean(profileResult.error),
    });

    return MINIMAL_CARE_PROFILES;
  }

  if (hasStaleDatabaseCoverage) {
    logCareProfileDiagnostic("stale-database-care-profiles", {
      dbProfileCount,
      dbAliasCount,
      fixtureProfileCount,
      fixtureAliasCount,
    });

    return MINIMAL_CARE_PROFILES;
  }

  return dbProfiles;
}

async function getSignedInPlantContext() {
  const authState = await getAuthState();

  if (!authState.supabaseConfigured) {
    redirect("/login?missingEnv=1");
  }

  if (!authState.user) {
    redirect("/login");
  }

  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    redirect("/login?missingEnv=1");
  }

  return {
    supabase,
    user: authState.user,
  };
}

export async function getCareProfilePreview(
  supabase: SupabaseClient,
  input: {
    scientificName?: string;
    commonName?: string;
    careGroupAlias?: string;
  },
): Promise<CareProfilePreview> {
  const profileResult = await listCareProfiles(supabase);
  const profiles = getRuntimeCareProfiles(profileResult);
  const careProfiles = profiles as CareProfileWithAliases[];
  const match = findCareProfileMatch(input, careProfiles);

  if (match.status === "matched") {
    return {
      status: "matched",
      matchType: match.matchType,
      displayName: match.profile.display_name,
      cadenceDays: match.profile.watering_interval_days_default,
      cadenceDaysMin: match.profile.watering_interval_days_min,
      cadenceDaysMax: match.profile.watering_interval_days_max,
      drynessPreference: match.profile.dryness_preference,
      wateringGuidance: match.profile.watering_guidance,
    };
  }

  if (match.status === "ambiguous") {
    return {
      status: "ambiguous",
      matchType: match.matchType,
      matchedAlias: match.matchedAlias,
      options: match.profiles.map((profile) => ({
        displayName: profile.display_name,
        drynessPreference: profile.dryness_preference,
      })),
    };
  }

  if (input.careGroupAlias) {
    const fallbackProfile = getFallbackCareProfile(careProfiles);

    if (fallbackProfile) {
      return {
        status: "matched",
        matchType: "fallback",
        displayName: fallbackProfile.display_name,
        cadenceDays: fallbackProfile.watering_interval_days_default,
        cadenceDaysMin: fallbackProfile.watering_interval_days_min,
        cadenceDaysMax: fallbackProfile.watering_interval_days_max,
        drynessPreference: fallbackProfile.dryness_preference,
        wateringGuidance: fallbackProfile.watering_guidance,
      };
    }
  }

  return {
    status: "no_match",
  };
}

export async function previewCareProfileForPlantNamesAction(
  formData: FormData,
): Promise<PreviewCareProfileState> {
  const commonNameValue = formData.get("commonName");
  const scientificNameValue = formData.get("scientificName");
  const fallbackCareAnswerValue = formData.get("fallbackCareAnswer");
  const commonName = typeof commonNameValue === "string" ? commonNameValue.trim() : "";
  const scientificName =
    typeof scientificNameValue === "string" ? scientificNameValue.trim() : "";
  const fallbackCareAnswer =
    typeof fallbackCareAnswerValue === "string" ? fallbackCareAnswerValue.trim() : "";

  if (!commonName && !scientificName && !fallbackCareAnswer) {
    return {
      status: "success",
      message: null,
      careProfilePreview: { status: "no_match" },
    };
  }

  const { supabase } = await getSignedInPlantContext();

  try {
    if (fallbackCareAnswer) {
      const careGroupAlias = fallbackCareGroupAliases[fallbackCareAnswer];

      if (!careGroupAlias) {
        return {
          status: "error",
          message: "Choose a basic plant profile, or keep setup manual.",
          careProfilePreview: null,
        };
      }

      const careProfilePreview = await getCareProfilePreview(supabase, {
        careGroupAlias,
      });

      return {
        status: careProfilePreview.status === "matched" ? "success" : "error",
        message:
          careProfilePreview.status === "matched"
            ? null
            : "No basic plant profile is available right now. Manual setup still works.",
        careProfilePreview:
          careProfilePreview.status === "matched" ? careProfilePreview : null,
      };
    }

    const careProfilePreview = await getCareProfilePreview(supabase, {
      commonName,
      scientificName,
    });

    return {
      status: "success",
      message: null,
      careProfilePreview,
    };
  } catch (error) {
    logCareProfileDiagnostic("pre-save-preview-failed", {
      hasCommonName: Boolean(commonName),
      hasScientificName: Boolean(scientificName),
      errorMessage: error instanceof Error ? error.message : "unknown care preview error",
    });

    return {
      status: "error",
      message:
        "We couldn't look up a watering starting point right now. Manual setup still works.",
      careProfilePreview: null,
    };
  }
}

const fallbackCareGroupAliases: Record<string, string> = {
  cactus: "Cactus",
  succulent: "Succulent-like",
  orchid: "Orchid in bark",
  fern: "Fern",
  moisture_loving: "Moisture-loving tropical",
  tropical: "Tropical houseplant",
  palm: "Palm",
  unknown: "Unknown houseplant",
};

async function resolvePlantRoomFromForm(
  supabase: SupabaseClient,
  userId: string,
  parsed: ReturnType<typeof parsePlantFormData> & { success: true },
) {
  const inlineRoomName = parsed.values.newRoomName.trim();

  if (inlineRoomName && parsed.plantInput.room_id) {
    return {
      error: "Choose an existing room or add a new room, not both.",
      roomId: null,
    };
  }

  if (inlineRoomName) {
    const roomResult = await createPlantRoomForUser(supabase, userId, {
      name: inlineRoomName,
    });

    if (roomResult.error || !roomResult.data) {
      return {
        error:
          "We couldn't add that room. Use an existing room or choose a different room name.",
        roomId: null,
      };
    }

    return {
      error: null,
      roomId: roomResult.data.id,
    };
  }

  if (!parsed.plantInput.room_id) {
    return {
      error: null,
      roomId: null,
    };
  }

  const roomResult = await getPlantRoomForUser(supabase, userId, parsed.plantInput.room_id);

  if (roomResult.error || !roomResult.data) {
    return {
      error: "Choose one of your active rooms, add a new room, or leave this plant Unassigned.",
      roomId: null,
    };
  }

  return {
    error: null,
    roomId: roomResult.data.id,
  };
}

function getOptionalInitialPhoto(formData: FormData) {
  const file = formData.get("initialPhoto");

  if (!(file instanceof File) || file.size === 0) {
    return null;
  }

  return file;
}

type SetupReminderInput = {
  enabled: boolean;
  reminderMode: "after_watering" | "fixed_schedule";
  nextReminderDate: string;
};

function parseSetupReminderFromForm(
  formData: FormData,
  parsed: ReturnType<typeof parsePlantFormData> & { success: true },
  today: string,
): { reminder: SetupReminderInput | null; error: string | null } {
  const enabledValue = formData.get("setupReminderEnabled");

  if (enabledValue !== "on") {
    return { reminder: null, error: null };
  }

  const modeValue = formData.get("setupReminderMode");
  const reminderMode = modeValue === "fixed_schedule" ? "fixed_schedule" : "after_watering";
  const dateValue = formData.get("setupReminderDate");
  const nextReminderDate = typeof dateValue === "string" ? dateValue.trim() : "";

  if (!isCalendarDate(nextReminderDate)) {
    return { reminder: null, error: "Choose a next reminder date or turn reminders off." };
  }

  if (nextReminderDate < today) {
    return { reminder: null, error: "Choose today or a future date for the reminder." };
  }

  if (reminderMode === "after_watering" && !parsed.plantInput.watering_interval_days) {
    return {
      reminder: null,
      error: "Add a watering interval before using after-watering reminders.",
    };
  }

  return {
    reminder: {
      enabled: true,
      reminderMode,
      nextReminderDate,
    },
    error: null,
  };
}

async function saveInitialPlantPhoto(
  supabase: SupabaseClient,
  userId: string,
  plantId: string,
  file: File,
) {
  const photoPath = getPlantPhotoPath(userId, plantId, file.type);
  const uploadResult = await supabase.storage.from(PLANT_PHOTO_BUCKET).upload(photoPath, file, {
    cacheControl: "3600",
    contentType: file.type,
  });

  if (uploadResult.error) {
    return false;
  }

  const updateResult = await updatePlantPrimaryPhotoForUser(supabase, userId, plantId, photoPath);

  if (updateResult.error || !updateResult.data) {
    await supabase.storage.from(PLANT_PHOTO_BUCKET).remove([photoPath]);
    return false;
  }

  return true;
}

export async function createPlantAction(
  previousState: PlantFormState = emptyPlantFormState,
  formData: FormData,
): Promise<PlantFormState> {
  void previousState;
  const parsed = parsePlantFormData(formData);
  const initialPhoto = getOptionalInitialPhoto(formData);

  if (!parsed.success) {
    return parsed.state;
  }

  if (initialPhoto) {
    const photoValidationError = getPlantPhotoValidationError(initialPhoto);

    if (photoValidationError) {
      return createPlantFormErrorState(parsed.values, photoValidationError);
    }
  }

  const { supabase, user } = await getSignedInPlantContext();
  const preferences = formData.get("setupReminderEnabled") === "on"
    ? await getUserAppPreferencesForUser(supabase, user.id)
    : null;
  if (preferences?.error) {
    return createPlantFormErrorState(parsed.values, "Could not load your watering timezone. Please retry.");
  }
  const timezone = preferences?.data?.watering_timezone ?? null;
  const today = calendarDate(new Date(), timezone);
  const setupReminder = parseSetupReminderFromForm(formData, parsed, today);
  if (setupReminder.error) {
    return createPlantFormErrorState(parsed.values, setupReminder.error, {
      wateringIntervalDays: setupReminder.error,
    });
  }
  const roomResult = await resolvePlantRoomFromForm(supabase, user.id, parsed);

  if (roomResult.error) {
    return createPlantFormErrorState(parsed.values, roomResult.error, {
      roomId: roomResult.error,
    });
  }

  const result = await createPlantForUser(supabase, user.id, {
    ...parsed.plantInput,
    room_id: roomResult.roomId,
  });

  if (result.error || !result.data) {
    return createPlantFormErrorState(
      parsed.values,
      result.error ?? "We couldn't save this plant yet.",
    );
  }

  let reminderUnconfirmed = false;
  if (setupReminder.reminder) {
    try {
      const reminderResult = await changeWateringReminderForPlant(
        supabase, result.data.id, "save", null, today, timezone, {
          mode: setupReminder.reminder.reminderMode,
          dueDate: setupReminder.reminder.nextReminderDate,
        },
      );
      reminderUnconfirmed = !reminderResult.data;
      if (reminderResult.data) {
        await updateCommittedCalendarReminder(supabase, user.id, result.data, reminderResult.data);
      }
    } catch {
      reminderUnconfirmed = true;
    }
  }

  revalidatePath("/app");
  let photo: "saved" | "failed" | null = null;
  if (initialPhoto) {
    const photoSaved = await saveInitialPlantPhoto(supabase, user.id, result.data.id, initialPhoto);
    photo = photoSaved ? "saved" : "failed";
    revalidatePath(`/app/plants/${result.data.id}`);
  }
  redirect(getCreatedPlantHref(result.data.id, photo, reminderUnconfirmed));
}

export async function updatePlantAction(
  plantId: string,
  previousState: PlantFormState = emptyPlantFormState,
  formData: FormData,
): Promise<PlantFormState> {
  void previousState;
  const parsed = parsePlantFormData(formData);

  if (!parsed.success) {
    return parsed.state;
  }

  const { supabase, user } = await getSignedInPlantContext();
  const roomResult = await resolvePlantRoomFromForm(supabase, user.id, parsed);

  if (roomResult.error) {
    return createPlantFormErrorState(parsed.values, roomResult.error, {
      roomId: roomResult.error,
    });
  }

  const result = await updatePlantForUser(supabase, user.id, plantId, {
    ...parsed.plantInput,
    room_id: roomResult.roomId,
  });

  if (result.error || !result.data) {
    return createPlantFormErrorState(
      parsed.values,
      result.error ?? "We couldn't update this plant right now.",
    );
  }

  if (!result.data.watering_interval_days) {
    const reminder = await getWateringReminderForPlant(supabase, user.id, plantId);
    if (reminder.data?.enabled && reminder.data.reminder_mode === "after_watering") {
      await updateCommittedCalendarReminder(supabase, user.id, result.data, reminder.data);
    }
  }
  revalidateWateringViews(plantId);
  redirect(`/app/plants/${plantId}?updated=1`);
}

export async function archivePlantAction(
  plantId: string,
  errorRedirectPath?: string,
) {
  const { supabase, user } = await getSignedInPlantContext();
  const result = await archivePlantForUser(supabase, user.id, plantId);

  if (result.error || !result.data) {
    redirect(errorRedirectPath ?? `/app/plants/${plantId}/edit?archiveError=1`);
  }

  const reminder = await getWateringReminderForPlant(supabase, user.id, plantId);
  const calendarMessage = reminder.data
    ? await updateCommittedCalendarReminder(supabase, user.id, result.data, reminder.data)
    : "";
  revalidateWateringViews(plantId);
  redirect(`/app?archived=1${calendarMessage ? "&calendarWarning=1" : ""}`);
}

function revalidateWateringViews(plantId: string) {
  revalidatePath("/app");
  revalidatePath("/app/plants");
  revalidatePath(`/app/plants/${plantId}`);
}

async function updateCommittedCalendarReminder(
  supabase: SupabaseClient,
  userId: string,
  plant: PlantRecord,
  reminder: WateringReminderRecord,
) {
  try {
    const result = getEffectiveReminderDate(plant, reminder)
      ? await syncWateringReminderToGoogleCalendar(supabase, userId, plant, reminder)
      : await removeWateringReminderFromGoogleCalendar(supabase, userId, reminder.id);
    return getCommittedCalendarWarning(result.status);
  } catch {
    return " Google Calendar could not be updated.";
  }
}

function committedWateringMessage(transition: WateringTransition) {
  switch (transition.kind) {
    case "advanced":
      return transition.next_date
        ? `Watering recorded. Next reminder: ${formatCalendarDate(transition.next_date)}.`
        : "Watering recorded. The recurring reminder advanced.";
    case "kept_one_time":
      return "Watering recorded. Your one-time reminder is still scheduled.";
    case "completed_one_time":
      return "Watering recorded. One-time reminder completed.";
    case "needs_interval":
      return "Watering recorded. Add a care interval to resume recurring reminders.";
    default:
      return "Watering recorded.";
  }
}

export async function markWateredAction(
  plantId: string,
  submission: WateringSubmission,
): Promise<MarkWateredState> {
  const { supabase, user } = await getSignedInPlantContext();
  const instant = new Date();
  const preferences = await getUserAppPreferencesForUser(supabase, user.id);
  if (preferences.error) {
    return { status: "error", message: "Could not load your watering timezone. Please retry." };
  }
  const timezone = preferences.data?.watering_timezone ?? null;
  const result = await recordPlantWatering(
    supabase, plantId, submission.requestId, submission.occurrenceId,
    instant, timezone ? null : calendarDate(instant), timezone,
  );
  if (result.error || !result.data) {
    return { status: "error", message: result.error };
  }

  const transition = result.data;
  let calendarMessage = "";
  if (!transition.replayed && transition.revision !== null) {
    const [plant, reminder] = await Promise.all([
      getPlantForUser(supabase, user.id, plantId),
      getWateringReminderForPlant(supabase, user.id, plantId),
    ]);
    if (plant.data && reminder.data?.revision === transition.revision) {
      calendarMessage = await updateCommittedCalendarReminder(supabase, user.id, plant.data, reminder.data);
    }
  }

  revalidateWateringViews(plantId);
  return {
    status: "success",
    message: committedWateringMessage(transition) + calendarMessage,
  };
}

export async function uploadPlantPhotoAction(
  plantId: string,
  previousState: PlantPhotoState,
  formData: FormData,
): Promise<PlantPhotoState> {
  void previousState;
  const file = formData.get("photo");

  if (!(file instanceof File)) {
    return {
      status: "error",
      message: "Choose a plant photo before uploading.",
    };
  }

  const validationError = getPlantPhotoValidationError(file);

  if (validationError) {
    return {
      status: "error",
      message: validationError,
    };
  }

  const { supabase, user } = await getSignedInPlantContext();
  const plantResult = await getPlantForUser(supabase, user.id, plantId);
  const plant = plantResult.data;

  if (plantResult.error || !plant || plant.archived_at) {
    return {
      status: "error",
      message: "Could not update this plant photo. Please refresh and try again.",
    };
  }

  const photoPath = getPlantPhotoPath(user.id, plant.id, file.type);
  const uploadResult = await supabase.storage.from(PLANT_PHOTO_BUCKET).upload(photoPath, file, {
    cacheControl: "3600",
    contentType: file.type,
  });

  if (uploadResult.error) {
    return {
      status: "error",
      message: "Photo upload failed. Please try a smaller image or try again later.",
    };
  }

  const updateResult = await updatePlantPrimaryPhotoForUser(supabase, user.id, plant.id, photoPath);

  if (updateResult.error || !updateResult.data) {
    await supabase.storage.from(PLANT_PHOTO_BUCKET).remove([photoPath]);

    return {
      status: "error",
      message: updateResult.error ?? "Photo uploaded, but the plant record was not updated.",
    };
  }

  if (plant.primary_photo_path) {
    await supabase.storage.from(PLANT_PHOTO_BUCKET).remove([plant.primary_photo_path]);
  }

  revalidatePath("/app");
  revalidatePath(`/app/plants/${plant.id}`);

  return {
    status: "success",
    message: "Photo saved. This plant will now show its primary photo.",
  };
}

export async function removePlantPhotoAction(
  plantId: string,
  previousState: PlantPhotoState,
): Promise<PlantPhotoState> {
  void previousState;
  const { supabase, user } = await getSignedInPlantContext();
  const plantResult = await getPlantForUser(supabase, user.id, plantId);
  const plant = plantResult.data;

  if (plantResult.error || !plant || plant.archived_at) {
    return {
      status: "error",
      message: "Could not remove this plant photo. Please refresh and try again.",
    };
  }

  if (!plant.primary_photo_path) {
    return {
      status: "success",
      message: "This plant does not have a photo yet.",
    };
  }

  const updateResult = await updatePlantPrimaryPhotoForUser(supabase, user.id, plant.id, null);

  if (updateResult.error || !updateResult.data) {
    return {
      status: "error",
      message: updateResult.error ?? "Could not clear this plant photo right now.",
    };
  }

  const removeResult = await supabase.storage
    .from(PLANT_PHOTO_BUCKET)
    .remove([plant.primary_photo_path]);

  if (removeResult.error) {
    return {
      status: "error",
      message:
        "The plant no longer points to this photo, but storage cleanup may need another try.",
    };
  }

  revalidatePath("/app");
  revalidatePath(`/app/plants/${plant.id}`);

  return {
    status: "success",
    message: "Photo removed. The calm fallback is back for this plant.",
  };
}

function sanitizeIdentificationException(error: unknown) {
  if (!(error instanceof Error)) {
    return { exceptionName: typeof error, exceptionMessage: "unknown error" };
  }

  return {
    exceptionName: error.name.slice(0, 80),
    exceptionMessage: error.message.replace(/api[-_ ]?key=[^\s&]+/gi, "api-key=[redacted]").slice(0, 160),
  };
}

function logUnexpectedIdentificationFailure(input: {
  correlationId: string;
  flow: "add-plant" | "plant-profile";
  boundary: "action-wrapper" | "action-transport" | "client-result-normalization";
  error: unknown;
  imageType?: string | null;
  imageSize?: number | null;
}) {
  const sanitized = sanitizeIdentificationException(input.error);
  logIdentificationDiagnostic("client_or_action_unexpected_error", {
    flow: input.flow,
    category: "client_or_action_unexpected_error",
    correlationId: input.correlationId,
    boundary: input.boundary,
    fileType: input.imageType ?? null,
    fileSize: input.imageSize ?? null,
    ...sanitized,
  });
}

async function identifyPlantPhotoActionImpl(
  plantId: string,
  previousState: PlantIdentificationState,
  formData: FormData | undefined,
  correlationId: string,
): Promise<PlantIdentificationState> {
  void previousState;
  void formData;
  const { supabase, user } = await getSignedInPlantContext();
  const plantResult = await getPlantForUser(supabase, user.id, plantId);
  const plant = plantResult.data;

  if (plantResult.error || !plant || plant.archived_at) {
    return { status: "error", message: "This plant is not available for identification right now.", candidates: [] };
  }

  if (!plant.primary_photo_path) {
    return { status: "error", message: "Add a photo before asking for identification help.", candidates: [] };
  }

  const plantNetConfig = getPlantNetConfig();

  if (!plantNetConfig) {
    logIdentificationDiagnostic("missing-plantnet-config", {
      flow: "plant-profile",
      category: "missing_config",
      correlationId,
      hasPhoto: Boolean(plant.primary_photo_path),
    });

    return { status: "error", message: "Plant identification is not configured on this deployment. Your plant details are still editable.", candidates: [] };
  }

  const photoResult = await supabase.storage.from(PLANT_PHOTO_BUCKET).download(plant.primary_photo_path);

  if (photoResult.error || !photoResult.data) {
    logIdentificationDiagnostic("storage-photo-download-failed", {
      flow: "plant-profile",
      category: "client_or_action_unexpected_error",
      correlationId,
      boundary: "action-wrapper",
      storageError: photoResult.error?.message ?? null,
    });

    return { status: "error", message: "This photo could not be loaded for identification. Your plant details are still editable.", candidates: [] };
  }

  if (!PLANT_PHOTO_ALLOWED_TYPES.includes(photoResult.data.type as (typeof PLANT_PHOTO_ALLOWED_TYPES)[number])) {
    logIdentificationDiagnostic("unsupported-profile-photo", {
      flow: "plant-profile",
      category: "invalid_input",
      correlationId,
      fileType: photoResult.data.type || null,
      fileSize: photoResult.data.size,
    });

    return { status: "error", message: "Use a JPG or PNG photo for identification. Your plant details are still editable.", candidates: [] };
  }

  const identifyResult = await identifyPlantWithPlantNet(plantNetConfig, photoResult.data, {
    flow: "plant-profile",
    correlationId,
  });

  if (identifyResult.status === "failure") {
    return { status: "error", message: identifyResult.error, candidates: [] };
  }

  if (identifyResult.status === "no-candidates" || identifyResult.data.length === 0) {
    return { status: "no-candidates", message: "No clear plant match came back. Try a brighter leaf photo or keep editing manually.", candidates: [] };
  }

  return { status: "success", message: "Review these possible matches. Scores are match signals, not certainty.", candidates: identifyResult.data };
}

export async function identifyPlantPhotoAction(
  plantId: string,
  previousState: PlantIdentificationState,
  formData?: FormData,
): Promise<PlantIdentificationState> {
  const correlationId = createIdentificationCorrelationId();

  try {
    return normalizePlantIdentificationState(
      await identifyPlantPhotoActionImpl(plantId, previousState, formData, correlationId),
    );
  } catch (error) {
    if (isRedirectError(error)) {
      throw error;
    }

    logUnexpectedIdentificationFailure({
      correlationId,
      flow: "plant-profile",
      boundary: "action-wrapper",
      error,
    });
    return genericIdentificationErrorState;
  }
}

async function identifyInitialPlantPhotoActionImpl(
  previousState: PlantIdentificationState,
  formData: FormData,
  correlationId: string,
): Promise<PlantIdentificationState> {
  void previousState;
  const file = getOptionalInitialPhoto(formData);

  if (!file) {
    return { status: "error", message: "Choose a photo before asking for identification help.", candidates: [] };
  }

  const validationError = getPlantPhotoValidationError(file);

  if (validationError) {
    logIdentificationDiagnostic("invalid-initial-photo", {
      flow: "add-plant",
      category: "invalid_input",
      correlationId,
      fileType: file.type || null,
      fileSize: file.size,
    });

    return { status: "error", message: validationError, candidates: [] };
  }

  await getSignedInPlantContext();

  const plantNetConfig = getPlantNetConfig();

  if (!plantNetConfig) {
    logIdentificationDiagnostic("missing-plantnet-config", {
      flow: "add-plant",
      category: "missing_config",
      correlationId,
      fileType: file.type || null,
      fileSize: file.size,
    });

    return { status: "error", message: "Plant identification is not configured on this deployment. You can still save this plant manually.", candidates: [] };
  }

  const identifyResult = await identifyPlantWithPlantNet(plantNetConfig, file, {
    flow: "add-plant",
    correlationId,
  });

  if (identifyResult.status === "failure") {
    return { status: "error", message: identifyResult.error, candidates: [] };
  }

  if (identifyResult.status === "no-candidates" || identifyResult.data.length === 0) {
    return { status: "no-candidates", message: "No clear plant match came back. Try a brighter leaf photo or keep editing manually.", candidates: [] };
  }

  return { status: "success", message: "Review these possible matches. Scores are match signals, not certainty.", candidates: identifyResult.data };
}

export async function identifyInitialPlantPhotoAction(
  previousState: PlantIdentificationState,
  formData: FormData,
): Promise<PlantIdentificationState> {
  const correlationId = createIdentificationCorrelationId();
  let file: File | null = null;

  try {
    file = getOptionalInitialPhoto(formData);
    return normalizePlantIdentificationState(
      await identifyInitialPlantPhotoActionImpl(previousState, formData, correlationId),
    );
  } catch (error) {
    if (isRedirectError(error)) {
      throw error;
    }

    logUnexpectedIdentificationFailure({
      correlationId,
      flow: "add-plant",
      boundary: "action-wrapper",
      error,
      imageType: file?.type || null,
      imageSize: file?.size ?? null,
    });
    return genericIdentificationErrorState;
  }
}

export async function savePlantIdentificationSuggestionAction(
  plantId: string,
  previousState: SavePlantIdentificationState,
  formData: FormData,
): Promise<SavePlantIdentificationState> {
  void previousState;
  const commonNameValue = formData.get("commonName");
  const scientificNameValue = formData.get("scientificName");
  const commonName = typeof commonNameValue === "string" ? commonNameValue.trim() : "";
  const scientificName =
    typeof scientificNameValue === "string" ? scientificNameValue.trim() : "";

  if (!commonName && !scientificName) {
    return {
      status: "error",
      message: "Keep at least one suggested name before saving.",
    };
  }

  const { supabase, user } = await getSignedInPlantContext();
  const plantResult = await getPlantForUser(supabase, user.id, plantId);
  const plant = plantResult.data;

  if (plantResult.error || !plant || plant.archived_at) {
    return {
      status: "error",
      message: "Could not save this suggestion. Please refresh and try again.",
    };
  }

  if (!commonName && !plant.nickname) {
    return {
      status: "error",
      message: "Keep a nickname or common name so this plant has a clear label.",
    };
  }

  const updateResult = await updatePlantForUser(supabase, user.id, plant.id, {
    nickname: plant.nickname,
    common_name: commonName || null,
    scientific_name: scientificName || null,
    location: plant.location,
    room_id: plant.room_id,
    notes: plant.notes,
    watering_interval_days: plant.watering_interval_days,
    watering_guidance: plant.watering_guidance,
  });

  if (updateResult.error || !updateResult.data) {
    return {
      status: "error",
      message: updateResult.error ?? "Could not save this suggestion right now.",
    };
  }

  revalidatePath("/app");
  revalidatePath(`/app/plants/${plant.id}`);
  revalidatePath(`/app/plants/${plant.id}/edit`);

  return {
    status: "success",
    message: "Suggested names saved. You can keep editing this plant any time.",
    careProfilePreview: await getCareProfilePreview(supabase, {
      scientificName,
      commonName,
    }),
  };
}

export async function getFallbackCareSuggestionAction(
  plantId: string,
  previousState: SavePlantIdentificationState,
  formData: FormData,
): Promise<SavePlantIdentificationState> {
  void previousState;
  const fallbackAnswerValue = formData.get("fallbackCareAnswer");
  const fallbackAnswer = typeof fallbackAnswerValue === "string" ? fallbackAnswerValue : "";
  const careGroupAlias = fallbackCareGroupAliases[fallbackAnswer];

  if (!careGroupAlias) {
    return {
      status: "error",
      message: "Choose the closest watering pattern, or keep setup manual for now.",
      careProfilePreview: null,
    };
  }

  const { supabase, user } = await getSignedInPlantContext();
  const plantResult = await getPlantForUser(supabase, user.id, plantId);
  const plant = plantResult.data;

  if (plantResult.error || !plant || plant.archived_at) {
    return {
      status: "error",
      message: "Could not prepare a fallback watering suggestion. Please refresh and try again.",
      careProfilePreview: null,
    };
  }

  const careProfilePreview = await getCareProfilePreview(supabase, {
    careGroupAlias,
  });

  if (careProfilePreview.status !== "matched") {
    return {
      status: "error",
      message: "No fallback care profile is available right now. Manual setup still works.",
      careProfilePreview: null,
    };
  }

  return {
    status: "success",
    message:
      "Fallback suggestion ready. This is based on visible watering traits, not exact identity.",
    careProfilePreview,
  };
}

export async function applyCareSuggestionAction(
  plantId: string,
  previousState: ApplyCareSuggestionState,
  formData: FormData,
): Promise<ApplyCareSuggestionState> {
  void previousState;
  const cadenceValue = formData.get("cadenceDays");
  const guidanceValue = formData.get("wateringGuidance");
  const confirmOverwrite = formData.get("confirmOverwrite") === "on";
  const cadenceDays =
    typeof cadenceValue === "string" ? Number.parseInt(cadenceValue, 10) : Number.NaN;
  const wateringGuidance = typeof guidanceValue === "string" ? guidanceValue.trim() : "";

  if (!Number.isInteger(cadenceDays) || cadenceDays <= 0 || cadenceDays > 365) {
    return {
      status: "error",
      message: "This care suggestion is missing a valid check cadence.",
      reminderHandoff: null,
    };
  }

  if (!wateringGuidance) {
    return {
      status: "error",
      message: "This care suggestion is missing watering guidance.",
      reminderHandoff: null,
    };
  }

  const { supabase, user } = await getSignedInPlantContext();
  const plantResult = await getPlantForUser(supabase, user.id, plantId);
  const plant = plantResult.data;

  if (plantResult.error || !plant || plant.archived_at) {
    return {
      status: "error",
      message: "Could not apply these care basics. Please refresh and try again.",
      reminderHandoff: null,
    };
  }

  const hasExistingWateringBasics = Boolean(
    plant.watering_interval_days || plant.watering_guidance,
  );

  if (hasExistingWateringBasics && !confirmOverwrite) {
    return {
      status: "needs_confirmation",
      message:
        "This plant already has watering basics. Confirm before replacing them with this starting point.",
      reminderHandoff: null,
    };
  }

  const updateResult = await updatePlantWateringBasicsForUser(supabase, user.id, plant.id, {
    watering_interval_days: cadenceDays,
    watering_guidance: wateringGuidance,
  });

  if (updateResult.error || !updateResult.data) {
    return {
      status: "error",
      message: updateResult.error ?? "Could not apply these care basics right now.",
      reminderHandoff: null,
    };
  }

  const reminderResult = await getWateringReminderForPlant(supabase, user.id, plant.id);
  const hasReminder = Boolean(reminderResult.data);

  revalidatePath("/app");
  revalidatePath(`/app/plants/${plant.id}`);
  revalidatePath(`/app/plants/${plant.id}/edit`);

  return {
    status: "success",
    message: "Care basics applied. You can edit this check cadence and guidance any time.",
    reminderHandoff: hasReminder
      ? {
          kind: "review",
          label: "Review watering reminder",
        }
      : {
          kind: "create",
          label: "Set up optional reminder",
        },
  };
}

async function commitReminderChange(
  plantId: string,
  revision: number | null,
  operation: "save" | "disable" | "snooze",
  input?: { mode?: WateringReminderRecord["reminder_mode"]; dueDate?: string; snoozeDays?: number },
): Promise<WateringReminderState> {
  const { supabase, user } = await getSignedInPlantContext();
  const preferences = await getUserAppPreferencesForUser(supabase, user.id);
  if (preferences.error) {
    return { status: "error", message: "Could not load your watering timezone. Please retry." };
  }
  const timezone = preferences.data?.watering_timezone ?? null;
  const result = await changeWateringReminderForPlant(
    supabase, plantId, operation, revision, calendarDate(new Date(), timezone), timezone, input,
  );
  if (result.error || !result.data) {
    return { status: "error", message: result.error };
  }

  const [plant, currentReminder] = await Promise.all([
    getPlantForUser(supabase, user.id, plantId),
    getWateringReminderForPlant(supabase, user.id, plantId),
  ]);
  const calendarMessage = plant.data && currentReminder.data?.revision === result.data.revision
    ? await updateCommittedCalendarReminder(supabase, user.id, plant.data, currentReminder.data)
    : "";
  revalidateWateringViews(plantId);
  const message = operation === "save" ? "Watering reminder saved."
    : operation === "disable" ? "Watering reminder turned off."
    : result.data.next_reminder_date
      ? `Snoozed until ${formatCalendarDate(result.data.next_reminder_date, true)}.`
      : "Watering reminder snoozed.";
  return { status: "success", message: message + calendarMessage };
}

export async function saveWateringReminderAction(
  plantId: string,
  revision: number | null,
  previousState: WateringReminderState,
  formData: FormData,
): Promise<WateringReminderState> {
  void previousState;
  const date = formData.get("nextReminderDate");
  const mode = formData.get("reminderMode");
  if (typeof date !== "string" || !isCalendarDate(date) || (mode !== "fixed_schedule" && mode !== "after_watering")) {
    return { status: "error", message: "Choose a reminder date and mode." };
  }
  return commitReminderChange(plantId, revision, "save", { dueDate: date, mode });
}

export async function disableWateringReminderAction(
  plantId: string,
  revision: number | null,
): Promise<WateringReminderState> {
  return commitReminderChange(plantId, revision, "disable");
}

export async function snoozeWateringReminderAction(
  plantId: string,
  revision: number | null,
  previousState: WateringReminderState,
  formData: FormData,
): Promise<WateringReminderState> {
  void previousState;
  const days = formData.get("snoozeDays");
  if (days !== "1" && days !== "3") {
    return { status: "error", message: "Choose a 1-day or 3-day snooze." };
  }
  return commitReminderChange(plantId, revision, "snooze", { snoozeDays: Number(days) });
}
