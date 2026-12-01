"use client";

import { useActionState, useSyncExternalStore } from "react";
import { normalizeWateringTimezone } from "@/lib/watering/dates";

type TimezoneState = { status: "idle" | "success" | "error"; message: string | null };

const initialState: TimezoneState = { status: "idle", message: null };
const subscribe = () => () => {};
const getServerTimezone = () => null;
const getDeviceTimezone = () => normalizeWateringTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone ?? "");

export function WateringTimezoneForm({
  timezone,
  action,
}: {
  timezone: string | null;
  action: (state: TimezoneState, formData: FormData) => Promise<TimezoneState>;
}) {
  const deviceTimezone = useSyncExternalStore(subscribe, getDeviceTimezone, getServerTimezone);
  const [state, formAction, pending] = useActionState(action, initialState);

  return (
    <form action={formAction} className="mt-5 grid gap-2 border-t border-[color:var(--border-soft)] pt-4">
      <h3 className="text-sm font-semibold">Watering timezone</h3>
      <p className="text-sm leading-6 text-[color:var(--muted)]">
        {timezone ? `Confirmed: ${timezone}.` : "Confirm your timezone so watering dates follow your local day."}
        {deviceTimezone && timezone !== deviceTimezone ? ` Device suggestion: ${deviceTimezone}.` : ""}
      </p>
      {deviceTimezone && timezone !== deviceTimezone ? (
        <>
          <input type="hidden" name="wateringTimezone" value={deviceTimezone} />
          <button
            type="submit"
            disabled={pending}
            className="inline-flex min-h-[var(--tap-target)] w-fit items-center justify-center rounded-full border border-[color:var(--border)] bg-white px-4 py-2 text-sm font-semibold disabled:opacity-60"
          >
            {pending ? "Saving..." : timezone ? "Use device timezone" : "Confirm device timezone"}
          </button>
        </>
      ) : null}
      {state.message ? <p role="status" className="text-sm">{state.message}</p> : null}
    </form>
  );
}
