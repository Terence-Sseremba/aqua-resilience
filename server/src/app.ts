import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { createNotionAdapter, type NotionAdapter, type NotionClientLike } from "../notion/adapter.js";
import { createProviderBudget, withProviderAuthorization } from "../notion/provider-budget.js";
import { NotionCredentialsError } from "../notion/errors.js";
import { loadNotionConfig } from "../notion/config.js";
import { routeActions } from "../routes/actions.js";
import { mapError, methodNotAllowed, endpointNotFound, AuthorizationRequiredError } from "../routes/errors.js";
import { sendFailure, sendJson } from "../routes/http.js";
import type { createAuth } from "./auth.js";
import { serveStatic } from "./static.js";

export interface CreateAppOptions {
  getAdapter?: () => NotionAdapter;
  log?: (line: string) => void;
  auth?: ReturnType<typeof createAuth>;
  staticRoot?: string;
  /** Explicit loopback-only fixture access for existing adapter/route regression harnesses. */
  trustedLocalAccess?: boolean;
}

function noActionStore(): NotionAdapter {
  throw new NotionCredentialsError("The server was started without an action store.");
}

function securityHeaders(response: ServerResponse): void {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://github.com; object-src 'none'");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
}

export function createApp(options: CreateAppOptions = {}): Server {
  const log = options.log ?? (line => console.error(line));
  const quotas = new Map<string, { start: number; reads: number; writes: number }>();
  function admit(accountId: string, mutation: boolean): boolean {
    const now = Date.now();
    for (const [id, bucket] of quotas) if (now - bucket.start >= 60_000) quotas.delete(id);
    let bucket = quotas.get(accountId);
    if (!bucket) {
      if (quotas.size >= 256) return false;
      bucket = { start: now, reads: 0, writes: 0 };
      quotas.set(accountId, bucket);
    }
    if (mutation) {
      if (bucket.writes >= 3) return false;
      bucket.writes++;
    } else {
      if (bucket.reads >= 10) return false;
      bucket.reads++;
    }
    return true;
  }
  const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000,
    connectionsCheckingInterval: 1000, keepAliveTimeout: 5000, maxHeaderSize: 16 * 1024 }, (request, response) => {
    securityHeaders(response);
    if (options.auth && options.staticRoot) response.setHeader("Strict-Transport-Security", "max-age=31536000");
    handleRequest(request, response, options, log, admit).catch(error => {
      log("[actions] unhandled failure: internal_error");
      if (!response.headersSent) sendFailure(response, mapError(error));
      else response.end();
    });
  });
  server.maxConnections = 100;
  server.maxRequestsPerSocket = 100;
  server.setTimeout(35_000, socket => socket.destroy());
  return server;
}

async function handleRequest(request: IncomingMessage, response: ServerResponse, options: CreateAppOptions,
  log: (line: string) => void, admit: (id: string, mutation: boolean) => boolean): Promise<void> {
  const pathname = (request.url ?? "/").split("?", 1)[0] ?? "/";
  if (pathname === "/api/health") {
    if (request.method === "GET") sendJson(response, 200, { status: "ok" });
    else sendFailure(response, methodNotAllowed("GET"));
    return;
  }
  if (pathname === "/api/ready") {
    if (request.method !== "GET") sendFailure(response, methodNotAllowed("GET"));
    else sendJson(response, options.auth && options.staticRoot && options.getAdapter ? 200 : 503, { status: options.auth && options.staticRoot && options.getAdapter ? "ready" : "unavailable" });
    return;
  }
  if (pathname.startsWith("/auth/")) {
    if (await options.auth?.handle(request, response)) return;
    if (pathname === "/auth/session" && request.method === "GET") {
      sendJson(response, 200, { authorized: false });
      return;
    }
    sendFailure(response, endpointNotFound);
    return;
  }
  if (pathname === "/api/actions" || pathname.startsWith("/api/actions/")) {
    const local = options.trustedLocalAccess === true && !options.auth &&
      ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(request.socket.remoteAddress ?? "");
    if (!local) {
      const session = options.auth?.authorize(request, false);
      if (!session) {
        sendJson(response, 401, { ok: false, error: { code: "BAD_REQUEST", message: "Participant sign-in required." } });
        return;
      }
      const mutation = request.method === "POST" || request.method === "PATCH";
      if (mutation && !options.auth?.permitsMutation(request, session)) {
        sendJson(response, 403, { ok: false, error: { code: "BAD_REQUEST", message: "Request forbidden." } });
        return;
      }
      if (mutation && request.headers["content-type"]?.split(";", 1)[0]?.trim().toLowerCase() !== "application/json") {
        sendJson(response, 415, { ok: false, error: { code: "BAD_REQUEST", message: "JSON required." } });
        return;
      }
      options.auth?.authorize(request);
      if (!admit(session.accountId, mutation)) {
        sendJson(response, 429, { ok: false, error: { code: "INTEGRATION_UNAVAILABLE", message: "Request rate limited." } }, { "Retry-After": "60" });
        return;
      }
    }
    const isAuthorized = () => local || Boolean(options.auth?.authorize(request, false));
    const getAdapter = () => {
      if (!isAuthorized()) throw new AuthorizationRequiredError();
      return (options.getAdapter ?? noActionStore)();
    };
    if (await withProviderAuthorization(isAuthorized, () => routeActions(request, response, { getAdapter, isAuthorized, log }))) return;
    sendFailure(response, endpointNotFound);
    return;
  }
  if (pathname === "/api" || pathname.startsWith("/api/") || pathname === "/auth") {
    sendFailure(response, endpointNotFound);
    return;
  }
  if (options.staticRoot && await serveStatic(request, response, options.staticRoot)) return;
  sendFailure(response, endpointNotFound);
}

/** Builds the configured adapter lazily. The production path always uses a shared budget. */
export function createAdapterProvider(env: NodeJS.ProcessEnv = process.env, client?: NotionClientLike): () => NotionAdapter {
  let adapter: NotionAdapter | undefined;
  const budget = createProviderBudget();
  return () => {
    const config = loadNotionConfig(env);
    adapter ??= createNotionAdapter(client === undefined ? { config, budget } : { config, client });
    return adapter;
  };
}
