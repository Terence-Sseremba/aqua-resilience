import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatDays, formatLitres } from "./format";

describe("formatLitres", () => {
  it("hides non-finite values and keeps grouped litres", () => {
    assert.equal(formatLitres(null), "--");
    assert.equal(formatLitres(Number.NaN), "--");
    assert.equal(formatLitres(Number.POSITIVE_INFINITY), "--");
    assert.equal(formatLitres(0), "0 L");
    assert.equal(formatLitres(-0), "0 L");
    assert.equal(formatLitres(1234.4), "1,234 L");
    assert.equal(formatLitres(1_000_000), "1,000,000 L");
    assert.equal(formatLitres(1_000_000).includes("e"), false);
  });
});

describe("formatDays", () => {
  it("rounds to a tenth and avoids a signed zero", () => {
    assert.equal(formatDays(undefined), "--");
    assert.equal(formatDays(0), "0 days");
    assert.equal(formatDays(1), "1 day");
    assert.equal(formatDays(6.19), "6.2 days");
  });
});
