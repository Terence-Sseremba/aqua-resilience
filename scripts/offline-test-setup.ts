/** Guard the normal test process against accidental live provider requests. */
for (const key of ["NOTION_TOKEN", "NOTION_DATA_SOURCE_ID", "GITHUB_OAUTH_CLIENT_ID", "GITHUB_OAUTH_CLIENT_SECRET", "GITHUB_ALLOWED_IDS", "APP_ORIGIN"]) {
  delete process.env[key];
}
process.env.AQ_OFFLINE = "1";
const localFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const address = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (address.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(address.hostname)) {
    return Promise.reject(new Error("Offline tests prohibit external fetch"));
  }
  return localFetch(input, { ...init, redirect: "manual" });
};