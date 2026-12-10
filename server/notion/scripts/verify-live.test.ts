import { describe, expect, it } from "vitest"
import { sameAction } from "./verify-live"
import type { PreparednessAction } from "../types"

const base: PreparednessAction = {
  id: "22222222-2222-2222-2222-222222222222",
  title: "AQ-005 live check",
  description: "Temporary action",
  priority: "High",
  status: "Not started",
  communityScenario: "Live check",
}

describe("sameAction", () => {
  it("matches an identical action", () => {
    expect(sameAction(base, { ...base })).toBe(true)
  })

  it("detects a lost field on the way back", () => {
    expect(sameAction(base, { ...base, priority: null })).toBe(false)
    expect(sameAction(base, { ...base, description: null })).toBe(false)
    expect(sameAction(base, { ...base, status: null })).toBe(false)
    expect(sameAction(base, { ...base, communityScenario: null })).toBe(false)
    expect(sameAction(base, { ...base, title: "Different title" })).toBe(false)
    expect(sameAction(base, { ...base, id: "99999999-9999-9999-9999-999999999999" })).toBe(false)
  })
})
