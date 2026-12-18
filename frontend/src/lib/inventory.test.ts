import { describe, expect, it } from "vitest";
import {
  addResourceButtonId,
  assessDraft,
  dataOrigin,
  fieldDomId,
  focusAfterRemoving,
  isSimulated,
  parseAssessmentDraft,
  removeResource,
  resourceErrorKey,
  simulatedSample,
  updatePlanningField,
  updateResource,
  type AssessmentDraft,
} from "./inventory";

function manualDraft(overrides: Partial<AssessmentDraft> = {}): AssessmentDraft {
  return {
    population: "10",
    litresPerPersonPerDay: "15",
    planningDays: "3",
    resources: [{ id: "b", name: "Yard tank", usableLitres: "0", operationalStatus: "operational" }],
    simulatedFields: [],
    ...overrides,
  };
}

describe("parseAssessmentDraft", () => {
  it("builds the exact shared input for the simulated sample, stripping UI-only fields", () => {
    const result = parseAssessmentDraft(simulatedSample());
    expect(result.ok).toBe(true);
    expect(result.input).toEqual({
      population: 420,
      litresPerPersonPerDay: 20,
      planningDays: 7,
      resources: [
        { id: "sample-borehole", name: "Community borehole", usableLitres: 40_000, operational: true },
        { id: "sample-tank", name: "School tank", usableLitres: 12_000, operational: true },
        { id: "sample-river", name: "River intake", usableLitres: 25_000, operational: false },
      ],
    });
  });

  it("rejects negative and empty planning figures", () => {
    const result = parseAssessmentDraft({
      ...simulatedSample(),
      population: "-4",
      litresPerPersonPerDay: "-1",
      planningDays: "0",
    });
    expect(result.ok).toBe(false);
    expect(result.input).toBeNull();
    expect(result.errors.population).toMatch(/cannot be negative/);
    expect(result.errors.litresPerPersonPerDay).toMatch(/cannot be negative/);
    expect(result.errors.planningDays).toMatch(/at least 1 day/);
  });

  it("rejects decimal population and non-numeric text", () => {
    const result = parseAssessmentDraft(manualDraft({ population: "10.5", litresPerPersonPerDay: "abc" }));
    expect(result.ok).toBe(false);
    expect(result.errors.population).toMatch(/whole number/);
    expect(result.errors.litresPerPersonPerDay).toMatch(/as a number/);
  });

  it("rejects a negative resource volume and a blank name", () => {
    const result = parseAssessmentDraft(
      manualDraft({
        resources: [
          { id: "a", name: "   ", usableLitres: "-20", operationalStatus: "operational" },
          { id: "b", name: "Yard tank", usableLitres: "0", operationalStatus: "operational" },
        ],
      }),
    );
    expect(result.ok).toBe(false);
    expect(result.errors["resource.a.name"]).toMatch(/name/);
    expect(result.errors["resource.a.usableLitres"]).toMatch(/cannot be negative/);
  });

  it("surfaces shared validator issues on the matching field", () => {
    const result = parseAssessmentDraft(
      manualDraft({
        resources: [
          { id: "dup", name: "Tank A", usableLitres: "1", operationalStatus: "operational" },
          { id: "dup", name: "Tank B", usableLitres: "1", operationalStatus: "offline" },
        ],
      }),
    );
    expect(result.ok).toBe(false);
    expect(result.errors["resource.dup.name"]).toBeUndefined();
    expect(Object.values(result.errors).join(" ")).toMatch(/duplicates/);

    const unsafe = parseAssessmentDraft(manualDraft({ population: "99999999999999999999" }));
    expect(unsafe.ok).toBe(false);
    expect(unsafe.errors.population).toMatch(/safe integer/);
  });

  it("allows zero usable litres on a named source", () => {
    const result = parseAssessmentDraft(manualDraft());
    expect(result.ok).toBe(true);
    expect(result.input?.resources[0]?.usableLitres).toBe(0);
  });
});

