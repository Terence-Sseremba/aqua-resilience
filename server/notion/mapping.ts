import type {
  CreatePageParameters,
  PageObjectResponse,
  QueryDataSourceResponse,
  RichTextItemRequest,
  UpdatePageParameters,
} from "@notionhq/client"
import type { PersistedPreparednessAction } from "@aquaresilience/shared"
import { NotionInvalidInputError, NotionRequestError } from "./errors.js"
import type {
  ActionPriority,
  ActionStatus,
  NormalizedCreateActionInput,
} from "./types.js"

/** Notion property names in the Preparedness Actions data source. */
export const ACTION_PROPERTY_NAMES = [
  "Title",
  "Description",
  "Priority",
  "Status",
  "Community",
  "Scenario",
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

/** The shared contract stores the description as text; absent reads as "". */
function normalizeDescription(value: unknown): string {
  return normalizeOptionalText(value, "description") ?? ""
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
    description: normalizeDescription(record.description),
    priority: normalizeEnumValue(record.priority, PRIORITIES, "priority", "Medium"),
    status: normalizeEnumValue(record.status, STATUSES, "status", "Not started"),
    community: normalizeOptionalText(record.community, "community"),
    scenario: normalizeOptionalText(record.scenario, "scenario"),
  }
}

function textProperty(value: string | null) {
  return {
    type: "rich_text" as const,
    rich_text: value === null || value === "" ? [] : [textItem(value)],
  }
}

/** Maps a normalized create input to the Notion page properties. */
export function toPageProperties(input: NormalizedCreateActionInput): PageProperties {
  return {
    Title: { type: "title", title: [textItem(input.title)] },
    Description: textProperty(input.description),
    Priority: { type: "select", select: { name: input.priority } },
    Status: { type: "select", select: { name: input.status } },
    Community: textProperty(input.community),
    Scenario: textProperty(input.scenario),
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
    throw new NotionInvalidInputError(`The status must be one of: ${STATUSES.join(", ")}.`, {
      field: "status",
    })
  }
  // Membership was just checked against `STATUSES` at runtime.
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

/**
 * Reads a select property that the shared contract cannot represent as
 * missing. A value that is absent or not one of the agreed options throws a
 * clear error naming the action, instead of silently returning a null the
 * contract does not allow.
 */
function readRequiredEnumProperty<T extends string>(
  page: PageObjectResponse,
  propertyName: string,
  allowed: readonly T[]
): T {
  const property = page.properties[propertyName]
  const optionName =
    property !== undefined && property.type === "select" && property.select !== null
      ? property.select.name
      : null
  if (optionName === null || !(allowed as readonly string[]).includes(optionName)) {
    throw new NotionRequestError(
      `Preparedness action ${page.id} has an unsupported ${propertyName} value in Notion. ` +
        `Open it and set ${propertyName} to one of: ${allowed.join(", ")}.`
    )
  }
  // Membership was just checked against `allowed` at runtime.
  return optionName as T
}

/**
 * Maps a Notion page to the shared action contract. A missing title or
 * description reads as an empty string; community and scenario are omitted
 * when absent. Priority and status must be one of the agreed values.
 */
export function fromPageObject(page: PageObjectResponse): PersistedPreparednessAction {
  const titleProperty = page.properties["Title"]
  const title =
    titleProperty !== undefined && titleProperty.type === "title"
      ? titleProperty.title.map(item => item.plain_text).join("")
      : ""
  const action: PersistedPreparednessAction = {
    id: page.id,
    title,
    description: readTextProperty(page, "Description") ?? "",
    priority: readRequiredEnumProperty(page, "Priority", PRIORITIES),
    status: readRequiredEnumProperty(page, "Status", STATUSES),
  }
  const community = readTextProperty(page, "Community")
  if (community !== null) action.community = community
  const scenario = readTextProperty(page, "Scenario")
  if (scenario !== null) action.scenario = scenario
  return action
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
