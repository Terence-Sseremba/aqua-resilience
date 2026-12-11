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
} from "./errors.js"

describe("Notion adapter errors", () => {
  it("gives every error a stable code", () => {
    expect(new NotionCredentialsError("m").code).toBe("notion_credentials_missing")
    expect(new NotionInvalidInputError("m").code).toBe("notion_invalid_input")
    expect(new NotionPermissionError("m").code).toBe("notion_permission")
    expect(new NotionRateLimitError("m").code).toBe("notion_rate_limited")
    expect(new NotionNetworkError("m").code).toBe("notion_network")
    expect(new NotionActionNotFoundError("m").code).toBe("notion_action_not_found")
    expect(new NotionRequestError("m").code).toBe("notion_request_failed")
  })

  it("keeps the field name on invalid input errors", () => {
    expect(new NotionInvalidInputError("m").field).toBeUndefined()
    expect(new NotionInvalidInputError("m", { field: "title" }).field).toBe("title")
  })

  it("keeps the wait time on rate limit errors", () => {
    expect(new NotionRateLimitError("m").retryAfterSeconds).toBeUndefined()
    expect(new NotionRateLimitError("m", { retryAfterSeconds: 7 }).retryAfterSeconds).toBe(7)
  })

  it("keeps the original error as the cause", () => {
    const original = new Error("fetch failed")
    const error = new NotionNetworkError("Could not reach Notion.", { cause: original })
    expect(error.cause).toBe(original)
  })

  it("is catchable as the shared base type with the subclass name", () => {
    try {
      throw new NotionActionNotFoundError("missing")
    } catch (error) {
      expect(error).toBeInstanceOf(NotionAdapterError)
      expect((error as NotionAdapterError).name).toBe("NotionActionNotFoundError")
    }
  })
})
