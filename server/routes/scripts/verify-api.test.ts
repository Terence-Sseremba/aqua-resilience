import { describe, expect, it } from "vitest"
import type { UpdatePageParameters } from "@notionhq/client"
import { createApp } from "../../src/app.js"
import { checkStep, cleanUp } from "./verify-api.js"

describe("checkStep", () => {
  it("accepts a step with the expected status and outcome", () => {
    expect(
      checkStep({ status: 201, ok: true }, { status: 201, body: { ok: true, data: {} } })
    ).toBeNull()
    expect(
      checkStep({ status: 404, ok: false }, { status: 404, body: { ok: false, error: {} } })
    ).toBeNull()
  })

  it("reports a different status and outcome", () => {
    expect(
      checkStep({ status: 201, ok: true }, { status: 500, body: { ok: false, error: {} } })
    ).toBe("expected status 201 and ok true, got status 500 and ok false")
  })

  it("reports a body whose outcome does not match its status", () => {
    // The case the issue forbids: a failure that claims success.
    expect(
      checkStep({ status: 404, ok: false }, { status: 404, body: { ok: true, data: {} } })
    ).toBe("expected status 404 and ok false, got status 404 and ok true")
  })

  it.each([
    [{ status: 201, ok: true }, { status: 500, body: { ok: true } }],
    [{ status: 404, ok: false }, { status: 503, body: { ok: false } }],
  ])("rejects a different status even when the outcome matches: %j", (expected, actual) => {
    expect(checkStep(expected, actual)).not.toBeNull()
  })

  it.each([undefined, null, {}, { ok: null }, { ok: "true" }, { ok: 1 }, { ok: 0 }])(
    "rejects missing or nonboolean ok: %j", body => {
      expect(checkStep({ status: 200, ok: true }, { status: 200, body })).not.toBeNull()
      expect(checkStep({ status: 400, ok: false }, { status: 400, body })).not.toBeNull()
    }
  )

  it("reports a body that is not JSON", () => {
    expect(checkStep({ status: 200, ok: true }, { status: 200, body: undefined })).toBe(
      "expected status 200 and ok true, got status 200 and a body that is not JSON"
    )
  })
})

describe("cleanUp", () => {
  async function startServer() {
    const server = createApp({ trustedLocalAccess: true,
      getAdapter: () => {
        throw new Error("The server is never called in this test.")
      },
    })
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()))
    return server
  }

  it("archives the temporary action and closes the server", async () => {
    const server = await startServer()
    const archived: string[] = []
    const client = {
      pages: {
        update: async (parameters: UpdatePageParameters) => {
          archived.push(parameters.page_id)
        },
      },
    }

    const ok = await cleanUp(server, client, "page-id", () => {})

    expect(ok).toBe(true)
    expect(archived).toEqual(["page-id"])
    expect(server.listening).toBe(false)
  })

  it("still closes the server when the archive fails, and says which action is left behind", async () => {
    const server = await startServer()
    const reports: string[] = []
    const client = {
      pages: {
        update: async () => {
          throw new Error("Notion is down")
        },
      },
    }

    const ok = await cleanUp(server, client, "page-id", line => reports.push(line))

    expect(ok).toBe(false)
    expect(reports).toHaveLength(1)
    expect(reports[0]).toContain("page-id")
    expect(server.listening).toBe(false)
  })

  it("closes the server when no action was created", async () => {
    const server = await startServer()
    const client = { pages: { update: async () => { throw new Error("must not be called") } } }

    const ok = await cleanUp(server, client, undefined, () => {})

    expect(ok).toBe(true)
    expect(server.listening).toBe(false)
  })
})
