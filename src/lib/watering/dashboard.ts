import type { PlantRecord, WateringEventRecord, WateringReminderRecord } from "@/lib/plants/types";
import { calendarDate, calendarDayDifference } from "@/lib/watering/dates";
import {
  getReminderAwareWateringScheduleState,
  type WateringScheduleState,
} from "@/lib/watering/schedule";

const DASHBOARD_WINDOW_DAYS = 7;

export type DashboardPlant = {
  plant: PlantRecord;
  latestWateringEvent: WateringEventRecord | null;
  reminder: WateringReminderRecord | null;
  schedule: WateringScheduleState;
};

export type WateringDashboardGroups = {
  overdue: DashboardPlant[];
  dueToday: DashboardPlant[];
  upcoming: DashboardPlant[];
  recentlyWatered: DashboardPlant[];
  needsInterval: DashboardPlant[];
};

export function getLatestWateringEventByPlantId(events: WateringEventRecord[]) {
  const latestByPlantId = new Map<string, WateringEventRecord>();

  for (const event of events) {
    if (!latestByPlantId.has(event.plant_id)) {
      latestByPlantId.set(event.plant_id, event);
    }
  }
  return latestByPlantId;
}

export function getDashboardPlants(
  plants: PlantRecord[],
  events: WateringEventRecord[],
  reminders: WateringReminderRecord[] = [],
  today = calendarDate(),
  timezone?: string | null,
) {
  const latestByPlantId = getLatestWateringEventByPlantId(events);
  const reminderByPlantId = new Map(reminders.map((reminder) => [reminder.plant_id, reminder]));

  return plants.map((plant) => {
    const latestWateringEvent = latestByPlantId.get(plant.id) ?? null;
    const reminder = reminderByPlantId.get(plant.id) ?? null;

    return {
      plant,
      latestWateringEvent,
      reminder,
      schedule: getReminderAwareWateringScheduleState(plant, latestWateringEvent, reminder, today, timezone),
    };
  });
}

export function getWateringDashboardGroups(plants: DashboardPlant[], today = calendarDate()): WateringDashboardGroups {
  const groups: WateringDashboardGroups = {
    overdue: [],
    dueToday: [],
    upcoming: [],
    recentlyWatered: [],
    needsInterval: [],
  };

  for (const item of plants) {
    const { status, nextWateringDate, lastWateredOn } = item.schedule;
    if (status === "overdue") groups.overdue.push(item);
    if (status === "due-today" || status === "not-watered") groups.dueToday.push(item);
    if (status === "upcoming" && nextWateringDate && calendarDayDifference(today, nextWateringDate) <= DASHBOARD_WINDOW_DAYS) {
      groups.upcoming.push(item);
    }
    if (lastWateredOn && calendarDayDifference(lastWateredOn, today) <= DASHBOARD_WINDOW_DAYS) {
      groups.recentlyWatered.push(item);
    }
    if (status === "no-interval") groups.needsInterval.push(item);
  }
  return groups;
}

export function getDashboardAttentionCount(groups: WateringDashboardGroups) {
  return groups.overdue.length + groups.dueToday.length;
}
