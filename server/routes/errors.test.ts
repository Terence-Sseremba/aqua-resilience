import { describe, expect, it } from "vitest"
import {
  NotionActionNotFoundError,
  NotionAdapterError,
  NotionCredentialsError,
  NotionInvalidInputError,
  NotionNetworkError,
  NotionPermissionError,
  NotionRateLimitError,
  NotionRequestError,
} from "../notion/errors.js"
import {
  BodyTooLargeError,
  InvalidJsonBodyError,
  RequestValidationError,
  endpointNotFound,
  internalError,
  mapError,
  methodNotAllowed,
} from "./errors.js"
import type { ValidationIssue } from "@aquaresilience/shared"

describe("mapError", () => {
  it("reports every validation problem with status 422", () => {
    const issues: ValidationIssue[] = [
      { path: ["title"], code: "required", message: "The title is required." },
    ]
    const mapped = mapError(new RequestValidationError(issues))
    expect(mapped).toEqual({
      status: 422,
      logCode: "validation_error",
      failure: {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Some fields in the request are not valid.",
          issues,
        },
      },
    })
  })

  it("reports invalid input from the adapter as a validation error", () => {
    const mapped = mapError(new NotionInvalidInputError("detail", { field: "status" }))
    expect(mapped.status).toBe(422)
    expect(mapped.failure.error).toEqual({
      code: "VALIDATION_ERROR",
      message: "Some fields in the request are not valid.",
      issues: [{ path: ["status"], code: "invalid_value", message: "This field is not valid." }],
    })
  })

  it("reports an unknown action with status 404", () => {
    const mapped = mapError(new NotionActionNotFoundError("detail"))
    expect(mapped).toEqual({
      status: 404,
      logCode: "not_found",
      failure: {
        ok: false,
        error: { code: "NOT_FOUND", message: "No preparedness action with that ID was found." },
      },
    })
  })

  it("reports a rate limit with status 429 and the wait time", () => {
    const mapped = mapError(new NotionRateLimitError("detail", { retryAfterSeconds: 7 }))
    expect(mapped.status).toBe(429)
    expect(mapped.failure.error.code).toBe("INTEGRATION_UNAVAILABLE")
    expect(mapped.headers).toEqual({ "Retry-After": "7" })
  })

  it("omits Retry-After when Notion gives no wait time", () => {
    const mapped = mapError(new NotionRateLimitError("detail"))
    expect(mapped.headers).toBeUndefined()
  })

  it.each([
    ["notion_credentials_missing", new NotionCredentialsError("secret detail")],
    ["notion_permission", new NotionPermissionError("secret detail")],
    ["notion_network", new NotionNetworkError("secret detail")],
    ["notion_request_failed", new NotionRequestError("secret detail")],
  ])("reports %s with status 503", (logCode, error) => {
    const mapped = mapError(error)
    expect(mapped.status).toBe(503)
    expect(mapped.logCode).toBe(logCode)
    expect(mapped.failure).toEqual({
      ok: false,
      error: {
        code: "INTEGRATION_UNAVAILABLE",
        message: "The action store is not available right now. Try again later.",
      },
    })
  })

  it("reports an unexpected error without passing on its message", () => {
    const mapped = mapError(new TypeError("secret detail"))
    expect(mapped.status).toBe(500)
    expect(mapped.logCode).toBe("internal_error")
    expect(mapped.failure.error.code).toBe("INTERNAL_ERROR")
    expect(JSON.stringify(mapped.failure)).not.toContain("secret detail")
  })

  it("never sends the adapter's message to a client", () => {
    const errors: NotionAdapterError[] = [
      new NotionInvalidInputError("secret detail", { field: "title" }),
      new NotionActionNotFoundError("secret detail"),
      new NotionRateLimitError("secret detail", { retryAfterSeconds: 3 }),
      new NotionPermissionError("secret detail"),
    ]
    for (const error of errors) {
      expect(JSON.stringify(mapError(error).failure)).not.toContain("secret detail")
    }
  })
})

describe("body errors", () => {
  it("maps JSON that cannot be parsed to 400", () => {
    const mapped = mapError(new InvalidJsonBodyError())
    expect(mapped.status).toBe(400)
    expect(mapped.failure.error).toEqual({
      code: "BAD_REQUEST",
      message: "The request body is not valid JSON.",
    })
  })

  it("maps a body over the limit to 413 and asks to close the connection", () => {
    const mapped = mapError(new BodyTooLargeError())
    expect(mapped.status).toBe(413)
    expect(mapped.headers).toEqual({ Connection: "close" })
    expect(mapped.failure.error.code).toBe("BAD_REQUEST")
  })
})

describe("fixed errors", () => {
  it("builds a 405 with the allowed methods", () => {
    const mapped = methodNotAllowed("GET, POST")
    expect(mapped.status).toBe(405)
    expect(mapped.headers).toEqual({ Allow: "GET, POST" })
    expect(mapped.failure.error).toEqual({
      code: "METHOD_NOT_ALLOWED",
      message: "Use GET, POST for this endpoint.",
    })
  })

  it("builds a 404 for an unknown route", () => {
    expect(endpointNotFound.status).toBe(404)
    expect(endpointNotFound.failure.error).toEqual({
      code: "NOT_FOUND",
      message: "Endpoint not found.",
    })
  })

  it("builds a 500", () => {
    expect(internalError.status).toBe(500)
    expect(internalError.failure.error.code).toBe("INTERNAL_ERROR")
  })
})
