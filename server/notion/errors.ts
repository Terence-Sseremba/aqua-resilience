/**
 * Typed errors for the Notion preparedness actions adapter.
 *
 * Every error carries a stable `code` string so callers can branch on the
 * failure without parsing messages. Messages never contain the token.
 */

export type NotionAdapterErrorCode =
  | "notion_credentials_missing"
  | "notion_invalid_input"
  | "notion_permission"
  | "notion_rate_limited"
  | "notion_network"
  | "notion_action_not_found"
  | "notion_request_failed"

export interface NotionAdapterErrorOptions {
  field?: string | undefined
  retryAfterSeconds?: number | undefined
  cause?: unknown
}

export class NotionAdapterError extends Error {
  readonly code: NotionAdapterErrorCode
  readonly field: string | undefined
  readonly retryAfterSeconds: number | undefined

  constructor(
    code: NotionAdapterErrorCode,
    message: string,
    options: NotionAdapterErrorOptions = {}
  ) {
    super(message, options.cause === undefined ? {} : { cause: options.cause })
    this.name = new.target.name
    this.code = code
    this.field = options.field
    this.retryAfterSeconds = options.retryAfterSeconds
  }
}

export class NotionCredentialsError extends NotionAdapterError {
  constructor(message: string) {
    super("notion_credentials_missing", message)
  }
}

export class NotionInvalidInputError extends NotionAdapterError {
  constructor(message: string, options: { field?: string } = {}) {
    super("notion_invalid_input", message, options)
  }
}

export class NotionPermissionError extends NotionAdapterError {
  constructor(message: string, options: { cause?: unknown } = {}) {
    super("notion_permission", message, options)
  }
}

export class NotionRateLimitError extends NotionAdapterError {
  constructor(
    message: string,
    options: { retryAfterSeconds?: number | undefined; cause?: unknown } = {}
  ) {
    super("notion_rate_limited", message, options)
  }
}

export class NotionNetworkError extends NotionAdapterError {
  constructor(message: string, options: { cause?: unknown } = {}) {
    super("notion_network", message, options)
  }
}

export class NotionActionNotFoundError extends NotionAdapterError {
  constructor(message: string, options: { cause?: unknown } = {}) {
    super("notion_action_not_found", message, options)
  }
}

export class NotionRequestError extends NotionAdapterError {
  /** Notion's own error code, such as "validation_error" or "conflict_error". */
  readonly notionCode: string | undefined

  constructor(
    message: string,
    options: { cause?: unknown; notionCode?: string | undefined } = {}
  ) {
    super("notion_request_failed", message, options)
    this.notionCode = options.notionCode
  }
}
