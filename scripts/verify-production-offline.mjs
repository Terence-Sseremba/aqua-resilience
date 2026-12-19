import assert from "node:assert/strict";
import { once } from "node:events";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createApp } from "../server/dist/src/app.js";
import { createAuth } from "../server/dist/src/auth.js";
import { validateStaticRoot } from "../server/dist/src/static.js";
import { createNotionAdapter } from "../server/dist/notion/adapter.js";
import { createProviderBudget } from "../server/dist/notion/provider-budget.js";
import { makeFakeClient, makeNotionPage } from "../server/dist/notion/test-support.js";

if (process.env.AQ_OFFLINE !== "1") throw new Error("Set AQ_OFFLINE=1 for offline acceptance.");
for (const key of ["NOTION_TOKEN", "NOTION_DATA_SOURCE_ID", "GITHUB_OAUTH_CLIENT_ID", "GITHUB_OAUTH_CLIENT_SECRET", "GITHUB_ALLOWED_IDS", "APP_ORIGIN"]) {
  if (process.env[key]) throw new Error("Unexpected inherited provider configuration.");
}
const staticRoot = await validateStaticRoot(resolve("frontend/dist"));
const pageId = "22222222-2222-2222-2222-222222222222";
const synthetic = { notionToken: "aq-r07c-synthetic-provider-token", dataSourceId: "11111111111111111111111111111111" };
const page = makeNotionPage({ title: "Synthetic offline action" });
const client = makeFakeClient({
  retrieve: async () => page, create: async () => page,
  update: async () => makeNotionPage({ status: "Done" }),
  query: async () => ({ type: "page_or_data_source", page_or_data_source: {}, object: "list", has_more: false, next_cursor: null, results: [page] }),
});
const adapter = createNotionAdapter({ config: synthetic, client, budget: createProviderBudget() });
const logs = [];
const origin = "https://aq-r07c.example.test";
const allowedIds = new Set(["42"]);
const auth = createAuth({ origin, clientId: "aq-r07c-synthetic-client", clientSecret: "aq-r07c-synthetic-secret",
  allowedIds, fetch: async url => {
    if (url === "https://github.com/login/oauth/access_token") return Response.json({ access_token: "aq-r07c-synthetic-oauth-token", scope: "", token_type: "bearer" });
    if (url === "https://api.github.com/user") return Response.json({ id: 42 });
    throw new Error("Disallowed identity request");
  } });
const browserMode = process.argv.includes("--serve");
const server = createApp({ staticRoot, ...(browserMode ? {} : { auth }), getAdapter: () => adapter, log: line => logs.push(line) });
const count = () => client.queryCalls.length + client.retrieveCalls.length + client.createCalls.length + client.updateCalls.length;
server.listen(browserMode ? 43127 : 0, "127.0.0.1");
await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port;
const request = (path, init = {}) => fetch(base + path, { ...init, redirect: "manual" });
if (browserMode) {
  console.log("Offline compiled browser fixture: " + base);
  process.on("SIGINT", () => { console.log("Browser provider calls: " + count()); server.closeAllConnections(); server.close(); });
  process.on("SIGTERM", () => { console.log("Browser provider calls: " + count()); server.closeAllConnections(); server.close(); });
} else {
  try {
    assert.equal((await request("/")).status, 200);
    assert.equal((await request("/api/health")).status, 200);
    assert.deepEqual(await (await request("/auth/session")).json(), { authorized: false });
    for (const path of ["/api/actions", "/api/actions/" + pageId]) assert.equal((await request(path)).status, 401);
    assert.equal(count(), 0);
    const login = await request("/auth/login");
    const state = new URL(login.headers.get("location")).searchParams.get("state");
    const tx = login.headers.getSetCookie()[0].split(";")[0];
    const callback = await request("/auth/callback?code=synthetic&state=" + state, { headers: { cookie: tx } });
    const cookie = callback.headers.getSetCookie().find(value => value.startsWith("__Host-aq-session=")).split(";")[0];
    const session = await (await request("/auth/session", { headers: { cookie } })).json();
    const headers = { cookie, origin, "x-csrf-token": session.csrf, "content-type": "application/json" };
    assert.equal((await request("/api/actions", { headers: { cookie } })).status, 200);
    assert.equal((await request("/api/actions/" + pageId, { headers: { cookie } })).status, 200);
    assert.equal((await request("/api/actions", { method: "POST", headers, body: JSON.stringify({ title: "Synthetic offline action", description: "", priority: "High", status: "Not started" }) })).status, 201);
    const patch = JSON.stringify({ id: pageId, changes: { status: "Done" } });
    for (const path of ["/api/actions", "/api/actions/" + pageId]) assert.equal((await request(path, { method: "PATCH", headers, body: patch })).status, 200);
    assert.equal(count(), 7);
    assert.equal((await request("/auth/logout", { method: "POST", headers, body: "{}" })).status, 200);
    assert.equal((await request("/api/actions", { headers: { cookie } })).status, 401);
    assert.equal(count(), 7);
    const assets = await readdir(resolve(staticRoot, "assets"));
    for (const asset of assets) {
      const body = await readFile(resolve(staticRoot, "assets", asset), "utf8");
      for (const value of [synthetic.notionToken, "aq-r07c-synthetic-secret", "aq-r07c-synthetic-oauth-token"]) assert(!body.includes(value));
    }
    assert(!logs.join("\n").includes(synthetic.notionToken));
    console.log("PASS compiled public application, zero public/unauthorized provider calls, fake OAuth and Notion, both PATCH forms, logout, 7 actual provider operations, private credential checks.");
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
}
