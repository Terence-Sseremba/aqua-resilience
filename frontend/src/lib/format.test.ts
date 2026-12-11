import { describe, expect, it } from "vitest";
import { formatDays, formatLitres } from "./format";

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
});
