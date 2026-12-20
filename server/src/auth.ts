import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { sendJson, readJsonBody } from "../routes/http.js";
import { mapError } from "../routes/errors.js";

const SESSION_COOKIE = "__Host-aq-session";
const TRANSACTION_COOKIE = "__Host-aq-oauth";
const IDLE_MS = 30 * 60 * 1000;
const ABSOLUTE_MS = 8 * 60 * 60 * 1000;
const TRANSACTION_MS = 10 * 60 * 1000;
const MAX_SESSIONS = 256;
const MAX_TRANSACTIONS = 128;
const MAX_CALLBACKS = 4;
const RATE_WINDOW_MS = 60_000;
const MAX_AUTH_REQUESTS = 30;
const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type AuthOptions = {
  origin: string;
  clientId: string;
  clientSecret: string;
  allowedIds: ReadonlySet<string>;
  fetch?: typeof fetch;
  now?: () => number;
};

export type AuthorizedSession = { accountId: string; csrf: string; expiresAt: number };
type Session = AuthorizedSession & { absoluteExpiry: number; idleExpiry: number };
type Transaction = { state: string; verifier: string; expiresAt: number };

function randomSecret(): string {
  return randomBytes(32).toString("base64url");
}

function cookieValue(request: IncomingMessage, name: string): string | undefined {
  const values = request.headers.cookie?.split(";").map(part => part.trim())
    .filter(part => part.startsWith(`${name}=`)).map(part => part.slice(name.length + 1)) ?? [];
  const value = values[0];
  return values.length === 1 && value && SECRET_PATTERN.test(value) ? value : undefined;
}

