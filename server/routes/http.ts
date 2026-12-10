import type { ServerResponse } from "node:http"
import type { ApiSuccess } from "./contracts"
import type { MappedError } from "./errors"

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
}

/** Writes a JSON response with the headers the API always sends. */
export function sendJson(
  response: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
): void {
  response.writeHead(status, { ...JSON_HEADERS, ...headers })
  response.end(JSON.stringify(body))
}

/** Writes a success with the response contract. */
export function sendSuccess<T>(response: ServerResponse, status: number, data: T): void {
  const body: ApiSuccess<T> = { ok: true, data }
  sendJson(response, status, body)
}

/** Writes a failure with its status and any extra headers. */
export function sendFailure(response: ServerResponse, mapped: MappedError): void {
  sendJson(response, mapped.status, mapped.failure, mapped.headers)
}
