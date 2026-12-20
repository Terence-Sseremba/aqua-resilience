import { AsyncLocalStorage } from "node:async_hooks"
import { AuthorizationRequiredError } from "../routes/errors.js"
import { NotionNetworkError, NotionRateLimitError } from "./errors.js"

const requestAuthorization = new AsyncLocalStorage<() => boolean>()
export function withProviderAuthorization<T>(check: () => boolean, operation: () => T): T {
  return requestAuthorization.run(check, operation)
}
const CALLS_PER_SECOND = 1
const BURST = 2
const MAX_CONCURRENT = 2
const MAX_PENDING = 10
const OPERATION_TIMEOUT_MS = 25_000

export interface ProviderBudget {
  deadline(): number
  run<T>(deadline: number, operation: () => Promise<T>): Promise<T>
}

interface PendingCall {
  deadline: number
  start(): void
  expire(): void
}

/** Single process-wide budget. Each SDK invocation spends a token, including
 * the read-before-write used by PATCH. SDK retries must be disabled by callers. */
export function createProviderBudget(): ProviderBudget {
  const queue: PendingCall[] = []
  let tokens = BURST
  let lastRefill = Date.now()
  let active = 0
  let cooldownUntil = 0
  let wake: ReturnType<typeof setTimeout> | undefined

  function pump(): void {
    if (wake !== undefined) clearTimeout(wake)
    wake = undefined
    const now = Date.now()
    tokens = Math.min(BURST, tokens + Math.max(0, now - lastRefill) * CALLS_PER_SECOND / 1000)
    lastRefill = now
    while (queue.length > 0 && active < MAX_CONCURRENT) {
      const call = queue[0]!
      if (call.deadline <= now) {
        queue.shift()
        call.expire()
        continue
      }
      const wait = Math.max(cooldownUntil - now, Math.ceil((1 - tokens) * 1000 / CALLS_PER_SECOND))
      if (wait > 0) {
        wake = setTimeout(pump, Math.min(wait, call.deadline - now))
        return
      }
      queue.shift()
      tokens -= 1
      active += 1
      call.start()
    }
  }

  return {
    deadline: () => Date.now() + OPERATION_TIMEOUT_MS,
    run<T>(deadline: number, operation: () => Promise<T>): Promise<T> {
      const authorized = requestAuthorization.getStore()
      if (authorized && !authorized()) return Promise.reject(new AuthorizationRequiredError())
      const remaining = deadline - Date.now()
      if (remaining <= 0) return Promise.reject(new NotionNetworkError("Provider operation deadline exceeded."))
      if (queue.length >= MAX_PENDING) {
        return Promise.reject(new NotionRateLimitError("Provider queue is full.", { retryAfterSeconds: 1 }))
      }
      return new Promise<T>((resolve, reject) => {
        const call: PendingCall = {
          deadline,
          start() {
            // The caller can time out, but the occupied slot remains counted
            // until the underlying request actually settles.
            void Promise.resolve().then(() => {
              if (authorized && !authorized()) throw new AuthorizationRequiredError()
              if (Date.now() >= deadline) throw new NotionNetworkError("Provider operation deadline exceeded.")
              return operation()
            }).then(resolve, error => {
              if (error instanceof NotionRateLimitError) {
                const seconds = error.retryAfterSeconds
                const delay = seconds !== undefined && Number.isFinite(seconds) ? Math.max(1, seconds) : 1
                cooldownUntil = Math.max(cooldownUntil, Date.now() + delay * 1000)
              }
              reject(error)
            }).finally(() => {
              clearTimeout(timeout)
              active -= 1
              pump()
            })
          },
          expire() {
            clearTimeout(timeout)
            reject(new NotionNetworkError("Provider operation deadline exceeded."))
          },
        }
        const timeout = setTimeout(() => {
          const index = queue.indexOf(call)
          if (index >= 0) queue.splice(index, 1)
          call.expire()
          pump()
        }, remaining)
        queue.push(call)
        pump()
      })
    },
  }
}