function cookie(name: string, value: string, maxAge: number): string {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; Secure; HttpOnly; SameSite=Lax`;
}

function secretsMatch(left: string | undefined, right: string): boolean {
  return Boolean(left && SECRET_PATTERN.test(left) && timingSafeEqual(Buffer.from(left), Buffer.from(right)));
}

function redirect(response: ServerResponse, location: string, cookies: string[] = []): void {
  response.writeHead(302, { Location: location, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "Set-Cookie": cookies });
  response.end();
}

function jsonError(response: ServerResponse, status: number, code: string, headers: Record<string, string> = {}): void {
  sendJson(response, status, { error: code }, headers);
}

async function providerJson(response: Response): Promise<Record<string, unknown>> {
  if (!response.ok || !response.body) throw new Error("identity unavailable");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 32 * 1024) throw new Error("identity response too large");
      chunks.push(value);
    }
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("invalid identity response");
    return value as Record<string, unknown>;
  } finally {
    void reader.cancel().catch(() => {});
  }
}

/** OAuth token exchange and identity resolution are injectable for completely offline tests. */
export function createAuth(options: AuthOptions) {
  if (process.env.AQ_OFFLINE === "1" && !options.fetch) throw new Error("Offline authentication requires a fake identity provider.");
  const now = options.now ?? Date.now;
  const fetchIdentity = options.fetch ?? fetch;
  const callbackUrl = `${options.origin}/auth/callback`;
  const sessions = new Map<string, Session>();
  const transactions = new Map<string, Transaction>();
  const admitted: number[] = [];
  let callbacks = 0;

  function authorize(request: IncomingMessage, touch = true): AuthorizedSession | null {
    const id = cookieValue(request, SESSION_COOKIE);
    const session = id ? sessions.get(id) : undefined;
    if (!id || !session) return null;
    const time = now();
    if (time >= session.absoluteExpiry || time >= session.idleExpiry || !options.allowedIds.has(session.accountId)) {
      sessions.delete(id);
      return null;
    }
    if (touch) session.idleExpiry = time + IDLE_MS;
    session.expiresAt = Math.min(session.idleExpiry, session.absoluteExpiry);
    return { accountId: session.accountId, csrf: session.csrf, expiresAt: session.expiresAt };
  }

  function permitsMutation(request: IncomingMessage, session: AuthorizedSession): boolean {
    const csrfHeader = request.headers["x-csrf-token"];
    return request.headers.origin === options.origin && typeof csrfHeader === "string" && secretsMatch(csrfHeader, session.csrf);
  }

  function revoke(accountId: string): void {
    for (const [id, session] of sessions) {
      if (session.accountId === accountId) sessions.delete(id);
    }
  }

  function consumeAuthBudget(): boolean {
    const time = now();
    while (admitted.length && (admitted[0] ?? 0) <= time - RATE_WINDOW_MS) admitted.shift();
    if (admitted.length >= MAX_AUTH_REQUESTS) return false;
    admitted.push(time);
    return true;
  }

  function login(request: IncomingMessage, response: ServerResponse): void {
    const time = now();
    for (const [id, transaction] of transactions) if (transaction.expiresAt <= time) transactions.delete(id);
    const previous = cookieValue(request, TRANSACTION_COOKIE);
    if (previous) transactions.delete(previous);
    if (transactions.size >= MAX_TRANSACTIONS) {
      jsonError(response, 429, "authentication_busy", { "Retry-After": "60" });
      return;
    }
    const id = randomSecret();
    const state = randomSecret();
    const verifier = randomSecret();
    transactions.set(id, { state, verifier, expiresAt: time + TRANSACTION_MS });
    const url = new URL("https://github.com/login/oauth/authorize");
    url.search = new URLSearchParams({ client_id: options.clientId, redirect_uri: callbackUrl,
      scope: "", state, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" }).toString();
    redirect(response, url.toString(), [cookie(TRANSACTION_COOKIE, id, TRANSACTION_MS / 1000)]);
  }

  async function callback(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
    const transactionId = cookieValue(request, TRANSACTION_COOKIE);
    const transaction = transactionId ? transactions.get(transactionId) : undefined;
    const state = url.searchParams.get("state") ?? undefined;
    const code = url.searchParams.get("code");
    const clear = cookie(TRANSACTION_COOKIE, "", 0);
    if (!transactionId || !transaction || transaction.expiresAt <= now() || !secretsMatch(state, transaction.state)
      || url.searchParams.getAll("state").length !== 1 || url.searchParams.getAll("code").length !== 1 || !code || code.length > 1024) {
      redirect(response, "/?auth=denied", [clear]);
      return;
    }
    // Consume the browser-bound valid transaction before any provider request.
    transactions.delete(transactionId);
    const priorSession = cookieValue(request, SESSION_COOKIE);
    if (priorSession) sessions.delete(priorSession);
    if (callbacks >= MAX_CALLBACKS) {
      jsonError(response, 429, "authentication_busy", { "Retry-After": "60" });
      return;
    }
    callbacks++;
    try {
      const deadline = AbortSignal.timeout(10_000);
      const token = await providerJson(await fetchIdentity("https://github.com/login/oauth/access_token", {
        method: "POST", redirect: "error", signal: deadline,
        headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: options.clientId, client_secret: options.clientSecret, code,
          redirect_uri: callbackUrl, code_verifier: transaction.verifier }).toString(),
      }));
      if (typeof token.access_token !== "string" || !token.access_token || token.access_token.length > 4096
        || token.scope !== "" || typeof token.token_type !== "string" || token.token_type.toLowerCase() !== "bearer") throw new Error("identity denied");
      const user = await providerJson(await fetchIdentity("https://api.github.com/user", {
        redirect: "error", signal: deadline, headers: { Authorization: `Bearer ${token.access_token}`, Accept: "application/vnd.github+json", "User-Agent": "AquaResilience" },
      }));
      if (typeof user.id !== "number" || !Number.isSafeInteger(user.id) || user.id <= 0) throw new Error("identity denied");
      const accountId = String(user.id);
      if (!options.allowedIds.has(accountId)) throw new Error("identity denied");
      const time = now();
      for (const [id, session] of sessions) if (session.absoluteExpiry <= time || session.idleExpiry <= time || !options.allowedIds.has(session.accountId)) sessions.delete(id);
      const previous = cookieValue(request, SESSION_COOKIE);
      if (previous) sessions.delete(previous);
      if (sessions.size >= MAX_SESSIONS) throw new Error("authentication busy");
      const id = randomSecret();
      sessions.set(id, { accountId, csrf: randomSecret(), expiresAt: time + IDLE_MS, idleExpiry: time + IDLE_MS, absoluteExpiry: time + ABSOLUTE_MS });
      redirect(response, "/", [clear, cookie(SESSION_COOKIE, id, ABSOLUTE_MS / 1000)]);
    } catch {
      redirect(response, "/?auth=denied", [clear]);
    } finally {
      callbacks--;
    }
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<boolean> {
    const raw = request.url ?? "/";
    const path = raw.split("?", 1)[0];
    if (!path || !["/auth/login", "/auth/callback", "/auth/session", "/auth/logout"].includes(path)) return false;
    const method = path === "/auth/logout" ? "POST" : "GET";
    if (request.method !== method) {
      jsonError(response, 405, "method_not_allowed", { Allow: method });
      return true;
    }
    if ((path === "/auth/login" || path === "/auth/callback") && !consumeAuthBudget()) {
      jsonError(response, 429, "authentication_rate_limited", { "Retry-After": "60" });
      return true;
    }
    if (path === "/auth/login") login(request, response);
    else if (path === "/auth/callback") await callback(request, response, new URL(raw, options.origin));
    else if (path === "/auth/session") {
      // Background session probes must not extend an otherwise idle session.
      const session = authorize(request, false);
      sendJson(response, 200, session ? { authorized: true, csrf: session.csrf, expiresAt: session.expiresAt } : { authorized: false });
    } else {
      const session = authorize(request, false);
      if (!session) jsonError(response, 401, "unauthorized");
      else if (!permitsMutation(request, session)) jsonError(response, 403, "forbidden");
      else if (request.headers["content-type"]?.split(";", 1)[0]?.trim().toLowerCase() !== "application/json") jsonError(response, 415, "json_required");
      else {
        try { await readJsonBody(request); } catch (error) { const mapped = mapError(error); jsonError(response, mapped.status, "invalid_logout_request", mapped.headers); return true; }
        const id = cookieValue(request, SESSION_COOKIE);
        if (id) sessions.delete(id);
        response.setHeader("Set-Cookie", cookie(SESSION_COOKIE, "", 0));
        sendJson(response, 200, { authorized: false });
      }
    }
    return true;
  }

  return { handle, authorize, permitsMutation, revoke };
}
