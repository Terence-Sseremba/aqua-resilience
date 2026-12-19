import {
  APIErrorCode,
  APIResponseError,
  Client,
  isHTTPResponseError,
  RequestTimeoutError,
  type ClientOptions,
  type CreatePageParameters,
  type CreatePageResponse,
  type GetPageParameters,
  type GetPageResponse,
  type QueryDataSourceParameters,
  type QueryDataSourceResponse,
  type UpdatePageParameters,
  type UpdatePageResponse,
} from "@notionhq/client"
import {
  NotionActionNotFoundError,
  NotionAdapterError,
  NotionInvalidInputError,
  NotionNetworkError,
  NotionPermissionError,
  NotionRateLimitError,
  NotionRequestError,
} from "./errors.js"
import {
  ACTION_PROPERTY_NAMES,
  fromPageObject,
  isFullPageObject,
  normalizeCreateActionInput,
  normalizeStatus,
  sameNotionId,
  toPageProperties,
  toStatusProperties,
} from "./mapping.js"
import type { ProviderBudget } from "./provider-budget.js"
import type {
  ActionPage,
  CreateActionRequest,
  ListActionsOptions,
  NotionConfig,
  PersistedPreparednessAction,
  UpdateActionChanges,
} from "./types.js"

/** The part of the Notion client the adapter uses. Tests inject a fake. */
export interface NotionClientLike {
  pages: {
    create(parameters: CreatePageParameters): Promise<CreatePageResponse>
    retrieve(parameters: GetPageParameters): Promise<GetPageResponse>
    update(parameters: UpdatePageParameters): Promise<UpdatePageResponse>
  }
  dataSources: {
    query(parameters: QueryDataSourceParameters): Promise<QueryDataSourceResponse>
  }
}

/** The adapter: create, read and update preparedness actions in Notion. */
export interface NotionAdapter {
  createAction(input: CreateActionRequest): Promise<PersistedPreparednessAction>
  listActions(options?: ListActionsOptions): Promise<ActionPage>
  getAction(id: string): Promise<PersistedPreparednessAction>
  updateAction(
    id: string,
    changes: UpdateActionChanges
  ): Promise<PersistedPreparednessAction>
}

export interface CreateNotionAdapterOptions {
  config: NotionConfig
  /** Inject a fake client in tests. Production builds the real client. */
  client?: NotionClientLike
  /** Extra options for the real Notion client, such as a timeout. */
  clientOptions?: ClientOptions
  /** Shared production-wide outbound call budget. */
  budget?: ProviderBudget
}

const DEFAULT_PAGE_SIZE = 100
const boundedFetch: NonNullable<ClientOptions["fetch"]> = async (url, init) => {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000), redirect: "error" })
  const body = response.body
  return { ok: response.ok, status: response.status, headers: response.headers, text: () => response.text(),
    body: body ? { getReader: () => { const reader = body.getReader(); return { releaseLock: () => reader.releaseLock(), cancel: () => reader.cancel(), read: async () => { const result = await reader.read(); return result.done ? { done: true } : { done: false, value: result.value } } } } } : null }
}

