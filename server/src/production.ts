import { fileURLToPath } from "node:url";
import { createAuth, type AuthOptions } from "./auth.js";
import { validateStaticRoot } from "./static.js";
import { loadNotionConfig } from "../notion/config.js";
import { createAdapterProvider, type CreateAppOptions } from "./app.js";

/** Validate shape only; no provider request is necessary to establish configured readiness. */
export function readProductionAuthConfig(env: NodeJS.ProcessEnv): AuthOptions {
  const origin = env.APP_ORIGIN ?? "";
  let url: URL;
  try { url = new URL(origin); } catch { throw new Error("Invalid production origin."); }
  if (url.protocol !== "https:" || url.origin !== origin || url.username || url.password) throw new Error("Invalid production origin.");
  const clientId = env.GITHUB_OAUTH_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.GITHUB_OAUTH_CLIENT_SECRET?.trim() ?? "";
  const ids = (env.GITHUB_ALLOWED_IDS ?? "").split(",").map(id => id.trim());
  if (!clientId || !clientSecret || ids.length > 256 || ids.some(id => !/^[1-9]\d{0,15}$/.test(id) || !Number.isSafeInteger(Number(id)))) {
    throw new Error("Invalid production authentication configuration.");
  }
  const notion = loadNotionConfig(env);
  if (!/^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(notion.dataSourceId)) throw new Error("Invalid production provider configuration.");
  return { origin, clientId, clientSecret, allowedIds: new Set(ids) };
}
export async function productionOptions(env: NodeJS.ProcessEnv): Promise<CreateAppOptions> {
  if (env.AQ_OFFLINE === "1" || process.env.AQ_OFFLINE === "1") throw new Error("Production unavailable in offline mode.");
  const authConfig = readProductionAuthConfig(env);
  const staticRoot = await validateStaticRoot(fileURLToPath(new URL("../../../frontend/dist/", import.meta.url)));
  return { staticRoot, auth: createAuth(authConfig), getAdapter: createAdapterProvider(env) };
}
