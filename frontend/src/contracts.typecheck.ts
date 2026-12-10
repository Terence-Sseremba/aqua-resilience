import type { AssessmentInput, GetActionsResponse } from "@aquaresilience/shared";

// Compile-only fixtures prove the frontend resolves the shared package's public exports.
export const frontendInput = {
  population: 0, litresPerPersonPerDay: 0, planningDays: 1, resources: [],
} satisfies AssessmentInput;
export const emptyActions = { ok: true, data: { actions: [] } } satisfies GetActionsResponse;

// @ts-expect-error Successful action responses must include their data envelope.
export const invalidResponse: GetActionsResponse = { ok: true };
