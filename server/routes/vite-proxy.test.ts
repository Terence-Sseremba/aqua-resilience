import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";
import { APIErrorCode } from "@notionhq/client";
import { createApp } from "../src/app.js";
import { createNotionAdapter } from "../notion/adapter.js";
import { makeFakeClient, makeNotionPage, notionApiError } from "../notion/test-support.js";
import { call, queryPage, TEST_DATA_SOURCE_ID, TEST_PAGE_ID } from "./test-support.js";

// Only this test owns the fixed backend port used by the actual Vite config.
// A busy port fails setup rather than accepting an unrelated listener.
const frontendRoot = fileURLToPath(new URL("../../frontend", import.meta.url));
const title = "Synthetic proxy action";
const privateMarker = "AQ_R05B_SYNTHETIC_PRIVATE_DETAIL";
let failure: "rate" | "permission" | undefined;
const client = makeFakeClient({
  query: async () => {
    if (failure) throw notionApiError({
      code: failure === "rate" ? APIErrorCode.RateLimited : APIErrorCode.Unauthorized,
      status: failure === "rate" ? 429 : 401,
      message: privateMarker,
      headers: { "retry-after": "7" },
    });
    return queryPage([makeNotionPage({ title })]);
  },
  create: async () => makeNotionPage({ title, description: "Offline body", priority: "High" }),
  retrieve: async () => makeNotionPage({ title }),
  update: async () => makeNotionPage({ title, status: "Done" }),
});
const logs: string[] = [];
const backend = createApp({ trustedLocalAccess: true,
  getAdapter: () => createNotionAdapter({
    config: { notionToken: "aq-r05b-synthetic-token", dataSourceId: TEST_DATA_SOURCE_ID },
    client,
  }),
  log: line => logs.push(line),
});
let vite: ViteDevServer | undefined;
let baseUrl: string;

async function closeBackend() {
  if (backend.listening) await new Promise<void>((resolve, reject) =>
    backend.close(error => error ? reject(error) : resolve()));
}

beforeAll(async () => {
  await new Promise<void>((resolve, reject) => {
    backend.once("error", reject);
    backend.listen(3001, "127.0.0.1", () => { backend.off("error", reject); resolve(); });
  });
  vite = await createServer({
    root: frontendRoot,
    // Load the production-owned config; do not duplicate its proxy in the test.
    configFile: fileURLToPath(new URL("../../frontend/vite.config.ts", import.meta.url)),
    logLevel: "silent",
    server: { host: "127.0.0.1", port: 0, strictPort: true },
  });
  await vite.listen();
  const address = vite.httpServer?.address();
  if (!address || typeof address === "string") throw new Error("Vite did not bind a local port");
  baseUrl = "http://127.0.0.1:" + address.port;
}, 30000);

afterAll(async () => {
  await vite?.close();
  await closeBackend();
});

describe("actual Vite development proxy with an offline action provider", () => {
  it("preserves the health path and backend response", async () => {
    const response = await call(baseUrl, "GET", "/api/health?probe=synthetic");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
  });

  it("routes collection and item GETs to the backend", async () => {
    const list = await call(baseUrl, "GET", "/api/actions");
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ ok: true, data: { actions: [{ id: TEST_PAGE_ID, title }] } });
    expect(client.queryCalls).toHaveLength(1);
    expect(list.headers.get("cache-control")).toBe("no-store");
    const item = await call(baseUrl, "GET", "/api/actions/" + TEST_PAGE_ID);
    expect(item.status).toBe(200);
    expect(item.body).toMatchObject({ ok: true, data: { action: { id: TEST_PAGE_ID, title } } });
  });

  it("preserves POST JSON and the created response and Location header", async () => {
    const response = await call(baseUrl, "POST", "/api/actions", {
      title, description: "Offline body", priority: "High", status: "Not started",
      community: "Synthetic community", scenario: "Synthetic scenario",
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ ok: true, data: { action: { id: TEST_PAGE_ID, title } } });
    expect(response.headers.get("location")).toBe("/api/actions/" + TEST_PAGE_ID);
    expect(client.createCalls).toHaveLength(1);
    expect(client.createCalls[0]?.properties).toMatchObject({
      Title: { title: [{ text: { content: title } }] },
      Description: { rich_text: [{ text: { content: "Offline body" } }] },
      Priority: { select: { name: "High" } },
      Community: { rich_text: [{ text: { content: "Synthetic community" } }] },
      Scenario: { rich_text: [{ text: { content: "Synthetic scenario" } }] },
    });
  });

  it("preserves the canonical status-only PATCH body", async () => {
    const response = await call(baseUrl, "PATCH", "/api/actions", { id: TEST_PAGE_ID, changes: { status: "Done" } });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ ok: true, data: { action: { id: TEST_PAGE_ID, status: "Done" } } });
    expect(client.updateCalls).toHaveLength(1);
    expect(client.updateCalls[0]).toMatchObject({
      page_id: TEST_PAGE_ID, properties: { Status: { select: { name: "Done" } } },
    });
  });

  it("preserves malformed JSON and semantic validation responses without provider calls", async () => {
    const before = client.createCalls.length + client.updateCalls.length;
    const syntax = await call(baseUrl, "POST", "/api/actions", "{");
    expect(syntax.status).toBe(400);
    expect(syntax.body).toMatchObject({ ok: false, error: { code: "BAD_REQUEST" } });
    const invalid = await call(baseUrl, "PATCH", "/api/actions", { id: TEST_PAGE_ID, changes: { title: "unsupported" } });
    expect(invalid.status).toBe(422);
    expect(invalid.body).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR", issues: expect.any(Array) } });
    expect(client.createCalls.length + client.updateCalls.length).toBe(before);
  });

  it("preserves 404 and 405 responses and Allow headers", async () => {
    expect((await call(baseUrl, "GET", "/api/unknown")).status).toBe(404);
    const response = await call(baseUrl, "DELETE", "/api/actions");
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, POST, PATCH");
    expect(response.body).toMatchObject({ ok: false, error: { code: "METHOD_NOT_ALLOWED" } });
  });

  it("preserves rate-limit and unavailable responses without exposing provider details", async () => {
    try {
      failure = "rate";
      const rate = await call(baseUrl, "GET", "/api/actions");
      expect(rate.status).toBe(429);
      expect(rate.headers.get("retry-after")).toBe("7");
      expect(rate.body).toMatchObject({ ok: false, error: { code: "INTEGRATION_UNAVAILABLE" } });
      failure = "permission";
      const unavailable = await call(baseUrl, "GET", "/api/actions");
      expect(unavailable.status).toBe(503);
      expect(unavailable.body).toMatchObject({ ok: false, error: { code: "INTEGRATION_UNAVAILABLE" } });
      expect(rate.text + unavailable.text + logs.join("")).not.toContain(privateMarker);
    } finally { failure = undefined; }
  });

  it("continues to serve the frontend shell, navigation fallback and transformed TSX", async () => {
    for (const path of ["/", "/planning"]) {
      const response = await fetch(baseUrl + path, { headers: { accept: "text/html" } });
      expect(response.status).toBe(200);
      expect(await response.text()).toContain('<div id="root">');
    }
    const module = await fetch(baseUrl + "/src/App.tsx");
    expect(module.status).toBe(200);
    expect(await module.text()).toContain("AssessmentApp");
  });

  it("returns a failure rather than the SPA shell when the backend is down", async () => {
    await closeBackend();
    const response = await call(baseUrl, "GET", "/api/health");
    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(response.text).not.toContain('<div id="root">');
    expect(response.body).not.toEqual({ status: "ok" });
  });
});
