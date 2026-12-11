import type {
  AssessmentResult, PatchActionRequest, PersistedPreparednessAction,
} from "@aquaresilience/shared";

// Compile-only fixtures check persisted IDs, nullable coverage, and nonempty patches.
export const noDemand = {
  availableLitres: 0, dailyDemandLitres: 0, planningDemandLitres: 0,
  coverageDays: null, projectedDeficitLitres: 0, status: "no-demand",
} satisfies AssessmentResult;
export const patch = { id: "action-1", changes: { community: null } } satisfies PatchActionRequest;

// @ts-expect-error Empty patches are rejected by the shared contract.
export const emptyPatch: PatchActionRequest = { id: "action-1", changes: {} };
// @ts-expect-error API records require a persisted ID.
export const missingId: PersistedPreparednessAction = {
  title: "Inspect source", description: "Check availability", priority: "High", status: "Not started",
};
