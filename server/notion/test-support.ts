import {
  APIErrorCode,
  APIResponseError,
  type CreatePageParameters,
  type CreatePageResponse,
  type GetPageParameters,
  type GetPageResponse,
  type PageObjectResponse,
  type QueryDataSourceParameters,
  type QueryDataSourceResponse,
  type UpdatePageParameters,
  type UpdatePageResponse,
} from "@notionhq/client"
import type { NotionClientLike } from "./adapter.js"

/**
 * Builds a full Notion page object with the six action properties. Priority
 * and status default to valid values because the shared contract cannot
 * represent a missing one; pass an explicit null or an unknown string to
 * simulate a row the adapter must reject.
 */
export function makeNotionPage(args: {
  id?: string
  title?: string
  description?: string | null
  priority?: string | null
  status?: string | null
  community?: string | null
  scenario?: string | null
  dataSourceId?: string
  inTrash?: boolean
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
  const richText = (value: string | null | undefined) =>
    value === null || value === undefined ? [] : [text(value)]
  return {
    object: "page",
    id: args.id ?? "22222222-2222-2222-2222-222222222222",
    created_time: "2026-12-10T18:00:00.000Z",
    last_edited_time: "2026-12-10T18:00:00.000Z",
    in_trash: args.inTrash ?? false,
    archived: args.inTrash ?? false,
    is_archived: args.inTrash ?? false,
    is_locked: false,
    url: "https://www.notion.so/222222222222",
    public_url: null,
    parent: {
      type: "data_source_id",
      data_source_id: args.dataSourceId ?? "11111111-1111-1111-1111-111111111111",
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
        rich_text: richText(args.description),
      },
      Priority: {
        id: "prio",
        type: "select",
        select:
          args.priority === undefined
            ? select("Medium")
            : args.priority === null
              ? null
              : select(args.priority),
      },
      Status: {
        id: "stat",
        type: "select",
        select:
          args.status === undefined
            ? select("Not started")
            : args.status === null
              ? null
              : select(args.status),
      },
      Community: {
        id: "comm",
        type: "rich_text",
        rich_text: richText(args.community),
      },
      Scenario: {
        id: "scen",
        type: "rich_text",
        rich_text: richText(args.scenario),
      },
    },
    icon: null,
    cover: null,
    created_by: { id: "44444444-4444-4444-4444-444444444444", object: "user" },
    last_edited_by: { id: "44444444-4444-4444-4444-444444444444", object: "user" },
  }
}

/** Builds a real SDK APIResponseError, as the Notion client would throw it. */
export function notionApiError(args: {
  code: APIErrorCode
  status: number
  message?: string
  /** Real Notion responses use a Headers object; plain records also appear in tests. */
  headers?: Record<string, string> | Headers
}): APIResponseError {
  return new APIResponseError({
    code: args.code,
    status: args.status,
    message: args.message ?? "Notion error",
    headers: args.headers ?? {},
    rawBodyText: "",
    additional_data: undefined,
    request_id: undefined,
  })
}

export interface FakeClientBehavior {
  create?: (parameters: CreatePageParameters) => Promise<CreatePageResponse>
  retrieve?: (parameters: GetPageParameters) => Promise<GetPageResponse>
  query?: (parameters: QueryDataSourceParameters) => Promise<QueryDataSourceResponse>
  update?: (parameters: UpdatePageParameters) => Promise<UpdatePageResponse>
}

export interface FakeClient extends NotionClientLike {
  createCalls: CreatePageParameters[]
  retrieveCalls: GetPageParameters[]
  queryCalls: QueryDataSourceParameters[]
  updateCalls: UpdatePageParameters[]
}

/**
 * A fake Notion client that records every call. Behavior functions decide
 * what each call returns or throws.
 */
export function makeFakeClient(behavior: FakeClientBehavior = {}): FakeClient {
  const createCalls: CreatePageParameters[] = []
  const retrieveCalls: GetPageParameters[] = []
  const queryCalls: QueryDataSourceParameters[] = []
  const updateCalls: UpdatePageParameters[] = []
  return {
    createCalls,
    retrieveCalls,
    queryCalls,
    updateCalls,
    pages: {
      create: async parameters => {
        createCalls.push(parameters)
        if (behavior.create === undefined) {
          throw new Error("the fake client has no create behavior")
        }
        return behavior.create(parameters)
      },
      retrieve: async parameters => {
        retrieveCalls.push(parameters)
        if (behavior.retrieve === undefined) {
          throw new Error("the fake client has no retrieve behavior")
        }
        return behavior.retrieve(parameters)
      },
      update: async parameters => {
        updateCalls.push(parameters)
        if (behavior.update === undefined) {
          throw new Error("the fake client has no update behavior")
        }
        return behavior.update(parameters)
      },
    },
    dataSources: {
      query: async parameters => {
        queryCalls.push(parameters)
        if (behavior.query === undefined) {
          throw new Error("the fake client has no query behavior")
        }
        return behavior.query(parameters)
      },
    },
  }
}
