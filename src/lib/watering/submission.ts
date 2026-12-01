export type WateringSubmission = {
  requestId: string;
  occurrenceId: string | null;
};

export type MarkWateredState = {
  status: "idle" | "success" | "error";
  message: string | null;
};

type SubmissionStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function createWateringSubmissionStore(getStorage: () => SubmissionStorage) {
  const pending = new Map<string, WateringSubmission>();
  const changes = new EventTarget();
  const storageKey = (scope: string) => `plant-care:pending-watering:${scope}`;

  function read(scope: string): WateringSubmission | undefined {
    try {
      const stored = getStorage().getItem(storageKey(scope));
      if (stored) {
        const parsed = JSON.parse(stored);
        if (typeof parsed?.requestId === "string" &&
            (parsed.occurrenceId === null || typeof parsed.occurrenceId === "string")) {
          return parsed;
        }
      }
    } catch {
      // Keep same-document retries usable when browser storage is unavailable.
    }
    return pending.get(scope);
  }

  return {
    subscribe(listener: () => void) {
      changes.addEventListener("change", listener);
      return () => changes.removeEventListener("change", listener);
    },
    hasPending: (scope: string) => Boolean(read(scope)),
    async submit(
      scope: string,
      occurrenceId: string | null,
      action: (submission: WateringSubmission) => Promise<MarkWateredState>,
    ) {
      const submission = read(scope) ?? { requestId: crypto.randomUUID(), occurrenceId };
      pending.set(scope, submission);
      try {
        getStorage().setItem(storageKey(scope), JSON.stringify(submission));
      } catch {
        // The in-memory submission remains until the outcome is confirmed.
      }

      changes.dispatchEvent(new Event("change"));
      const result = await action(submission);
      if (result.status === "success" && read(scope)?.requestId === submission.requestId) {
        pending.delete(scope);
        try {
          getStorage().removeItem(storageKey(scope));
        } catch {
          // Storage may have become unavailable during the request.
        }
        changes.dispatchEvent(new Event("change"));
      }
      return result;
    },
  };
}
