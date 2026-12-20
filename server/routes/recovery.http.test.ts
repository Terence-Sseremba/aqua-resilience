import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { NotionRequestError } from "../notion/errors.js";
import { APIErrorCode } from "@notionhq/client";
import { makeNotionPage, notionApiError } from "../notion/test-support.js";
import { validateStatusPatch, validatePatchAction } from "./validate.js";
import { call, listen, TEST_ENV, TEST_PAGE_ID, withTestServer } from "./test-support.js";

describe("AQ-R02 approved API recovery", () => {
  it("retrieves an action through the existing membership-checking adapter", async () => {
    await withTestServer({ retrieve: async () => makeNotionPage({ community: "Synthetic village" }) }, TEST_ENV, async ({ baseUrl, client }) => {
      const response = await call(baseUrl, "GET", "/api/actions/" + TEST_PAGE_ID);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ ok: true, data: { action: { id: TEST_PAGE_ID, community: "Synthetic village" } } });
      expect(client.retrieveCalls).toHaveLength(1);
    });
  });
  it.each([
    ["/api/actions", { id: TEST_PAGE_ID, changes: { status: "Done" } }],
    ["/api/actions/" + TEST_PAGE_ID, { changes: { status: "Done" } }],
    ["/api/actions/" + TEST_PAGE_ID, { id: TEST_PAGE_ID.toUpperCase(), changes: { status: "Done" } }],
    ["/api/actions/" + TEST_PAGE_ID, { status: "Done" }],
  ])("updates status using %s and %j", async (route, body) => {
    await withTestServer({ retrieve: async () => makeNotionPage({}), update: async () => makeNotionPage({ status: "Done" }) }, TEST_ENV, async ({ baseUrl, client }) => {
      expect((await call(baseUrl, "PATCH", route, body)).status).toBe(200);
      expect(client.updateCalls).toHaveLength(1);
      expect(client.updateCalls[0]?.properties).toEqual({ Status: { type: "select", select: { name: "Done" } } });
    });
  });
  it("compares hex IDs case-insensitively without accepting mismatches", () => {
    const id = "abcdefab-cdef-abcd-efab-cdefabcdefab";
    expect(validatePatchAction({ id: id.toUpperCase(), changes: { status: "Done" } }, id).ok).toBe(true);
  });
  it.each([
    { dataSourceId: "99999999-9999-9999-9999-999999999999" },
    { inTrash: true },
  ])("does not retrieve a page outside the active action source: %j", async page => {
    await withTestServer({ retrieve: async () => makeNotionPage(page) }, TEST_ENV, async ({ baseUrl, client }) => {
      expect((await call(baseUrl, "GET", "/api/actions/" + TEST_PAGE_ID)).status).toBe(404);
      expect(client.updateCalls).toHaveLength(0);
    });
  });
  it("maps a missing individual action to 404", async () => {
    await withTestServer({ retrieve: async () => { throw notionApiError({ code: APIErrorCode.ObjectNotFound, status: 404 }); } }, TEST_ENV, async ({ baseUrl }) => {
      expect((await call(baseUrl, "GET", "/api/actions/" + TEST_PAGE_ID)).status).toBe(404);
    });
  });
  it("returns Location after creation and preserves omitted defaults", async () => {
    await withTestServer({ create: async () => makeNotionPage({}) }, TEST_ENV, async ({ baseUrl, client }) => {
      const response = await call(baseUrl, "POST", "/api/actions", { title: "Synthetic action" });
      expect(response.status).toBe(201);
      expect(response.headers.get("location")).toBe("/api/actions/" + TEST_PAGE_ID);
      expect(client.createCalls[0]?.properties).toMatchObject({ Priority: { select: { name: "Medium" } }, Status: { select: { name: "Not started" } } });
    });
  });
  it.each(["title", "description", "priority", "status", "community", "scenario"])("rejects explicit null create field %s before provider execution", async field => {
    await withTestServer({}, TEST_ENV, async ({ baseUrl, client }) => {
      expect((await call(baseUrl, "POST", "/api/actions", { title: "Synthetic", [field]: null })).status).toBe(422);
      expect(client.createCalls).toHaveLength(0);
    });
  });
  it("rejects null at the status validator itself", () => {
    expect(validateStatusPatch({ status: null }).ok).toBe(false);
  });
  it.each([
    ["POST", "/api/actions", {}, 422],
    ["POST", "/api/actions", "{bad json", 400],
    ["PATCH", "/api/actions", { id: TEST_PAGE_ID, changes: { status: null } }, 422],
    ["PATCH", "/api/actions", { id: TEST_PAGE_ID, changes: { title: "Forbidden" } }, 422],
    ["PATCH", "/api/actions", { id: TEST_PAGE_ID, changes: {} }, 422],
    ["PATCH", "/api/actions/" + TEST_PAGE_ID, { id: "33333333-3333-3333-3333-333333333333", changes: { status: "Done" } }, 422],
    ["PATCH", "/api/actions/" + TEST_PAGE_ID, { changes: { status: "Done" }, status: "Done" }, 422],
    ["PATCH", "/api/actions/" + TEST_PAGE_ID, { status: null }, 422],
    ["DELETE", "/api/actions", undefined, 405],
    ["POST", "/api/actions/" + TEST_PAGE_ID, {}, 405],
    ["GET", "/api/actions/not-an-id", undefined, 422],
  ] as const)("validates %s %s before configuration", async (method, route, body, expected) => {
    let adapterRequests = 0;
    const server = createApp({ trustedLocalAccess: true, getAdapter: () => { adapterRequests++; throw new Error("Configuration must not be requested"); }, log: () => {} });
    const baseUrl = await listen(server);
    try {
      const response = await call(baseUrl, method, route, body);
      expect(response.status).toBe(expected);
      expect(adapterRequests).toBe(0);
      if (expected === 405) expect(response.headers.get("allow")).toBe(route === "/api/actions" ? "GET, POST, PATCH" : "GET, PATCH");
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
  });
  it("standardizes unknown-route JSON headers", async () => {
    await withTestServer({}, {}, async ({ baseUrl }) => {
      const response = await call(baseUrl, "GET", "/unknown");
      expect(response.status).toBe(404);
      expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    });
  });
  it.each([new NotionRequestError("SYNTHETIC_PRIVATE_DETAIL"), Object.assign(new Error("SYNTHETIC_PRIVATE_DETAIL"), { name: "SYNTHETIC_PRIVATE_DETAIL", stack: "SYNTHETIC_PRIVATE_DETAIL" })])("logs fixed codes without provider messages, paths, names or stacks", async error => {
    const logs: string[] = [];
    const server = createApp({ trustedLocalAccess: true, getAdapter: () => { throw error; }, log: line => logs.push(line) });
    const baseUrl = await listen(server);
    try {
      const response = await call(baseUrl, "GET", "/api/actions?private=SYNTHETIC_PRIVATE_DETAIL");
      expect(response.status).toBeGreaterThanOrEqual(500);
      expect(logs).toHaveLength(1);
      expect(logs[0]).not.toContain("SYNTHETIC_PRIVATE_DETAIL");
      expect(logs[0]).toMatch(/^\[actions\] failed: (notion_request_failed|internal_error)$/);
      expect(response.text).not.toContain("SYNTHETIC_PRIVATE_DETAIL");
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
  });
});
