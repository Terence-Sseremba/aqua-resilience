import type { CreateActionRequest } from "@aquaresilience/shared";
import { describe, expect, it } from "vitest";
import { createActionApi, describeActionError, parsePersistedAction, type FetchLike } from "./action-api";

const ID = "22222222-2222-2222-2222-222222222222";
const action = { id: ID, title: "Check alternative sources", description: "Synthetic", priority: "High", status: "Not started" };
const request: CreateActionRequest = { title: "Check alternative sources", description: "Synthetic", priority: "High", status: "Not started", scenario: "Simulated sample" };

type Call = { url: string; init: RequestInit | undefined };

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

function fakeFetch(...replies: Array<Response | Error>): { fetch: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    fetch: async (url, init) => {
      calls.push({ url, init });
      const reply = replies.shift();
      if (!reply) throw new Error("unexpected request");
      if (reply instanceof Error) throw reply;
      return reply;
    },
  };
}

const failure = (code: string, message = "Synthetic failure.", issues?: unknown) => ({
  ok: false,
  error: { code, message, ...(issues ? { issues } : {}) },
});

describe("listActions", () => {
  it("GETs the relative collection route and returns persisted actions", async () => {
    const { fetch, calls } = fakeFetch(json(200, { ok: true, data: { actions: [action, { ...action, id: ID.replace(/2/g, "3"), community: "North", scenario: "S" }] } }));
    const result = await createActionApi(fetch).listActions();
    expect(calls[0]?.url).toBe("/api/actions");
    expect(calls[0]?.init?.method).toBe("GET");
    expect(result).toEqual({ ok: true, value: [action, { ...action, id: ID.replace(/2/g, "3"), community: "North", scenario: "S" }] });
  });

  it("returns an empty list", async () => {
    const { fetch } = fakeFetch(json(200, { ok: true, data: { actions: [] } }));
    expect(await createActionApi(fetch).listActions()).toEqual({ ok: true, value: [] });
  });

  it.each([
    ["non-JSON body", new Response("<html>proxy</html>", { status: 200 })],
    ["missing envelope", json(200, { actions: [action] })],
    ["ok:false with a success status", json(200, failure("INTERNAL_ERROR"))],
    ["record without an id", json(200, { ok: true, data: { actions: [{ ...action, id: undefined }] } })],
    ["record with a non-UUID id", json(200, { ok: true, data: { actions: [{ ...action, id: "add-sources" }] } })],
    ["record with an unknown status", json(200, { ok: true, data: { actions: [{ ...action, status: "Saved" }] } })],
    ["actions that are not an array", json(200, { ok: true, data: { actions: {} } })],
  ])("rejects a malformed success response: %s", async (_label, response) => {
    const { fetch } = fakeFetch(response);
    const result = await createActionApi(fetch).listActions();
    expect(result).toMatchObject({ ok: false, error: { kind: "malformed", uncertain: false } });
  });

  it("reports rate limits with Retry-After seconds", async () => {
    const { fetch } = fakeFetch(json(429, failure("INTEGRATION_UNAVAILABLE"), { "retry-after": "7" }));
    const result = await createActionApi(fetch).listActions();
    expect(result).toMatchObject({ ok: false, error: { kind: "rate-limited", status: 429, retryAfterSeconds: 7, uncertain: false } });
    if (!result.ok) expect(describeActionError(result.error)).toContain("7 seconds");
  });

  it("reports provider unavailability and connectivity failures", async () => {
    const unavailable = await createActionApi(fakeFetch(json(503, failure("INTEGRATION_UNAVAILABLE"))).fetch).listActions();
    expect(unavailable).toMatchObject({ ok: false, error: { kind: "unavailable", status: 503, uncertain: false } });
    const offline = await createActionApi(fakeFetch(new TypeError("Failed to fetch")).fetch).listActions();
    expect(offline).toMatchObject({ ok: false, error: { kind: "network", uncertain: false } });
    const proxy = await createActionApi(fakeFetch(new Response("", { status: 500 })).fetch).listActions();
    expect(proxy).toMatchObject({ ok: false, error: { kind: "unavailable", status: 500, uncertain: false } });
  });
});

