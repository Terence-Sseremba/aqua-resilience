import type {
  AssessmentInput,
  AssessmentOutput,
  SuggestedAction,
} from "./contracts/assessment";

/**
 * Display projection for the readiness dashboard.
 * AQ-002 will own the shared engine. Until then, the dashboard uses this
 * function so entered inventory figures update the result immediately.
 * The output is a calculation from those figures, not a measurement or a forecast.
 *
 * Available litres include operational and limited sources at the usable
 * volume entered. Offline sources stay in the inventory and are excluded.
 */
export function assessReadiness(input: AssessmentInput): AssessmentOutput {
  let availableLitres = 0;
  let countedResources = 0;
  let excludedResources = 0;

  for (const resource of input.resources) {
    if (resource.operationalStatus === "offline") {
      excludedResources += 1;
      continue;
    }
    availableLitres += resource.usableLitres;
    countedResources += 1;
  }

  availableLitres = roundLitres(availableLitres);
  const dailyDemandLitres = roundLitres(
    input.population * input.litresPerPersonPerDay,
  );
  const requiredLitres = roundLitres(dailyDemandLitres * input.planningDays);
  const rawDeficit = requiredLitres - availableLitres;
  const projectedDeficitLitres = rawDeficit <= 0.0005 ? 0 : roundLitres(rawDeficit);
  const coverageDays =
    dailyDemandLitres > 0 ? availableLitres / dailyDemandLitres : null;

  return {
    availableLitres,
    dailyDemandLitres,
    coverageDays,
    projectedDeficitLitres,
    status: projectedDeficitLitres > 0 ? "shortage" : "covered",
    countedResources,
    excludedResources,
  };
}

export function suggestActions(
  input: AssessmentInput,
  result: AssessmentOutput,
): SuggestedAction[] {
  const actions: SuggestedAction[] = [];
  const offline = input.resources.filter(
    (resource) => resource.operationalStatus === "offline",
  );
  const limited = input.resources.filter(
    (resource) => resource.operationalStatus === "limited",
  );

  if (input.resources.length === 0) {
    actions.push({
      id: "add-sources",
      title: "Add the water sources you can draw from",
      detail:
        "List each borehole, tank, or intake with the litres you can actually use.",
    });
  }

  if (offline.length > 0) {
    actions.push({
      id: "inspect-offline",
      title: "Inspect offline water points",
      detail: `Check ${listNames(offline)} before treating them as supply.`,
    });
  }

  if (limited.length > 0) {
    actions.push({
      id: "inspect-limited",
      title: "Inspect limited water points",
      detail: `Confirm the usable volume at ${listNames(limited)}.`,
    });
  }

  if (result.status === "shortage") {
    actions.push({
      id: "alternatives",
      title: "Check alternative sources",
      detail:
        "Look for nearby boreholes, rainwater, vendors, or a neighbouring community that can share water.",
    });
    actions.push({
      id: "coordinate",
      title: "Coordinate water provision",
      detail:
        "Agree who will truck, ration, or share water to cover the shortfall for this planning period.",
    });
  } else {
    actions.push({
      id: "confirm-volumes",
      title: "Confirm stored volumes",
      detail:
        "Recheck each operational source so the litres you entered still match what is available.",
    });
  }

  return actions;
}

function listNames(resources: { name: string }[]): string {
  return resources.map((resource) => resource.name).join(", ");
}

function roundLitres(value: number): number {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}
