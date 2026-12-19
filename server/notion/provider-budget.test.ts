import { AuthorizationRequiredError } from "../routes/errors.js"
import { afterEach, describe, expect, it, vi } from "vitest"
import { APIErrorCode } from "@notionhq/client"
import { createNotionAdapter } from "./adapter.js"
import { NotionNetworkError, NotionRateLimitError } from "./errors.js"
import { createProviderBudget, withProviderAuthorization } from "./provider-budget.js"
import { makeFakeClient, makeNotionPage, notionApiError } from "./test-support.js"

const config = { notionToken: "synthetic", dataSourceId: "11111111111111111111111111111111" }
const pageId = "22222222-2222-2222-2222-222222222222"

afterEach(() => { vi.useRealTimers() })

describe("provider budget", () => {
  it("charges the read and write separately and replenishes one token per second", async () => {
    vi.useFakeTimers()
    const client = makeFakeClient({ retrieve: async () => makeNotionPage({}), update: async () => makeNotionPage({ status: "Done" }) })
    const adapter = createNotionAdapter({ config, client, budget: createProviderBudget() })
    await adapter.getAction(pageId)
    const update = adapter.updateAction(pageId, { status: "Done" })
    await vi.advanceTimersByTimeAsync(0)
    expect(client.retrieveCalls).toHaveLength(2)
    expect(client.updateCalls).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(999)
    expect(client.updateCalls).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    await expect(update).resolves.toMatchObject({ status: "Done" })
    expect(client.updateCalls).toHaveLength(1)
  })

  it("bounds pending work, retains active slots until real completion, and expires queued work", async () => {
    vi.useFakeTimers()
    const budget = createProviderBudget()
    const pending = vi.fn(() => new Promise<void>(() => {}))
    const deadline = budget.deadline()
    const active = [budget.run(deadline, pending), budget.run(deadline, pending)]
    const queued = Array.from({ length: 10 }, () => budget.run(deadline, pending))
    const settled = Promise.allSettled([...active, ...queued])
    await expect(budget.run(deadline, pending)).rejects.toBeInstanceOf(NotionRateLimitError)
    await vi.advanceTimersByTimeAsync(25000)
    expect((await settled).every(result => result.status === "rejected" && result.reason instanceof NotionNetworkError)).toBe(true)
    expect(pending).toHaveBeenCalledTimes(2)
    const next = budget.run(budget.deadline(), pending)
    const result = expect(next).rejects.toBeInstanceOf(NotionNetworkError)
    await vi.advanceTimersByTimeAsync(25000)
    await result
    expect(pending).toHaveBeenCalledTimes(2)
  })

  it("never retries a write or starts another operation before the provider cooldown", async () => {
    vi.useFakeTimers()
    const client = makeFakeClient({
      retrieve: async () => makeNotionPage({}),
      update: async () => { throw notionApiError({ code: APIErrorCode.RateLimited, status: 429, headers: { "Retry-After": "3" } }) },
    })
    const adapter = createNotionAdapter({ config, client, budget: createProviderBudget() })
    await expect(adapter.updateAction(pageId, { status: "Done" })).rejects.toBeInstanceOf(NotionRateLimitError)
    expect(client.updateCalls).toHaveLength(1)
    const next = adapter.getAction(pageId)
    await vi.advanceTimersByTimeAsync(2999)
    expect(client.retrieveCalls).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    await next
    expect(client.retrieveCalls).toHaveLength(2)
  })

  it("disables the installed SDK's internal retries even when retry options were supplied", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ object: "error", status: 429,
      code: APIErrorCode.RateLimited, message: "synthetic overload" }), { status: 429,
      headers: { "content-type": "application/json", "retry-after": "1" } }))
    const adapter = createNotionAdapter({ config, budget: createProviderBudget(), clientOptions: { fetch, retry: { maxRetries: 2 } } })
    await expect(adapter.getAction(pageId)).rejects.toBeInstanceOf(NotionRateLimitError)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it("does not begin an update after the read-before-write deadline", async () => {
    vi.useFakeTimers()
    const client = makeFakeClient({ retrieve: async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 26000))
      return makeNotionPage({})
    }, update: async () => makeNotionPage({ status: "Done" }) })
    const adapter = createNotionAdapter({ config, client, budget: createProviderBudget() })
    const result = expect(adapter.updateAction(pageId, { status: "Done" })).rejects.toBeInstanceOf(NotionNetworkError)
    await vi.advanceTimersByTimeAsync(26000)
    await result
    expect(client.retrieveCalls).toHaveLength(1)
    expect(client.updateCalls).toHaveLength(0)
  })
})
it("does not dispatch a queued provider call after its participant authorization is revoked", async () => {
  vi.useFakeTimers();
  const budget = createProviderBudget();
  const operation = vi.fn(async () => "synthetic result");
  await budget.run(budget.deadline(), operation);
  await budget.run(budget.deadline(), operation);
  let allowed = true;
  const queued = withProviderAuthorization(() => allowed, () => budget.run(budget.deadline(), operation));
  const denied = expect(queued).rejects.toBeInstanceOf(AuthorizationRequiredError);
  allowed = false;
  await vi.advanceTimersByTimeAsync(1000);
  await denied;
  expect(operation).toHaveBeenCalledTimes(2);
});
