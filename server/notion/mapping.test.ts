import { describe, expect, it } from "vitest"
import type { PageObjectResponse } from "@notionhq/client"
import { NotionInvalidInputError } from "./errors"
import {
  ACTION_PROPERTY_NAMES,
  fromPageObject,
  isFullPageObject,
  normalizeCreateActionInput,
  sameNotionId,
  toPageProperties,
} from "./mapping"

describe("normalizeCreateActionInput", () => {
  it("keeps a complete input and trims the title", () => {
    expect(
      normalizeCreateActionInput({
        title: "  Check rainwater harvesting  ",
        description: " Before the dry season ",
        priority: "High",
        status: "In progress",
        communityScenario: "Bwaise",
      })
    ).toEqual({
      title: "Check rainwater harvesting",
      description: "Before the dry season",
      priority: "High",
      status: "In progress",
      communityScenario: "Bwaise",
    })
  })

  it("applies the defaults when priority and status are omitted", () => {
    expect(normalizeCreateActionInput({ title: "Buy filters" })).toEqual({
      title: "Buy filters",
      description: null,
      priority: "Medium",
      status: "Not started",
      communityScenario: null,
    })
  })

  it("treats blank optional text as absent", () => {
    expect(
      normalizeCreateActionInput({ title: "Buy filters", description: "   " })
    ).toMatchObject({ description: null })
  })

  it("rejects a blank title", () => {
    expect(() => normalizeCreateActionInput({ title: "   " })).toThrow(
      NotionInvalidInputError
    )
    try {
      normalizeCreateActionInput({ title: "   " })
    } catch (error) {
      expect((error as NotionInvalidInputError).field).toBe("title")
    }
  })

  it("rejects a title that is too long", () => {
    expect(() => normalizeCreateActionInput({ title: "x".repeat(2001) })).toThrow(
      NotionInvalidInputError
    )
  })

  it("rejects a description that is too long", () => {
    expect(() =>
      normalizeCreateActionInput({ title: "ok", description: "x".repeat(2001) })
    ).toThrow(NotionInvalidInputError)
  })

  it("rejects an unknown priority", () => {
    expect(() =>
      normalizeCreateActionInput({ title: "ok", priority: "Urgent" })
    ).toThrow(NotionInvalidInputError)
    try {
      normalizeCreateActionInput({ title: "ok", priority: "Urgent" })
    } catch (error) {
      expect((error as NotionInvalidInputError).field).toBe("priority")
    }
  })

  it("rejects an unknown status", () => {
    expect(() =>
      normalizeCreateActionInput({ title: "ok", status: "Finished" })
    ).toThrow(NotionInvalidInputError)
  })

  it("rejects a non-object input", () => {
    expect(() => normalizeCreateActionInput("nope")).toThrow(NotionInvalidInputError)
  })
})

describe("toPageProperties", () => {
  it("maps every field to the Notion property names", () => {
    const properties = toPageProperties({
      title: "Check rainwater harvesting",
      description: "Before the dry season",
      priority: "High",
      status: "In progress",
      communityScenario: "Bwaise",
    })

    expect(properties).toEqual({
      Title: { type: "title", title: [{ type: "text", text: { content: "Check rainwater harvesting" } }] },
      Description: { type: "rich_text", rich_text: [{ type: "text", text: { content: "Before the dry season" } }] },
      Priority: { type: "select", select: { name: "High" } },
      Status: { type: "select", select: { name: "In progress" } },
      "Community/Scenario": { type: "rich_text", rich_text: [{ type: "text", text: { content: "Bwaise" } }] },
    })
  })

  it("sends empty text for absent optional fields", () => {
    const properties = toPageProperties({
      title: "Buy filters",
      description: null,
      priority: "Medium",
      status: "Not started",
      communityScenario: null,
    })

    expect(properties.Description).toEqual({ type: "rich_text", rich_text: [] })
    expect(properties["Community/Scenario"]).toEqual({ type: "rich_text", rich_text: [] })
  })

  it("lists the five Notion property names", () => {
    expect([...ACTION_PROPERTY_NAMES]).toEqual([
      "Title",
      "Description",
      "Priority",
      "Status",
      "Community/Scenario",
    ])
  })
})

