import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";

const server = createApp({ trustedLocalAccess: true });
let baseUrl: string;

beforeAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP listener");
  baseUrl = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

describe("foundation HTTP boundary", () => {
  it("serves a JSON health response without credentials", async () => {
    const response = await fetch(`${baseUrl}/api/health`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ status: "ok" });
  });
  it("rejects unsupported health methods", async () => {
    const response = await fetch(`${baseUrl}/api/health`, { method: "POST" });
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET");
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "METHOD_NOT_ALLOWED" } });
  });
  it("does not expose an unimplemented route", async () => {
    const response = await fetch(`${baseUrl}/unknown`);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });
 it("answers action routes as unavailable without an action store", async () => {
    const response = await fetch(`${baseUrl}/api/actions`);
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
    ok: false, error: { code: "INTEGRATION_UNAVAILABLE" },
  });
  });
});
