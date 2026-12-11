import type { AssessmentResult, CreateActionRequest } from "@aquaresilience/shared";
import type { OperationalStatus, SuggestedAction } from "./statuses";

type NamedResource = { name: string; operationalStatus: OperationalStatus };

/**
 * Locally generated suggestions from the shared AQ-002 result. Nothing here is persisted:
 * the Notion-backed action API (AQ-006) is not connected to this frontend yet.
 */
export function suggestActions(
  resources: NamedResource[],
  result: AssessmentResult,
): SuggestedAction[] {
  const actions: SuggestedAction[] = [];
  const offline = resources.filter((resource) => resource.operationalStatus === "offline");
  const limited = resources.filter((resource) => resource.operationalStatus === "limited");

  if (resources.length === 0) {
    actions.push({
      id: "add-sources",
      title: "Add the water sources you can draw from",
      detail: "List each borehole, tank, or intake with the litres you can actually use.",
      priority: "High",
    });
  }

  if (offline.length > 0) {
    actions.push({
      id: "inspect-offline",
      title: "Inspect offline water points",
      detail: `Check ${listNames(offline)} before treating them as supply.`,
      priority: result.status === "shortage" ? "High" : "Medium",
    });
  }

  if (limited.length > 0) {
    actions.push({
      id: "inspect-limited",
      title: "Inspect limited water points",
      detail: `Confirm the usable volume at ${listNames(limited)}.`,
      priority: "Medium",
    });
  }

  if (result.status === "shortage") {
    actions.push({
      id: "alternatives",
      title: "Check alternative sources",
      detail:
        "Look for nearby boreholes, rainwater, vendors, or a neighbouring community that can share water.",
      priority: "High",
    });
    actions.push({
      id: "coordinate",
      title: "Coordinate water provision",
      detail:
        "Agree who will truck, ration, or share water to cover the shortfall for this planning period.",
      priority: "High",
    });
  } else if (result.status === "no-demand") {
    actions.push({
      id: "confirm-demand",
      title: "Confirm population and daily use",
      detail:
        "Population or litres per person is zero, so there is no demand to plan for. Check these figures.",
      priority: "Medium",
    });
  } else {
    actions.push({
      id: "confirm-volumes",
      title: "Confirm stored volumes",
      detail:
        "Recheck each operational source so the litres you entered still match what is available.",
      priority: "Low",
    });
  }

  return actions;
}

/**
 * Integration point for AQ-006: the body for `POST /api/actions` (shared CreateActionRequest).
 * Not called yet; wire it to a real API client once the action API is merged and reachable.
 */
export function toCreateActionRequest(action: SuggestedAction, scenario?: string): CreateActionRequest {
  return {
    title: action.title,
    description: action.detail,
    priority: action.priority,
    status: "Not started",
    ...(scenario ? { scenario } : {}),
  };
}

function listNames(resources: { name: string }[]): string {
  return resources.map((resource) => resource.name).join(", ");
}
