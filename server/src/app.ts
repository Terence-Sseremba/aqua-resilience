import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { ApiFailure } from "@aquaresilience/shared";
import { createNotionAdapter, type NotionAdapter, type NotionClientLike } from "../notion/adapter.js";
import { NotionCredentialsError } from "../notion/errors.js";
import { loadNotionConfig } from "../notion/config.js";
import { routeActions } from "../routes/actions.js";
import { mapError, methodNotAllowed } from "../routes/errors.js";
import { sendFailure, sendJson } from "../routes/http.js";

export interface CreateAppOptions {
  /**
   * Builds the adapter when the first action request arrives, so a server
   * without credentials still starts. Without it, action routes answer 503.
   */
  getAdapter?: () => NotionAdapter;
  /** Receives one line per failed request. Defaults to console.error. */
  log?: (line: string) => void;
}

/** Stands in for the adapter of a server that was not given one. */
function noActionStore(): NotionAdapter {
  throw new NotionCredentialsError("The server was started without an action store.");
}

/**
 * Builds the HTTP server without listening on a port, so tests can use a
 * free port. Serves GET /api/health and the routes under /api/actions.
 */
export function createApp(options: CreateAppOptions = {}): Server {
  const log = options.log ?? (line => console.error(line));
  return createServer((request, response) => {
    handleRequest(request, response, options, log).catch(error => {
      // The last resort: a failure outside the routes must not hang the client.
      log(`[actions] unhandled failure: ${error instanceof Error ? error.name : "Error"}`);
      if (!response.headersSent) {
        sendFailure(response, mapError(error));
      } else {
        response.end();
      }
    });
  });
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  options: CreateAppOptions,
  log: (line: string) => void
): Promise<void> {
  const pathname = (request.url ?? "/").split("?", 1)[0] ?? "/";
  if (pathname === "/api/health") {
    if (request.method === "GET") {
      sendJson(response, 200, { status: "ok" });
    } else {
      sendFailure(response, methodNotAllowed("GET"));
    }
    return;
  }
  const handled = await routeActions(request, response, {
    getAdapter: options.getAdapter ?? noActionStore,
    log,
  });
  if (!handled) {
    const error: ApiFailure = {
      ok: false, error: { code: "NOT_FOUND", message: "Endpoint not found." },
    };
    response.writeHead(404).end(JSON.stringify(error));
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
  let adapter: NotionAdapter | undefined;
  return () => {
    const config = loadNotionConfig(env);
    adapter ??= createNotionAdapter(client === undefined ? { config } : { config, client });
    return adapter;
  };
}
