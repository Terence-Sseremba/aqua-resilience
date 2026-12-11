import { describe, expect, it } from "vitest"
import type { CreateActionRequest, PersistedPreparednessAction } from "../types.js"
import { matchesSubmitted } from "./verify-live.js"

const submitted: CreateActionRequest = {
  title: "AQ-005 live check",
  description: "Temporary action",
  priority: "High",
  status: "Not started",
  community: "Live check",
  scenario: "Verification",
}

const stored: PersistedPreparednessAction = {
  id: "22222222-2222-2222-2222-222222222222",
  title: "AQ-005 live check",
  description: "Temporary action",
  priority: "High",
  status: "Not started",
  community: "Live check",
  scenario: "Verification",
}

describe("matchesSubmitted", () => {
  it("accepts a stored action that holds every submitted value", () => {
    expect(matchesSubmitted(submitted, stored)).toBe(true)
  })

  it("ignores the ID, which Notion assigns", () => {
    expect(
      matchesSubmitted(submitted, { ...stored, id: "99999999-9999-9999-9999-999999999999" })
    ).toBe(true)
  })

  it("detects a submitted value that was not persisted", () => {
    expect(matchesSubmitted(submitted, { ...stored, title: "Different title" })).toBe(false)
    expect(matchesSubmitted(submitted, { ...stored, description: "" })).toBe(false)
    expect(matchesSubmitted(submitted, { ...stored, priority: "Low" })).toBe(false)
    expect(matchesSubmitted(submitted, { ...stored, status: "Done" })).toBe(false)
    expect(matchesSubmitted(submitted, { ...stored, community: "Other" })).toBe(false)
    expect(matchesSubmitted(submitted, { ...stored, scenario: "Other" })).toBe(false)
  })

  it("detects a submitted value that is missing from the stored action", () => {
    const withoutCommunity = { ...stored }
    delete withoutCommunity.community
    const withoutScenario = { ...stored }
    delete withoutScenario.scenario
    expect(matchesSubmitted(submitted, withoutCommunity)).toBe(false)
    expect(matchesSubmitted(submitted, withoutScenario)).toBe(false)
  })

  it("accepts an absent optional value that was never submitted", () => {
    const { community: _community, scenario: _scenario, ...withoutOptional } = submitted
    expect(matchesSubmitted(withoutOptional, stored)).toBe(false)
    const storedWithoutOptional = { ...stored }
    delete storedWithoutOptional.community
    delete storedWithoutOptional.scenario
    expect(matchesSubmitted(withoutOptional, storedWithoutOptional)).toBe(true)
  })
})
