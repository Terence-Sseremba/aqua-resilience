import { describe, expect, it } from "vitest"
import { checkStep } from "./verify-api"

describe("checkStep", () => {
  it("accepts a step with the expected status and outcome", () => {
    expect(
      checkStep({ status: 201, ok: true }, { status: 201, body: { ok: true, data: {} } })
    ).toBeNull()
    expect(
      checkStep({ status: 404, ok: false }, { status: 404, body: { ok: false, error: {} } })
    ).toBeNull()
  })

  it("reports a different status", () => {
    expect(
      checkStep({ status: 201, ok: true }, { status: 500, body: { ok: false, error: {} } })
    ).toBe("expected status 201 and ok true, got status 500 and ok false")
  })

  it("reports a body whose outcome does not match its status", () => {
    // The case the issue forbids: a failure that claims success.
    expect(
      checkStep({ status: 404, ok: false }, { status: 404, body: { ok: true, data: {} } })
    ).toBe("expected status 404 and ok false, got status 404 and ok true")
  })

  it("reports a body that is not JSON", () => {
    expect(checkStep({ status: 200, ok: true }, { status: 200, body: undefined })).toBe(
      "expected status 200 and ok true, got status 200 and a body that is not JSON"
    )
  })
})
