import type {
  ActionPatchFields,
  PreparednessAction,
  PersistedPreparednessAction,
} from "@aquaresilience/shared"

export type {
  ActionPatchFields,
  CreateActionRequest,
  PersistedPreparednessAction,
  PreparednessAction,
} from "@aquaresilience/shared"

/** Priority of a preparedness action, from the shared contract. */
export type ActionPriority = PreparednessAction["priority"]

/** Status of a preparedness action, from the shared contract. */
export type ActionStatus = PreparednessAction["status"]

/** A create input after validation, trimming and defaults. */
export interface NormalizedCreateActionInput {
  title: string
  description: string
  priority: ActionPriority
  status: ActionStatus
  community: string | null
  scenario: string | null
}

/** The change PATCH makes to an action: only the status can change. */
export type UpdateActionChanges = Pick<ActionPatchFields, "status">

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
  actions: PersistedPreparednessAction[]
  nextCursor: string | null
}
