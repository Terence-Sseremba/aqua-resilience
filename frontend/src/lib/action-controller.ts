import type { CreateActionRequest, PersistedPreparednessAction } from "@aquaresilience/shared";
import { sameActionId, type ActionApi, type ActionApiError, type ActionStatus } from "./action-api";

export type SubmissionState =
  | { phase: "pending" }
  | { phase: "saved"; actionId: string }
  | { phase: "failed"; error: ActionApiError }
  | { phase: "uncertain"; error: ActionApiError };

export type ListState = {
  phase: "idle" | "loading" | "loaded" | "failed";
  /** Last successful retrieval. Current comparison records only while loaded. */
  actions: PersistedPreparednessAction[];
  revision: number;
  error?: ActionApiError;
};

export type UpdateState =
  | { phase: "pending"; status: ActionStatus }
  | { phase: "confirmed"; status: ActionStatus }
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

/** An acknowledgement belongs to one suggestion and one completed comparison retrieval. */
export function duplicateAcknowledgement(request: CreateActionRequest, state: ActionPersistenceState): string | undefined {
  if (state.list.phase !== "loaded") return;
  const key = submissionKey(request);
  const phase = state.submissions[key]?.phase;
  if (phase === "pending" || phase === "saved") return;
  if (phase === "uncertain" || potentialMatches(request, state.list.actions).length > 0) {
    return JSON.stringify([key, phase, state.list.revision]);
  }
}

/**
 * Persistence state for suggested and saved actions. Only GET responses replace the list.
 * Confirmed writes are recorded separately and require a new authoritative retrieval.
 */
export function createActionController(api: ActionApi) {
  let state: ActionPersistenceState = { list: { phase: "idle", actions: [], revision: 0 }, submissions: {}, updates: {} };
  const listeners = new Set<() => void>();
  let listRequest: Promise<void> | null = null;
  let disposed = false;

  function set(next: ActionPersistenceState) {
    state = next;
    for (const listener of listeners) listener();
  }

  function retrieve(fresh: boolean, next: ActionPersistenceState = state): Promise<void> {
    if (disposed) return Promise.resolve();
    if (listRequest && !fresh) return listRequest;
    // This ticket identifies a client request, not the freshness of a server record.
    const ticket = state.list.revision + 1;
    const request = api.listActions().then((result) => {
      if (disposed || ticket !== state.list.revision) return;
      listRequest = null;
      if (result.ok) {
        const updates = Object.fromEntries(Object.entries(state.updates).filter(([, update]) => update.phase !== "confirmed"));
        set({ ...state, updates, list: { phase: "loaded", actions: result.value, revision: ticket } });
      } else {
        set({ ...state, list: { ...state.list, phase: "failed", error: result.error } });
      }
    });
    listRequest = request;
    set({ ...next, list: { phase: "loading", actions: next.list.actions, revision: ticket } });
    return request;
  }

  async function saveAction(request: CreateActionRequest, options: { acknowledgement?: string } = {}): Promise<void> {
    const key = submissionKey(request);
    const current = state.submissions[key];
    if (disposed || state.list.phase !== "loaded" || current?.phase === "pending" || current?.phase === "saved") return;
    const decision = duplicateAcknowledgement(request, state);
    if (decision !== undefined && options.acknowledgement !== decision) return;

    set({ ...state, submissions: { ...state.submissions, [key]: { phase: "pending" } } });
    const result = await api.createAction(request);
    if (disposed) return;
    if (result.ok) {
      void retrieve(true, {
        ...state,
        submissions: { ...state.submissions, [key]: { phase: "saved", actionId: result.value.id } },
      });
      return;
    }
    const phase = result.error.uncertain ? "uncertain" : "failed";
    const next: ActionPersistenceState = { ...state, submissions: { ...state.submissions, [key]: { phase, error: result.error } } };
    if (phase === "uncertain") void retrieve(true, next);
    else set(next);
  }

  async function updateStatus(id: string, status: ActionStatus): Promise<void> {
    const action = state.list.actions.find((candidate) => sameActionId(candidate.id, id));
    if (disposed || !action || action.status === status) return;
    const current = state.updates[action.id];
    if (current?.phase === "pending" || current?.phase === "confirmed") return;

    set({ ...state, updates: { ...state.updates, [action.id]: { phase: "pending", status } } });
    const result = await api.updateActionStatus(action.id, status);
    if (disposed) return;
    if (result.ok) {
      void retrieve(true, {
        ...state,
        updates: { ...state.updates, [action.id]: { phase: "confirmed", status: result.value.status } },
      });
      return;
    }
    const next: ActionPersistenceState = { ...state, updates: { ...state.updates, [action.id]: { phase: "failed", status, error: result.error } } };
    if (result.error.uncertain) void retrieve(true, next);
    else set(next);
  }

  return {
    dispose() {
      disposed = true;
      listRequest = null;
      set({ list: { phase: "idle", actions: [], revision: state.list.revision + 1 }, submissions: {}, updates: {} });
      listeners.clear();
    },
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    loadActions: (fresh = false) => retrieve(fresh),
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
