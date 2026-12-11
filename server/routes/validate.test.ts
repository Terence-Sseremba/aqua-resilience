import { describe, expect, it } from "vitest"
import { validateCreateAction, validateStatusPatch } from "./validate.js"

const longText = "a".repeat(2001)

describe("validateCreateAction", () => {
  it("accepts a title alone and applies the defaults", () => {
    const result = validateCreateAction({ title: "  Check the tanks  " })
    expect(result).toEqual({
      ok: true,
      value: {
        title: "Check the tanks",
        description: "",
        priority: "Medium",
        status: "Not started",
      },
    })
  })

  it("accepts every field and trims the optional text", () => {
    const result = validateCreateAction({
      title: "Check the tanks",
      description: " Before the dry season ",
      priority: "High",
      status: "In progress",
      community: "Bwaise",
      scenario: "Drought",
    })
    expect(result).toEqual({
      ok: true,
      value: {
        title: "Check the tanks",
        description: "Before the dry season",
        priority: "High",
        status: "In progress",
        community: "Bwaise",
        scenario: "Drought",
      },
    })
  })

  it.each([
    [{}, "required", "The title is required."],
    [{ title: 5 }, "invalid_type", "The title must be text."],
    [{ title: "   " }, "required", "The title must not be blank."],
    [{ title: longText }, "out_of_range", "The title must be at most 2000 characters."],
  ])("rejects the title in %j", (body, code, message) => {
    const result = validateCreateAction(body)
    expect(result).toEqual({
      ok: false,
      issues: [{ path: ["title"], code, message }],
    })
  })

  it.each(["description", "community", "scenario"])("checks the optional field %s", field => {
    expect(validateCreateAction({ title: "A", [field]: 5 })).toEqual({
      ok: false,
      issues: [{ path: [field], code: "invalid_type", message: `The ${field} must be text.` }],
    })
    expect(validateCreateAction({ title: "A", [field]: longText })).toEqual({
      ok: false,
      issues: [
        {
          path: [field],
          code: "out_of_range",
          message: `The ${field} must be at most 2000 characters.`,
        },
      ],
    })
    expect(validateCreateAction({ title: "A", [field]: "   " })).toEqual({
      ok: true,
      value: { title: "A", description: "", priority: "Medium", status: "Not started" },
    })
  })

  it.each([
    ["priority", "Urgent", "The priority must be one of: High, Medium, Low."],
    ["status", "Paused", "The status must be one of: Not started, In progress, Done."],
  ])("rejects an unknown value for %s", (field, value, message) => {
    expect(validateCreateAction({ title: "A", [field]: value })).toEqual({
      ok: false,
      issues: [{ path: [field], code: "invalid_value", message }],
    })
  })

  it("rejects an unknown field", () => {
    expect(validateCreateAction({ title: "A", owner: "Sam" })).toEqual({
      ok: false,
      issues: [
        {
          path: ["owner"],
          code: "unknown_field",
          message: `"owner" is not an accepted field.`,
        },
      ],
    })
  })

  it("rejects the combined field of the earlier adapter", () => {
    expect(validateCreateAction({ title: "A", communityScenario: "Drought" })).toEqual({
      ok: false,
      issues: [
        {
          path: ["communityScenario"],
          code: "unknown_field",
          message: `"communityScenario" is not an accepted field.`,
        },
      ],
    })
  })
  it("reports every problem, with known fields first", () => {
    const result = validateCreateAction({ title: "", priority: "Urgent", owner: "Sam" })
    expect(result).toEqual({
      ok: false,
      issues: [
        { path: ["title"], code: "required", message: "The title must not be blank." },
        {
          path: ["priority"],
          code: "invalid_value",
          message: "The priority must be one of: High, Medium, Low.",
        },
        { path: ["owner"], code: "unknown_field", message: `"owner" is not an accepted field.` },
      ],
    })
  })

  it.each([null, [1], "x", 7, true])("rejects a body that is not an object: %j", body => {
    expect(validateCreateAction(body)).toEqual({
      ok: false,
      issues: [{ path: [], code: "invalid_type", message: "The request body must be a JSON object." }],
    })
  })
})

describe("validateStatusPatch", () => {
  it("accepts each status", () => {
    for (const status of ["Not started", "In progress", "Done"]) {
      expect(validateStatusPatch({ status })).toEqual({ ok: true, value: { status } })
    }
  })

  it("rejects a missing status", () => {
    expect(validateStatusPatch({})).toEqual({
      ok: false,
      issues: [{ path: ["status"], code: "required", message: "The status is required." }],
    })
  })

  it("rejects a status that is not supported", () => {
    expect(validateStatusPatch({ status: "Paused" })).toEqual({
      ok: false,
      issues: [
        {
          path: ["status"],
          code: "invalid_value",
          message: "The status must be one of: Not started, In progress, Done.",
        },
      ],
    })
  })

  it("rejects every other action field", () => {
    expect(validateStatusPatch({ status: "Done", title: "A new title" })).toEqual({
      ok: false,
      issues: [
        { path: ["title"], code: "unknown_field", message: `"title" is not an accepted field.` },
      ],
    })
  })

  it("rejects a body that is not an object", () => {
    expect(validateStatusPatch(null)).toEqual({
      ok: false,
      issues: [{ path: [], code: "invalid_type", message: "The request body must be a JSON object." }],
    })
  })
})
