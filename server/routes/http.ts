import type { IncomingMessage, ServerResponse } from "node:http"
import type { ApiSuccess } from "@aquaresilience/shared"
import { BodyTooLargeError, InvalidJsonBodyError, type MappedError } from "./errors.js"

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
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

/** The largest request body the server reads. */
export const MAX_BODY_BYTES = 64 * 1024

function readBodyText(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    const onData = (chunk: Buffer): void => {
      size += chunk.length
      if (size <= MAX_BODY_BYTES) {
        chunks.push(chunk)
        return
      }
      // Stop keeping the body but keep reading it. Destroying the request
      // would close the socket before the 413 response can be sent.
      request.off("data", onData)
      request.resume()
      reject(new BodyTooLargeError())
    }
    request.on("data", onData)
    request.once("end", () => resolve(Buffer.concat(chunks).toString("utf8")))
    request.once("error", reject)
  })
}

/**
 * Reads the request body as JSON. An empty body or text that is not JSON
 * raises InvalidJsonBodyError; a body over the limit raises BodyTooLargeError.
 */
export async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const text = await readBodyText(request)
  try {
    return JSON.parse(text)
  } catch {
    throw new InvalidJsonBodyError()
  }
}
