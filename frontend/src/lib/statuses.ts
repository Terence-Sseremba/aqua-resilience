import type { PreparednessAction } from "@aquaresilience/shared";

/**
 * UI-only resource statuses. The shared AQ-002 contract only knows `operational: boolean`,
 * so these are mapped in `toSharedResource` (inventory.ts) before validation.
 */
export const operationalStatuses = ["operational", "limited", "offline"] as const;

export type OperationalStatus = (typeof operationalStatuses)[number];

export const STATUS_LABELS: Record<OperationalStatus, string> = {
  operational: "Operational",
  limited: "Limited",
  offline: "Offline",
};

export type SuggestedAction = {
  id: string;
  title: string;
  detail: string;
  priority: PreparednessAction["priority"];
};
