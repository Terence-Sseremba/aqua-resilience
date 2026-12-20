import { describe, expect, it } from "vitest";
import { readProductionAuthConfig, productionOptions } from "./production.js";

const sample = { APP_ORIGIN: "https://prototype.example.test", GITHUB_OAUTH_CLIENT_ID: "synthetic-client",
  GITHUB_OAUTH_CLIENT_SECRET: "synthetic-secret", GITHUB_ALLOWED_IDS: "42, 54", NOTION_TOKEN: "synthetic-notion",
  NOTION_DATA_SOURCE_ID: "11111111-1111-1111-1111-111111111111" };
describe("production configuration readiness", () => {
  it("validates synthetic configuration without contacting a provider", () => {
    expect(readProductionAuthConfig(sample).allowedIds).toEqual(new Set(["42", "54"]));
    expect(readProductionAuthConfig({ ...sample, NOTION_DATA_SOURCE_ID: "11111111111111111111111111111111" }).origin).toBe(sample.APP_ORIGIN);
  });
  it.each([
    ["APP_ORIGIN", "http://prototype.example.test"], ["APP_ORIGIN", "https://prototype.example.test/path"],
    ["GITHUB_OAUTH_CLIENT_ID", ""], ["GITHUB_OAUTH_CLIENT_SECRET", ""], ["GITHUB_ALLOWED_IDS", "42,other"],
    ["GITHUB_ALLOWED_IDS", "0"], ["GITHUB_ALLOWED_IDS", "9999999999999999"], ["NOTION_TOKEN", ""], ["NOTION_DATA_SOURCE_ID", "synthetic-invalid"]
  ])("rejects invalid %s", (name, value) => {
    expect(() => readProductionAuthConfig({ ...sample, [name]: value })).toThrow();
  });
  it("refuses real production providers in offline mode before startup", async () => {
    await expect(productionOptions({ ...sample, AQ_OFFLINE: "1" })).rejects.toThrow("offline mode");
  });
});
