import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AssessmentInput } from "./contracts/assessment";
import { parseAssessmentDraft, simulatedSample } from "./inventory";
import { assessReadiness, suggestActions } from "./readiness";

function sampleInput(): AssessmentInput {
  const parsed = parseAssessmentDraft(simulatedSample());
  if (!parsed.input) throw new Error("sample should parse");
  return parsed.input;
}

describe("assessReadiness", () => {
  it("excludes offline water and reports a shortage for the sample", () => {
    const result = assessReadiness(sampleInput());
    assert.equal(result.availableLitres, 52_000);
    assert.equal(result.dailyDemandLitres, 8_400);
    assert.equal(result.projectedDeficitLitres, 6_800);
    assert.ok(result.coverageDays !== null && Math.abs(result.coverageDays - 52000 / 8400) < 0.001);
    assert.equal(result.status, "shortage");
    assert.equal(result.countedResources, 2);
    assert.equal(result.excludedResources, 1);
  });

  it("switches to covered when counted water meets the plan", () => {
    const input = sampleInput();
    input.resources[0]!.usableLitres = 50_000;
    const result = assessReadiness(input);
    assert.equal(result.availableLitres, 62_000);
    assert.equal(result.projectedDeficitLitres, 0);
    assert.equal(result.status, "covered");
  });

  it("treats an empty inventory as zero supply", () => {
    const result = assessReadiness({
      population: 100,
      litresPerPersonPerDay: 20,
      planningDays: 7,
      resources: [],
    });
    assert.equal(result.availableLitres, 0);
    assert.equal(result.dailyDemandLitres, 2_000);
    assert.equal(result.projectedDeficitLitres, 14_000);
    assert.equal(result.coverageDays, 0);
    assert.equal(result.status, "shortage");
  });
});

describe("suggestActions", () => {
  it("asks to inspect limited and offline sources during a shortage", () => {
    const input = sampleInput();
    const titles = suggestActions(input, assessReadiness(input)).map((action) => action.title);
    assert.ok(titles.includes("Inspect offline water points"));
    assert.ok(titles.includes("Inspect limited water points"));
    assert.ok(titles.includes("Check alternative sources"));
    assert.ok(titles.includes("Coordinate water provision"));
  });
});
