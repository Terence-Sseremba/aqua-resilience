import { describe, expect, it } from "vitest"
import { NotionInvalidInputError, NotionRequestError } from "./errors.js"
import {
  ACTION_PROPERTY_NAMES,
  fromPageObject,
  isFullPageObject,
  normalizeCreateActionInput,
  sameNotionId,
  toPageProperties,
} from "./mapping.js"
import { makeNotionPage } from "./test-support.js"

describe("normalizeCreateActionInput", () => {
  it("keeps a complete input and trims the text fields", () => {
    expect(
      normalizeCreateActionInput({
        title: "  Check rainwater harvesting  ",
        description: " Before the dry season ",
        priority: "High",
        status: "In progress",
        community: " Bwaise ",
        scenario: " Dry season ",
      })
    ).toEqual({
      title: "Check rainwater harvesting",
      description: "Before the dry season",
      priority: "High",
      status: "In progress",
      community: "Bwaise",
      scenario: "Dry season",
    })
  })

  it("applies the defaults when priority, status and description are omitted", () => {
    expect(normalizeCreateActionInput({ title: "Buy filters" })).toEqual({
      title: "Buy filters",
      description: "",
      priority: "Medium",
      status: "Not started",
      community: null,
      scenario: null,
    })
  })

  it("treats blank optional text as absent", () => {
    expect(
      normalizeCreateActionInput({
        title: "Buy filters",
        description: "   ",
        community: "  ",
        scenario: "",
      })
    ).toMatchObject({ description: "", community: null, scenario: null })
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

  it("rejects a community or scenario that is too long", () => {
    expect(() =>
      normalizeCreateActionInput({ title: "ok", community: "x".repeat(2001) })
    ).toThrow(NotionInvalidInputError)
    expect(() =>
      normalizeCreateActionInput({ title: "ok", scenario: "x".repeat(2001) })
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
      community: "Bwaise",
      scenario: "Dry season",
    })

    expect(properties).toEqual({
      Title: { type: "title", title: [{ type: "text", text: { content: "Check rainwater harvesting" } }] },
      Description: { type: "rich_text", rich_text: [{ type: "text", text: { content: "Before the dry season" } }] },
      Priority: { type: "select", select: { name: "High" } },
      Status: { type: "select", select: { name: "In progress" } },
      Community: { type: "rich_text", rich_text: [{ type: "text", text: { content: "Bwaise" } }] },
      Scenario: { type: "rich_text", rich_text: [{ type: "text", text: { content: "Dry season" } }] },
    })
  })

  it("sends empty text for absent optional fields", () => {
    const properties = toPageProperties({
      title: "Buy filters",
      description: "",
      priority: "Medium",
      status: "Not started",
      community: null,
      scenario: null,
    })

    expect(properties.Description).toEqual({ type: "rich_text", rich_text: [] })
    expect(properties.Community).toEqual({ type: "rich_text", rich_text: [] })
    expect(properties.Scenario).toEqual({ type: "rich_text", rich_text: [] })
  })

  it("lists the six Notion property names", () => {
    expect([...ACTION_PROPERTY_NAMES]).toEqual([
      "Title",
      "Description",
      "Priority",
      "Status",
      "Community",
      "Scenario",
    ])
  })
})

describe("fromPageObject", () => {
  it("maps a complete page to the shared action contract", () => {
    expect(
      fromPageObject(
        makeNotionPage({
          title: "Check rainwater harvesting",
          description: "Before the dry season",
          priority: "High",
          status: "In progress",
          community: "Bwaise",
          scenario: "Dry season",
        })
      )
    ).toEqual({
      id: "22222222-2222-2222-2222-222222222222",
      title: "Check rainwater harvesting",
      description: "Before the dry season",
      priority: "High",
      status: "In progress",
      community: "Bwaise",
      scenario: "Dry season",
    })
  })

  it("reads a missing description as an empty string", () => {
    expect(fromPageObject(makeNotionPage({ description: null })).description).toBe("")
  })

  it("omits community and scenario when they are absent", () => {
    const action = fromPageObject(makeNotionPage({ community: null, scenario: null }))
    expect(action).not.toHaveProperty("community")
    expect(action).not.toHaveProperty("scenario")
  })

  it("throws a clear error when the stored priority is missing", () => {
    const page = makeNotionPage({ priority: null })
    expect(() => fromPageObject(page)).toThrow(NotionRequestError)
    expect(() => fromPageObject(page)).toThrow(/22222222-2222-2222-2222-222222222222/)
    expect(() => fromPageObject(page)).toThrow(/Priority/)
    expect(() => fromPageObject(page)).toThrow(/unsupported/)
  })

  it("throws a clear error when the stored status is not an agreed value", () => {
    const page = makeNotionPage({ status: "Finished" })
    expect(() => fromPageObject(page)).toThrow(NotionRequestError)
    expect(() => fromPageObject(page)).toThrow(/Status/)
  })
})

describe("isFullPageObject", () => {
  it("accepts a page with properties", () => {
    expect(isFullPageObject(makeNotionPage({}))).toBe(true)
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
