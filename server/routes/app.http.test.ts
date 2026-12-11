import { describe, expect, it } from "vitest"
import { APIErrorCode, RequestTimeoutError } from "@notionhq/client"
import { createNotionAdapter } from "../notion/adapter.js"
import { makeFakeClient, makeNotionPage, notionApiError, type FakeClientBehavior } from "../notion/test-support.js"
import { createApp } from "../src/app.js"
import {
  call,
  listen,
  queryPage,
  TEST_DATA_SOURCE_ID,
  TEST_ENV,
  TEST_PAGE_ID,
  TEST_TOKEN,
  withTestServer,
} from "./test-support.js"

describe("the server", () => {
  it("answers the health check", async () => {
    await withTestServer({}, TEST_ENV, async ({ baseUrl }) => {
      const response = await call(baseUrl, "GET", "/api/health")
      expect(response.status).toBe(200)
      expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8")
      expect(response.body).toEqual({ status: "ok" })
    })
  })

  it("rejects another method on the health check with the allowed method", async () => {
    await withTestServer({}, TEST_ENV, async ({ baseUrl }) => {
      const response = await call(baseUrl, "POST", "/api/health", {})
      expect(response.status).toBe(405)
      expect(response.headers.get("allow")).toBe("GET")
      expect(response.body).toEqual({
        ok: false,
        error: { code: "METHOD_NOT_ALLOWED", message: "Use GET for this endpoint." },
      })
    })
  })

  it("answers 404 for an unknown route", async () => {
    await withTestServer({}, TEST_ENV, async ({ baseUrl }) => {
      const response = await call(baseUrl, "GET", "/api/nothing")
      expect(response.status).toBe(404)
      expect(response.body).toEqual({
        ok: false,
        error: { code: "NOT_FOUND", message: "Endpoint not found." },
      })
    })
  })

  it("starts and answers the health check without credentials", async () => {
    await withTestServer({}, {}, async ({ baseUrl, client }) => {
      const response = await call(baseUrl, "GET", "/api/health")
      expect(response.status).toBe(200)
      expect(client.queryCalls).toHaveLength(0)
    })
  })
})

describe("GET /api/actions", () => {
  it("returns the actions from Notion", async () => {
    await withTestServer(
      {
        query: async () =>
          queryPage([makeNotionPage({ title: "Check the tanks", status: "In progress" })]),
      },
      TEST_ENV,
      async ({ baseUrl, client }) => {
        const response = await call(baseUrl, "GET", "/api/actions")
        expect(response.status).toBe(200)
        expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8")
        expect(response.headers.get("cache-control")).toBe("no-store")
        expect(response.body).toEqual({
          ok: true,
          data: {
            actions: [
              {
                id: TEST_PAGE_ID,
                title: "Check the tanks",
                description: "",
                priority: "Medium",
                status: "In progress",
              },
            ],
          },
        })
        expect(client.queryCalls[0]).toMatchObject({
          data_source_id: TEST_DATA_SOURCE_ID,
          page_size: 100,
        })
      }
    )
  })

  it("answers an empty list when Notion has no actions", async () => {
    await withTestServer(
      {
        query: async () => queryPage(),
      },
      TEST_ENV,
      async ({ baseUrl }) => {
        const response = await call(baseUrl, "GET", "/api/actions")
        expect(response.body).toEqual({ ok: true, data: { actions: [] } })
      }
    )
  })
})

describe("POST /api/actions", () => {
  it("creates an action and returns it with status 201", async () => {
    await withTestServer(
      {
        create: async () =>
          makeNotionPage({
            title: "Check the tanks",
            description: "Before the dry season",
            priority: "High",
            status: "Not started",
            community: "Bwaise",
            scenario: "Drought",
          }),
      },
      TEST_ENV,
      async ({ baseUrl, client }) => {
        const response = await call(baseUrl, "POST", "/api/actions", {
          title: "  Check the tanks  ",
          description: "Before the dry season",
          priority: "High",
          community: "Bwaise",
          scenario: "Drought",
        })
        expect(response.status).toBe(201)
        expect(response.body).toEqual({
          ok: true,
          data: {
            action: {
              id: TEST_PAGE_ID,
              title: "Check the tanks",
              description: "Before the dry season",
              priority: "High",
              status: "Not started",
              community: "Bwaise",
              scenario: "Drought",
            },
          },
        })
        expect(client.createCalls[0]?.properties).toMatchObject({
          Title: { type: "title", title: [{ type: "text", text: { content: "Check the tanks" } }] },
          Status: { type: "select", select: { name: "Not started" } },
        })
      }
    )
  })
})

