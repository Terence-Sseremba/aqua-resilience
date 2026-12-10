import { z } from "zod";

/**
 * Shared assessment contract used by the inventory form and the dashboard.
 * Shape required by AQ-003: { population, litresPerPersonPerDay, planningDays, resources }.
 */
export const operationalStatuses = ["operational", "limited", "offline"] as const;

export const operationalStatusSchema = z.enum(operationalStatuses);

export const waterResourceSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  usableLitres: z.number().nonnegative().max(1_000_000_000_000),
  operationalStatus: operationalStatusSchema,
});

export const assessmentInputSchema = z.object({
  population: z.number().int().positive().max(10_000_000),
  litresPerPersonPerDay: z.number().positive().max(1_000),
  planningDays: z.number().int().positive().max(3_650),
  resources: z.array(waterResourceSchema),
});

export type OperationalStatus = z.infer<typeof operationalStatusSchema>;
export type WaterResource = z.infer<typeof waterResourceSchema>;
export type AssessmentInput = z.infer<typeof assessmentInputSchema>;

export type ReadinessStatus = "covered" | "shortage";

export type AssessmentOutput = {
  availableLitres: number;
  dailyDemandLitres: number;
  coverageDays: number | null;
  projectedDeficitLitres: number;
  status: ReadinessStatus;
  countedResources: number;
  excludedResources: number;
};

export type SuggestedAction = {
  id: string;
  title: string;
  detail: string;
};

export type DataOrigin = "simulated-sample" | "manual";

export const STATUS_LABELS: Record<OperationalStatus, string> = {
  operational: "Operational",
  limited: "Limited",
  offline: "Offline",
};
