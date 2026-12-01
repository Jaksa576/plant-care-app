import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks } from "node:module";

import {
  addCalendarDays, calendarDate, calendarDayDifference, recordedWateringDate,
} from "../src/lib/watering/dates.ts";

test("unconfirmed accounts keep the process-local day", () => {
  const instant = new Date("2026-06-01T00:15:00Z");
  const legacy = [instant.getFullYear(), instant.getMonth() + 1, instant.getDate()]
    .map((part, index) => String(part).padStart(index ? 2 : 4, "0")).join("-");
  assert.equal(calendarDate(instant), legacy);
  assert.equal(calendarDate(instant, "America/Los_Angeles"), "2026-05-31");
  assert.equal(calendarDate(instant, "Asia/Tokyo"), "2026-06-01");
});

test("date-only arithmetic spans DST spring and fall", () => {
  assert.equal(addCalendarDays("2026-03-07", 2), "2026-03-09");
  assert.equal(addCalendarDays("2026-10-31", 2), "2026-11-02");
  assert.equal(calendarDayDifference("2026-10-31", "2026-11-02"), 2);
  assert.equal(calendarDate(new Date("2026-03-08T09:59:00Z"), "America/Los_Angeles"), "2026-03-08");
  assert.equal(calendarDate(new Date("2026-03-08T10:00:00Z"), "America/Los_Angeles"), "2026-03-08");
  assert.equal(calendarDate(new Date("2026-11-01T08:30:00Z"), "America/Los_Angeles"), "2026-11-01");
  assert.equal(calendarDate(new Date("2026-11-01T09:30:00Z"), "America/Los_Angeles"), "2026-11-01");
});

test("timezone changes preserve recorded dates and use the current zone for older timestamps", () => {
  const event = { watered_at: "2026-06-01T00:15:00Z", watered_on: "2026-05-31" };
  assert.equal(recordedWateringDate(event, "Asia/Tokyo"), "2026-05-31");
  assert.equal(recordedWateringDate({ ...event, watered_on: null }, "Asia/Tokyo"), "2026-06-01");
});

registerHooks({
  resolve(specifier, context, nextResolve) {
    const resolved = specifier.startsWith("@/")
      ? new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href
      : specifier;
    return nextResolve(resolved, context);
  },
});

const { getReminderAwareWateringScheduleState, getEffectiveReminderDate, isWateringReminderDueForPush } =
  await import("../src/lib/watering/schedule.ts");
const { getDashboardPlants, getWateringDashboardGroups } = await import("../src/lib/watering/dashboard.ts");

const { createWateringSubmissionStore } = await import("../src/lib/watering/submission.ts");
const { getReminderSummary } = await import("../src/lib/reminders/schedule.ts");
const { getCreatedPlantHref } = await import("../src/lib/plants/creation.ts");
const { getWateringIntervalEditHref, WATERING_INTERVAL_FOCUS } = await import("../src/lib/plants/forms.ts");
const { googleCalendarConnectionStatus, GOOGLE_TOKEN_READ_ERROR, getCommittedCalendarWarning } =
  await import("../src/lib/google-calendar/status.ts");

test("the reminder interval link targets the existing edit form's watering step", () => {
  const url = new URL(getWateringIntervalEditHref("plant"), "https://plant.test");
  assert.equal(url.pathname, "/app/plants/plant/edit");
  assert.equal(url.searchParams.get("focus"), WATERING_INTERVAL_FOCUS);
});

test("an unreadable saved Calendar connection is reported as requiring attention", () => {
  const connection = { last_sync_status: "error", last_sync_error: GOOGLE_TOKEN_READ_ERROR };
  assert.deepEqual(googleCalendarConnectionStatus(true, connection), {
    label: "Needs attention", tone: "warning", tokenUnreadable: true,
  });
  assert.equal(googleCalendarConnectionStatus(true, { ...connection, last_sync_error: "Provider unavailable" }).tokenUnreadable, false);
  assert.equal(googleCalendarConnectionStatus(true, { last_sync_status: "success", last_sync_error: null }).label, "Connected");
  assert.equal(googleCalendarConnectionStatus(false, null).label, "Not configured");
  assert.match(getCommittedCalendarWarning("needs_attention"), /Settings/);
  assert.equal(getCommittedCalendarWarning("success"), "");
});