describe("PATCH /api/actions/:id", () => {
  it("changes the status and returns the action", async () => {
    await withTestServer(
      {
        retrieve: async () => makeNotionPage({ status: "Not started" }),
        update: async () => makeNotionPage({ status: "In progress" }),
      },
      TEST_ENV,
      async ({ baseUrl, client }) => {
        const response = await call(
          baseUrl,
          "PATCH",
          `/api/actions/${TEST_PAGE_ID}`,
          { status: "In progress" }
        )
        expect(response.status).toBe(200)
        expect(response.body).toMatchObject({
          ok: true,
          data: { action: { id: TEST_PAGE_ID, status: "In progress" } },
        })
        expect(client.updateCalls[0]).toMatchObject({
          page_id: TEST_PAGE_ID,
          properties: { Status: { select: { name: "In progress" } } },
        })
      }
    )
  })
})

describe("request errors on the action routes", () => {
  it("reports every invalid field of a POST body", async () => {
    await withTestServer({}, TEST_ENV, async ({ baseUrl, client }) => {
      const response = await call(baseUrl, "POST", "/api/actions", {
        title: "",
        priority: "Urgent",
        owner: "Sam",
      })
      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Some fields in the request are not valid.",
          issues: [
            { path: ["title"], code: "required", message: "The title must not be blank." },
            {
              path: ["priority"],
              code: "invalid_value",
              message: "The priority must be one of: High, Medium, Low.",
            },
            {
              path: ["owner"],
              code: "unknown_field",
              message: `"owner" is not an accepted field.`,
            },
          ],
        },
      })
      expect(client.createCalls).toHaveLength(0)
    })
  })

  it("reports an invalid PATCH body", async () => {
    await withTestServer({}, TEST_ENV, async ({ baseUrl, client }) => {
      const response = await call(baseUrl, "PATCH", `/api/actions/${TEST_PAGE_ID}`, {
        status: "Paused",
        title: "A new title",
      })
      expect(response.status).toBe(400)
      expect(response.body).toMatchObject({
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          issues: [
            {
              path: ["status"],
              code: "invalid_value",
              message: "The status must be one of: Not started, In progress, Done.",
            },
            {
              path: ["title"],
              code: "unknown_field",
              message: `"title" is not an accepted field.`,
            },
          ],
        },
      })
      expect(client.updateCalls).toHaveLength(0)
    })
  })

  it("rejects a body that is not valid JSON", async () => {
    await withTestServer({}, TEST_ENV, async ({ baseUrl }) => {
      const response = await call(baseUrl, "POST", "/api/actions", "{not json")
      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        ok: false,
        error: { code: "BAD_REQUEST", message: "The request body is not valid JSON." },
      })
    })
  })

  it("rejects an empty body", async () => {
    await withTestServer({}, TEST_ENV, async ({ baseUrl }) => {
      const response = await call(baseUrl, "PATCH", `/api/actions/${TEST_PAGE_ID}`, "")
      expect(response.status).toBe(400)
      expect(response.body).toMatchObject({ ok: false, error: { code: "BAD_REQUEST" } })
    })
  })

  it.each([["null", 400], ["[1]", 400], ['"x"', 400]])(
    "rejects a body that is JSON but not an object: %s",
    async (body, status) => {
      await withTestServer({}, TEST_ENV, async ({ baseUrl }) => {
        const response = await call(baseUrl, "POST", "/api/actions", body)
        expect(response.status).toBe(status)
        expect(response.body).toMatchObject({
          ok: false,
          error: { code: "VALIDATION_ERROR" },
        })
      })
    }
  )

  it("answers 404 for an unknown action ID", async () => {
    await withTestServer(
      {
        retrieve: async () => {
          throw notionApiError({ code: APIErrorCode.ObjectNotFound, status: 404 })
        },
        update: async () => makeNotionPage({}),
      },
      TEST_ENV,
      async ({ baseUrl }) => {
        const response = await call(baseUrl, "PATCH", `/api/actions/${TEST_PAGE_ID}`, {
          status: "Done",
        })
        expect(response.status).toBe(404)
        expect(response.body).toEqual({
          ok: false,
          error: { code: "NOT_FOUND", message: "No preparedness action with that ID was found." },
        })
      }
    )
  })

  it("answers 404 for an ID that is not a UUID, without contacting Notion", async () => {
    await withTestServer({}, TEST_ENV, async ({ baseUrl, client }) => {
      const response = await call(baseUrl, "PATCH", "/api/actions/not-an-id", { status: "Done" })
      expect(response.status).toBe(404)
      expect(response.body).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } })
      expect(client.updateCalls).toHaveLength(0)
    })
  })

  it("answers 404 for a path with a bad escape", async () => {
    await withTestServer({}, TEST_ENV, async ({ baseUrl }) => {
      const response = await call(baseUrl, "PATCH", "/api/actions/%zz", { status: "Done" })
      expect(response.status).toBe(404)
      expect(response.body).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } })
    })
  })

  it.each([
    ["DELETE", "/api/actions", "GET, POST"],
    ["PATCH", "/api/actions/", "GET, POST"],
    ["GET", `/api/actions/${TEST_PAGE_ID}`, "PATCH"],
    ["PUT", `/api/actions/${TEST_PAGE_ID}`, "PATCH"],
  ])("answers 405 for %s %s", async (method, path, allow) => {
    // No body is sent: fetch refuses a body on GET, and the method is checked first.
    await withTestServer({}, TEST_ENV, async ({ baseUrl }) => {
      const response = await call(baseUrl, method, path)
      expect(response.status).toBe(405)
      expect(response.headers.get("allow")).toBe(allow)
      expect(response.body).toMatchObject({
        ok: false,
        error: { code: "METHOD_NOT_ALLOWED", message: `Use ${allow} for this endpoint.` },
      })
    })
  })

  it("refuses a body over 64 KiB and keeps serving", async () => {
    let queries = 0
    await withTestServer(
      {
        query: async () => {
          queries += 1
          return queryPage()
        },
      },
      TEST_ENV,
      async ({ baseUrl }) => {
        const response = await call(baseUrl, "POST", "/api/actions", "a".repeat(70 * 1024))
        expect(response.status).toBe(413)
        expect(response.headers.get("connection")).toBe("close")
        expect(response.body).toEqual({
          ok: false,
          error: { code: "BAD_REQUEST", message: "The request body is larger than 64 KiB." },
        })
        const next = await call(baseUrl, "GET", "/api/actions")
        expect(next.status).toBe(200)
        expect(queries).toBe(1)
      }
    )
  })
})

