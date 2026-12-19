import type { CreateActionRequest, PersistedPreparednessAction } from "@aquaresilience/shared";
import { CircleCheck, LoaderCircle, RefreshCw } from "lucide-react";
import { useId, useState } from "react";
import { ACTION_STATUSES, describeActionError, type ActionStatus } from "../lib/action-api";
import { duplicateAcknowledgement, potentialMatches, submissionKey } from "../lib/action-controller";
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
  const { list } = persistence.state;
  const ready = list.phase === "loaded";
  const matches = ready ? potentialMatches(request, list.actions) : [];
  const decisionKey = duplicateAcknowledgement(request, persistence.state);
  const needsDecision = decisionKey !== undefined;
  const waitingForList = !ready && phase !== "saved" && phase !== "pending";
  const [acknowledged, setAcknowledged] = useState("");
  const accepted = needsDecision && acknowledged === decisionKey;
  const error = submission && (submission.phase === "failed" || submission.phase === "uncertain") ? submission.error : undefined;
  const locked = !ready || phase === "pending" || phase === "saved" || (needsDecision && !accepted);
  const label =
    phase === "pending"
      ? "Saving…"
      : phase === "saved"
        ? "Saved"
        : phase === "uncertain"
          ? "Create another action"
          : matches.length > 0
            ? "Create separate action"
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
        aria-describedby={[needsDecision || waitingForList ? messageId : "", error ? `${messageId}-error` : ""].filter(Boolean).join(" ") || undefined}
        onClick={() => {
          if (!locked) {
            setAcknowledged("");
            void persistence.controller.saveAction(request, accepted ? { acknowledgement: decisionKey } : {});
          }
        }}
      >
        {phase === "pending" ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
        {phase === "saved" ? <CircleCheck aria-hidden="true" /> : null}
        {label}
      </Button>
      <p role="status" className="sr-only">
        {phase === "pending" ? `Saving ${title}` : phase === "saved" ? `${title} saved` : ""}
      </p>
      {waitingForList ? (
        <p id={messageId} role="status" className="text-sm text-muted-foreground">
          {list.phase === "failed"
            ? <>Saving is unavailable until saved actions are retrieved successfully. <a className="underline" href="#saved-actions-refresh">Retry saved actions</a>.</>
            : "Saving is unavailable while saved actions are being retrieved for duplicate checking."}
        </p>
      ) : null}
      {phase === "saved" && !ready ? (
        <p role="status" className="text-sm text-muted-foreground">
          {list.phase === "failed" ? "Action saved. The saved actions list could not be refreshed." : "Action saved. Refreshing saved actions..."}
        </p>
      ) : null}
      {needsDecision ? (
        <div id={messageId} className="space-y-2 text-sm" role="status">
          <p>{matches.length > 0 ? "Potentially matching saved actions found. Similar fields do not confirm that this request created them." : "The save outcome remains unknown."}</p>
          <p>Only the newest 100 stored records are retrieved. No match does not prove the action was not saved. Another save may create a duplicate.</p>
          {matches.length > 0 ? <ul className="space-y-2">{matches.map(action => (
            <li key={action.id}><a className="break-words underline" href={`#saved-action-${action.id.toLowerCase()}`}>Inspect {action.title} ({action.status}) <span className="break-all">{action.id}</span></a></li>
          ))}</ul> : null}
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={accepted} onChange={event => setAcknowledged(event.target.checked ? decisionKey ?? "" : "")} />
            I understand the duplicate risk and choose to create a separate action.
          </label>
        </div>
      ) : null}
      {error ? (
        <p id={`${messageId}-error`} role="alert" className="text-sm text-destructive">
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
            Actions saved to the team action list. Only the newest 100 stored records are retrieved; absence does not prove an action was not saved. Their scenario figures are planning estimates, not measurements.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="touch"
          id="saved-actions-refresh"
          className={busy}
          aria-disabled={loading}
          onClick={() => {
            if (!loading) void persistence.controller.loadActions();
          }}
        >
          <RefreshCw className={loading ? "animate-spin" : undefined} aria-hidden="true" />
          {list.phase === "failed" ? "Retry saved actions" : "Refresh"}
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

      {list.phase !== "loaded" && list.actions.length > 0 ? (
        <p className="text-sm text-muted-foreground">Showing the last retrieved records. They may be outdated until retrieval succeeds.</p>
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
  const confirmed = update?.phase === "confirmed";

  return (
    <li id={`saved-action-${action.id.toLowerCase()}`} tabIndex={-1} className="scroll-mt-4 space-y-2 rounded-lg border border-border bg-card px-4 py-3">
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
          value={pending || confirmed ? update.status : action.status}
          aria-busy={pending || (confirmed && persistence.state.list.phase === "loading")}
          aria-disabled={pending || confirmed}
          aria-describedby={update ? messageId : undefined}
          onChange={(event) => {
            if (!pending && !confirmed) void persistence.controller.updateStatus(action.id, event.target.value as ActionStatus);
          }}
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
              : update.phase === "confirmed"
                ? persistence.state.list.phase === "failed"
                  ? "Status update confirmed. The saved actions list could not be refreshed."
                  : "Status update confirmed. Refreshing saved actions..."
                : update.error.uncertain
                  ? describeActionError(update.error)
                  : `Last retrieved status: ${action.status}. ${describeActionError(update.error)}`}
          </p>
        ) : null}
      </div>
    </li>
  );
}
