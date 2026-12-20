import { afterEach, describe, expect, it, vi } from "vitest"
import { APIErrorCode, APIResponseError, LogLevel } from "@notionhq/client"
import { createNotionAdapter } from "./adapter.js"
import { createApp } from "../src/app.js"
import { call, listen, TEST_PAGE_ID } from "../routes/test-support.js"

const PRIVATE_MARKER = "AQ_R05_SYNTHETIC_PRIVATE_PROVIDER_DETAIL"
const config = { notionToken: "aq-r05-synthetic-token", dataSourceId: "11111111-1111-1111-1111-111111111111" }

afterEach(() => vi.restoreAllMocks())

describe("installed Notion SDK offline failure logging", () => {
  it.each([
    [401, APIErrorCode.Unauthorized, 503, "notion_permission", LogLevel.WARN],
    [429, APIErrorCode.RateLimited, 429, "notion_rate_limited", LogLevel.DEBUG],
    [400, APIErrorCode.ValidationError, 503, "notion_request_failed", LogLevel.DEBUG],
    [404, APIErrorCode.ObjectNotFound, 404, "notion_action_not_found", LogLevel.WARN],
  ] as const)("sanitizes SDK %i %s and preserves HTTP %i", async (status, code, httpStatus, mappedCode, logLevel) => {
    const consoleLines: string[] = []
    for (const method of ["warn", "error", "info", "debug", "log"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => { consoleLines.push(JSON.stringify(args)) })
    }
    // The real SDK builds and parses this request. This fetch never opens a socket.
    const offlineFetch = vi.fn(async () => new Response(JSON.stringify({
      object: "error", status, code, message: PRIVATE_MARKER, request_id: PRIVATE_MARKER,
    }), { status, headers: { "content-type": "application/json", "retry-after": "7" } }))
    const adapter = createNotionAdapter({ config, clientOptions: { fetch: offlineFetch, retry: false, logLevel } })
    const translatedErrors: unknown[] = []
    const routeLines: string[] = []
    const server = createApp({ trustedLocalAccess: true,
      getAdapter: () => ({ ...adapter, getAction: async id => {
        try { return await adapter.getAction(id) }
        catch (error) { translatedErrors.push(error); throw error }
      } }),
      log: line => routeLines.push(line),
    })
    try {
      const response = await call(await listen(server), "GET", "/api/actions/" + TEST_PAGE_ID)
      expect(offlineFetch).toHaveBeenCalledTimes(1)
      expect(translatedErrors).toHaveLength(1)
      expect(translatedErrors[0]).toMatchObject({ code: mappedCode, cause: { code, message: PRIVATE_MARKER } })
      // Proves SDK error parsing and adapter translation ran, rather than a fake adapter error.
      expect((translatedErrors[0] as Error).cause).toBeInstanceOf(APIResponseError)
      expect(response.status).toBe(httpStatus)
      expect(response.body).toMatchObject({ ok: false, error: { code: httpStatus === 404 ? "NOT_FOUND" : "INTEGRATION_UNAVAILABLE" } })
      if (status === 429) expect(response.headers.get("retry-after")).toBe("7")
      expect(response.text).not.toContain(PRIVATE_MARKER)
      expect(response.text).not.toContain(config.notionToken)
      expect(routeLines).toEqual(httpStatus === 404 ? [] : ["[actions] failed: " + mappedCode])
      expect(consoleLines.join("\n")).not.toContain(PRIVATE_MARKER)
      expect(consoleLines.join("\n")).not.toContain(config.notionToken)
      expect(consoleLines).toEqual([])
    } finally { await new Promise<void>(resolve => server.close(() => resolve())) }
  })

  it("does not allow clientOptions.logger to receive SDK metadata", async () => {
    const logger = vi.fn()
    const offlineFetch = vi.fn(async () => new Response(JSON.stringify({
      object: "error", status: 401, code: APIErrorCode.Unauthorized, message: PRIVATE_MARKER,
    }), { status: 401, headers: { "content-type": "application/json" } }))
    const adapter = createNotionAdapter({ config, clientOptions: { fetch: offlineFetch, retry: false, logLevel: LogLevel.DEBUG, logger } })
    await expect(adapter.getAction(TEST_PAGE_ID)).rejects.toMatchObject({ code: "notion_permission" })
    expect(offlineFetch).toHaveBeenCalledTimes(1)
    expect(logger).not.toHaveBeenCalled()
  })
})
