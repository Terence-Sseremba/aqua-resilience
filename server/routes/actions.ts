import type { IncomingMessage, ServerResponse } from "node:http"
import { NotionActionNotFoundError, NotionAdapterError } from "../notion/errors.js"
import type { NotionAdapter } from "../notion/adapter.js"
import type { PersistedPreparednessAction } from "@aquaresilience/shared"
import { mapError, methodNotAllowed, RequestValidationError } from "./errors.js"
import { readJsonBody, sendFailure, sendSuccess } from "./http.js"
import { validateCreateAction, validateStatusPatch } from "./validate.js"

export interface RouteActionsOptions {
  getAdapter: () => NotionAdapter
  /** Receives one line when Notion or the server fails. Rejected requests are not logged. */
  log: (line: string) => void
}

const COLLECTION_PATH = /^\/api\/actions\/?$/
const ITEM_PATH = /^\/api\/actions\/([^/]+)$/
const NOTION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Copies the seven public fields, so nothing else from Notion can leave the server. */
function toActionJson(action: PersistedPreparednessAction): PersistedPreparednessAction {
  const json: PersistedPreparednessAction = {
    id: action.id,
    title: action.title,
    description: action.description,
    priority: action.priority,
    status: action.status,
  }
  if (action.community !== undefined) json.community = action.community
  if (action.scenario !== undefined) json.scenario = action.scenario
  return json
}

/**
 * Serves the routes under /api/actions. Returns true when the path matched.
 * Every failure is written here, so a request on these routes never hangs.
 */
export async function routeActions(
  request: IncomingMessage,
  response: ServerResponse,
  options: RouteActionsOptions
): Promise<boolean> {
  const pathname = (request.url ?? "/").split("?", 1)[0] ?? "/"
  const item = ITEM_PATH.exec(pathname)
  const isCollection = item === null && COLLECTION_PATH.test(pathname)
  if (item === null && !isCollection) return false
  try {
    const adapter = options.getAdapter()
    if (item !== null) {
      await handleItem(request, response, item, adapter)
    } else {
      await handleCollection(request, response, adapter)
    }
  } catch (error) {
    const mapped = mapError(error)
    if (mapped.status >= 500 || mapped.status === 429) {
      options.log(
        `[actions] ${request.method ?? "GET"} ${pathname} failed: ${mapped.logCode}${describeError(error)}`
      )
    }
    sendFailure(response, mapped)
  }
  return true
}

/** GET lists the newest actions; POST creates one. */
async function handleCollection(
  request: IncomingMessage,
  response: ServerResponse,
  adapter: NotionAdapter
): Promise<void> {
  const method = request.method ?? "GET"
  if (method === "GET") {
    const page = await adapter.listActions()
    sendSuccess(response, 200, { actions: page.actions.map(toActionJson) })
    return
  }
  if (method === "POST") {
    const result = validateCreateAction(await readJsonBody(request))
    if (!result.ok) throw new RequestValidationError(result.issues)
    const action = await adapter.createAction(result.value)
    sendSuccess(response, 201, { action: toActionJson(action) })
    return
  }
  sendFailure(response, methodNotAllowed("GET, POST"))
}

/** PATCH changes the status of one action. */
async function handleItem(
  request: IncomingMessage,
  response: ServerResponse,
  item: RegExpExecArray,
  adapter: NotionAdapter
): Promise<void> {
  if (request.method !== "PATCH") {
    sendFailure(response, methodNotAllowed("PATCH"))
    return
  }
  const id = readItemId(item)
  if (id === null) {
    throw new NotionActionNotFoundError("The ID in the path is not an action ID.")
  }
  const result = validateStatusPatch(await readJsonBody(request))
  if (!result.ok) throw new RequestValidationError(result.issues)
  const action = await adapter.updateAction(id, result.value)
  sendSuccess(response, 200, { action: toActionJson(action) })
}

/**
 * Detail for the server log. An adapter error adds its message, which never
 * holds the token. An unexpected error adds only its stack frames: its message
 * is left out, because a message could hold a secret.
 */
function describeError(error: unknown): string {
  if (error instanceof NotionAdapterError) return `: ${error.message}`
  if (!(error instanceof Error) || error.stack === undefined) return ""
  const frames = error.stack
    .split("\n")
    .slice(1)
    .join("\n")
    .trim()
  return frames === "" ? "" : `\n${frames}`
}

/** Returns the action ID in the path, or null when it is not a Notion page ID. */
function readItemId(item: RegExpExecArray): string | null {
  let segment: string
  try {
    segment = decodeURIComponent(item[1] ?? "")
  } catch {
    return null
  }
  return NOTION_ID.test(segment) ? segment : null
}
