import { assessReadiness } from "@aquaresilience/shared";
import { describe, expect, it } from "vitest";
import { actionScenario, suggestActions, toCreateActionRequest } from "./actions";

const base = { population: 420, litresPerPersonPerDay: 20, planningDays: 7 };

describe("suggestActions", () => {
  it("suggests inspections and alternatives for the shortage scenario", () => {
    const result = assessReadiness({
      ...base,
      resources: [
        { id: "a", name: "Borehole", usableLitres: 40_000, operational: true },
        { id: "b", name: "Tank", usableLitres: 12_000, operational: true },
        { id: "c", name: "River", usableLitres: 25_000, operational: false },
      ],
    });
    const ids = suggestActions(
      [
        { name: "Borehole", operationalStatus: "operational" },
        { name: "Tank", operationalStatus: "limited" },
        { name: "River", operationalStatus: "offline" },
      ],
      result,
    ).map((action) => action.id);
    expect(ids).toEqual(["inspect-offline", "inspect-limited", "alternatives", "coordinate"]);
  });

  it("asks to confirm demand when there is none", () => {
    const result = assessReadiness({ ...base, population: 0, resources: [] });
    const ids = suggestActions([], result).map((action) => action.id);
    expect(ids).toEqual(["add-sources", "confirm-demand"]);
  });
});

describe("toCreateActionRequest", () => {
  it("maps a suggestion to the shared CreateActionRequest without persisting it", () => {
    const action = { id: "x", title: "Check", detail: "Details", priority: "High" as const };
    expect(toCreateActionRequest(action)).toEqual({
      title: "Check",
      description: "Details",
      priority: "High",
      status: "Not started",
    });
    expect(toCreateActionRequest(action, "Simulated sample")).toMatchObject({ scenario: "Simulated sample" });
  });
});

describe("actionScenario", () => {
  const sample = {
    ...base,
    resources: [
      { id: "a", name: "Borehole", usableLitres: 40_000, operational: true },
      { id: "b", name: "Tank", usableLitres: 12_000, operational: true },
      { id: "c", name: "River", usableLitres: 25_000, operational: false },
    ],
  };

  it("records the data origin and states that the figures are planning estimates", () => {
    expect(actionScenario("simulated-sample", sample, assessReadiness(sample))).toBe(
      "Simulated sample: 420 people, 20 L per person per day, 7-day plan, projected shortage 6,800 L. Planning estimate, not a measurement.",
    );
    expect(actionScenario("partly-simulated", sample, assessReadiness(sample))).toMatch(/^Simulated sample with edits: /);
    const zero = { ...sample, population: 0 };
    expect(actionScenario("manual", zero, assessReadiness(zero))).toBe(
      "Manually entered figures: 0 people, 20 L per person per day, 7-day plan, no demand. Planning estimate, not a measurement.",
    );
  });
});