describe("assessDraft (shared AQ-002 engine)", () => {
  it("reproduces the demonstration scenario", () => {
    const { result } = assessDraft(simulatedSample());
    expect(result).not.toBeNull();
    expect(result?.availableLitres).toBe(52_000);
    expect(result?.dailyDemandLitres).toBe(8_400);
    expect(result?.planningDemandLitres).toBe(58_800);
    expect(result?.coverageDays).toBeCloseTo(6.19, 2);
    expect(result?.projectedDeficitLitres).toBe(6_800);
    expect(result?.status).toBe("shortage");
  });

  it("counts limited sources at full usable litres and excludes offline ones", () => {
    const offlineTank = updateResource(simulatedSample(), "sample-tank", { operationalStatus: "offline" });
    expect(assessDraft(offlineTank).result?.availableLitres).toBe(40_000);

    const riverBack = updateResource(simulatedSample(), "sample-river", { operationalStatus: "limited" });
    const { result } = assessDraft(riverBack);
    expect(result?.availableLitres).toBe(77_000);
    expect(result?.projectedDeficitLitres).toBe(0);
    expect(result?.status).toBe("covered");
  });

  it("handles zero demand with null coverage", () => {
    const { result } = assessDraft(updatePlanningField(simulatedSample(), "population", "0"));
    expect(result?.status).toBe("no-demand");
    expect(result?.coverageDays).toBeNull();
    expect(result?.projectedDeficitLitres).toBe(0);
  });

  it("returns no result instead of throwing for invalid input", () => {
    const outcome = assessDraft(updatePlanningField(simulatedSample(), "planningDays", "-1"));
    expect(outcome.result).toBeNull();
    expect(outcome.errors.planningDays).toBeDefined();
  });
});

describe("simulated provenance", () => {
  it("keeps unedited sample values marked simulated after one edit", () => {
    const sample = simulatedSample();
    expect(dataOrigin(sample)).toBe("simulated-sample");

    const edited = updateResource(sample, "sample-tank", { usableLitres: "15000" });
    expect(dataOrigin(edited)).toBe("partly-simulated");
    expect(isSimulated(edited, "resource.sample-tank.usableLitres")).toBe(false);
    expect(isSimulated(edited, "resource.sample-tank.name")).toBe(true);
    expect(isSimulated(edited, "population")).toBe(true);
  });

  it("reports manual data only once every sample value is replaced or removed", () => {
    let draft = simulatedSample();
    for (const id of ["sample-borehole", "sample-tank", "sample-river"]) draft = removeResource(draft, id);
    draft = updatePlanningField(draft, "population", "100");
    draft = updatePlanningField(draft, "litresPerPersonPerDay", "15");
    expect(dataOrigin(draft)).toBe("partly-simulated");
    draft = updatePlanningField(draft, "planningDays", "5");
    expect(dataOrigin(draft)).toBe("manual");
  });
});

describe("focusAfterRemoving", () => {
  const nameField = (id: string) => fieldDomId(resourceErrorKey(id, "name"));
  const [first, middle, last] = ["a", "b", "c"];
  const resources = [first, middle, last].map((id) => ({
    id,
    name: id,
    usableLitres: "1",
    operationalStatus: "operational" as const,
  }));

  it("moves focus to the next card, or the previous card when the last one is removed", () => {
    expect(focusAfterRemoving(resources, first)).toBe(nameField(middle));
    expect(focusAfterRemoving(resources, middle)).toBe(nameField(last));
    expect(focusAfterRemoving(resources, last)).toBe(nameField(middle));
  });

  it("falls back to the add button when no cards remain or the id is unknown", () => {
    expect(focusAfterRemoving(resources.slice(0, 1), first)).toBe(addResourceButtonId);
    expect(focusAfterRemoving(resources, "missing")).toBe(addResourceButtonId);
  });
});
