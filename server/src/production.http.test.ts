import { describe, expect, it, vi } from "vitest";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app.js";
import { createAuth } from "./auth.js";
import { validateStaticRoot } from "./static.js";
import { listen, TEST_PAGE_ID } from "../routes/test-support.js";
import type { NotionAdapter } from "../notion/adapter.js";
import { NotionActionNotFoundError } from "../notion/errors.js";
import type { PersistedPreparednessAction } from "@aquaresilience/shared";

describe("production access boundary", () => {
  it("serves public assets, authorizes both PATCH forms, rejects direct unauthorized requests and enforces mutation controls", async () => {
    const root = await mkdtemp(join(tmpdir(), "aq-r07c-static-"));
    await mkdir(join(root, "assets"));
    await writeFile(join(root, "index.html"), "<html>Simulated demonstration</html>");
    await writeFile(join(root, "assets", "main.js"), "export {}");
    await writeFile(join(root, ".env"), "synthetic-private");
    const action: PersistedPreparednessAction = { id: TEST_PAGE_ID, title: "Synthetic action", description: "Test", priority: "High", status: "Not started" };
    const getAdapter = vi.fn(() => ({
      listActions: vi.fn(async () => ({ actions: [action], nextCursor: null })),
      getAction: vi.fn(async () => action),
      createAction: vi.fn(async () => action),
      updateAction: vi.fn(async () => ({ ...action, status: "Done" as const }))
    } as NotionAdapter));
    const allowedIds = new Set(["42"]);
    const origin = "https://prototype.example.test";
    const auth = createAuth({ origin, clientId: "fake-client", clientSecret: "fake-secret", allowedIds,
      fetch: async url => url === "https://github.com/login/oauth/access_token"
        ? Response.json({ access_token: "fake-token", scope: "", token_type: "bearer" })
        : Response.json({ id: 42 }) });
    const server = createApp({ staticRoot: await validateStaticRoot(root), auth, getAdapter });
    try {
      const base = await listen(server);
      const request = (path: string, init?: RequestInit) => fetch(base + path, { ...init, redirect: "manual" });
      expect(await (await request("/")).text()).toContain("Simulated demonstration");
      expect((await request("/assets/main.js")).status).toBe(200);
      expect((await request("/.env")).status).toBe(404);
      expect((await request("/assets/%2e%2e%2f.env")).status).toBe(404);
      expect((await request("/api/unknown")).status).toBe(404);
      expect(await (await request("/auth/session")).json()).toEqual({ authorized: false });
      for (const [method, path] of [["GET", "/api/actions"], ["GET", "/api/actions/" + TEST_PAGE_ID], ["POST", "/api/actions"], ["PATCH", "/api/actions"], ["PATCH", "/api/actions/" + TEST_PAGE_ID]]) {
        expect((await request(path!, { method: method! })).status).toBe(401);
      }
      expect(getAdapter).not.toHaveBeenCalled();
      const login = await request("/auth/login");
      const state = new URL(login.headers.get("location")!).searchParams.get("state");
      const transaction = login.headers.getSetCookie()[0]!.split(";")[0]!;
      const callback = await request("/auth/callback?code=fake-code&state=" + state, { headers: { cookie: transaction } });
      const cookie = callback.headers.getSetCookie().find(value => value.startsWith("__Host-aq-session="))!.split(";")[0]!;
      const session = await (await request("/auth/session", { headers: { cookie } })).json() as { csrf: string };
      const mutationHeaders = { cookie, origin, "x-csrf-token": session.csrf, "content-type": "application/json" };
      const list = await request("/api/actions", { headers: { cookie } });
      expect(list.status).toBe(200);
      expect(list.headers.get("cache-control")).toBe("no-store");
      expect(list.headers.get("content-security-policy")).toContain("frame-ancestors");
      expect((await request("/api/actions/" + TEST_PAGE_ID, { headers: { cookie } })).status).toBe(200);
      expect((await request("/api/actions", { method: "POST", headers: { cookie }, body: "{}" })).status).toBe(403);
      expect((await request("/api/actions", { method: "POST", headers: { ...mutationHeaders, "content-type": "text/plain" }, body: "{}" })).status).toBe(415);
      expect((await request("/api/actions", { method: "POST", headers: mutationHeaders, body: JSON.stringify({ title: "Synthetic action", description: "Test", priority: "High", status: "Not started" }) })).status).toBe(201);
      const patch = { id: TEST_PAGE_ID, changes: { status: "Done" } };
      expect((await request("/api/actions", { method: "PATCH", headers: mutationHeaders, body: JSON.stringify(patch) })).status).toBe(200);
      expect((await request("/api/actions/" + TEST_PAGE_ID, { method: "PATCH", headers: mutationHeaders, body: JSON.stringify(patch) })).status).toBe(200);
      expect((await request("/api/actions", { method: "PATCH", headers: mutationHeaders, body: JSON.stringify(patch) })).status).toBe(429);
      const calls = getAdapter.mock.calls.length;
      allowedIds.delete("42");
      expect((await request("/api/actions", { headers: { cookie } })).status).toBe(401);
      expect(getAdapter).toHaveBeenCalledTimes(calls);
    } finally {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
      if (!root.startsWith(join(tmpdir(), "aq-r07c-static-"))) throw new Error("Unexpected fixture path");
      await rm(root, { recursive: true, force: true });
    }
  });
});

