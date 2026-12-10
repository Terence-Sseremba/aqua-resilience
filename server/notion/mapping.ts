import type {
  CreatePageParameters,
  PageObjectResponse,
  QueryDataSourceResponse,
  RichTextItemRequest,
  UpdatePageParameters,
} from "@notionhq/client"
import { NotionInvalidInputError } from "./errors"
import type {
  ActionPriority,
  ActionStatus,
  NormalizedCreateActionInput,
  PreparednessAction,
} from "./types"

/** Notion property names in the Preparedness Actions data source. */
export const ACTION_PROPERTY_NAMES = [
  "Title",
  "Description",
  "Priority",
  "Status",
  "Community/Scenario",
] as const

/** Allowed Priority select options. */
export const PRIORITIES = ["High", "Medium", "Low"] as const

/** Allowed Status select options. */
export const STATUSES = ["Not started", "In progress", "Done"] as const

/** Notion's limit for title and rich text values. */
export const TEXT_LIMIT = 2000

/** The `properties` object of a Notion create-page request. */
type PageProperties = NonNullable<CreatePageParameters["properties"]>

function textItem(content: string): RichTextItemRequest {
  return { type: "text", text: { content } }
}

function normalizeRequiredText(value: unknown, field: string): string {
  if (typeof value !== "string") {
    throw new NotionInvalidInputError(`The ${field} is required and must be text.`, { field })
  }
  const trimmed = value.trim()
  if (trimmed === "") {
    throw new NotionInvalidInputError(`The ${field} is required and must not be blank.`, { field })
  }
  if (trimmed.length > TEXT_LIMIT) {
    throw new NotionInvalidInputError(
      `The ${field} must be at most ${TEXT_LIMIT} characters.`,
      { field }
    )
  }
  return trimmed
}

function normalizeOptionalText(value: unknown, field: string): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== "string") {
    throw new NotionInvalidInputError(`The ${field} must be text.`, { field })
  }
  const trimmed = value.trim()
  if (trimmed === "") return null
  if (trimmed.length > TEXT_LIMIT) {
    throw new NotionInvalidInputError(
      `The ${field} must be at most ${TEXT_LIMIT} characters.`,
      { field }
    )
  }
  return trimmed
}

function normalizeEnumValue<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
  fallback: T
): T {
  if (value === undefined || value === null) return fallback
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    throw new NotionInvalidInputError(
      `The ${field} must be one of: ${allowed.join(", ")}.`,
      { field }
    )
  }
  // Membership was just checked against `allowed` at runtime.
  return value as T
}

/**
 * Validates a create input at runtime (callers may pass parsed JSON),
 * trims text, applies the defaults, and returns the normalized input.
 */
export function normalizeCreateActionInput(input: unknown): NormalizedCreateActionInput {
  if (typeof input !== "object" || input === null) {
    throw new NotionInvalidInputError("The action must be an object.", { field: "action" })
  }
  const record = input as Record<string, unknown>
  return {
    title: normalizeRequiredText(record.title, "title"),
    description: normalizeOptionalText(record.description, "description"),
    priority: normalizeEnumValue(record.priority, PRIORITIES, "priority", "Medium"),
    status: normalizeEnumValue(record.status, STATUSES, "status", "Not started"),
    communityScenario: normalizeOptionalText(
      record.communityScenario,
      "communityScenario"
    ),
  }
}

/** Maps a normalized create input to the Notion page properties. */
export function toPageProperties(input: NormalizedCreateActionInput): PageProperties {
  return {
    Title: { type: "title", title: [textItem(input.title)] },
    Description: {
      type: "rich_text",
      rich_text: input.description === null ? [] : [textItem(input.description)],
    },
    Priority: { type: "select", select: { name: input.priority } },
    Status: { type: "select", select: { name: input.status } },
    "Community/Scenario": {
      type: "rich_text",
      rich_text: input.communityScenario === null ? [] : [textItem(input.communityScenario)],
    },
  }
}

/** The `properties` object of a Notion update-page request. */
type UpdatePageProperties = NonNullable<UpdatePageParameters["properties"]>

/**
 * Validates a status value passed at runtime. Unlike on create, a status
 * change must be one of the supported values.
 */
export function normalizeStatus(value: unknown): ActionStatus {
  if (typeof value !== "string" || !(STATUSES as readonly string[]).includes(value)) {
    throw new NotionInvalidInputError(
      `The status must be one of: ${STATUSES.join(", ")}.`,
      { field: "status" }
    )
  }
  return value as ActionStatus
}

/** Maps a status change to the one Notion property it updates. */
export function toStatusProperties(status: ActionStatus): UpdatePageProperties {
  return { Status: { type: "select", select: { name: status } } }
}

function richTextToPlainText(items: ReadonlyArray<{ plain_text: string }>): string | null {
  const text = items.map(item => item.plain_text).join("")
  return text === "" ? null : text
}

function readTextProperty(page: PageObjectResponse, propertyName: string): string | null {
  const property = page.properties[propertyName]
  if (property === undefined || property.type !== "rich_text") return null
  return richTextToPlainText(property.rich_text)
}

function readEnumProperty<T extends string>(
  page: PageObjectResponse,
  propertyName: string,
  allowed: readonly T[]
): T | null {
  const property = page.properties[propertyName]
  if (property === undefined || property.type !== "select") return null
  const optionName = property.select === null ? null : property.select.name
  if (optionName === null || !(allowed as readonly string[]).includes(optionName)) {
    return null
  }
  // Membership was just checked against `allowed` at runtime.
  return optionName as T
}

/**
 * Maps a Notion page to an action. A priority or status that is missing or
 * not one of the supported values becomes null, so one unusual row never
 * breaks the whole list.
 */
export function fromPageObject(page: PageObjectResponse): PreparednessAction {
  const titleProperty = page.properties["Title"]
  const title =
    titleProperty !== undefined && titleProperty.type === "title"
      ? titleProperty.title.map(item => item.plain_text).join("")
      : ""
  return {
    id: page.id,
    title,
    description: readTextProperty(page, "Description"),
    priority: readEnumProperty(page, "Priority", PRIORITIES),
    status: readEnumProperty(page, "Status", STATUSES),
    communityScenario: readTextProperty(page, "Community/Scenario"),
  }
}

/**
 * True when a query or retrieve result is a full page object. Results can
 * also be partial pages (only an ID) or data source objects; those are not
 * actions.
 */
export function isFullPageObject(
  result: QueryDataSourceResponse["results"][number]
): result is PageObjectResponse {
  return result.object === "page" && "properties" in result
}

/** Compares two Notion IDs ignoring dashes and case. */
export function sameNotionId(left: string, right: string): boolean {
  return (
    left.toLowerCase().replaceAll("-", "") === right.toLowerCase().replaceAll("-", "")
  )
}
