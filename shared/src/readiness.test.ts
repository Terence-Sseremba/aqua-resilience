import { describe, expect, it } from "vitest";
import type { AssessmentInput, AssessmentResult, ValidationIssue, WaterResource } from "./index.js";
import { AssessmentValidationError, assessReadiness, validateAssessmentInput } from "./index.js";
import { findArithmeticIssues } from "./readiness.js";

const resource = (id: string, usableLitres: number, operational = true): WaterResource => ({
  id,
  name: `Resource ${id}`,
  usableLitres,
  operational,
});

const input = (overrides: Partial<AssessmentInput> = {}): AssessmentInput => ({
  population: 100,
  litresPerPersonPerDay: 10,
  planningDays: 3,
  resources: [],
  ...overrides,
});

/** Returns the issues for untrusted data, failing the test if validation unexpectedly passes. */
function issuesFor(value: unknown): ValidationIssue[] {
  const result = validateAssessmentInput(value);
  if (result.ok) throw new Error("Expected validation to fail");
  return result.issues;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

describe("assessReadiness calculations", () => {
  it("reproduces the AQ-002 sample shortage scenario", () => {
    const result = assessReadiness({
      population: 420,
      litresPerPersonPerDay: 20,
      planningDays: 7,
      resources: [resource("tank", 40_000), resource("borehole", 12_000), resource("truck", 25_000, false)],
    });
    expect(result).toEqual<AssessmentResult>({
      availableLitres: 52_000,
      dailyDemandLitres: 8_400,
      planningDemandLitres: 58_800,
      coverageDays: 52_000 / 8_400,
      projectedDeficitLitres: 6_800,
      status: "shortage",
    });
  });

  it("reports covered when supply exceeds planning demand", () => {
    const result = assessReadiness(input({ resources: [resource("a", 5_000)] }));
    expect(result).toMatchObject({ planningDemandLitres: 3_000, coverageDays: 5, projectedDeficitLitres: 0, status: "covered" });
  });

  it("treats an empty resource list as zero availability", () => {
    const result = assessReadiness(input());
    expect(result).toMatchObject({ availableLitres: 0, coverageDays: 0, projectedDeficitLitres: 3_000, status: "shortage" });
  });

  it("never counts unavailable resources toward supply", () => {
    const result = assessReadiness(input({ resources: [resource("a", 1_000_000, false), resource("b", 0, false)] }));
    expect(result).toMatchObject({ availableLitres: 0, projectedDeficitLitres: 3_000, status: "shortage" });
  });

  it.each([
    ["zero population", { population: 0 }],
    ["zero demand rate", { litresPerPersonPerDay: 0 }],
  ])("reports no-demand for %s regardless of supply", (_label, overrides) => {
    for (const resources of [[], [resource("a", 10)]]) {
      const result = assessReadiness(input({ ...overrides, resources }));
      expect(result).toMatchObject({ dailyDemandLitres: 0, planningDemandLitres: 0, coverageDays: null, projectedDeficitLitres: 0, status: "no-demand" });
    }
  });

  it("reports covered with zero deficit when supply exactly meets demand", () => {
    const result = assessReadiness(input({ resources: [resource("a", 2_000), resource("b", 1_000)] }));
    expect(result).toMatchObject({ availableLitres: 3_000, planningDemandLitres: 3_000, coverageDays: 3, projectedDeficitLitres: 0, status: "covered" });
  });

  it("keeps fractional litres without premature rounding", () => {
    const result = assessReadiness({
      population: 3,
      litresPerPersonPerDay: 2.5,
      planningDays: 2,
      resources: [resource("a", 0.1), resource("b", 0.2)],
    });
    expect(result.availableLitres).toBe(0.1 + 0.2);
    expect(result.dailyDemandLitres).toBe(7.5);
    expect(result.planningDemandLitres).toBe(15);
    expect(result.coverageDays).toBe((0.1 + 0.2) / 7.5);
    expect(result.projectedDeficitLitres).toBe(15 - (0.1 + 0.2));
  });

  it("does not hide a tiny positive shortage behind a tolerance", () => {
    const planning = 1_000.000_000_1;
    const result = assessReadiness({ population: 1, litresPerPersonPerDay: planning, planningDays: 1, resources: [resource("a", 1_000)] });
    expect(result.status).toBe("shortage");
    expect(result.projectedDeficitLitres).toBeGreaterThan(0);
  });

  it("keeps a minimal positive demand rate out of the no-demand state", () => {
    const result = assessReadiness(input({ population: 1, litresPerPersonPerDay: Number.MIN_VALUE, planningDays: 1 }));
    expect(result).toMatchObject({ dailyDemandLitres: Number.MIN_VALUE, status: "shortage" });
  });

  it("normalises an accepted negative-zero population to positive zero outputs", () => {
    const result = assessReadiness(input({ population: -0, resources: [resource("a", -0)] }));
    expect(Object.is(result.dailyDemandLitres, 0)).toBe(true);
    expect(Object.is(result.planningDemandLitres, 0)).toBe(true);
    expect(Object.is(result.availableLitres, 0)).toBe(true);
    expect(result.status).toBe("no-demand");
  });

  it("does not mutate input objects", () => {
    const original = input({ resources: [resource("a", 500), resource("b", 700, false)] });
    const snapshot = structuredClone(original);
    expect(() => assessReadiness(deepFreeze(original))).not.toThrow();
    expect(original).toEqual(snapshot);
    const validated = validateAssessmentInput(original);
    expect(validated.ok && validated.value).not.toBe(original);
    expect(validated.ok && validated.value.resources).not.toBe(original.resources);
  });

  it("returns identical results for identical inputs", () => {
    const first = assessReadiness(input({ resources: [resource("a", 1_234.5)] }));
    const second = assessReadiness(input({ resources: [resource("a", 1_234.5)] }));
    expect(second).toEqual(first);
    expect(assessReadiness(input({ resources: [resource("a", 1_234.5)] }))).toEqual(first);
  });
});

describe("validateAssessmentInput", () => {
  it("accepts valid input and returns an equal copy", () => {
    const value = input({ resources: [resource(" Tank-1 ", 10)] });
    expect(validateAssessmentInput(value)).toEqual({ ok: true, value });
  });

  it.each([null, undefined, 42, "input", [], true])("rejects non-object input %#", value => {
    expect(issuesFor(value)).toEqual([expect.objectContaining({ path: [], code: "invalid_type" })]);
  });

  it("reports every missing top-level field", () => {
    const paths = issuesFor({}).map(found => [found.path, found.code]);
    expect(paths).toEqual([
      [["population"], "required"],
      [["litresPerPersonPerDay"], "required"],
      [["planningDays"], "required"],
      [["resources"], "required"],
    ]);
  });

  it.each<[string, unknown, ValidationIssue["code"]]>([
    ["population", -1, "out_of_range"],
    ["population", 1.5, "invalid_value"],
    ["population", Number.NaN, "invalid_value"],
    ["population", Number.POSITIVE_INFINITY, "invalid_value"],
    ["population", Number.MAX_SAFE_INTEGER + 1, "out_of_range"],
    ["population", "420", "invalid_type"],
    ["population", null, "invalid_type"],
    ["planningDays", 0, "out_of_range"],
    ["planningDays", -7, "out_of_range"],
    ["planningDays", 2.5, "invalid_value"],
    ["planningDays", "7", "invalid_type"],
    ["planningDays", 2 ** 60, "out_of_range"],
    ["litresPerPersonPerDay", -0.5, "out_of_range"],
    ["litresPerPersonPerDay", Number.NaN, "invalid_value"],
    ["litresPerPersonPerDay", Number.NEGATIVE_INFINITY, "invalid_value"],
    ["litresPerPersonPerDay", "20", "invalid_type"],
    ["litresPerPersonPerDay", 20n, "invalid_type"],
    ["resources", {}, "invalid_type"],
    ["resources", "none", "invalid_type"],
  ])("rejects %s = %s without coercion", (field, value, code) => {
    expect(issuesFor({ ...input(), [field]: value })).toEqual([expect.objectContaining({ path: [field], code })]);
  });

  it.each<[string, unknown, ValidationIssue["code"]]>([
    ["id", "", "invalid_value"],
    ["id", "   ", "invalid_value"],
    ["id", 7, "invalid_type"],
    ["name", "\t", "invalid_value"],
    ["name", null, "invalid_type"],
    ["usableLitres", -1, "out_of_range"],
    ["usableLitres", Number.NaN, "invalid_value"],
    ["usableLitres", Number.POSITIVE_INFINITY, "invalid_value"],
    ["usableLitres", "100", "invalid_type"],
    ["operational", "true", "invalid_type"],
    ["operational", 1, "invalid_type"],
  ])("rejects resource %s = %s", (field, value, code) => {
    const bad = { ...resource("bad", 10), [field]: value };
    expect(issuesFor(input({ resources: [resource("ok", 10), bad as WaterResource] }))).toEqual([
      expect.objectContaining({ path: ["resources", 1, field], code }),
    ]);
  });

  it("rejects invalid unavailable resources even though they supply nothing", () => {
    const issues = issuesFor(input({ resources: [{ id: " ", name: "", usableLitres: -5, operational: false }] }));
    expect(issues.map(found => found.path)).toEqual([
      ["resources", 0, "id"],
      ["resources", 0, "name"],
      ["resources", 0, "usableLitres"],
    ]);
  });

  it("rejects duplicate resource IDs, including unavailable resources", () => {
    const issues = issuesFor(input({ resources: [resource("a", 1), resource("b", 2), resource("a", 3, false)] }));
    expect(issues).toEqual([expect.objectContaining({ path: ["resources", 2, "id"], code: "duplicate_id" })]);
  });

  it("compares resource IDs exactly and case-sensitively", () => {
    expect(validateAssessmentInput(input({ resources: [resource("a", 1), resource("A", 1), resource(" a", 1)] })).ok).toBe(true);
  });

  it("rejects non-object resources and sparse-array holes", () => {
    const resources = [resource("a", 1), null, "tank", []];
    resources.length = 5;
    expect(issuesFor({ ...input(), resources }).map(found => found.path)).toEqual([
      ["resources", 1],
      ["resources", 2],
      ["resources", 3],
      ["resources", 4],
    ]);
  });

  it("reports missing resource fields and unknown fields instead of discarding them", () => {
    const issues = issuesFor({ ...input(), extra: true, resources: [{ id: "a", litres: 5 }] });
    expect(issues.map(found => [found.path, found.code])).toEqual([
      [["extra"], "unknown_field"],
      [["resources", 0, "litres"], "unknown_field"],
      [["resources", 0, "name"], "required"],
      [["resources", 0, "usableLitres"], "required"],
      [["resources", 0, "operational"], "required"],
    ]);
  });

  it("ignores inherited properties when checking required fields", () => {
    const inherited = Object.create(input()) as unknown;
    expect(issuesFor(inherited)).toHaveLength(4);
  });

  it("reads each field once so accessors cannot bypass validation", () => {
    let reads = 0;
    const tricky = {
      ...input(),
      get population() {
        reads += 1;
        return reads === 1 ? 10 : -1;
      },
    };
    const result = validateAssessmentInput(tricky);
    expect(reads).toBe(1);
    expect(result.ok && result.value.population).toBe(10);
  });

  it("collects issues from every field before calculating", () => {
    const issues = issuesFor({ population: -1, litresPerPersonPerDay: "x", planningDays: 0, resources: [resource("a", -1)] });
    expect(issues).toHaveLength(4);
  });

  it("detects overflow in available supply", () => {
    const issues = issuesFor(input({ resources: [resource("a", Number.MAX_VALUE), resource("b", Number.MAX_VALUE)] }));
    expect(issues).toEqual([expect.objectContaining({ path: ["resources"], code: "numeric_overflow" })]);
  });

  it("ignores unavailable volumes when checking supply overflow", () => {
    const resources = [resource("a", Number.MAX_VALUE), resource("b", Number.MAX_VALUE, false)];
    expect(validateAssessmentInput(input({ population: 0, resources })).ok).toBe(true);
  });

  it("detects overflow in daily demand, planning demand and coverage", () => {
    expect(issuesFor(input({ population: Number.MAX_SAFE_INTEGER, litresPerPersonPerDay: 1e300 }))).toEqual([
      expect.objectContaining({ code: "numeric_overflow", message: expect.stringContaining("Daily demand") }),
    ]);
    expect(issuesFor(input({ population: 1, litresPerPersonPerDay: Number.MAX_VALUE, planningDays: 2 }))).toEqual([
      expect.objectContaining({ code: "numeric_overflow", message: expect.stringContaining("Planning demand") }),
    ]);
    expect(issuesFor(input({ population: 1, litresPerPersonPerDay: Number.MIN_VALUE, planningDays: 1, resources: [resource("a", 1e10)] }))).toEqual([
      expect.objectContaining({ code: "numeric_overflow", message: expect.stringContaining("Coverage days") }),
    ]);
  });

  it("detects positive demand that underflows to zero", () => {
    // Integer populations cannot underflow a positive rate, so exercise the guard directly.
    const underflowed: AssessmentResult = {
      availableLitres: 0,
      dailyDemandLitres: 0,
      planningDemandLitres: 0,
      coverageDays: null,
      projectedDeficitLitres: 0,
      status: "no-demand",
    };
    expect(findArithmeticIssues(input({ litresPerPersonPerDay: Number.MIN_VALUE }), underflowed)).toEqual([
      expect.objectContaining({ code: "numeric_overflow", message: expect.stringContaining("underflowed") }),
    ]);
    expect(findArithmeticIssues(input({ population: 0 }), underflowed)).toEqual([]);
  });
});

describe("assessReadiness defensive validation", () => {
  it("throws AssessmentValidationError with issues for invalid typed input", () => {
    const call = () => assessReadiness(input({ population: 1.5, resources: [resource("a", 1), resource("a", 2)] }));
    expect(call).toThrow(AssessmentValidationError);
    try {
      call();
    } catch (error) {
      expect((error as AssessmentValidationError).issues.map(found => found.code)).toEqual(["invalid_value", "duplicate_id"]);
    }
  });

  it("throws instead of returning non-finite results", () => {
    expect(() => assessReadiness(input({ resources: [resource("a", Number.MAX_VALUE), resource("b", Number.MAX_VALUE)] }))).toThrow(
      AssessmentValidationError,
    );
  });
});
