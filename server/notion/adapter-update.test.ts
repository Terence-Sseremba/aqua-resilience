import { describe, expect, it } from "vitest"
import { APIErrorCode, RequestTimeoutError } from "@notionhq/client"
import { createNotionAdapter } from "./adapter.js"
import { NotionActionNotFoundError, NotionInvalidInputError, NotionNetworkError } from "./errors.js"
import { ACTION_PROPERTY_NAMES } from "./mapping.js"
import { makeFakeClient, makeNotionPage, notionApiError } from "./test-support.js"
import type { NotionConfig } from "./types.js"

const config: NotionConfig = {
  notionToken: "test-token",
  dataSourceId: "11111111111111111111111111111111",
}
const pageId = "22222222-2222-2222-2222-222222222222"

describe("updateAction", () => {
  it("sends only the status and returns the updated action", async () => {
    const client = makeFakeClient({
      retrieve: async () => makeNotionPage({ status: "Not started" }),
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

  it("checks that the action exists in the data source before updating it", async () => {
    const client = makeFakeClient({
      retrieve: async () => makeNotionPage({}),
      update: async () => makeNotionPage({ status: "Done" }),
    })
    const adapter = createNotionAdapter({ config, client })

    await adapter.updateAction(pageId, { status: "Done" })

    expect(client.retrieveCalls).toHaveLength(1)
    expect(client.retrieveCalls[0]).toMatchObject({ page_id: pageId })
  })

  it("treats an unknown ID as not found", async () => {
    const client = makeFakeClient({
      retrieve: async () => {
        throw notionApiError({ code: APIErrorCode.ObjectNotFound, status: 404 })
      },
      update: async () => makeNotionPage({}),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.updateAction(pageId, { status: "Done" })
    ).rejects.toBeInstanceOf(NotionActionNotFoundError)
    expect(client.updateCalls).toHaveLength(0)
  })

  it("does not update a page outside the data source", async () => {
    const client = makeFakeClient({
      retrieve: async () =>
        makeNotionPage({ dataSourceId: "99999999-9999-9999-9999-999999999999" }),
      update: async () => makeNotionPage({ status: "Done" }),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.updateAction(pageId, { status: "Done" })
    ).rejects.toBeInstanceOf(NotionActionNotFoundError)
    expect(client.updateCalls).toHaveLength(0)
  })

  it("does not update a page in the trash", async () => {
    const client = makeFakeClient({
      retrieve: async () => makeNotionPage({ inTrash: true }),
      update: async () => makeNotionPage({ status: "Done" }),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.updateAction(pageId, { status: "Done" })
    ).rejects.toBeInstanceOf(NotionActionNotFoundError)
    expect(client.updateCalls).toHaveLength(0)
  })

  it("treats a trashed page returned by the update as not found", async () => {
    const client = makeFakeClient({
      retrieve: async () => makeNotionPage({}),
      update: async () => makeNotionPage({ inTrash: true }),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.updateAction(pageId, { status: "Done" })
    ).rejects.toBeInstanceOf(NotionActionNotFoundError)
  })

  it("rejects a blank ID before contacting Notion", async () => {
    const client = makeFakeClient({
      retrieve: async () => makeNotionPage({}),
      update: async () => makeNotionPage({}),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.updateAction("   ", { status: "Done" })).rejects.toBeInstanceOf(
      NotionInvalidInputError
    )
    expect(client.retrieveCalls).toHaveLength(0)
    expect(client.updateCalls).toHaveLength(0)
  })

  it("rejects an unsupported status before contacting Notion", async () => {
    const client = makeFakeClient({
      retrieve: async () => makeNotionPage({}),
      update: async () => makeNotionPage({}),
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(
      adapter.updateAction(pageId, { status: "Paused" as never })
    ).rejects.toMatchObject({ code: "notion_invalid_input", field: "status" })
    expect(client.retrieveCalls).toHaveLength(0)
    expect(client.updateCalls).toHaveLength(0)
  })

  it("translates a timeout into a network error", async () => {
    const client = makeFakeClient({
      retrieve: async () => makeNotionPage({}),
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
