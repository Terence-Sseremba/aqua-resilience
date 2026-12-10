import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseAssessmentDraft, simulatedSample } from "./inventory";

describe("parseAssessmentDraft", () => {
  it("accepts the simulated sample and keeps three resources", () => {
    const result = parseAssessmentDraft(simulatedSample());
    assert.equal(result.ok, true);
    assert.equal(result.input?.resources.length, 3);
    assert.equal(result.input?.population, 420);
    assert.equal(result.input?.litresPerPersonPerDay, 20);
    assert.equal(result.input?.planningDays, 7);
    assert.equal(result.input?.resources[2]?.operationalStatus, "offline");
  });

  it("rejects negative and empty planning figures", () => {
    const result = parseAssessmentDraft({
      ...simulatedSample(),
      population: "-4",
      litresPerPersonPerDay: "-1",
      planningDays: "0",
    });
    assert.equal(result.ok, false);
    assert.match(result.errors.population, /cannot be negative/);
    assert.match(result.errors.litresPerPersonPerDay, /cannot be negative/);
    assert.match(result.errors.planningDays, /at least 1 day/);
  });

  it("rejects decimal population and zero daily use", () => {
    const result = parseAssessmentDraft({
      ...simulatedSample(),
      population: "10.5",
      litresPerPersonPerDay: "0",
    });
    assert.equal(result.ok, false);
    assert.match(result.errors.population, /whole number/);
    assert.match(result.errors.litresPerPersonPerDay, /more than 0/);
  });

  it("rejects a negative resource volume and a blank name", () => {
    const result = parseAssessmentDraft({
      population: "10",
      litresPerPersonPerDay: "15",
      planningDays: "3",
      origin: "manual",
      resources: [
        {
          id: "a",
          name: "   ",
          usableLitres: "-20",
          operationalStatus: "operational",
        },
        {
          id: "b",
          name: "Yard tank",
          usableLitres: "0",
          operationalStatus: "operational",
        },
      ],
    });
    assert.equal(result.ok, false);
    assert.match(result.errors["resource.a.name"], /name/);
    assert.match(result.errors["resource.a.usableLitres"], /cannot be negative/);
  });

  it("allows zero usable litres on a named source", () => {
    const result = parseAssessmentDraft({
      population: "10",
      litresPerPersonPerDay: "15",
      planningDays: "3",
      origin: "manual",
      resources: [
        {
          id: "b",
          name: "Yard tank",
          usableLitres: "0",
          operationalStatus: "operational",
        },
      ],
    });
    assert.equal(result.ok, true);
    assert.equal(result.input?.resources[0]?.usableLitres, 0);
  });
});
