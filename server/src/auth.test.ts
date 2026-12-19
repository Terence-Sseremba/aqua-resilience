import { createServer } from "node:http";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createAuth } from "./auth.js";

const origin = "https://example.test";

async function harness(accountId = 42) {
  let clock = 1000;
  const ids = new Set(["42"]);
  const fake = vi.fn<typeof fetch>(async (url, init) => {
    if (url === "https://github.com/login/oauth/access_token") {
      expect(init?.redirect).toBe("error");
      expect(new URLSearchParams(String(init?.body)).get("redirect_uri")).toBe(`${origin}/auth/callback`);
      return Response.json({ access_token: "synthetic-token", scope: "", token_type: "bearer" });
    }
    expect(url).toBe("https://api.github.com/user");
    return Response.json({ id: accountId });
  });
  const auth = createAuth({ origin, clientId: "synthetic-id", clientSecret: "synthetic-secret", allowedIds: ids, fetch: fake, now: () => clock });
  const server = createServer(async (req, res) => {
    if (!(await auth.handle(req, res))) {
      const session = auth.authorize(req);
      res.writeHead(!session ? 401 : req.method === "POST" && !auth.permitsMutation(req, session) ? 403 : 200);
      res.end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("missing address");
  const request = (path: string, init?: RequestInit) => fetch(`http://127.0.0.1:${address.port}${path}`, { ...init, redirect: "manual" });
  const start = async () => {
    const initial = await request("/auth/login");
    expect(initial.status).toBe(302);
    const transactionCookie = initial.headers.getSetCookie()[0] ?? "";
    const redirect = new URL(initial.headers.get("location") ?? "");
    const state = redirect.searchParams.get("state");
    const callback = `/auth/callback?code=synthetic-code&state=${state}`;
    return { transactionCookie, cookie: transactionCookie.split(";")[0] ?? "", callback, redirect };
  };
  const complete = async () => {
    const transaction = await start();
    const response = await request(transaction.callback, { headers: { cookie: transaction.cookie } });
    const cookie = response.headers.getSetCookie().find(value => value.startsWith("__Host-aq-session="))?.split(";")[0] ?? "";
    return { ...transaction, response, sessionCookie: cookie };
  };
  return { auth, fake, request, start, complete, ids, advance: (ms: number) => { clock += ms; }, close: () => { server.closeAllConnections(); server.close(); } };
}

describe("offline OAuth and participant sessions", () => {
  it("uses browser-bound state, S256, single-use transactions and strict mutation authorization", async () => {
    const h = await harness();
    try {
      const tx = await h.start();
      expect(tx.transactionCookie).toContain("Secure");
      expect(tx.transactionCookie).toContain("HttpOnly");
      expect(tx.redirect.searchParams.get("code_challenge_method")).toBe("S256");
      expect((await h.request(tx.callback)).headers.get("location")).toBe("/?auth=denied");
      expect(h.fake).not.toHaveBeenCalled();
      const response = await h.request(tx.callback, { headers: { cookie: tx.cookie } });
      const verifier = new URLSearchParams(String(h.fake.mock.calls[0]?.[1]?.body)).get("code_verifier") ?? "";
      expect(tx.redirect.searchParams.get("code_challenge")).toBe(createHash("sha256").update(verifier).digest("base64url"));
      const session = response.headers.getSetCookie().find(value => value.startsWith("__Host-aq-session=")) ?? "";
      expect(session).toContain("SameSite=Lax");
      const cookie = session.split(";")[0] ?? "";
      const headers = { cookie };
      const status = await h.request("/auth/session", { headers });
      expect(status.headers.get("cache-control")).toContain("no-store");
      const body = await status.json() as { authorized: boolean; csrf: string };
      expect(body.authorized).toBe(true);
      expect(await h.request("/protected", { method: "POST", headers })).toHaveProperty("status", 403);
      expect(await h.request("/protected", { method: "POST", headers: { ...headers, origin, "x-csrf-token": body.csrf } })).toHaveProperty("status", 200);
      expect(await h.request("/protected", { method: "POST", headers: { ...headers, origin: "https://evil.test", "x-csrf-token": body.csrf } })).toHaveProperty("status", 403);
      expect((await h.request(tx.callback, { headers: { cookie: tx.cookie } })).headers.get("location")).toBe("/?auth=denied");
      expect(h.fake).toHaveBeenCalledTimes(2);
      expect(await h.request("/auth/logout", { method: "POST", headers: { ...headers, origin, "x-csrf-token": body.csrf, "content-type": "application/json" }, body: "{}" })).toHaveProperty("status", 200);
      expect(await h.request("/protected", { headers })).toHaveProperty("status", 401);
    } finally { h.close(); }
  });

  it("denies nonparticipants and missing or revoked sessions", async () => {
    const denied = await harness(43);
    try {
      expect((await denied.complete()).response.headers.get("location")).toBe("/?auth=denied");
      expect(await (await denied.request("/auth/session")).json()).toEqual({ authorized: false });
    } finally { denied.close(); }
    const h = await harness();
    try {
      const { sessionCookie } = await h.complete();
      h.ids.delete("42");
      expect(await h.request("/protected", { headers: { cookie: sessionCookie } })).toHaveProperty("status", 401);
    } finally { h.close(); }
  });

  it("expires idle sessions and limits login initiation", async () => {
    const h = await harness();
    try {
      const { sessionCookie } = await h.complete();
      h.advance(30 * 60 * 1000);
      expect(await h.request("/protected", { headers: { cookie: sessionCookie } })).toHaveProperty("status", 401);
      let status = 0;
      for (let i = 0; i < 40; i++) status = (await h.request("/auth/login")).status;
      expect(status).toBe(429);
      expect(h.fake).toHaveBeenCalledTimes(2);
    } finally { h.close(); }
  });
});

describe("absolute session lifetime", () => {
  it("expires despite activity and supports explicit revocation", async () => {
    const h = await harness();
    try {
      const { sessionCookie } = await h.complete();
      const headers = { cookie: sessionCookie };
      const interval = 20 * 60 * 1000;
      for (let i = 0; i < 23; i++) {
        h.advance(interval);
        expect((await h.request("/protected", { headers })).status).toBe(200);
      }
      h.advance(interval);
      expect((await h.request("/protected", { headers })).status).toBe(401);
      const secondSession = (await h.complete()).sessionCookie;
      h.auth.revoke("42");
      expect((await h.request("/protected", { headers: { cookie: secondSession } })).status).toBe(401);
    } finally { h.close(); }
  });
});

it("invalidates the earlier participant session when a new valid OAuth transaction resolves to a denied identity", async () => {
  const h = await harness();
  try {
    const initial = await h.complete();
    const tx = await h.start();
    h.fake.mockImplementation(async url => url === "https://github.com/login/oauth/access_token"
      ? Response.json({ access_token: "synthetic-token", scope: "", token_type: "bearer" })
      : Response.json({ id: 43 }));
    const response = await h.request(tx.callback, { headers: { cookie: tx.cookie + "; " + initial.sessionCookie } });
    expect(response.headers.get("location")).toBe("/?auth=denied");
    expect(await h.request("/protected", { headers: { cookie: initial.sessionCookie } })).toHaveProperty("status", 401);
  } finally { h.close(); }
});
