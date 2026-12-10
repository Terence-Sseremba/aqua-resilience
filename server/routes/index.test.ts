import { spawn, type ChildProcess } from "node:child_process"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const tsxCli = fileURLToPath(new URL("../../node_modules/tsx/dist/cli.mjs", import.meta.url))
const entry = fileURLToPath(new URL("./index.ts", import.meta.url))

describe("the entry point", () => {
  it("starts without credentials and answers the health check", async () => {
    const child = spawn(process.execPath, [tsxCli, entry], {
      env: { ...process.env, PORT: "0", NOTION_TOKEN: "", NOTION_DATA_SOURCE_ID: "" },
      stdio: ["ignore", "pipe", "pipe"],
    })
    // Drain stderr so the process never stalls on a full pipe.
    child.stderr?.resume()
    try {
      const baseUrl = await readListeningUrl(child)
      const response = await fetch(`${baseUrl}/api/health`)
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ status: "ok" })
    } finally {
      child.kill()
      await new Promise<void>(resolve => child.once("exit", () => resolve()))
    }
  }, 20000)
})

/** Waits until the server prints the address it listens on. */
function readListeningUrl(child: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let stdout = ""
    const timer = setTimeout(
      () => reject(new Error(`The server did not start in time.\n${stdout}`)),
      10000
    )
    child.stdout?.on("data", (chunk: Buffer) => {
      stdout += chunk.toString()
      const match = /http:\/\/127\.0\.0\.1:\d+/u.exec(stdout)
      if (match) {
        clearTimeout(timer)
        resolve(match[0])
      }
    })
    child.once("exit", () => {
      clearTimeout(timer)
      reject(new Error(`The server exited before listening.\n${stdout}`))
    })
  })
}
