"use client";

import { useActionState, useSyncExternalStore } from "react";

import { StatusPill } from "@/components/status-pill";

import {
  createWateringSubmissionStore,
  type MarkWateredState,
  type WateringSubmission,
} from "@/lib/watering/submission";

const submissions = createWateringSubmissionStore(() => window.sessionStorage);
const noPendingSubmission = () => false;
const initialState: MarkWateredState = { status: "idle", message: null };

export type WateringFormContext = {
  scope: string;
  occurrenceId: string | null;
};

type MarkWateredFormProps = {
  context: WateringFormContext;
  action: (submission: WateringSubmission) => Promise<MarkWateredState>;
};

export function useWateringForm({ scope, occurrenceId }: WateringFormContext, action: MarkWateredFormProps["action"]) {
  const [state, formAction, isPending] = useActionState(async (): Promise<MarkWateredState> => {
    try {
      return await submissions.submit(scope, occurrenceId, action);
    } catch {
      return { status: "error", message: "Could not confirm watering. Retry to check the same submission." };
    }
  }, initialState);
  const isRetry = useSyncExternalStore(submissions.subscribe, () => submissions.hasPending(scope), noPendingSubmission);
  return { state, formAction, isPending, isRetry };
}

export function MarkWateredForm({ action, context }: MarkWateredFormProps) {
  const { state, formAction, isPending, isRetry } = useWateringForm(context, action);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {state.message ? (
        <div
          className={`rounded-[1.25rem] border px-4 py-3 ${
            state.status === "error"
              ? "border-amber-200 bg-amber-50 text-amber-950"
              : "border-emerald-200 bg-emerald-50 text-emerald-950"
          }`}
        >
          <StatusPill tone={state.status === "error" ? "warning" : "success"}>
            {state.status === "error" ? "Watering unconfirmed" : "Watering recorded"}
          </StatusPill>
          <p className="mt-3 text-sm leading-6">{state.message}</p>
        </div>
      ) : null}

      <button
        type="submit"
        disabled={isPending}
        className="inline-flex w-fit items-center justify-center rounded-full bg-[color:var(--accent)] px-5 py-3 text-sm font-semibold text-white transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending ? "Recording..." : isRetry ? "Retry watering" : "Mark watered"}
      </button>
    </form>
  );
}
