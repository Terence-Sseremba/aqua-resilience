import { describe, expect, it } from "vitest"
import { call, TEST_ENV, withTestServer } from "./test-support"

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
