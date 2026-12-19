import type { Server } from "node:http"
import { pathToFileURL } from "node:url"
import { Client, type UpdatePageParameters } from "@notionhq/client"
import { createNotionAdapter, loadNotionConfig, NotionAdapterError } from "../../notion/index.js"
import { createApp } from "../../src/app.js"

/**
 * Describes how a step differs from what was expected, or returns null when
 * the status and the outcome in the body both match.
 */
export function checkStep(
  expected: { status: number; ok: boolean },
  actual: { status: number; body: unknown }
): string | null {
  const outcome = describeOutcome(actual.body, expected.ok)
  if (actual.status === expected.status && outcome === "match") return null
  return `expected status ${expected.status} and ok ${expected.ok}, got status ${actual.status} and ${outcome}`
}

/** Compares the outcome in the body with the expected one. */
function describeOutcome(body: unknown, expectedOk: boolean): string {
  const ok = typeof body === "object" && body !== null && "ok" in body ? body.ok : undefined
  if (ok === undefined) return "a body that is not JSON"
  return ok === expectedOk ? "match" : `ok ${String(ok)}`
}

interface Step {
  name: string
  method: "GET" | "POST" | "PATCH"
  path: string
  body?: unknown
  status: number
  ok: boolean
}

const UNKNOWN_ID = "00000000-0000-0000-0000-000000000000"

/**
 * Live check for the action API. Starts the server with the real credentials,
 * sends each request over HTTP and prints the status and response body. The
 * temporary action is archived at the end. The token is never printed. Exits
 * with a failure code if any step fails.
 */
async function main(): Promise<void> {
  try {
    process.loadEnvFile()
  } catch {
    // No .env file; the values may still be in the real environment.
  }

  const config = loadNotionConfig(process.env)
  const client = new Client({ auth: config.notionToken })
  const server = createApp({ trustedLocalAccess: true,
    getAdapter: () => createNotionAdapter({ config, client }),
    log: line => console.error(line),
  })
  const baseUrl = await listen(server)

  let ok = true
  let createdId: string | undefined
  try {
    // The status change needs the ID of the created action, so it runs after the create.
    const firstSteps: Step[] = [
      { name: "list actions", method: "GET", path: "/api/actions", status: 200, ok: true },
      {
        name: "create an action",
        method: "POST",
        path: "/api/actions",
        body: {
          title: `AQ-006 API live check ${new Date().toISOString()}`,
          description:
            "Temporary action created by the API live check. It is archived at the end.",
          priority: "High",
          status: "Not started",
          community: "API live check",
        },
        status: 201,
        ok: true,
      },
    ]
    for (const step of firstSteps) {
      const outcome = await runStep(baseUrl, step)
      ok = ok && outcome.passed
      createdId ??= outcome.actionId
    }
    if (createdId === undefined) {
      console.error("LIVE CHECK FAILED: the created action has no ID, so its status was not changed.")
      ok = false
    } else {
      const laterSteps: Step[] = [
        {
          name: "change the status of the created action",
          method: "PATCH",
          path: `/api/actions/${createdId}`,
          body: { status: "In progress" },
          status: 200,
          ok: true,
        },
        {
          name: "send an invalid status change",
          method: "PATCH",
          path: `/api/actions/${createdId}`,
          body: { status: "Paused" },
          status: 422,
          ok: false,
        },
        {
          name: "change the status of an unknown action",
          method: "PATCH",
          path: `/api/actions/${UNKNOWN_ID}`,
          body: { status: "Done" },
          status: 404,
          ok: false,
        },
        { name: "list actions again", method: "GET", path: "/api/actions", status: 200, ok: true },
      ]
      for (const step of laterSteps) {
        const outcome = await runStep(baseUrl, step)
        ok = ok && outcome.passed
      }
    }
  } finally {
    ok = (await cleanUp(server, client, createdId, console.error)) && ok
  }

  if (!ok) {
    process.exitCode = 1
  }
}

/**
 * Archives the temporary action and closes the server, so the check always
 * ends. The archive runs even when a step failed, so a failed run does not
 * leave a "AQ-006 API live check" action behind. When the archive itself fails,
 * the ID of the action left behind is reported and the result is false.
 */
export async function cleanUp(
  server: Server,
  client: { pages: { update(parameters: UpdatePageParameters): Promise<unknown> } },
  createdId: string | undefined,
  report: (line: string) => void
): Promise<boolean> {
  let ok = true
  try {
    if (createdId !== undefined) {
      await client.pages.update({ page_id: createdId, in_trash: true })
      console.log("LIVE CHECK: archived the temporary action.")
    }
  } catch (error) {
    report(
      `LIVE CHECK FAILED: the temporary action ${createdId} could not be archived. Remove it by hand. ${String(error)}`
    )
    ok = false
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
  return ok
}

/** Starts the server on a free port and returns the base URL to call it on. */
async function listen(server: Server): Promise<string> {
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()))
  const address = server.address()
  if (address === null || typeof address === "string") {
    throw new Error("The server did not get a port.")
  }
  return `http://127.0.0.1:${address.port}`
}

/** Sends one request, prints it with its response, and says whether it passed. */
async function runStep(
  baseUrl: string,
  step: Step
): Promise<{ passed: boolean; actionId?: string }> {
  const init: RequestInit = { method: step.method }
  if (step.body !== undefined) {
    init.headers = { "Content-Type": "application/json" }
    init.body = JSON.stringify(step.body)
  }
  const response = await fetch(`${baseUrl}${step.path}`, init)
  const text = await response.text()
  let body: unknown = undefined
  try {
    body = JSON.parse(text)
  } catch {
    // checkStep reports a body that is not JSON.
  }
  console.log(`REQUEST: ${step.method} ${step.path}`)
  if (step.body !== undefined) console.log(`BODY: ${JSON.stringify(step.body)}`)
  console.log(`RESPONSE: ${response.status}`)
  console.log(text)
  const problem = checkStep(
    { status: step.status, ok: step.ok },
    { status: response.status, body }
  )
  if (problem !== null) {
    console.error(`LIVE CHECK FAILED: ${step.name}: ${problem}`)
    return { passed: false }
  }
  console.log(`RESULT: PASS (${step.name})`)
  const outcome: { passed: boolean; actionId?: string } = { passed: true }
  const actionId = readActionId(body)
  if (actionId !== undefined) outcome.actionId = actionId
  return outcome
}

/** Reads the ID of the action in a response, so the next request can use it. */
function readActionId(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null || !("data" in body)) return undefined
  const data = body.data
  if (typeof data !== "object" || data === null || !("action" in data)) return undefined
  const action = data.action
  if (typeof action !== "object" || action === null || !("id" in action)) return undefined
  return typeof action.id === "string" ? action.id : undefined
}

const isRunAsMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href

if (isRunAsMain) {
  main().catch(error => {
    if (error instanceof NotionAdapterError) {
      console.error(`LIVE CHECK FAILED: ${error.name} (${error.code}): ${error.message}`)
    } else {
      console.error(`LIVE CHECK FAILED: ${String(error)}`)
    }
    process.exitCode = 1
  })
}
