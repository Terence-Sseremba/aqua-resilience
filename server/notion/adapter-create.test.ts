import { describe, expect, it } from "vitest"
import { APIErrorCode, RequestTimeoutError } from "@notionhq/client"
import { createNotionAdapter } from "./adapter.js"
import {
  NotionInvalidInputError,
  NotionNetworkError,
  NotionPermissionError,
  NotionRateLimitError,
  NotionRequestError,
} from "./errors.js"
import { ACTION_PROPERTY_NAMES } from "./mapping.js"
import { makeFakeClient, makeNotionPage, notionApiError } from "./test-support.js"
import type { CreateActionRequest, NotionConfig } from "./types.js"

const config: NotionConfig = {
  notionToken: "test-token",
  dataSourceId: "11111111-1111-1111-1111-111111111111",
}

const baseInput: CreateActionRequest = {
  title: "Buy filters",
  description: "",
  priority: "Medium",
  status: "Not started",
}

describe("createAction", () => {
  it("creates the page in the data source and returns the stored action", async () => {
    const client = makeFakeClient({
      create: async () =>
        makeNotionPage({
          title: "Check rainwater harvesting",
          description: "Before the dry season",
          priority: "High",
          status: "In progress",
          community: "Bwaise",
          scenario: "Dry season",
        }),
    })
    const adapter = createNotionAdapter({ config, client })

    const action = await adapter.createAction({
      title: "Check rainwater harvesting",
      description: "Before the dry season",
      priority: "High",
      status: "In progress",
      community: "Bwaise",
      scenario: "Dry season",
    })

    expect(action).toEqual({
      id: "22222222-2222-2222-2222-222222222222",
      title: "Check rainwater harvesting",
      description: "Before the dry season",
      priority: "High",
      status: "In progress",
      community: "Bwaise",
      scenario: "Dry season",
    })
    expect(client.createCalls).toHaveLength(1)
  })

  it("sends the data source as the parent, all six properties, and filter_properties", async () => {
    const client = makeFakeClient({ create: async () => makeNotionPage({}) })
    const adapter = createNotionAdapter({ config, client })

    await adapter.createAction(baseInput)

    const call = client.createCalls[0]
    if (call === undefined) {
      throw new Error("expected one create call to be recorded")
    }
    expect(call.parent).toEqual({
      type: "data_source_id",
      data_source_id: config.dataSourceId,
    })
    expect(call.filter_properties).toEqual([...ACTION_PROPERTY_NAMES])
    expect(Object.keys(call.properties ?? {})).toEqual([...ACTION_PROPERTY_NAMES])
    expect(call.properties?.["Title"]).toEqual({
      type: "title",
      title: [{ type: "text", text: { content: "Buy filters" } }],
    })
  })

  it("applies the defaults to unvalidated parsed JSON", async () => {
    const client = makeFakeClient({ create: async () => makeNotionPage({}) })
    const adapter = createNotionAdapter({ config, client })

    // A route may pass parsed JSON straight through; runtime validation keeps
    // the old title-only shorthand working even though the contract is fuller.
    await adapter.createAction({ title: "Buy filters" } as CreateActionRequest)

    const properties = client.createCalls[0]?.properties
    expect(properties?.Description).toEqual({ type: "rich_text", rich_text: [] })
    expect(properties?.Priority).toEqual({ type: "select", select: { name: "Medium" } })
    expect(properties?.Status).toEqual({ type: "select", select: { name: "Not started" } })
    expect(properties?.Community).toEqual({ type: "rich_text", rich_text: [] })
    expect(properties?.Scenario).toEqual({ type: "rich_text", rich_text: [] })
  })

  it("rejects invalid input before contacting Notion", async () => {
    const client = makeFakeClient({ create: async () => makeNotionPage({}) })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.createAction({ ...baseInput, title: "   " })
    ).rejects.toBeInstanceOf(NotionInvalidInputError)
    expect(client.createCalls).toHaveLength(0)
  })

  it("throws a request error when Notion returns the page without properties", async () => {
    const client = makeFakeClient({
      create: async () => ({ object: "page", id: "22222222-2222-2222-2222-222222222222" }),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.createAction(baseInput)).rejects.toBeInstanceOf(
      NotionRequestError
    )
  })

  it("translates an invalid token into a permission error", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({ code: APIErrorCode.Unauthorized, status: 401 })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.createAction(baseInput)).rejects.toBeInstanceOf(
      NotionPermissionError
    )
  })

  it("translates an access refusal into a permission error", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({ code: APIErrorCode.RestrictedResource, status: 403 })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.createAction(baseInput)).rejects.toBeInstanceOf(
      NotionPermissionError
    )
  })

  it("translates a missing data source into a permission error that mentions the data source", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({ code: APIErrorCode.ObjectNotFound, status: 404 })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const promise = adapter.createAction(baseInput)
    await expect(promise).rejects.toBeInstanceOf(NotionPermissionError)
    await expect(promise).rejects.toThrow(/data source/i)
  })

  it("reads the wait time from a plain record on a rate limit error", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({
          code: APIErrorCode.RateLimited,
          status: 429,
          headers: { "retry-after": "17" },
        })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const promise = adapter.createAction(baseInput)
    await expect(promise).rejects.toBeInstanceOf(NotionRateLimitError)
    await expect(promise).rejects.toMatchObject({ retryAfterSeconds: 17 })
  })

  it("reads the wait time from a Headers object on a rate limit error", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({
          code: APIErrorCode.RateLimited,
          status: 429,
          headers: new Headers({ "retry-after": "23" }),
        })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const promise = adapter.createAction(baseInput)
    await expect(promise).rejects.toBeInstanceOf(NotionRateLimitError)
    await expect(promise).rejects.toMatchObject({ retryAfterSeconds: 23 })
  })

  it("translates a validation error into a request error that points at the setup guide", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({
          code: APIErrorCode.ValidationError,
          status: 400,
          message: "Failed to find property with name or id: Priority",
        })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const promise = adapter.createAction(baseInput)
    await expect(promise).rejects.toBeInstanceOf(NotionRequestError)
    await expect(promise).rejects.toThrow(/README/)
  })

  it("does not put Notion's raw message in the public error", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({
          code: APIErrorCode.ValidationError,
          status: 400,
          message: "Failed to find property with name or id: Priority",
        })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const error = await adapter.createAction(baseInput).catch(caught => caught)
    expect(error).toBeInstanceOf(NotionRequestError)
    expect((error as Error).message).not.toContain("Failed to find property")
    expect((error as NotionRequestError).cause).toBeInstanceOf(Error)
  })

  it("never includes the token in an error message", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({
          code: APIErrorCode.ValidationError,
          status: 400,
          message: "Failed to find property with name or id: Priority",
        })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const error = await adapter.createAction(baseInput).catch(caught => caught)
    expect(error).toBeInstanceOf(NotionRequestError)
    expect((error as Error).message).not.toContain(config.notionToken)
  })

  it("translates a timeout into a network error", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw new RequestTimeoutError()
      },
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.createAction(baseInput)).rejects.toBeInstanceOf(
      NotionNetworkError
    )
  })

  it("translates a gateway timeout into a network error", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({ code: APIErrorCode.GatewayTimeout, status: 504 })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.createAction(baseInput)).rejects.toBeInstanceOf(
      NotionNetworkError
    )
  })

  it("does not blame property names for errors that are not validation errors", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({
          code: APIErrorCode.ConflictError,
          status: 409,
          message: "Conflict occurred. Save the page again.",
        })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const error = await adapter.createAction(baseInput).catch(caught => caught)
    expect(error).toBeInstanceOf(NotionRequestError)
    expect((error as Error).message).not.toContain("property names")
    expect((error as NotionRequestError).notionCode).toBe("conflict_error")
  })

  it("carries Notion's own code on a request error", async () => {
    const client = makeFakeClient({
      create: async () => {
        throw notionApiError({
          code: APIErrorCode.ValidationError,
          status: 400,
          message: "Failed to find property with name or id: Priority",
        })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const error = await adapter.createAction(baseInput).catch(caught => caught)
    expect(error).toBeInstanceOf(NotionRequestError)
    expect((error as NotionRequestError).notionCode).toBe("validation_error")
  })

  it("translates a connection failure into a network error and keeps the cause", async () => {
    const failure = new TypeError("fetch failed")
    const client = makeFakeClient({
      create: async () => {
        throw failure
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const promise = adapter.createAction(baseInput)
    await expect(promise).rejects.toBeInstanceOf(NotionNetworkError)
    await expect(promise).rejects.toMatchObject({ cause: failure })
  })
})
