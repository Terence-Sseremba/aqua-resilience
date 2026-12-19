import type {
  CreateActionRequest,
  PatchActionRequest,
  PersistedPreparednessAction,
  PreparednessAction,
  ValidationIssue,
} from "@aquaresilience/shared";

/**
 * Typed client for the AquaResilience action API (server/routes/README.md). It only uses relative
 * /api routes; in development Vite proxies them to the local backend. Notion access, credentials
 * and provider configuration stay on the server.
 */

export type ActionStatus = PreparednessAction["status"];
export const ACTION_STATUSES: readonly ActionStatus[] = ["Not started", "In progress", "Done"];
const PRIORITIES: readonly PreparednessAction["priority"][] = ["High", "Medium", "Low"];
const ACTION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLLECTION = "/api/actions";

export type ActionApiErrorKind =
  | "validation"
  | "bad-request"
  | "not-found"
  | "rate-limited"
  | "unavailable"
  | "server"
  | "network"
  | "malformed";

export type ActionApiError = {
  kind: ActionApiErrorKind;
  message: string;
  status?: number;
  retryAfterSeconds?: number;
  issues?: ValidationIssue[];
  /** True when a write may have been applied even though no valid success response arrived. */
  uncertain: boolean;
};

export type ActionApiResult<T> = { ok: true; value: T } | { ok: false; error: ActionApiError };

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface ActionApi {
  listActions(): Promise<ActionApiResult<PersistedPreparednessAction[]>>;
  createAction(request: CreateActionRequest): Promise<ActionApiResult<PersistedPreparednessAction>>;
  updateActionStatus(id: string, status: ActionStatus): Promise<ActionApiResult<PersistedPreparednessAction>>;
}

export function isPersistedActionId(id: string): boolean {
  return ACTION_ID.test(id);
}

export function sameActionId(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

export function createActionApi(fetchImpl: FetchLike = (url, init) => globalThis.fetch(url, init)): ActionApi {
  return {
    listActions: () =>
      send(fetchImpl, "GET", undefined, 200, false, (data) => {
        const actions = isRecord(data) ? data.actions : undefined;
        if (!Array.isArray(actions)) return null;
        const parsed = actions.map(parsePersistedAction);
        return parsed.every((action): action is PersistedPreparednessAction => action !== null) ? parsed : null;
      }),

    createAction: (request) => send(fetchImpl, "POST", request, 201, true, actionFromData),

    updateActionStatus: async (id, status) => {
      if (!isPersistedActionId(id)) {
        return failure({ kind: "validation", message: "Only saved actions can be updated.", uncertain: false });
      }
      const body: PatchActionRequest = { id, changes: { status } };
      return send(fetchImpl, "PATCH", body, 200, true, (data) => {
        const action = actionFromData(data);
        return action && sameActionId(action.id, id) && action.status === status ? action : null;
      });
    },
  };
}

async function send<T>(
  fetchImpl: FetchLike,
  method: "GET" | "POST" | "PATCH",
  body: unknown,
  expectedStatus: number,
  write: boolean,
  parseData: (data: unknown) => T | null,
): Promise<ActionApiResult<T>> {
  let response: Response;
  let text: string;
  try {
    response = await fetchImpl(COLLECTION, {
      method,
      headers: body === undefined ? { accept: "application/json" } : { accept: "application/json", "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    text = await response.text();
  } catch {
    return failure({ kind: "network", message: "The server could not be reached.", uncertain: write });
  }

  const status = response.status;
  const payload = parseJson(text);
  // Writes that reached the server and got no definite 4xx rejection may have been applied.
  const uncertain = write && (status < 400 || status >= 500);

  if (status === expectedStatus) {
    const data = isRecord(payload) && payload.ok === true ? parseData(payload.data) : null;
    if (data !== null) return { ok: true, value: data };
    return failure({ kind: "malformed", message: "The server response could not be read.", status, uncertain });
  }

  const envelope = failureEnvelope(payload);
  if (status < 400) {
    return failure({ kind: "malformed", message: "The server response could not be read.", status, uncertain });
  }
  const message = envelope?.message ?? "The request failed.";
  const base = { status, message, uncertain };
  if (status === 429) {
    const retryAfterSeconds = parseRetryAfter(response.headers.get("retry-after"));
    return failure({ ...base, kind: "rate-limited", ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }) });
  }
  if (status === 422) return failure({ ...base, kind: "validation", ...(envelope?.issues ? { issues: envelope.issues } : {}) });
  if (status === 404) return failure({ ...base, kind: "not-found" });
  if (status < 500) return failure({ ...base, kind: "bad-request" });
  if (!envelope || status === 503) return failure({ ...base, kind: "unavailable" });
  return failure({ ...base, kind: "server" });
}

/** Validates a provider record from the API; returns only the shared contract fields. */
export function parsePersistedAction(value: unknown): PersistedPreparednessAction | null {
  if (!isRecord(value)) return null;
  const { id, title, description, priority, status, community, scenario } = value;
  if (typeof id !== "string" || !isPersistedActionId(id)) return null;
  if (typeof title !== "string" || title.trim() === "") return null;
  if (typeof description !== "string") return null;
  if (!PRIORITIES.includes(priority as PreparednessAction["priority"])) return null;
  if (!ACTION_STATUSES.includes(status as ActionStatus)) return null;
  if (community !== undefined && typeof community !== "string") return null;
  if (scenario !== undefined && typeof scenario !== "string") return null;
  return {
    id,
    title,
    description,
    priority: priority as PreparednessAction["priority"],
    status: status as ActionStatus,
    ...(community === undefined ? {} : { community }),
    ...(scenario === undefined ? {} : { scenario }),
  };
}

export function describeActionError(error: ActionApiError): string {
  if (error.uncertain) {
    return "The server did not confirm whether this change was saved. Check Saved actions before trying again.";
  }
  switch (error.kind) {
    case "validation": {
      const details = error.issues?.map((issue) => issue.message).join(" ");
      return `The server did not accept this action. ${details || error.message}`;
    }
    case "rate-limited":
      return error.retryAfterSeconds === undefined
        ? "Too many requests to the action service. Wait a moment, then try again."
        : `Too many requests to the action service. Try again in ${error.retryAfterSeconds} seconds.`;
    case "not-found":
      return "This action was not found. Refresh Saved actions.";
    case "unavailable":
      return "The action service is unavailable right now. Try again later.";
    case "network":
      return "Could not reach the AquaResilience server. Check your connection, then try again.";
    case "malformed":
      return "The server sent a response that could not be read.";
    case "bad-request":
      return "The server could not process this request.";
    case "server":
      return "The action service had an unexpected problem. Try again later.";
  }
}

function actionFromData(data: unknown): PersistedPreparednessAction | null {
  return isRecord(data) ? parsePersistedAction(data.action) : null;
}

function failureEnvelope(payload: unknown): { message: string; issues?: ValidationIssue[] } | null {
  if (!isRecord(payload) || payload.ok !== false || !isRecord(payload.error)) return null;
  const { code, message, issues } = payload.error;
  if (typeof code !== "string" || typeof message !== "string") return null;
  return Array.isArray(issues) && issues.every(isIssue) ? { message, issues } : { message };
}

function isIssue(value: unknown): value is ValidationIssue {
  return isRecord(value) && Array.isArray(value.path) && typeof value.code === "string" && typeof value.message === "string";
}

function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const date = Date.parse(trimmed);
  return Number.isNaN(date) ? undefined : Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function failure(error: ActionApiError): { ok: false; error: ActionApiError } {
  return { ok: false, error };
}