export function createNotionAdapter(options: CreateNotionAdapterOptions): NotionAdapter {
  if (process.env.AQ_OFFLINE === "1" && !options.client && !options.clientOptions?.fetch) throw new NotionNetworkError("Offline mode requires a fake provider.");
  const client =
    options.client ??
    new Client({
      auth: options.config.notionToken,
      ...options.clientOptions,
      ...(options.budget === undefined ? {} : {
        retry: false,
        timeoutMs: 11_000,
        fetch: options.clientOptions?.fetch ?? boundedFetch,
      }),
      // SDK diagnostics include raw provider messages/metadata, even at WARN.
      // Keep errors flowing to callNotion; routes log their fixed translated codes.
      // Set this after clientOptions so a custom logger cannot bypass sanitization.
      logger: () => {},
    })
  const dataSourceId = options.config.dataSourceId
  const begin = () => options.budget?.deadline() ?? 0
  function invoke<T>(operation: () => Promise<T>, context: AdapterOperation, deadline: number): Promise<T> {
    const attempt = () => callNotion(operation, context)
    return options.budget?.run(deadline, attempt) ?? attempt()
  }

  /** Reads one page and asks Notion for every property of an action. */
  const readActionPage = (pageId: string, deadline: number): Promise<GetPageResponse> =>
    invoke(
      () =>
        client.pages.retrieve({
          page_id: pageId,
          filter_properties: [...ACTION_PROPERTY_NAMES],
        }),
      "getAction", deadline
    )

  return {
    async createAction(input: CreateActionRequest): Promise<PersistedPreparednessAction> {
      const normalized = normalizeCreateActionInput(input)
      const page = await invoke(
        () =>
          client.pages.create({
            parent: { type: "data_source_id", data_source_id: dataSourceId },
            properties: toPageProperties(normalized),
            filter_properties: [...ACTION_PROPERTY_NAMES],
          }),
        "createAction", begin()
      )
      if (!isFullPageObject(page)) {
        throw new NotionRequestError(
          "Notion created the action but returned it without its properties."
        )
      }
      return fromPageObject(page)
    },

    async listActions(listOptions: ListActionsOptions | undefined): Promise<ActionPage> {
      const pageSize = normalizePageSize(listOptions?.pageSize)
      const startCursor = normalizeStartCursor(listOptions?.startCursor)
      const response = await invoke(
        () =>
          client.dataSources.query({
            data_source_id: dataSourceId,
            page_size: pageSize,
            start_cursor: startCursor,
            sorts: [{ timestamp: "created_time", direction: "descending" }],
            filter_properties: [...ACTION_PROPERTY_NAMES],
            result_type: "page",
          }),
        "listActions", begin()
      )
      const actions = response.results.filter(isFullPageObject).map(fromPageObject)
      return { actions, nextCursor: response.has_more ? response.next_cursor : null }
    },

    async getAction(id: string): Promise<PersistedPreparednessAction> {
      const pageId = normalizePageId(id)
      const page = await readActionPage(pageId, begin())
      return actionFromPage(page, dataSourceId, pageId)
    },

    async updateAction(
      id: string,
      changes: UpdateActionChanges
    ): Promise<PersistedPreparednessAction> {
      const pageId = normalizePageId(id)
      const status = normalizeStatus(changes.status)
      // Read before writing: only a page that is an action of this data source,
      // and is not in the trash, may be changed.
      const deadline = begin()
      const current = await readActionPage(pageId, deadline)
      actionFromPage(current, dataSourceId, pageId)
      const page = await invoke(
        () =>
          client.pages.update({
            page_id: pageId,
            properties: toStatusProperties(status),
            filter_properties: [...ACTION_PROPERTY_NAMES],
          }),
        "updateAction", deadline
      )
      return actionFromPage(page, dataSourceId, pageId)
    },
  }
}

/**
 * Reads a page returned by Notion as an action of the data source. A page
 * that is missing, in the trash or outside the data source is not found.
 */
function actionFromPage(
  page: GetPageResponse | UpdatePageResponse,
  dataSourceId: string,
  pageId: string
): PersistedPreparednessAction {
  if (!isFullPageObject(page)) {
    throw actionNotFound(pageId)
  }
  if (page.in_trash || page.is_archived) {
    throw actionNotFound(pageId)
  }
  if (
    page.parent.type !== "data_source_id" ||
    !sameNotionId(page.parent.data_source_id, dataSourceId)
  ) {
    throw actionNotFound(pageId)
  }
  return fromPageObject(page)
}

function actionNotFound(pageId: string): NotionActionNotFoundError {
  return new NotionActionNotFoundError(
    `No preparedness action with ID ${pageId} was found in the data source.`
  )
}

