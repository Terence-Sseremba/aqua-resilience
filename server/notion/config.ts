import { NotionCredentialsError } from "./errors.js"
import type { NotionConfig } from "./types.js"

/**
 * Reads NOTION_TOKEN and NOTION_DATA_SOURCE_ID from the environment.
 * Values are trimmed; missing or blank values raise NotionCredentialsError
 * naming the missing variables.
 */
export function loadNotionConfig(env: NodeJS.ProcessEnv = process.env): NotionConfig {
  const notionToken = (env.NOTION_TOKEN ?? "").trim()
  const dataSourceId = (env.NOTION_DATA_SOURCE_ID ?? "").trim()

  const missing: string[] = []
  if (notionToken === "") missing.push("NOTION_TOKEN")
  if (dataSourceId === "") missing.push("NOTION_DATA_SOURCE_ID")

  if (missing.length > 0) {
    throw new NotionCredentialsError(
      `Missing Notion configuration: ${missing.join(" and ")}. Set ${missing.join(
        " and "
      )} in the server environment. See server/notion/README.md.`
    )
  }

  return { notionToken, dataSourceId }
}
