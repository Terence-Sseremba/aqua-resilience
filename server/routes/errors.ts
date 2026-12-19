import { NotionAdapterError } from "../notion/errors.js"
import type { ApiFailure } from "@aquaresilience/shared"

/** Authorization expired or was revoked before provider acquisition. */
export class AuthorizationRequiredError extends Error {}

/** A request body that could not be read as JSON. */

export class InvalidJsonBodyError extends Error {
  constructor() {
    super("The request body is not valid JSON.")
    this.name = new.target.name
  }
}

/** A request body larger than the server reads. */
export class BodyTooLargeError extends Error {
  constructor() {
    super("The request body is larger than the limit.")
    this.name = new.target.name
  }
}

/** A request body whose fields failed validation. */
export class RequestValidationError extends Error {
  readonly issues: NonNullable<ApiFailure["error"]["issues"]>

  constructor(issues: NonNullable<ApiFailure["error"]["issues"]>) {
    super("The request body failed validation.")
    this.name = new.target.name
    this.issues = issues
  }
}

/** How the server answers an error: a status, a public body and a log label. */
export interface MappedError {
  status: number
  failure: ApiFailure
  /** A fixed adapter or application error code. Never a message, which could hold secrets. */
  logCode: string
  headers?: Record<string, string>
}

const VALIDATION_MESSAGE = "Some fields in the request are not valid."
const UNAVAILABLE_MESSAGE = "The action store is not available right now. Try again later."

function failure(
  code: ApiFailure["error"]["code"],
  message: string,
  issues?: ApiFailure["error"]["issues"]
): ApiFailure {
  return issues === undefined
    ? { ok: false, error: { code, message } }
    : { ok: false, error: { code, message, issues } }
}

/** Turns any error into a public error. Only the error code reaches the log. */
export function mapError(error: unknown): MappedError {
  if (error instanceof AuthorizationRequiredError) return { status: 401, logCode: "authorization_required", failure: failure("BAD_REQUEST", "Participant sign-in required.") };
  if (error instanceof RequestValidationError) {
    return {
      status: 422,
      logCode: "validation_error",
      failure: failure("VALIDATION_ERROR", VALIDATION_MESSAGE, error.issues),
    }
  }
  if (error instanceof InvalidJsonBodyError) {
    return {
      status: 400,
      logCode: "invalid_json",
      failure: failure("BAD_REQUEST", "The request body is not valid JSON."),
    }
  }
  if (error instanceof BodyTooLargeError) {
    return {
      status: 413,
      logCode: "body_too_large",
      headers: { Connection: "close" },
      failure: failure("BAD_REQUEST", "The request body is larger than 64 KiB."),
    }
  }
  if (!(error instanceof NotionAdapterError)) {
    return internalError
  }
  switch (error.code) {
    case "notion_invalid_input":
      return {
        status: 422,
        logCode: error.code,
        failure: failure("VALIDATION_ERROR", VALIDATION_MESSAGE, [
          {
            path: error.field === undefined ? [] : [error.field],
            code: "invalid_value",
            message: "This field is not valid.",
          },
        ]),
      }
    case "notion_action_not_found":
      return {
        status: 404,
        logCode: "not_found",
        failure: failure("NOT_FOUND", "No preparedness action with that ID was found."),
      }
    case "notion_rate_limited": {
      const mapped: MappedError = {
        status: 429,
        logCode: error.code,
        failure: failure(
          "INTEGRATION_UNAVAILABLE",
          "The action store is limiting requests. Try again later."
        ),
      }
      if (error.retryAfterSeconds !== undefined) {
        mapped.headers = { "Retry-After": String(error.retryAfterSeconds) }
      }
      return mapped
    }
    default:
      return {
        status: 503,
        logCode: error.code,
        failure: failure("INTEGRATION_UNAVAILABLE", UNAVAILABLE_MESSAGE),
      }
  }
}

/** The 405 for a route that exists but does not take this method. */
export function methodNotAllowed(allow: string): MappedError {
  return {
    status: 405,
    logCode: "method_not_allowed",
    headers: { Allow: allow },
    failure: failure("METHOD_NOT_ALLOWED", `Use ${allow} for this endpoint.`),
  }
}

/** The 404 for a path that no route matches. */
export const endpointNotFound: MappedError = {
  status: 404,
  logCode: "not_found",
  failure: failure("NOT_FOUND", "Endpoint not found."),
}

/** The 500 for a failure the server did not expect. */
export const internalError: MappedError = {
  status: 500,
  logCode: "internal_error",
  failure: failure("INTERNAL_ERROR", "The server could not handle the request."),
}
