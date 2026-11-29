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
