import type { CreateActionRequest, PersistedPreparednessAction } from "@aquaresilience/shared";
import { sameActionId, type ActionApi, type ActionApiError, type ActionStatus } from "./action-api";

export type SubmissionState =
  | { phase: "pending" }
  | { phase: "saved"; actionId: string }
  | { phase: "failed"; error: ActionApiError }
  | { phase: "uncertain"; error: ActionApiError };

export type ListState = {
  phase: "idle" | "loading" | "loaded" | "failed";
  actions: PersistedPreparednessAction[];
  error?: ActionApiError;
};

export type UpdateState =
  | { phase: "pending"; status: ActionStatus }
  | { phase: "failed"; status: ActionStatus; error: ActionApiError };

export type ActionPersistenceState = {
  list: ListState;
  /** Keyed by submissionKey(request): one entry per distinct suggested action body. */
  submissions: Record<string, SubmissionState>;
  /** Keyed by persisted action ID. */
  updates: Record<string, UpdateState>;
};

export type ActionController = ReturnType<typeof createActionController>;

export function submissionKey(request: CreateActionRequest): string {
  return JSON.stringify([
    request.title,
    request.description,
    request.priority,
    request.status,
    request.community ?? null,
    request.scenario ?? null,
  ]);
}

/**
 * Persistence state for suggested and saved actions. A suggestion is shown as saved only after the
 * API returns a valid persisted record; uncertain creates are never re-sent automatically.
 */
export function createActionController(api: ActionApi) {
  let state: ActionPersistenceState = { list: { phase: "idle", actions: [] }, submissions: {}, updates: {} };
  const listeners = new Set<() => void>();
  let listRequest: Promise<void> | null = null;
  // Records confirmed while a list request is in flight, so a stale list cannot hide them.
  let generation = 0;
  let mutationVersion = 0;
  const confirmed = new Map<string, { version: number; action: PersistedPreparednessAction }>();
  function remember(action: PersistedPreparednessAction) {
    confirmed.set(action.id.toLowerCase(), { version: ++mutationVersion, action });
  }

  function set(next: ActionPersistenceState) {
    state = next;
    for (const listener of listeners) listener();
  }

  function loadActions(fresh = false): Promise<void> {
    if (listRequest && !fresh) return listRequest;
    const ticket = ++generation;
    const startedAt = mutationVersion;
    set({ ...state, list: { phase: "loading", actions: state.list.actions } });
    listRequest = api.listActions().then((result) => {
      if (ticket !== generation) return;
      listRequest = null;
      if (result.ok) {
        let actions = result.value;
        for (const { version, action } of confirmed.values()) {
          if (version > startedAt) actions = upsert(actions, action, true);
        }
        set({ ...state, list: { phase: "loaded", actions } });
      } else {
        set({ ...state, list: { phase: "failed", actions: state.list.actions, error: result.error } });
      }
      confirmed.clear();
    });
    return listRequest;
  }

  async function saveAction(request: CreateActionRequest, options: { confirmUncertain?: boolean; confirmDuplicate?: boolean } = {}): Promise<void> {
    const key = submissionKey(request);
    const current = state.submissions[key];
    if (current?.phase === "pending" || current?.phase === "saved") return;
    if (current?.phase === "uncertain" && !options.confirmUncertain) return;
    if (potentialMatches(request, state.list.actions).length > 0 && !options.confirmDuplicate) return;

    set({ ...state, submissions: { ...state.submissions, [key]: { phase: "pending" } } });
    const result = await api.createAction(request);
    if (result.ok) {
      const saved = result.value;
      remember(saved);
      set({
        ...state,
        submissions: { ...state.submissions, [key]: { phase: "saved", actionId: saved.id } },
        list: { ...state.list, actions: upsert(state.list.actions, saved, true) },
      });
      return;
    }
    const phase = result.error.uncertain ? "uncertain" : "failed";
    set({ ...state, submissions: { ...state.submissions, [key]: { phase, error: result.error } } });
    if (phase === "uncertain") void loadActions(true);
  }

  async function updateStatus(id: string, status: ActionStatus): Promise<void> {
    const action = state.list.actions.find((candidate) => sameActionId(candidate.id, id));
    if (!action || action.status === status || state.updates[action.id]?.phase === "pending") return;

    set({ ...state, updates: { ...state.updates, [action.id]: { phase: "pending", status } } });
    const result = await api.updateActionStatus(action.id, status);
    const { [action.id]: _done, ...otherUpdates } = state.updates;
    if (result.ok) {
      remember(result.value);
      set({ ...state, updates: otherUpdates, list: { ...state.list, actions: upsert(state.list.actions, result.value, false) } });
      return;
    }
    set({ ...state, updates: { ...otherUpdates, [action.id]: { phase: "failed", status, error: result.error } } });
    if (result.error.uncertain) void loadActions(true);
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    loadActions,
    saveAction,
    updateStatus,
  };
}

/** Similarity only; status can change after creation. This never proves request identity. */
export function potentialMatches(request: CreateActionRequest, actions: PersistedPreparednessAction[]) {
  const text = (value: string | undefined) => (value ?? "").trim();
  return actions.filter(action =>
    text(action.title) === text(request.title) &&
    text(action.description) === text(request.description) &&
    action.priority === (request.priority ?? "Medium") &&
    text(action.community) === text(request.community) &&
    text(action.scenario) === text(request.scenario));
}

function upsert(actions: PersistedPreparednessAction[], action: PersistedPreparednessAction, prepend: boolean) {
  const index = actions.findIndex((candidate) => sameActionId(candidate.id, action.id));
  if (index === -1) return prepend ? [action, ...actions] : [...actions, action];
  return actions.map((candidate, position) => (position === index ? action : candidate));
}
