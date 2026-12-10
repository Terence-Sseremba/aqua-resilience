/** Priority of a preparedness action, matching the Notion select options. */
export type ActionPriority = "High" | "Medium" | "Low"

/** Status of a preparedness action, matching the Notion select options. */
export type ActionStatus = "Not started" | "In progress" | "Done"

/** A preparedness action as it is stored in Notion. */
export interface PreparednessAction {
  /** Notion page ID, with dashes. */
  id: string
  title: string
  description: string | null
  priority: ActionPriority | null
  status: ActionStatus | null
  communityScenario: string | null
}

/**
 * Input for creating a preparedness action. The title is required; everything
 * else is optional and gets a default on create (Priority Medium, Status Not
 * started). Values are validated at runtime so callers may pass parsed JSON.
 */
export interface CreatePreparednessActionInput {
  title: string
  description?: string | null
  priority?: ActionPriority | null
  status?: ActionStatus | null
  communityScenario?: string | null
}

/** A create input after validation, trimming and defaults. */
export interface NormalizedCreateActionInput {
  title: string
  description: string | null
  priority: ActionPriority
  status: ActionStatus
  communityScenario: string | null
}

/** The change PATCH makes to an action: only the status can change. */
export interface UpdateActionChanges {
  status: ActionStatus
}

/** Server-side Notion settings. */
export interface NotionConfig {
  notionToken: string
  dataSourceId: string
}

/** Options for listing actions, one page at a time. */
export interface ListActionsOptions {
  /** Whole number from 1 to 100. Defaults to 100. */
  pageSize?: number
  /** Cursor from a previous ActionPage. */
  startCursor?: string
}

/** One page of actions. `nextCursor` is null on the last page. */
export interface ActionPage {
  actions: PreparednessAction[]
  nextCursor: string | null
}
