import { describe, expect, it } from "vitest"
import { loadNotionConfig } from "./config.js"
import { NotionCredentialsError } from "./errors.js"

const env = (values: Record<string, string>): NodeJS.ProcessEnv =>
  values as NodeJS.ProcessEnv

describe("loadNotionConfig", () => {
  it("reads both settings", () => {
    expect(
      loadNotionConfig(env({ NOTION_TOKEN: "secret-token", NOTION_DATA_SOURCE_ID: "abc123" }))
    ).toEqual({ notionToken: "secret-token", dataSourceId: "abc123" })
  })

  it("names the missing variable when the token is absent", () => {
    expect(() => loadNotionConfig(env({ NOTION_DATA_SOURCE_ID: "abc123" }))).toThrow(
      NotionCredentialsError
    )
    try {
      loadNotionConfig(env({ NOTION_DATA_SOURCE_ID: "abc123" }))
    } catch (error) {
      expect((error as Error).message).toContain("NOTION_TOKEN")
      expect((error as Error).message).not.toContain("NOTION_DATA_SOURCE_ID")
    }
  })

  it("names the missing variable when the data source ID is absent", () => {
    expect(() => loadNotionConfig(env({ NOTION_TOKEN: "secret-token" }))).toThrow(
      NotionCredentialsError
    )
    try {
      loadNotionConfig(env({ NOTION_TOKEN: "secret-token" }))
    } catch (error) {
      expect((error as Error).message).toContain("NOTION_DATA_SOURCE_ID")
    }
  })

  it("treats blank values as missing", () => {
    expect(() =>
      loadNotionConfig(env({ NOTION_TOKEN: "   ", NOTION_DATA_SOURCE_ID: "abc123" }))
    ).toThrow(NotionCredentialsError)
  })

  it("trims surrounding whitespace", () => {
    expect(
      loadNotionConfig(env({ NOTION_TOKEN: " secret ", NOTION_DATA_SOURCE_ID: " abc " }))
    ).toEqual({ notionToken: "secret", dataSourceId: "abc" })
  })
})
