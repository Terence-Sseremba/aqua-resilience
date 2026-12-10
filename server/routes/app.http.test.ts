import { describe, expect, it } from "vitest"
import { APIErrorCode } from "@notionhq/client"
import { makeNotionPage, notionApiError } from "../notion/test-support"
import {
  call,
  queryPage,
  TEST_DATA_SOURCE_ID,
  TEST_ENV,
  TEST_PAGE_ID,
  withTestServer,
} from "./test-support"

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
                description: null,
                priority: null,
                status: "In progress",
                communityScenario: null,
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
            communityScenario: "Drought",
          }),
      },
      TEST_ENV,
      async ({ baseUrl, client }) => {
        const response = await call(baseUrl, "POST", "/api/actions", {
          title: "  Check the tanks  ",
          description: "Before the dry season",
          priority: "High",
          communityScenario: "Drought",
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
              communityScenario: "Drought",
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
      { update: async () => makeNotionPage({ status: "In progress" }) },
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
        update: async () => {
          throw notionApiError({ code: APIErrorCode.ObjectNotFound, status: 404 })
        },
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
