/** Quantities are litres. Runtime validation and calculations belong to AQ-002. */
export interface WaterResource {
  id: string;
  name: string;
  usableLitres: number;
  operational: boolean;
}

export interface AssessmentInput {
  population: number;
  litresPerPersonPerDay: number;
  planningDays: number;
  resources: WaterResource[];
}

export interface AssessmentResult {
  availableLitres: number;
  dailyDemandLitres: number;
  planningDemandLitres: number;
  /** Zero daily demand has no numeric coverage duration; never return Infinity. */
  coverageDays: number | null;
  projectedDeficitLitres: number;
  status: "covered" | "shortage" | "no-demand";
}
