import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { stripTypeScriptTypes } from "node:module";
import { describe, expect, it } from "vitest";

const tsxCli = fileURLToPath(new URL("../../node_modules/tsx/dist/cli.mjs", import.meta.url));
// Only the entry point/environment loader under test are copied. The HTTP fixture
// reports a synthetic marker, never loads a provider and never reads a real .env.
async function launch(mode: "source" | "compiled", envFile: string | "directory" | undefined, port?: string) {
  const root = await mkdtemp(join(tmpdir(), "aq-r02-env-"));
  const serverRoot = join(root, "server");
  const entryDir = join(serverRoot, mode === "source" ? "src" : "dist/src");
  await mkdir(entryDir, { recursive: true });
  await writeFile(join(serverRoot, "package.json"), JSON.stringify({ name: "@aquaresilience/server", type: "module" }));
  for (const name of ["index", "env"]) {
    try {
      const source = await readFile(new URL("./" + name + ".ts", import.meta.url), "utf8");
      await writeFile(join(entryDir, name + (mode === "source" ? ".ts" : ".js")), mode === "source" ? source : stripTypeScriptTypes(source));
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  }
  const stub = 'import { createServer } from "node:http"; export const createAdapterProvider = () => () => { throw Error("Forbidden provider"); }; export const createApp = () => createServer((req,res) => { res.setHeader("Content-Type","application/json"); res.end(JSON.stringify({ marker: process.env.AQ_R02_SYNTHETIC_MARKER })); });';
  await writeFile(join(entryDir, "app" + (mode === "source" ? ".ts" : ".js")), stub);
  if (envFile === "directory") await mkdir(join(serverRoot, ".env"));
  else if (envFile !== undefined) await writeFile(join(serverRoot, ".env"), envFile);
  const env: NodeJS.ProcessEnv = { ...process.env, NOTION_TOKEN: "", NOTION_DATA_SOURCE_ID: "" };
  delete env.PORT;
  delete env.NODE_ENV;
  delete env.AQ_R02_SYNTHETIC_MARKER;
  if (port !== undefined) env.PORT = port;
  const entry = join(entryDir, mode === "source" ? "index.ts" : "index.js");
  const child = spawn(process.execPath, mode === "source" ? [tsxCli, entry] : [entry], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let stdout = "", stderr = "";
  const closed = new Promise<number | null>(resolve => child.once("close", resolve));
  try {
    const outcome = await new Promise<{ url?: string; code?: number | null }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Synthetic startup timed out")), 8000);
      child.once("error", error => { clearTimeout(timer); reject(error); });
      child.once("close", code => { clearTimeout(timer); resolve({ code }); });
      child.stdout.on("data", chunk => { stdout += chunk.toString(); const match = /http:\/\/127\.0\.0\.1:\d+/.exec(stdout); if (match) { clearTimeout(timer); resolve({ url: match[0] }); } });
      child.stderr.on("data", chunk => { stderr += chunk.toString(); });
    });
    const body: unknown = outcome.url ? await (await fetch(outcome.url, { signal: AbortSignal.timeout(2000) })).json() : undefined;
    return { ...outcome, stderr, body };
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await closed;
    if (dirname(resolve(root)) !== resolve(tmpdir()) || !basename(root).startsWith("aq-r02-env-")) throw new Error("Unexpected fixture cleanup target");
    await rm(root, { recursive: true, force: true });
  }
}

describe.each(["source", "compiled"] as const)("AQ-R04 %s startup with synthetic fixtures", mode => {
  it("loads server/.env independently of the working directory", async () => {
    const result = await launch(mode, 'PORT=0\nAQ_R02_SYNTHETIC_MARKER="synthetic marker"\n');
    expect(result.body).toEqual({ marker: "synthetic marker" });
  });
  it("accepts comments, export, empty values and multiline quotes", async () => {
    const result = await launch(mode, '# synthetic fixture\nexport PORT=0 # ephemeral\nEMPTY=\nAQ_R02_SYNTHETIC_MARKER="first\nsecond" # comment\n');
    expect(result.body).toEqual({ marker: "first\nsecond" });
  });
  it("honors production mode supplied through server/.env and fails closed on invalid production configuration", async () => {
    const result = await launch(mode, "NODE_ENV=production\nPORT=0\n");
    expect(result.code).toBe(1);
    expect(result.url).toBeUndefined();
    expect(result.stderr).toContain("invalid production configuration");
  });
  it("allows a missing environment file", async () => {
    expect((await launch(mode, undefined, "0")).url).toBeDefined();
  });
  it.each(["", " ", "abc", "1.5", "-1", "65536", "1e3", "0x10"])("rejects invalid PORT %j without echoing its value", async port => {
    const result = await launch(mode, undefined, port);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("PORT must be an integer from 0 to 65535");
  });
  it.each(['NOT_AN_ASSIGNMENT\n', 'KEY="unterminated\n'])("rejects malformed environment syntax", async content => {
    const result = await launch(mode, content, "0");
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("environment");
    expect(result.stderr).not.toContain("NOT_AN_ASSIGNMENT");
    expect(result.stderr).not.toContain("unterminated");
  });
  it("reports an unreadable environment file instead of silently ignoring it", async () => {
    const result = await launch(mode, "directory", "0");
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("environment");
  });
  it("keeps inherited configuration ahead of dotenv values", async () => {
    expect((await launch(mode, "PORT=invalid\n", "0")).url).toBeDefined();
  });
});
