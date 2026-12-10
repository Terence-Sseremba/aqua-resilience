import { describe, expect, it } from "vitest"
import {
  APIErrorCode,
  type QueryDataSourceResponse,
} from "@notionhq/client"
import { createNotionAdapter } from "./adapter.js"
import { NotionInvalidInputError, NotionPermissionError } from "./errors.js"
import { ACTION_PROPERTY_NAMES } from "./mapping.js"
import { makeFakeClient, makeNotionPage, notionApiError } from "./test-support.js"
import type { NotionConfig } from "./types.js"

const config: NotionConfig = {
  notionToken: "test-token",
  dataSourceId: "11111111-1111-1111-1111-111111111111",
}

const pageOrDataSourceList = (
  results: QueryDataSourceResponse["results"],
  next: { has_more: boolean; next_cursor: string | null }
): QueryDataSourceResponse => ({
  type: "page_or_data_source",
  page_or_data_source: {},
  object: "list",
  ...next,
  results,
})

describe("listActions", () => {
  it("returns the mapped actions and the cursor for the next page", async () => {
    const client = makeFakeClient({
      query: async () =>
        pageOrDataSourceList(
          [
            makeNotionPage({ title: "First", priority: "High" }),
            makeNotionPage({ id: "99999999-9999-9999-9999-999999999999", title: "Second" }),
          ],
          { has_more: true, next_cursor: "cursor-2" }
        ),
    })
    const adapter = createNotionAdapter({ config, client })

    const page = await adapter.listActions()

    expect(page.actions).toHaveLength(2)
    expect(page.actions[0]).toMatchObject({ title: "First", priority: "High" })
    expect(page.actions[1]).toMatchObject({ title: "Second" })
    expect(page.nextCursor).toBe("cursor-2")
  })

  it("reports null as the cursor on the last page", async () => {
    const client = makeFakeClient({
      query: async () => pageOrDataSourceList([], { has_more: false, next_cursor: null }),
    })
    const adapter = createNotionAdapter({ config, client })

    expect(await adapter.listActions()).toMatchObject({ actions: [], nextCursor: null })
  })

  it("sends the sort order, all six property names, the page size and the cursor", async () => {
    const client = makeFakeClient({
      query: async () => pageOrDataSourceList([], { has_more: false, next_cursor: null }),
    })
    const adapter = createNotionAdapter({ config, client })

    await adapter.listActions({ pageSize: 5, startCursor: "cursor-1" })

    expect(client.queryCalls).toHaveLength(1)
    expect(client.queryCalls[0]).toMatchObject({
      data_source_id: config.dataSourceId,
      page_size: 5,
      start_cursor: "cursor-1",
      sorts: [{ timestamp: "created_time", direction: "descending" }],
      result_type: "page",
      filter_properties: [...ACTION_PROPERTY_NAMES],
    })
  })

  it("defaults the page size to 100", async () => {
    const client = makeFakeClient({
      query: async () => pageOrDataSourceList([], { has_more: false, next_cursor: null }),
    })
    const adapter = createNotionAdapter({ config, client })

    await adapter.listActions()

    expect(client.queryCalls[0]).toMatchObject({ page_size: 100 })
  })

  it("skips results that are not full pages", async () => {
    const client = makeFakeClient({
      query: async () =>
        pageOrDataSourceList(
          [
            { object: "page", id: "55555555-5555-5555-5555-555555555555" },
            { object: "data_source", id: "66666666-6666-6666-6666-666666666666", properties: {} },
            makeNotionPage({ title: "Real action" }),
          ],
          { has_more: false, next_cursor: null }
        ),
    })
    const adapter = createNotionAdapter({ config, client })

    const page = await adapter.listActions()

    expect(page.actions).toHaveLength(1)
    expect(page.actions[0]?.title).toBe("Real action")
  })

  it("rejects a page size outside 1 to 100 before contacting Notion", async () => {
    const client = makeFakeClient({
      query: async () => pageOrDataSourceList([], { has_more: false, next_cursor: null }),
    })
    const adapter = createNotionAdapter({ config, client })

    for (const pageSize of [0, 101, 2.5]) {
      await expect(adapter.listActions({ pageSize })).rejects.toBeInstanceOf(
        NotionInvalidInputError
      )
    }
    expect(client.queryCalls).toHaveLength(0)
  })

  it("translates a missing data source into a permission error", async () => {
    const client = makeFakeClient({
      query: async () => {
        throw notionApiError({ code: APIErrorCode.ObjectNotFound, status: 404 })
      },
    })
    const adapter = createNotionAdapter({ config, client })

    await expect(adapter.listActions()).rejects.toBeInstanceOf(NotionPermissionError)
  })
})