function makePage(args: {
  id?: string
  title?: string
  description?: string | null
  priority?: string | null
  status?: string | null
  communityScenario?: string | null
}): PageObjectResponse {
  const text = (content: string) => ({
    type: "text" as const,
    text: { content, link: null },
    annotations: {
      bold: false,
      italic: false,
      strikethrough: false,
      underline: false,
      code: false,
      color: "default" as const,
    },
    plain_text: content,
    href: null,
  })
  const select = (name: string) => ({
    id: `select-${name}`,
    name,
    color: "default" as const,
    description: null,
  })
  return {
    object: "page",
    id: args.id ?? "22222222-2222-2222-2222-222222222222",
    created_time: "2026-12-10T18:00:00.000Z",
    last_edited_time: "2026-12-10T18:00:00.000Z",
    in_trash: false,
    archived: false,
    is_archived: false,
    is_locked: false,
    url: "https://www.notion.so/222222222222",
    public_url: null,
    parent: {
      type: "data_source_id",
      data_source_id: "11111111-1111-1111-1111-111111111111",
      database_id: "33333333-3333-3333-3333-333333333333",
    },
    properties: {
      Title: {
        id: "title",
        type: "title",
        title: [text(args.title ?? "Test action")],
      },
      Description: {
        id: "desc",
        type: "rich_text",
        rich_text: args.description === null || args.description === undefined ? [] : [text(args.description)],
      },
      Priority: {
        id: "prio",
        type: "select",
        select: args.priority ? select(args.priority) : null,
      },
      Status: {
        id: "stat",
        type: "select",
        select: args.status ? select(args.status) : null,
      },
      "Community/Scenario": {
        id: "comm",
        type: "rich_text",
        rich_text: args.communityScenario === null || args.communityScenario === undefined ? [] : [text(args.communityScenario)],
      },
    },
    icon: null,
    cover: null,
    created_by: { id: "44444444-4444-4444-4444-444444444444", object: "user" },
    last_edited_by: { id: "44444444-4444-4444-4444-444444444444", object: "user" },
  }
}

describe("fromPageObject", () => {
  it("maps a complete page to an action", () => {
    expect(
      fromPageObject(
        makePage({
          title: "Check rainwater harvesting",
          description: "Before the dry season",
          priority: "High",
          status: "In progress",
          communityScenario: "Bwaise",
        })
      )
    ).toEqual({
      id: "22222222-2222-2222-2222-222222222222",
      title: "Check rainwater harvesting",
      description: "Before the dry season",
      priority: "High",
      status: "In progress",
      communityScenario: "Bwaise",
    })
  })

  it("returns null for missing or unsupported priority and status values", () => {
    const action = fromPageObject(
      makePage({ priority: "Urgent", status: null, description: null, communityScenario: null })
    )
    expect(action.priority).toBeNull()
    expect(action.status).toBeNull()
    expect(action.description).toBeNull()
    expect(action.communityScenario).toBeNull()
  })
})

describe("isFullPageObject", () => {
  it("accepts a page with properties", () => {
    expect(isFullPageObject(makePage({}))).toBe(true)
  })

  it("rejects a partial page that has only an ID", () => {
    expect(isFullPageObject({ object: "page", id: "22222222-2222-2222-2222-222222222222" })).toBe(false)
  })

  it("rejects a data source object", () => {
    expect(
      isFullPageObject({
        object: "data_source",
        id: "11111111-1111-1111-1111-111111111111",
        properties: {},
      })
    ).toBe(false)
  })
})

describe("sameNotionId", () => {
  it("matches IDs with different dash formats and case", () => {
    expect(sameNotionId("11111111111111111111111111111111", "11111111-1111-1111-1111-111111111111")).toBe(true)
    expect(sameNotionId("11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222")).toBe(false)
  })
})