function normalizePageSize(pageSize: number | undefined): number {
  if (pageSize === undefined) return DEFAULT_PAGE_SIZE
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new NotionInvalidInputError(
      "The page size must be a whole number from 1 to 100.",
      { field: "pageSize" }
    )
  }
  return pageSize
}

function normalizeStartCursor(startCursor: string | undefined): string | null {
  if (startCursor === undefined) return null
  const trimmed = startCursor.trim()
  return trimmed === "" ? null : trimmed
}

function normalizePageId(id: string): string {
  const trimmed = id.trim()
  if (trimmed === "") {
    throw new NotionInvalidInputError("The action ID must not be blank.", { field: "id" })
  }
  return trimmed
}

type AdapterOperation = "createAction" | "listActions" | "getAction" | "updateAction"

async function callNotion<T>(
  operation: () => Promise<T>,
  context: AdapterOperation
): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    throw translateNotionError(error, context)
  }
}

function translateNotionError(
  error: unknown,
  context: AdapterOperation
): NotionAdapterError {
  if (RequestTimeoutError.isRequestTimeoutError(error)) {
    return new NotionNetworkError(
      "The request to Notion timed out. Check the connection and try again.",
      { cause: error }
    )
  }
  if (APIResponseError.isAPIResponseError(error)) {
    switch (error.code) {
      case APIErrorCode.Unauthorized:
        return new NotionPermissionError(
          "Notion rejected the integration token. Check that NOTION_TOKEN is a valid internal integration secret.",
          { cause: error }
        )
      case APIErrorCode.RestrictedResource:
        return new NotionPermissionError(
          "Notion refused access. Connect the integration to the Preparedness Actions data source and give it permission to read and update pages.",
          { cause: error }
        )
      case APIErrorCode.RateLimited:
        return new NotionRateLimitError(
          "Notion rate limited the request. Wait and try again.",
          { retryAfterSeconds: readRetryAfterSeconds(error.headers), cause: error }
        )
      case APIErrorCode.GatewayTimeout:
        return new NotionNetworkError(
          "Notion's API timed out the request. Check the connection and try again.",
          { cause: error }
        )
      case APIErrorCode.ObjectNotFound:
        if (context === "getAction" || context === "updateAction") {
          return new NotionActionNotFoundError(
            "No preparedness action with that ID was found, or the integration cannot see it.",
            { cause: error }
          )
        }
        return new NotionPermissionError(
          "The data source was not found. Check NOTION_DATA_SOURCE_ID and connect the integration to the Preparedness Actions data source.",
          { cause: error }
        )
      default: {
        // A schema problem is only a plausible cause of a validation error on
        // the calls that send the property schema; hint at the guide there.
        const hint =
          error.code === APIErrorCode.ValidationError && context !== "getAction"
            ? " If the data source's property names differ from the setup guide, align them; see server/notion/README.md."
            : ""
        return new NotionRequestError(
          `Notion returned an unexpected error.${hint}`,
          { cause: error, notionCode: error.code }
        )
      }
    }
  }
  if (isHTTPResponseError(error)) {
    return new NotionRequestError(
      `Notion returned an unexpected response (status ${error.status}).`,
      { cause: error, notionCode: error.code }
    )
  }
  return new NotionNetworkError(
    "Could not reach the Notion API. Check the server's internet connection and try again.",
    { cause: error }
  )
}

function readRetryAfterSeconds(headers: unknown): number | undefined {
  let raw: string | null | undefined
  if (
    typeof headers === "object" &&
    headers !== null &&
    typeof (headers as Headers).get === "function"
  ) {
    raw = (headers as Headers).get("retry-after")
  } else if (typeof headers === "object" && headers !== null) {
    for (const [key, value] of Object.entries(headers as Record<string, unknown>)) {
      if (key.toLowerCase() === "retry-after" && typeof value === "string") {
        raw = value
        break
      }
    }
  }
  if (raw === undefined || raw === null) return undefined
  const seconds = Number.parseInt(raw, 10)
  return Number.isNaN(seconds) ? undefined : seconds
}
