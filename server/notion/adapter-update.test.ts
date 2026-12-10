import { describe, expect, it } from "vitest"
import { APIErrorCode, RequestTimeoutError } from "@notionhq/client"
import { createNotionAdapter } from "./adapter"
import { NotionActionNotFoundError, NotionInvalidInputError, NotionNetworkError } from "./errors"
import { ACTION_PROPERTY_NAMES } from "./mapping"
import { makeFakeClient, makeNotionPage, notionApiError } from "./test-support"
import type { NotionConfig } from "./types"

const config: NotionConfig = {
  notionToken: "test-token",
  dataSourceId: "11111111111111111111111111111111",
}
const pageId = "22222222-2222-2222-2222-222222222222"

describe("updateAction", () => {
  it("sends only the status and returns the updated action", async () => {
    const client = makeFakeClient({
      update: async () => makeNotionPage({ status: "In progress" }),
    })
    const adapter = createNotionAdapter({ config, client })

    const action = await adapter.updateAction(pageId, { status: "In progress" })

    expect(action).toMatchObject({ id: pageId, status: "In progress" })
    expect(client.updateCalls).toHaveLength(1)
    expect(client.updateCalls[0]).toMatchObject({
      page_id: pageId,
      properties: { Status: { type: "select", select: { name: "In progress" } } },
      filter_properties: [...ACTION_PROPERTY_NAMES],
    })
    expect(Object.keys(client.updateCalls[0]?.properties ?? {})).toEqual(["Status"])
  })

  it("treats an unknown ID as not found", async () => {
    const client = makeFakeClient({
      update: async () => {
        throw notionApiError({ code: APIErrorCode.ObjectNotFound, status: 404 })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.updateAction(pageId, { status: "Done" })
    ).rejects.toBeInstanceOf(NotionActionNotFoundError)
  })

  it("treats a trashed page as not found", async () => {
    const client = makeFakeClient({
      update: async () => makeNotionPage({ inTrash: true }),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.updateAction(pageId, { status: "Done" })
    ).rejects.toBeInstanceOf(NotionActionNotFoundError)
  })

  it("treats a page from another data source as not found", async () => {
    const client = makeFakeClient({
      update: async () =>
        makeNotionPage({ dataSourceId: "99999999-9999-9999-9999-999999999999" }),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.updateAction(pageId, { status: "Done" })
    ).rejects.toBeInstanceOf(NotionActionNotFoundError)
  })

  it("rejects a blank ID before contacting Notion", async () => {
    const client = makeFakeClient({
      update: async () => makeNotionPage({}),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.updateAction("   ", { status: "Done" })).rejects.toBeInstanceOf(
      NotionInvalidInputError
    )
    expect(client.updateCalls).toHaveLength(0)
  })

  it("rejects an unsupported status before contacting Notion", async () => {
    const client = makeFakeClient({
      update: async () => makeNotionPage({}),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.updateAction(pageId, { status: "Paused" as never })
    ).rejects.toMatchObject({ code: "notion_invalid_input", field: "status" })
    expect(client.updateCalls).toHaveLength(0)
  })

  it("translates a timeout into a network error", async () => {
    const client = makeFakeClient({
      update: async () => {
        throw new RequestTimeoutError()
      },
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.updateAction(pageId, { status: "Done" })
    ).rejects.toBeInstanceOf(NotionNetworkError)
  })
})
