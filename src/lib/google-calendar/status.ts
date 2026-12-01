import type { GoogleCalendarConnectionRecord } from "@/lib/plants/types";

export const GOOGLE_TOKEN_READ_ERROR = "Stored Google token could not be read.";

export function googleCalendarConnectionStatus(
  configured: boolean,
  connection: Pick<GoogleCalendarConnectionRecord, "last_sync_status" | "last_sync_error"> | null,
) {
  if (!configured) return { label: "Not configured", tone: "warning", tokenUnreadable: false } as const;
  if (!connection) return { label: "Not connected", tone: "default", tokenUnreadable: false } as const;

  const tokenUnreadable = connection.last_sync_error === GOOGLE_TOKEN_READ_ERROR;
  if (tokenUnreadable || connection.last_sync_status === "error" || connection.last_sync_status === "cleanup_warning") {
    return { label: "Needs attention", tone: "warning", tokenUnreadable } as const;
  }
  return { label: "Connected", tone: "success", tokenUnreadable } as const;
}

export function getCommittedCalendarWarning(status: string) {
  if (status === "needs_attention") return " Google Calendar needs attention. Review the connection in Settings.";
  if (status === "error") return " Google Calendar could not be updated.";
  return "";
}