it("rechecks participant authorization after reading a delayed mutation body", async () => {
  const origin = "https://prototype.example.test";
  const auth = createAuth({ origin, clientId: "fake-client", clientSecret: "fake-secret", allowedIds: new Set(["42"]),
    fetch: async url => url === "https://github.com/login/oauth/access_token"
      ? Response.json({ access_token: "fake-token", scope: "", token_type: "bearer" }) : Response.json({ id: 42 }) });
  const getAdapter = vi.fn(() => { throw new Error("Provider access must remain denied"); });
  const server = createApp({ auth, getAdapter });
  try {
    const base = await listen(server);
    const login = await fetch(base + "/auth/login", { redirect: "manual" });
    const state = new URL(login.headers.get("location")!).searchParams.get("state");
    const tx = login.headers.getSetCookie()[0]!.split(";")[0]!;
    const callback = await fetch(base + "/auth/callback?code=synthetic&state=" + state, { redirect: "manual", headers: { cookie: tx } });
    const cookie = callback.headers.getSetCookie().find(value => value.startsWith("__Host-aq-session="))!.split(";")[0]!;
    const session = await (await fetch(base + "/auth/session", { headers: { cookie } })).json() as { csrf: string };
    const body = JSON.stringify({ title: "Synthetic", description: "Test", priority: "High", status: "Not started" });
    const admitted = new Promise<void>(resolve => server.once("request", () => resolve()));
    const { request } = await import("node:http");
    let finish!: (status: number) => void;
    const result = new Promise<number>(resolve => { finish = resolve; });
    const pending = request(base + "/api/actions", { method: "POST", headers: { cookie, origin,
      "x-csrf-token": session.csrf, "content-type": "application/json", "content-length": Buffer.byteLength(body) } },
      response => { response.resume(); finish(response.statusCode ?? 0); });
    pending.write(body.slice(0, 5));
    await admitted;
    auth.revoke("42");
    pending.end(body.slice(5));
    expect(await result).toBe(401);
    expect(getAdapter).not.toHaveBeenCalled();
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

it.each([false, true])("does not disclose a private provider response after revocation (provider failure: %s)", async (providerFailure) => {
  const origin = "https://prototype.example.test";
  const auth = createAuth({ origin, clientId: "fake-client", clientSecret: "fake-secret", allowedIds: new Set(["42"]),
    fetch: async url => url === "https://github.com/login/oauth/access_token"
      ? Response.json({ access_token: "fake-token", scope: "", token_type: "bearer" }) : Response.json({ id: 42 }) });
  let release!: () => void;
  let began!: () => void;
  const started = new Promise<void>(resolve => { began = resolve; });
  const deferred = new Promise<void>(resolve => { release = resolve; });
  const getAdapter = () => ({ listActions: async () => {
    began(); await deferred;
    return { actions: [{ id: TEST_PAGE_ID, title: "PRIVATE SYNTHETIC RECORD", description: "", priority: "High", status: "Not started" }], nextCursor: null };
  }, getAction: async () => {
    began(); await deferred;
    throw new NotionActionNotFoundError("PRIVATE SYNTHETIC ERROR");
  }, createAction: async () => { throw new Error("Unexpected create"); }, updateAction: async () => { throw new Error("Unexpected update"); } } as NotionAdapter);
  const server = createApp({ auth, getAdapter });
  try {
    const base = await listen(server);
    const login = await fetch(base + "/auth/login", { redirect: "manual" });
    const state = new URL(login.headers.get("location")!).searchParams.get("state");
    const tx = login.headers.getSetCookie()[0]!.split(";")[0]!;
    const callback = await fetch(base + "/auth/callback?code=synthetic&state=" + state, { redirect: "manual", headers: { cookie: tx } });
    const cookie = callback.headers.getSetCookie().find(value => value.startsWith("__Host-aq-session="))!.split(";")[0]!;
    const pending = fetch(base + "/api/actions" + (providerFailure ? "/" + TEST_PAGE_ID : ""), { headers: { cookie } });
    await started;
    auth.revoke("42");
    release();
    const response = await pending;
    expect(response.status).toBe(401);
    const text = await response.text();
    expect(text).not.toContain("PRIVATE SYNTHETIC RECORD");
    expect(text).not.toContain("NOT_FOUND");
  } finally {
    release();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
