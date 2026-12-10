import { spawn, execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

// npm supplies its own CLI path, avoiding PowerShell execution-policy changes and
// shell-specific quoting. Only processes created by this check are terminated.
if (!process.env.npm_execpath) throw new Error("Run this check with npm run verify:startup");

async function check(script, url, expected, transformPath) {
  // Fail instead of accidentally accepting a response from an unrelated server.
  try {
    await fetch(url, { signal: AbortSignal.timeout(500) });
    throw new Error(`Port already in use at ${url}; stop that listener before verification`);
  } catch (error) {
    if (!error.cause && error.name !== "TimeoutError") throw error;
  }

  const child = spawn(process.execPath, [process.env.npm_execpath, "run", script], {
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
    windowsHide: true,
  });
  let output = "";
  let startupError;
  child.on("error", error => { startupError = error; });
  child.stdout.on("data", chunk => { output += chunk; });
  child.stderr.on("data", chunk => { output += chunk; });

  try {
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      if (startupError) throw startupError;
      if (child.exitCode !== null) throw new Error(`${script} exited early\n${output}`);
      let response;
      try {
        response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      } catch {
        await delay(200);
        continue;
      }
      const body = await response.text();
      if (response.status !== 200 || !body.includes(expected)) {
        throw new Error(`${script}: unexpected HTTP ${response.status}: ${body}`);
      }
      if (transformPath) {
        const transformed = await fetch(new URL(transformPath, url));
        if (transformed.status !== 200 || !(await transformed.text()).includes("Community water preparedness")) {
          throw new Error("Frontend TSX transformation failed");
        }
      }
      console.log(`PASS ${script}: HTTP 200 at ${url}${transformPath ? "; TSX transformed" : ""}`);
      console.log(output.trim());
      return;
    }
    throw new Error(`${script} did not become ready within 30 seconds\n${output}`);
  } finally {
    if (child.pid && child.exitCode === null) {
      // Windows npm/watch commands spawn children; stop this test's whole tree.
      if (process.platform === "win32") {
        execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
      } else {
        process.kill(-child.pid, "SIGTERM");
      }
      await new Promise(resolve => child.once("close", resolve));
    }
  }
}

await check("dev:frontend", "http://127.0.0.1:5173/", "AquaResilience", "/src/App.tsx");
await check("dev:server", "http://127.0.0.1:3001/api/health", '{"status":"ok"}');
await check("start:server", "http://127.0.0.1:3001/api/health", '{"status":"ok"}');
