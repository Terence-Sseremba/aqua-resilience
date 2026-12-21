import { assessPlanting, crops, regions, waterGuidance, waterSources } from "./ussd-assessment";

export type UssdSession = {
  choices: readonly number[];
  error: string | null;
};

export type UssdScreen = { message: string; options: readonly string[] };

export const startUssd = (): UssdSession => ({ choices: [], error: null });

export function ussdScreen(session: UssdSession): UssdScreen {
  const [journey, region, crop, water] = session.choices;
  if (journey === undefined) return { message: "AquaResilience Farmer", options: ["Check crop planting", "Water preparedness"] };
  if (journey === 1) {
    return region === undefined
      ? { message: "Water preparedness", options: waterSources }
      : { message: `${waterGuidance[region]}\nDemo guidance only.`, options: [] };
  }
  if (region === undefined) return { message: "Select your region", options: regions.map(item => item.name) };
  if (crop === undefined) return { message: "Which crop do you want to plant?", options: crops.map(item => item.name) };
  if (water === undefined) return { message: "How reliable is your water access?", options: waterSources };
  return { message: assessPlanting(regions[region]!, crops[crop]!, water), options: [] };
}

export function chooseUssd(session: UssdSession, input: string): UssdSession {
  const { options } = ussdScreen(session);
  if (options.length === 0) return session;
  const choice = input.trim();
  if (!/^[1-6]$/.test(choice) || Number(choice) > options.length) {
    return { ...session, error: `Choose a number from 1 to ${options.length}.` };
  }
  return { choices: [...session.choices, Number(choice) - 1], error: null };
}
