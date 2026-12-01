const DAY_IN_MS = 86_400_000;

/** A missing zone intentionally uses the server runtime's existing local calendar. */
export function calendarDate(instant = new Date(), timezone?: string | null): string {
  if (!timezone) {
    return [instant.getFullYear(), instant.getMonth() + 1, instant.getDate()]
      .map((part, index) => String(part).padStart(index ? 2 : 4, "0"))
      .join("-");
  }

  const parts = new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  return `${year?.padStart(4, "0")}-${month}-${day}`;
}

function dayTimestamp(date: string) {
  return Date.parse(`${date}T00:00:00Z`);
}

export function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const timestamp = dayTimestamp(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

export function addCalendarDays(date: string, days: number) {
  return new Date(dayTimestamp(date) + days * DAY_IN_MS).toISOString().slice(0, 10);
}

export function calendarDayDifference(from: string, to: string) {
  return (dayTimestamp(to) - dayTimestamp(from)) / DAY_IN_MS;
}

export function formatCalendarDate(date: string, includeYear = false) {
  return new Intl.DateTimeFormat("en", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(includeYear ? { year: "numeric" } : {}),
  }).format(dayTimestamp(date));
}

export function recordedWateringDate(
  event: { watered_at: string; watered_on: string | null },
  timezone?: string | null,
) {
  return event.watered_on ?? calendarDate(new Date(event.watered_at), timezone);
}

export function normalizeWateringTimezone(value: string): string | null {
  if (value !== "UTC" && !/^[A-Za-z_]+\/[A-Za-z_0-9/+\-]+$/.test(value)) return null;
  if (value.length > 100) return null;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}