test("Calendar transport stops on unreadable ciphertext and reuses the linked event for sync and cleanup", async (t) => {
  process.env.GOOGLE_CLIENT_ID = "fixture-client";
  process.env.GOOGLE_CLIENT_SECRET = "fixture-secret";
  process.env.GOOGLE_CALENDAR_REDIRECT_URI = "https://plant.test/callback";
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = "fixture-encryption-key";
  const { encryptText } = await import("../src/lib/google-calendar/crypto.ts");
  const { syncWateringReminderToGoogleCalendar, removeWateringReminderFromGoogleCalendar } =
    await import("../src/lib/google-calendar/sync.ts");

  function replaceCiphertext(key) {
    const token = encryptText("fixture-refresh", key);
    Object.assign(connection, { encrypted_refresh_token: token.encryptedValue, token_iv: token.iv, token_auth_tag: token.authTag });
  }

  const connection = { calendar_id: "primary" };
  let linkedEvent = { google_event_id: "existing-event", calendar_id: "primary" };
  const client = {
    from(table) {
      const isConnection = table === "google_calendar_connections";
      const read = () => ({ data: isConnection ? connection : linkedEvent, error: null });
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => read(),
        single: async () => read(),
        update: (values) => {
          Object.assign(isConnection ? connection : linkedEvent, values);
          return query;
        },
        upsert: (values) => { linkedEvent = values; return query; },
        delete: () => { linkedEvent = null; return query; },
      };
      return query;
    },
  };
  const writes = [];
  const provider = t.mock.method(globalThis, "fetch", async (url, options) => {
    const path = new URL(url).pathname;
    if (path === "/token") {
      assert.equal(options.body.get("refresh_token"), "fixture-refresh");
      return Response.json({ access_token: "fixture-access" });
    }
    writes.push([options.method, path, options.body && JSON.parse(options.body).start.date]);
    return options.method === "DELETE" ? new Response(null, { status: 204 }) : Response.json({ id: "existing-event" });
  });
  const calendarPlant = { nickname: "Fixture", archived_at: null, watering_interval_days: 7 };
  const calendarReminder = {
    id: "reminder",
    enabled: true,
    reminder_mode: "after_watering",
    occurrence_id: "occurrence",
    occurrence_completed_at: null,
    next_reminder_date: "2026-06-01",
  };

  replaceCiphertext("wrong-key");
  assert.equal((await syncWateringReminderToGoogleCalendar(client, "owner", calendarPlant, calendarReminder)).status, "needs_attention");
  assert.equal(provider.mock.callCount(), 0);
  assert.equal(connection.last_sync_error, GOOGLE_TOKEN_READ_ERROR);
  assert.equal(linkedEvent.google_event_id, "existing-event");

  replaceCiphertext("fixture-encryption-key");
  assert.equal((await syncWateringReminderToGoogleCalendar(client, "owner", calendarPlant, calendarReminder)).status, "success");
  assert.equal((await syncWateringReminderToGoogleCalendar(
    client, "owner", calendarPlant, { ...calendarReminder, next_reminder_date: "2026-06-04" },
  )).status, "success");
  assert.equal(connection.last_sync_error, null);
  assert.equal((await removeWateringReminderFromGoogleCalendar(client, "owner", "reminder")).status, "success");
  assert.deepEqual(writes, [
    ["PUT", "/calendar/v3/calendars/primary/events/existing-event", "2026-06-01"],
    ["PUT", "/calendar/v3/calendars/primary/events/existing-event", "2026-06-04"],
    ["DELETE", "/calendar/v3/calendars/primary/events/existing-event", undefined],
  ]);
  assert.equal(linkedEvent, null);
});

const plant = { id: "plant", watering_interval_days: 7, archived_at: null };
const reminder = {
  plant_id: plant.id, enabled: true, reminder_mode: "after_watering",
  occurrence_id: "cycle", original_due_date: "2026-05-14", next_reminder_date: "2026-05-15",
  occurrence_completed_at: null,
};
const event = { plant_id: plant.id, watered_at: "2026-05-09T00:00:00Z", watered_on: "2026-05-08" };

test("dashboard and profile share the same effective date across snooze, due and overdue", () => {
  for (const [today, status, group] of [
    ["2026-05-14", "upcoming", "upcoming"],
    ["2026-05-15", "due-today", "dueToday"],
    ["2026-05-22", "overdue", "overdue"],
  ]) {
    const [item] = getDashboardPlants([plant], [event], [reminder], today, "America/Los_Angeles");
    const profile = getReminderAwareWateringScheduleState(plant, event, reminder, today, "America/Los_Angeles");
    assert.deepEqual(item.schedule, profile);
    assert.equal(profile.status, status);
    assert.equal(profile.nextWateringDate, "2026-05-15");
    assert.equal(getWateringDashboardGroups([item], today)[group].length, 1);
  }
});

