// Adapted from kaksv's AquaResilience USSD demonstration, revision
// 7fdfc03a59044b7c1405b34412246e05ccb41c17 (owner-confirmed MIT reuse).
// All rainfall inputs are synthetic examples.
export const regions = [
  { name: "Central", rainMm: 32 }, { name: "Eastern", rainMm: 48 },
  { name: "Northern", rainMm: 18 }, { name: "Western", rainMm: 55 },
] as const;

export const crops = [
  { name: "Maize", demand: 1 }, { name: "Beans", demand: 1 },
  { name: "Cassava", demand: 0 }, { name: "Sorghum", demand: 0 },
  { name: "Groundnuts", demand: 0 }, { name: "Rice", demand: 2 },
] as const;

export const waterSources = ["Reliable source", "Seasonal source", "Limited/no source"] as const;

export function assessPlanting(region: typeof regions[number], crop: typeof crops[number], water: number): string {
  const rainScore = region.rainMm >= 40 ? 2 : region.rainMm >= 25 ? 1 : 0;
  const score = rainScore + (2 - water) - crop.demand;
  const [status, guidance] = score >= 2
    ? ["GOOD PREPAREDNESS", "Check local conditions before planting."]
    : score >= 0
      ? ["CAUTION", "Check soil moisture and ask an extension worker."]
      : ["HIGH WATER RISK", "Conserve water or consider a lower-water crop."];
  return `${crop.name}, ${region.name}: ${status}. ${guidance}\nDemo estimate only. Not a live forecast.`;
}

export const waterGuidance = [
  "Protect your water point, keep storage clean and monitor supply.",
  "Store water safely, repair leaks and plan use during dry weeks.",
  "Prioritise essential use, identify a backup source and seek local water support.",
] as const;
