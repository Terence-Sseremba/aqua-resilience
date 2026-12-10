import { describe, expect, it } from "vitest"
import { sameAction } from "./verify-live.js"
import type { PersistedPreparednessAction } from "../types.js"

const base: PersistedPreparednessAction = {
  id: "22222222-2222-2222-2222-222222222222",
  title: "AQ-005 live check",
  description: "Temporary action",
  priority: "High",
  status: "Not started",
  community: "Live check",
  scenario: "Verification",
}

describe("sameAction", () => {
  it("matches an identical action", () => {
    expect(sameAction(base, { ...base })).toBe(true)
  })

  it("detects a lost field on the way back", () => {
    expect(sameAction(base, { ...base, priority: "Low" })).toBe(false)
    expect(sameAction(base, { ...base, description: "" })).toBe(false)
    expect(sameAction(base, { ...base, status: "Done" })).toBe(false)
    expect(sameAction(base, { ...base, community: "Other" })).toBe(false)
    expect(sameAction(base, { ...base, scenario: "Other" })).toBe(false)
    expect(sameAction(base, { ...base, title: "Different title" })).toBe(false)
    expect(sameAction(base, { ...base, id: "99999999-9999-9999-9999-999999999999" })).toBe(false)
  })

  it("detects an optional field that disappeared", () => {
    const withoutCommunity = { ...base }
    delete withoutCommunity.community
    const withoutScenario = { ...base }
    delete withoutScenario.scenario
    expect(sameAction(base, withoutCommunity)).toBe(false)
    expect(sameAction(base, withoutScenario)).toBe(false)
  })
})