describe("failures from Notion", () => {
  it.each([
    ["notion_network", new RequestTimeoutError()],
    [
      "notion_permission",
      notionApiError({ code: APIErrorCode.RestrictedResource, status: 403 }),
    ],
  ])("answers 503 for %s", async (logCode, thrown) => {
    await withTestServer(
      {
        query: async () => {
          throw thrown
        },
      },
      TEST_ENV,
      async ({ baseUrl, logLines }) => {
        const response = await call(baseUrl, "GET", "/api/actions")
        expect(response.status).toBe(503)
        expect(response.body).toEqual({
          ok: false,
          error: {
            code: "INTEGRATION_UNAVAILABLE",
            message: "The action store is not available right now. Try again later.",
          },
        })
        // The spec says the adapter's message goes to the server log, never to the client.
        expect(logLines).toHaveLength(1)
        expect(logLines[0]).toMatch(new RegExp(`^\\[actions\\] GET /api/actions failed: ${logCode}: .+`))
        expect(logLines[0]).not.toContain(TEST_TOKEN)
      }
    )
  })

  it("answers 503 without credentials and never sends the reason", async () => {
    await withTestServer({}, {}, async ({ baseUrl, logLines }) => {
      const response = await call(baseUrl, "GET", "/api/actions")
      expect(response.status).toBe(503)
      expect(response.body).toMatchObject({ ok: false, error: { code: "INTEGRATION_UNAVAILABLE" } })
      expect(response.text).not.toContain("NOTION_TOKEN")
      expect(logLines[0]).toMatch(
        /^\[actions\] GET \/api\/actions failed: notion_credentials_missing: .+/
      )
    })
  })

  it("answers 429 with Retry-After when Notion gives a wait time", async () => {
    await withTestServer(
      {
        query: async () => {
          throw notionApiError({
            code: APIErrorCode.RateLimited,
            status: 429,
            headers: { "retry-after": "7" },
          })
        },
      },
      TEST_ENV,
      async ({ baseUrl, logLines }) => {
        const response = await call(baseUrl, "GET", "/api/actions")
        expect(response.status).toBe(429)
        expect(response.headers.get("retry-after")).toBe("7")
        expect(response.body).toMatchObject({
          ok: false,
          error: {
            code: "INTEGRATION_UNAVAILABLE",
            message: "The action store is limiting requests. Try again later.",
          },
        })
        expect(logLines[0]).toMatch(
          /^\[actions\] GET \/api\/actions failed: notion_rate_limited: .+/
        )
      }
    )
  })

  it("answers 500 and keeps serving when the server fails unexpectedly", async () => {
    // The adapter translates every error from a Notion call, so an unexpected
    // failure is one thrown while the adapter is built, outside that translation.
    let attempts = 0
    const logLines: string[] = []
    const client = makeFakeClient({ query: async () => queryPage() })
    const server = createApp({
      getAdapter: () => {
        attempts += 1
        if (attempts === 1) {
          throw new TypeError(`secret detail ${TEST_TOKEN}`)
        }
        return createNotionAdapter({
          config: { notionToken: TEST_TOKEN, dataSourceId: TEST_DATA_SOURCE_ID },
          client,
        })
      },
      log: line => logLines.push(line),
    })
    const baseUrl = await listen(server)
    try {
      const response = await call(baseUrl, "GET", "/api/actions")
      expect(response.status).toBe(500)
      expect(response.body).toEqual({
        ok: false,
        error: { code: "INTERNAL_ERROR", message: "The server could not handle the request." },
      })
      // An unexpected error logs its stack frames, so it can be debugged. The
      // message line is left out, because a message could hold a secret.
      expect(logLines[0]).toMatch(/^\[actions\] GET \/api\/actions failed: TypeError\n\s*at /)
      expect(logLines[0]).not.toContain(TEST_TOKEN)
      expect(logLines[0]).not.toContain("secret detail")
      const next = await call(baseUrl, "GET", "/api/actions")
      expect(next.status).toBe(200)
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })

  it("never sends the token in any response", async () => {
    // Every route and every kind of failure, with Notion working and with it down.
    const behaviors: FakeClientBehavior[] = [
      {
        query: async () => queryPage(),
        create: async () => makeNotionPage({}),
        update: async () => makeNotionPage({}),
      },
      {
        query: async () => {
          throw new Error("Notion is down")
        },
        create: async () => {
          throw new Error("Notion is down")
        },
        update: async () => {
          throw new Error("Notion is down")
        },
      },
    ]
    const requests: Array<[string, string, unknown]> = [
      ["GET", "/api/actions", undefined],
      ["POST", "/api/actions", { title: "A title" }],
      ["PATCH", `/api/actions/${TEST_PAGE_ID}`, { status: "Done" }],
      ["POST", "/api/actions", { title: "" }],
      ["PATCH", "/api/actions/not-an-id", { status: "Done" }],
      ["GET", "/api/nothing", undefined],
    ]
    for (const behavior of behaviors) {
      await withTestServer(behavior, TEST_ENV, async ({ baseUrl }) => {
        for (const [method, path, body] of requests) {
          const response = await call(baseUrl, method, path, body)
          expect(response.text).not.toContain(TEST_TOKEN)
        }
      })
    }
  })

  it("does not log a rejected request", async () => {
    await withTestServer({}, TEST_ENV, async ({ baseUrl, logLines }) => {
      await call(baseUrl, "POST", "/api/actions", { title: "" })
      await call(baseUrl, "PATCH", "/api/actions/not-an-id", { status: "Done" })
      await call(baseUrl, "PATCH", "/api/actions/not-an-id", "no-json")
      expect(logLines).toEqual([])
    })
  })
})
