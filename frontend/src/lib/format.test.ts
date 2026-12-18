import { describe, expect, it } from "vitest";
import { daysLabel, formatDays, formatLitres } from "./format";

describe("formatLitres", () => {
  it("hides non-finite values and keeps grouped litres", () => {
    expect(formatLitres(null)).toBe("--");
    expect(formatLitres(Number.NaN)).toBe("--");
    expect(formatLitres(Number.POSITIVE_INFINITY)).toBe("--");
    expect(formatLitres(0)).toBe("0 L");
    expect(formatLitres(-0)).toBe("0 L");
    expect(formatLitres(1234.4)).toBe("1,234 L");
    expect(formatLitres(1_000_000)).toBe("1,000,000 L");
    expect(formatLitres(1_000_000).includes("e")).toBe(false);
  });
});

describe("formatDays", () => {
  it("rounds to a tenth and avoids a signed zero", () => {
    expect(formatDays(undefined)).toBe("--");
    expect(formatDays(0)).toBe("0 days");
    expect(formatDays(1)).toBe("1 day");
    expect(formatDays(6.19)).toBe("6.2 days");
  });

  it("shows <0.1 days for positive coverage that rounds to zero, and 0 days only for zero", () => {
    expect(formatDays(0.024)).toBe("<0.1 days");
    expect(formatDays(Number.MIN_VALUE)).toBe("<0.1 days");
    expect(formatDays(0.049)).toBe("<0.1 days");
    expect(formatDays(0.05)).toBe("0.1 days");
    expect(formatDays(0)).toBe("0 days");
    expect(formatDays(-0)).toBe("0 days");
    expect(daysLabel(0.024)).toBe("less than 0.1 days");
    expect(daysLabel(0)).toBe("0 days");
  });

  it("keeps finite values finite when scaling for rounding would overflow", () => {
    expect(formatDays(Number.MAX_VALUE)).not.toContain("∞");
    expect(formatDays(Number.MAX_VALUE).endsWith(" days")).toBe(true);
    expect(formatDays(-Number.MAX_VALUE)).not.toContain("∞");
    expect(formatDays(Number.MAX_VALUE / 5)).not.toContain("∞");
    expect(daysLabel(Number.MAX_VALUE)).not.toContain("∞");
    expect(formatDays(Number.MAX_SAFE_INTEGER)).toBe("9,007,199,254,740,991 days");
    expect(formatDays(Number.POSITIVE_INFINITY)).toBe("--");
  });
});
