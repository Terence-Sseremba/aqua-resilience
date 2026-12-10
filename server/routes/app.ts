import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import {
  createNotionAdapter,
  type NotionAdapter,
  type NotionClientLike,
} from "../notion/adapter"
import { loadNotionConfig } from "../notion/config"
import { endpointNotFound, internalError, mapError, methodNotAllowed } from "./errors"
import { sendFailure, sendJson } from "./http"
import { routeActions } from "./actions"

export interface CreateAppOptions {
  /** Builds the adapter when the first action request arrives, so a server
   * without credentials still starts. Called once; the adapter is kept. */
  getAdapter: () => NotionAdapter
  /** Receives one line per failed request. Defaults to console.error. */
  log?: (line: string) => void
}

/**
 * Builds the HTTP server without listening on a port, so tests can use a
 * free port. Serves GET /api/health and the routes under /api/actions.
 */
export function createApp(options: CreateAppOptions): Server {
  const log = options.log ?? (line => console.error(line))
  return createServer((request, response) => {
    handleRequest(request, response, options, log).catch(error => {
      // The last resort: a failure outside the routes must not hang the client.
      log(`[actions] unhandled failure: ${error instanceof Error ? error.name : "Error"}`)
      if (!response.headersSent) {
        sendFailure(response, mapError(error))
      } else {
        response.end()
      }
    })
  })
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  options: CreateAppOptions,
  log: (line: string) => void
): Promise<void> {
  const pathname = (request.url ?? "/").split("?", 1)[0] ?? "/"
  if (pathname === "/api/health") {
    if (request.method === "GET") {
      sendJson(response, 200, { status: "ok" })
    } else {
      sendFailure(response, methodNotAllowed("GET"))
    }
    return
  }
  const handled = await routeActions(request, response, { getAdapter: options.getAdapter, log })
  if (!handled) {
    sendFailure(response, endpointNotFound)
  }
}

/**
 * Reads the credentials and builds the adapter on first use. A missing setting
 * raises NotionCredentialsError there, which the routes answer with 503.
 */
export function createAdapterProvider(
  env: NodeJS.ProcessEnv = process.env,
  client?: NotionClientLike
): () => NotionAdapter {
  let adapter: NotionAdapter | undefined
  return () => {
    adapter ??= createNotionAdapter({ config: loadNotionConfig(env), client })
    return adapter
  }
}