test("scheduled eligibility requires an active occurrence, compatible interval and confirmed timezone", () => {
  const clock = new Date("2026-05-15T06:59:00Z");
  const timezone = "America/Los_Angeles";
  assert.equal(isWateringReminderDueForPush(plant, reminder, timezone, clock), false, "still snoozed locally");
  clock.setUTCMinutes(0);
  clock.setUTCHours(7);
  assert.equal(isWateringReminderDueForPush(plant, reminder, timezone, clock), true);
  assert.equal(isWateringReminderDueForPush(plant, reminder, null, clock), false);
  assert.equal(isWateringReminderDueForPush(plant, { ...reminder, enabled: false }, timezone, clock), false);
  assert.equal(isWateringReminderDueForPush({ ...plant, archived_at: "archived" }, reminder, timezone, clock), false);
  assert.equal(isWateringReminderDueForPush({ ...plant, watering_interval_days: null }, reminder, timezone, clock), false);
  const completed = { ...reminder, reminder_mode: "fixed_schedule", occurrence_completed_at: clock.toISOString() };
  assert.equal(getEffectiveReminderDate(plant, completed), null);
  const fallback = getReminderAwareWateringScheduleState(plant, event, completed, "2026-05-15", timezone);
  assert.equal(fallback.status, "due-today");
  assert.match(fallback.helperText, /Care guidance/);
});

test("an ambiguous response preserves the original request and occurrence across reload", async () => {
  const entries = new Map();
  const storage = () => ({
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  });
  const firstTab = createWateringSubmissionStore(storage);
  const committed = new Map();
  const original = (submission) => {
    committed.set(submission.requestId, submission.occurrenceId);
    throw new Error("response lost after commit");
  };
  await assert.rejects(firstTab.submit("owner/plant", "original", original), /response lost/);
  const reloaded = createWateringSubmissionStore(storage);
  assert.equal(reloaded.hasPending("owner/plant"), true);
  assert.equal(reloaded.hasPending("other/plant"), false);
  const retry = await reloaded.submit("owner/plant", "new occurrence", async (submission) => {
    assert.equal(committed.get(submission.requestId), submission.occurrenceId);
    assert.equal(submission.occurrenceId, "original");
    return { status: "success", message: "Watering recorded." };
  });
  assert.equal(retry.status, "success");
  assert.equal(reloaded.hasPending("owner/plant"), false);
  await reloaded.submit("owner/plant", "new occurrence", async (submission) => {
    assert.equal(committed.has(submission.requestId), false);
    assert.equal(submission.occurrenceId, "new occurrence");
    return { status: "success", message: null };
  });
});

test("a returned error retains the submission when session storage is unavailable", async () => {
  const store = createWateringSubmissionStore(() => { throw new Error("Storage blocked"); });
  let firstSubmission;
  await store.submit("owner/plant", null, async (submission) => {
    firstSubmission = submission;
    return { status: "error", message: "Try again." };
  });
  await store.submit("owner/plant", "new occurrence", async (submission) => {
    assert.deepEqual(submission, firstSubmission);
    return { status: "success", message: null };
  });
});

test("restoring an interval offers a usable recovery date while retaining the old due date", () => {
  const completed = { ...reminder, occurrence_completed_at: "2026-05-20T10:00Z" };
  const today = "2026-06-01";
  assert.equal(getReminderSummary(completed, { ...plant, watering_interval_days: null }, event, today, null).resumeRecurring, false);
  const restored = getReminderSummary(completed, plant, event, today, null);
  assert.equal(restored.resumeRecurring, true);
  assert.equal(restored.dateInputValue, today);
  assert.match(restored.helperText, /May 14, 2026/);
  assert.equal(getReminderSummary(reminder, plant, event, today, null).dateInputValue, "2026-05-14");
  const undated = { ...reminder, original_due_date: null, next_reminder_date: null, occurrence_id: null };
  const recent = { ...event, watered_on: "2026-05-29" };
  assert.equal(getReminderSummary(undated, plant, recent, today, null).dateInputValue, "2026-06-05");
});

test("created plant redirect preserves both independent setup outcomes", () => {
  assert.equal(getCreatedPlantHref("plant", null, false), "/app/plants/plant?created=1");
  assert.equal(getCreatedPlantHref("plant", "saved", true), "/app/plants/plant?created=1&photo=saved&reminderSetup=unconfirmed");
  assert.equal(getCreatedPlantHref("plant", "failed", true), "/app/plants/plant?created=1&photo=failed&reminderSetup=unconfirmed");
});
