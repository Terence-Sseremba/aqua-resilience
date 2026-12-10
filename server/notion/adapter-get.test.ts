import { describe, expect, it } from "vitest"
import { APIErrorCode, RequestTimeoutError } from "@notionhq/client"
import { createNotionAdapter } from "./adapter.js"
import {
  NotionActionNotFoundError,
  NotionInvalidInputError,
  NotionNetworkError,
  NotionRequestError,
} from "./errors.js"
import { ACTION_PROPERTY_NAMES } from "./mapping.js"
import { makeFakeClient, makeNotionPage, notionApiError } from "./test-support.js"
import type { NotionConfig } from "./types.js"

const config: NotionConfig = {
  notionToken: "test-token",
  dataSourceId: "11111111111111111111111111111111",
}

describe("getAction", () => {
  it("returns the mapped action and asks for all six properties", async () => {
    const client = makeFakeClient({
      retrieve: async () =>
        makeNotionPage({
          title: "Check rainwater harvesting",
          priority: "High",
          status: "In progress",
        }),
    })
    const adapter = createNotionAdapter({ config, client })

    const action = await adapter.getAction("22222222-2222-2222-2222-222222222222")

    expect(action).toMatchObject({
      id: "22222222-2222-2222-2222-222222222222",
      title: "Check rainwater harvesting",
      priority: "High",
      status: "In progress",
    })
    expect(client.retrieveCalls).toHaveLength(1)
    expect(client.retrieveCalls[0]).toMatchObject({
      page_id: "22222222-2222-2222-2222-222222222222",
      filter_properties: [...ACTION_PROPERTY_NAMES],
    })
  })

  it("matches the data source ID with or without dashes", async () => {
    const client = makeFakeClient({
      retrieve: async () => makeNotionPage({}),
    })
    const adapter = createNotionAdapter({ config, client })

    const action = await adapter.getAction("22222222-2222-2222-2222-222222222222")
    expect(action.id).toBe("22222222-2222-2222-2222-222222222222")
  })

  it("rejects a blank ID before contacting Notion", async () => {
    const client = makeFakeClient({ retrieve: async () => makeNotionPage({}) })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.getAction("   ")).rejects.toBeInstanceOf(NotionInvalidInputError)
    expect(client.retrieveCalls).toHaveLength(0)
  })

  it("treats an unknown ID as not found", async () => {
    const client = makeFakeClient({
      retrieve: async () => {
        throw notionApiError({ code: APIErrorCode.ObjectNotFound, status: 404 })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.getAction("22222222-2222-2222-2222-222222222222")
    ).rejects.toBeInstanceOf(NotionActionNotFoundError)
  })

  it("treats a page from a different data source as not found", async () => {
    const client = makeFakeClient({
      retrieve: async () =>
        makeNotionPage({ dataSourceId: "99999999-9999-9999-9999-999999999999" }),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.getAction("22222222-2222-2222-2222-222222222222")
    ).rejects.toBeInstanceOf(NotionActionNotFoundError)
  })

  it("treats a partial page as not found", async () => {
    const client = makeFakeClient({
      retrieve: async () => ({ object: "page", id: "22222222-2222-2222-2222-222222222222" }),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.getAction("22222222-2222-2222-2222-222222222222")
    ).rejects.toBeInstanceOf(NotionActionNotFoundError)
  })

  it("treats a trashed page as not found", async () => {
    const client = makeFakeClient({
      retrieve: async () => makeNotionPage({ inTrash: true }),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.getAction("22222222-2222-2222-2222-222222222222")
    ).rejects.toBeInstanceOf(NotionActionNotFoundError)
  })

  it("reports a validation error without blaming property names", async () => {
    const client = makeFakeClient({
      retrieve: async () => {
        throw notionApiError({
          code: APIErrorCode.ValidationError,
          status: 400,
          message: "path failed validation: page_id should be a valid uuid",
        })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    const error = await adapter.getAction("not-a-uuid").catch(caught => caught)
    expect(error).toBeInstanceOf(NotionRequestError)
    expect((error as Error).message).not.toContain("property names")
  })

  it("translates a timeout into a network error", async () => {
    const client = makeFakeClient({
      retrieve: async () => {
        throw new RequestTimeoutError()
      },
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.getAction("22222222-2222-2222-2222-222222222222")
    ).rejects.toBeInstanceOf(NotionNetworkError)
  })
})
