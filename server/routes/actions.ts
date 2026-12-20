import type { IncomingMessage, ServerResponse } from "node:http";
import type { PersistedPreparednessAction } from "@aquaresilience/shared";
import type { NotionAdapter } from "../notion/adapter.js";
import { mapError, methodNotAllowed, RequestValidationError, AuthorizationRequiredError } from "./errors.js";
import { readJsonBody, sendFailure, sendSuccess } from "./http.js";
import { validateActionId, validateCreateAction, validatePatchAction } from "./validate.js";

export interface RouteActionsOptions {
  getAdapter: () => NotionAdapter;
  isAuthorized?: () => boolean;
  /** Only fixed diagnostic codes are emitted, never request/provider data. */
  log: (line: string) => void;
}
const COLLECTION_PATH = /^\/api\/actions\/?$/;
const ITEM_PATH = /^\/api\/actions\/([^/]+)$/;

function toActionJson(action: PersistedPreparednessAction): PersistedPreparednessAction {
  return {
    id: action.id, title: action.title, description: action.description,
    priority: action.priority, status: action.status,
    ...(action.community === undefined ? {} : { community: action.community }),
    ...(action.scenario === undefined ? {} : { scenario: action.scenario }),
  };
}

/** Validate the whole request boundary before constructing the configured store. */
export async function routeActions(request: IncomingMessage, response: ServerResponse, options: RouteActionsOptions): Promise<boolean> {
  const pathname = (request.url ?? "/").split("?", 1)[0] ?? "/";
  const item = ITEM_PATH.exec(pathname);
  const check = () => { if (options.isAuthorized && !options.isAuthorized()) throw new AuthorizationRequiredError(); };
  if (item === null && !COLLECTION_PATH.test(pathname)) return false;
  try {
    const method = request.method ?? "GET";
    const allowed = item === null ? ["GET", "POST", "PATCH"] : ["GET", "PATCH"];
    if (!allowed.includes(method)) {
      sendFailure(response, methodNotAllowed(allowed.join(", ")));
      return true;
    }
    let pathId: string | undefined;
    if (item !== null) {
      let decoded: unknown;
      try { decoded = decodeURIComponent(item[1] ?? ""); } catch { /* validation below */ }
      const id = validateActionId(decoded);
      if (!id.ok) throw new RequestValidationError(id.issues);
      pathId = id.value;
    }
    if (method === "GET") {
      const adapter = options.getAdapter();
      if (pathId !== undefined) { const action = await adapter.getAction(pathId); check(); sendSuccess(response, 200, { action: toActionJson(action) }); }
      else { const result = await adapter.listActions(); check(); sendSuccess(response, 200, { actions: result.actions.map(toActionJson) }); }
    } else if (method === "POST") {
      const result = validateCreateAction(await readJsonBody(request));
      if (!result.ok) throw new RequestValidationError(result.issues);
      const action = await options.getAdapter().createAction(result.value);
      check();
      response.setHeader("Location", "/api/actions/" + encodeURIComponent(action.id));
      sendSuccess(response, 201, { action: toActionJson(action) });
    } else {
      const result = validatePatchAction(await readJsonBody(request), pathId);
      if (!result.ok) throw new RequestValidationError(result.issues);
      const action = await options.getAdapter().updateAction(result.value.id, result.value.changes);
      check();
      sendSuccess(response, 200, { action: toActionJson(action) });
    }
  } catch (error) {
    const mapped = mapError(options.isAuthorized && !options.isAuthorized() ? new AuthorizationRequiredError() : error);
    if (mapped.status >= 500 || mapped.status === 429) options.log("[actions] failed: " + mapped.logCode);
    sendFailure(response, mapped);
  }
  return true;
}
