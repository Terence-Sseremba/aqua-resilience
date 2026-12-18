import type { CreateActionRequest, PersistedPreparednessAction } from "@aquaresilience/shared";
import { CircleCheck, LoaderCircle, RefreshCw } from "lucide-react";
import { useId } from "react";
import { ACTION_STATUSES, describeActionError, type ActionStatus } from "../lib/action-api";
import { submissionKey } from "../lib/action-controller";
import type { ActionPersistence } from "../lib/use-action-persistence";
import { Button } from "./ui/button";

const busy = "aria-disabled:cursor-not-allowed aria-disabled:opacity-70";

/** Save control for one suggestion. It reads "Saved" only after the API returned a persisted record. */
export function SaveSuggestion({
  title,
  request,
  persistence,
}: {
  title: string;
  request: CreateActionRequest;
  persistence: ActionPersistence;
}) {
  const messageId = useId();
  const submission = persistence.state.submissions[submissionKey(request)];
  const phase = submission?.phase;
  const error = submission && (submission.phase === "failed" || submission.phase === "uncertain") ? submission.error : undefined;
  const locked = phase === "pending" || phase === "saved";
  const label =
    phase === "pending"
      ? "Saving…"
      : phase === "saved"
        ? "Saved"
        : phase === "uncertain"
          ? "Save again anyway"
          : phase === "failed"
            ? "Try saving again"
            : "Save action";

  return (
    <div className="mt-3 space-y-2">
      {/* aria-disabled rather than disabled keeps keyboard focus on the button while it changes state. */}
      <Button
        type="button"
        variant="outline"
        size="touch"
        className={`w-full sm:w-auto ${busy} ${phase === "saved" ? "text-success" : ""}`}
        aria-disabled={locked}
        aria-label={`${label}: ${title}`}
        aria-describedby={error ? messageId : undefined}
        onClick={() => {
          if (!locked) void persistence.controller.saveAction(request, { confirmUncertain: phase === "uncertain" });
        }}
      >
        {phase === "pending" ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
        {phase === "saved" ? <CircleCheck aria-hidden="true" /> : null}
        {label}
      </Button>
      <p role="status" className="sr-only">
        {phase === "pending" ? `Saving ${title}` : phase === "saved" ? `${title} saved` : ""}
      </p>
      {error ? (
        <p id={messageId} role="alert" className="text-sm text-destructive">
          {error.uncertain ? describeActionError(error) : `Not saved. ${describeActionError(error)}`}
        </p>
      ) : null}
    </div>
  );
}

export function SavedActions({ persistence }: { persistence: ActionPersistence }) {
  const { list } = persistence.state;
  const loading = list.phase === "idle" || list.phase === "loading";

  return (
    <section aria-labelledby="saved-actions-title" className="mt-10 space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 id="saved-actions-title" className="text-xl font-semibold tracking-tight">
            Saved actions
          </h2>
          <p className="text-sm text-muted-foreground">
            Actions saved to the team action list. Their scenario figures are planning estimates, not measurements.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="touch"
          className={busy}
          aria-disabled={loading}
          onClick={() => {
            if (!loading) void persistence.controller.loadActions();
          }}
        >
          <RefreshCw className={loading ? "animate-spin" : undefined} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      <p role="status" className="text-sm text-muted-foreground">
        {loading ? "Loading saved actions…" : ""}
      </p>

      {list.phase === "failed" && list.error ? (
        <div role="alert" className="rounded-lg border border-destructive bg-destructive/10 px-4 py-3 text-sm">
          Could not load saved actions. {describeActionError(list.error)}
        </div>
      ) : null}

      {list.phase === "loaded" && list.actions.length === 0 ? (
        <div className="rounded-lg border border-border px-4 py-6 text-center">
          <p className="text-sm font-medium">No saved actions yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Save a suggested action to add it here.</p>
        </div>
      ) : null}

      {list.actions.length > 0 ? (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.actions.map((action) => (
            <SavedActionItem key={action.id} action={action} persistence={persistence} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function SavedActionItem({ action, persistence }: { action: PersistedPreparednessAction; persistence: ActionPersistence }) {
  const selectId = useId();
  const messageId = useId();
  const update = persistence.state.updates[action.id];
  const pending = update?.phase === "pending";

  return (
    <li className="space-y-2 rounded-lg border border-border bg-card px-4 py-3">
      <p className="text-sm font-medium">{action.title}</p>
      {action.description ? <p className="text-sm text-muted-foreground">{action.description}</p> : null}
      <p className="text-xs text-muted-foreground">
        {action.priority} priority{action.community ? ` · ${action.community}` : ""}
      </p>
      {action.scenario ? <p className="text-xs text-muted-foreground">Scenario: {action.scenario}</p> : null}
      <div className="space-y-1.5 pt-1">
        <label htmlFor={selectId} className="text-sm font-medium">
          Status<span className="sr-only"> for {action.title}</span>
        </label>
        <select
          id={selectId}
          className="h-11 w-full rounded-lg border border-input bg-background px-3 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-busy:opacity-70"
          value={pending ? update.status : action.status}
          aria-busy={pending}
          aria-describedby={update ? messageId : undefined}
          onChange={(event) => void persistence.controller.updateStatus(action.id, event.target.value as ActionStatus)}
        >
          {ACTION_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>
        {update ? (
          <p
            id={messageId}
            role={update.phase === "failed" ? "alert" : "status"}
            className={update.phase === "failed" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
          >
            {update.phase === "pending"
              ? `Updating status to ${update.status}…`
              : update.error.uncertain
                ? describeActionError(update.error)
                : `Status is still ${action.status}. ${describeActionError(update.error)}`}
          </p>
        ) : null}
      </div>
    </li>
  );
}
