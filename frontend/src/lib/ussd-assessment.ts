// Adapted from kaksv's AquaResilience USSD demonstration, revision
// 7fdfc03a59044b7c1405b34412246e05ccb41c17 (owner-confirmed MIT reuse).
// The regional rainfall figures and crop-demand weights are synthetic examples.
export const regions = [
  { name: "Central", rainMm: 32 }, { name: "Eastern", rainMm: 48 },
  { name: "Northern", rainMm: 18 }, { name: "Western", rainMm: 55 },
] as const;

export const crops = [
  { name: "Maize", demand: 1 }, { name: "Beans", demand: 1 },
  { name: "Cassava", demand: 0 }, { name: "Sorghum", demand: 0 },
  { name: "Groundnuts", demand: 0 }, { name: "Rice", demand: 2 },
] as const;

export const rainfallOptions = ["Regular rainfall", "Irregular rainfall", "Little or no rainfall", "Not sure", "Describe your situation"] as const;
export const waterSources = ["Reliable source", "Seasonal source", "Limited/no source", "Not sure", "Describe your water access"] as const;

export type FarmerContext = {
  region?: typeof regions[number];
  crop?: typeof crops[number];
  cropName?: string;
  rainfall?: number;
  rainfallText?: string;
  water?: number;
  waterText?: string;
};

type Assessment = { outcome: string; reason: string; action: string; limitation: string };
const limitation = "Uses simulated information. This is not a verified planting forecast.";

export function assessPlanting(context: FarmerContext): Assessment {
  const { region, crop, rainfall, water } = context;
  if (!region || !crop || rainfall === undefined || rainfall >= 3 || water === undefined || water >= 3) {
    return {
      outcome: "Insufficient information",
      reason: "The example cannot assess a custom crop, uncertain observations or written descriptions.",
      action: "Check whether the soil is still wet or has dried out and ask a local agricultural extension worker before planting.",
      limitation,
    };
  }
  // Preserve the contributor's synthetic scoring. Observed rainfall is recorded
  // separately because the example has no validated way to turn it into a score.
  const rainScore = region.rainMm >= 40 ? 2 : region.rainMm >= 25 ? 1 : 0;
  const score = rainScore + (2 - water) - crop.demand;
  const [outcome, action] = score >= 2
    ? ["GOOD PREPAREDNESS (simulated)", "Check local conditions before planting."]
    : score >= 0
      ? ["CAUTION (simulated)", "Check whether the soil is still wet or has dried out and ask an extension worker."]
      : ["HIGH WATER RISK (simulated)", "Conserve water and discuss planting timing or crop choices with an extension worker."];
  return {
    outcome,
    reason: `The example combines sample rainfall for ${region.name}, the example water needs of ${crop.name}, and your selected water access. Your rainfall observation is recorded separately and does not change the example score.`,
    action,
    limitation,
  };
}

const waterGuidance = [
  "Protect your water point, keep storage clean and monitor supply.",
  "Store water safely, repair leaks and plan use during dry weeks.",
  "Prioritise essential use, identify a backup source and seek local water support.",
] as const;

export function assessWater(context: FarmerContext): Assessment {
  const { water } = context;
  if (water === undefined || water >= waterGuidance.length) return {
    outcome: "Insufficient information",
    reason: "The demonstration cannot interpret uncertain or written water access information.",
    action: "Check which water sources are available and seek local water support if needed.",
    limitation: "General demonstration guidance only. Water availability has not been verified.",
  };
  return {
    outcome: "Water shortage preparedness",
    reason: `You selected ${waterSources[water]}.`,
    action: waterGuidance[water]!,
    limitation: "General demonstration guidance only. Water availability has not been verified.",
  };
}

export function formatAssessment(assessment: Assessment, context: FarmerContext): string {
  const details = [
    context.region && `Region: ${context.region.name}`,
    (context.crop || context.cropName) && `Crop: ${context.crop?.name ?? context.cropName}`,
    context.rainfall !== undefined && `Rainfall: ${context.rainfallText ?? rainfallOptions[context.rainfall]}`,
    context.water !== undefined && `Water access: ${context.waterText ?? waterSources[context.water]}`,
  ].filter(Boolean).join("\n");
  return `Outcome: ${assessment.outcome}\n\nReason: ${assessment.reason}\n\nNext action: ${assessment.action}\n\nSimulation limitation: ${assessment.limitation}\n\nYour answers\n${details}`;
}
