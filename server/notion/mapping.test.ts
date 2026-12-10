import { describe, expect, it } from "vitest"
import { NotionInvalidInputError } from "./errors"
import {
  ACTION_PROPERTY_NAMES,
  normalizeCreateActionInput,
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
