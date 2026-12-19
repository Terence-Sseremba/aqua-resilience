import type { Server } from "node:http"
import type { QueryDataSourceResponse } from "@notionhq/client"
import { createNotionAdapter, type NotionClientLike } from "../notion/adapter.js"
import { makeFakeClient, type FakeClient, type FakeClientBehavior } from "../notion/test-support.js"
import { createAdapterProvider, createApp } from "../src/app.js"

export const TEST_TOKEN = "secret-token-for-tests"
export const TEST_DATA_SOURCE_ID = "11111111111111111111111111111111"
export const TEST_PAGE_ID = "22222222-2222-2222-2222-222222222222"
/** A complete environment, so the adapter can be built. */
export const TEST_ENV: NodeJS.ProcessEnv = {
  NOTION_TOKEN: TEST_TOKEN,
  NOTION_DATA_SOURCE_ID: TEST_DATA_SOURCE_ID,
}

/** Builds the page of results the adapter reads from a list call. */
export function queryPage(
  results: QueryDataSourceResponse["results"] = []
): QueryDataSourceResponse {
  return {
    type: "page_or_data_source",
    page_or_data_source: {},
    object: "list",
    has_more: false,
    next_cursor: null,
    results,
  }
}

export interface TestServer {
  baseUrl: string
  client: FakeClient
  logLines: string[]
}

export interface TestResponse {
  status: number
  headers: Headers
  text: string
  body: unknown
}

/** Starts a server on a free port and returns the base URL to call it on. */
export async function listen(server: Server): Promise<string> {
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()))
  const address = server.address()
  if (address === null || typeof address === "string") {
    throw new Error("The test server did not get a port.")
  }
  return `http://127.0.0.1:${address.port}`
}

/** Starts the real server on a free port with a fake Notion client. */
export async function withTestServer(
  behavior: FakeClientBehavior,
  env: NodeJS.ProcessEnv,
  run: (server: TestServer) => Promise<void>
): Promise<void> {
  const client = makeFakeClient(behavior)
  const logLines: string[] = []
  const server = createApp({ trustedLocalAccess: true,
    getAdapter: createAdapterProvider(env, client),
    log: line => logLines.push(line),
  })
  try {
    await run({ baseUrl: await listen(server), client, logLines })
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
}

/** Sends one request and returns the status, headers and parsed body. */
export async function call(
  baseUrl: string,
  method: string,
  path: string,
  body?: unknown
): Promise<TestResponse> {
  const hasBody = body !== undefined
  const init: RequestInit = { method }
  if (hasBody) {
    init.headers = { "Content-Type": "application/json" }
    init.body = typeof body === "string" ? body : JSON.stringify(body)
  }
  const response = await fetch(`${baseUrl}${path}`, init)
  const text = await response.text()
  let parsed: unknown = undefined
  try {
    parsed = JSON.parse(text)
  } catch {
    // The test reads the raw text when the body is not JSON.
  }
  return { status: response.status, headers: response.headers, text, body: parsed }
}