describe("createAction", () => {
  it("POSTs the shared CreateActionRequest without a client ID and returns the provider-assigned action", async () => {
    const { fetch, calls } = fakeFetch(json(201, { ok: true, data: { action } }, { location: `/api/actions/${ID}` }));
    const result = await createActionApi(fetch).createAction(request);
    expect(calls[0]?.url).toBe("/api/actions");
    expect(calls[0]?.init?.method).toBe("POST");
    expect(new Headers(calls[0]?.init?.headers).get("content-type")).toBe("application/json");
    const body = JSON.parse(String(calls[0]?.init?.body));
    expect(body).toEqual(request);
    expect(body).not.toHaveProperty("id");
    expect(result).toEqual({ ok: true, value: action });
  });

  it("treats validation and rate-limit failures as definitely not saved", async () => {
    const issues = [{ path: ["title"], code: "required", message: "A title is required." }];
    const validation = await createActionApi(fakeFetch(json(422, failure("VALIDATION_ERROR", "Some fields in the request are not valid.", issues))).fetch).createAction(request);
    expect(validation).toMatchObject({ ok: false, error: { kind: "validation", status: 422, issues, uncertain: false } });
    if (!validation.ok) expect(describeActionError(validation.error)).toContain("A title is required.");
    const badJson = await createActionApi(fakeFetch(json(400, failure("BAD_REQUEST"))).fetch).createAction(request);
    expect(badJson).toMatchObject({ ok: false, error: { kind: "bad-request", uncertain: false } });
    const rate = await createActionApi(fakeFetch(json(429, failure("INTEGRATION_UNAVAILABLE"))).fetch).createAction(request);
    expect(rate).toMatchObject({ ok: false, error: { kind: "rate-limited", uncertain: false } });
  });

  it.each([
    ["a dropped connection", new TypeError("Failed to fetch"), "network"],
    ["a provider failure", json(503, failure("INTEGRATION_UNAVAILABLE")), "unavailable"],
    ["an unexpected server failure", json(500, failure("INTERNAL_ERROR")), "server"],
    ["a non-JSON proxy failure", new Response("Bad gateway", { status: 502 }), "unavailable"],
    ["201 without a persisted ID", json(201, { ok: true, data: { action: { ...action, id: "" } } }), "malformed"],
    ["201 with a failure envelope", json(201, failure("INTERNAL_ERROR")), "malformed"],
    ["200 instead of 201", json(200, { ok: true, data: { action } }), "malformed"],
    ["an unreadable 201 body", new Response("{", { status: 201 }), "malformed"],
  ] as const)("marks the outcome uncertain after %s", async (_label, reply, kind) => {
    const result = await createActionApi(fakeFetch(reply).fetch).createAction(request);
    expect(result).toMatchObject({ ok: false, error: { kind, uncertain: true } });
    if (!result.ok) expect(describeActionError(result.error)).toMatch(/did not confirm|could not confirm/i);
  });
});

describe("updateActionStatus", () => {
  it("sends the canonical collection PATCH and returns the updated action", async () => {
    const { fetch, calls } = fakeFetch(json(200, { ok: true, data: { action: { ...action, status: "Done" } } }));
    const result = await createActionApi(fetch).updateActionStatus(ID, "Done");
    expect(calls[0]?.url).toBe("/api/actions");
    expect(calls[0]?.init?.method).toBe("PATCH");
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ id: ID, changes: { status: "Done" } });
    expect(result).toEqual({ ok: true, value: { ...action, status: "Done" } });
  });

  it("refuses non-persisted IDs without sending a request", async () => {
    const { fetch, calls } = fakeFetch();
    const result = await createActionApi(fetch).updateActionStatus("alternatives", "Done");
    expect(calls).toHaveLength(0);
    expect(result).toMatchObject({ ok: false, error: { kind: "validation", uncertain: false } });
  });

  it("rejects responses for a different action or status", async () => {
    const other = await createActionApi(fakeFetch(json(200, { ok: true, data: { action: { ...action, id: ID.replace(/2/g, "4"), status: "Done" } } })).fetch).updateActionStatus(ID, "Done");
    expect(other).toMatchObject({ ok: false, error: { kind: "malformed", uncertain: true } });
    const stale = await createActionApi(fakeFetch(json(200, { ok: true, data: { action } })).fetch).updateActionStatus(ID, "Done");
    expect(stale).toMatchObject({ ok: false, error: { kind: "malformed", uncertain: true } });
  });

  it("reports missing records and validation errors", async () => {
    const missing = await createActionApi(fakeFetch(json(404, failure("NOT_FOUND"))).fetch).updateActionStatus(ID, "Done");
    expect(missing).toMatchObject({ ok: false, error: { kind: "not-found", uncertain: false } });
    const invalid = await createActionApi(fakeFetch(json(422, failure("VALIDATION_ERROR"))).fetch).updateActionStatus(ID, "Done");
    expect(invalid).toMatchObject({ ok: false, error: { kind: "validation", uncertain: false } });
  });
});

describe("parsePersistedAction", () => {
  it("keeps only contract fields and rejects explicit nulls", () => {
    expect(parsePersistedAction({ ...action, extra: "x" })).toEqual(action);
    expect(parsePersistedAction({ ...action, community: null })).toBeNull();
    expect(parsePersistedAction({ ...action, title: " " })).toBeNull();
    expect(parsePersistedAction({ ...action, priority: "Urgent" })).toBeNull();
    expect(parsePersistedAction(null)).toBeNull();
  });
});
