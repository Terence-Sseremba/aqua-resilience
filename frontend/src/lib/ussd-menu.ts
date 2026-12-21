import { assessPlanting, assessWater, crops, formatAssessment, rainfallOptions, regions, waterSources, type FarmerContext } from "./ussd-assessment";

export const demonstrationCode = "*000#";
export const contextLimit = 120;
const cropNameLimit = 60;

type Stage = "dial" | "main" | "region" | "crop" | "cropText" | "rainfall" | "rainfallText" | "water" | "waterText" | "result" | "about";
export type UssdSession = {
  stage: Stage;
  journey?: "planting" | "water";
  context: FarmerContext;
  error: string | null;
};

export type UssdScreen = {
  kind: "dial" | "menu" | "text" | "result";
  message: string;
  options: readonly string[];
  maxLength?: number;
};

export const startUssd = (): UssdSession => ({ stage: "dial", context: {}, error: null });

export function ussdScreen(session: UssdSession): UssdScreen {
  switch (session.stage) {
    case "dial": return { kind: "dial", message: `Dial ${demonstrationCode} to start the simulated service.`, options: [], maxLength: demonstrationCode.length };
    case "main": return { kind: "menu", message: "AquaResilience Farmer", options: ["Assess planting conditions", "Prepare for water shortages", "About this service"] };
    case "region": return { kind: "menu", message: "Select your region", options: regions.map(item => item.name) };
    case "crop": return { kind: "menu", message: "Which crop do you want to plant?", options: [...crops.map(item => item.name), "Other crop"] };
    case "cropText": return { kind: "text", message: "Enter the name of your crop", options: [], maxLength: cropNameLimit };
    case "rainfall": return { kind: "menu", message: "What rainfall have you noticed recently?", options: rainfallOptions };
    case "rainfallText": return { kind: "text", message: "Describe the rainfall you have noticed", options: [], maxLength: contextLimit };
    case "water": return { kind: "menu", message: "How reliable is your water access?", options: waterSources };
    case "waterText": return { kind: "text", message: "Describe your water access", options: [], maxLength: contextLimit };
    case "about": return { kind: "result", message: "This simulated service demonstrates farmer water and planting preparedness. It uses example environmental information and does not contact a carrier or provide a verified planting forecast. Your session stays in this browser until restarted or refreshed.", options: [] };
    case "result": return { kind: "result", message: formatAssessment(session.journey === "planting" ? assessPlanting(session.context) : assessWater(session.context), session.context), options: [] };
  }
}

export function chooseUssd(session: UssdSession, input: string): UssdSession {
  const screen = ussdScreen(session);
  if (screen.kind === "result") return session;
  const value = input.trim();
  if (screen.kind === "dial") {
    return value === demonstrationCode && input.length <= demonstrationCode.length
      ? { ...session, stage: "main", error: null }
      : { ...session, error: `Enter the simulated code ${demonstrationCode}.` };
  }
  if (screen.kind === "text") {
    // Control characters, directional overrides and blank or oversized text are
    // rejected. Accepted content is only displayed as text, never interpreted.
    if (!value || input.length > screen.maxLength! || /[\p{Cc}\p{Cf}]/u.test(input)) {
      return { ...session, error: `Enter 1-${screen.maxLength} characters of plain text.` };
    }
  } else if (input.length > 8 || !/^[1-7]$/.test(value) || Number(value) > screen.options.length) {
    return { ...session, error: `Choose a number from 1 to ${screen.options.length}.` };
  }
  const index = Number(value) - 1;
  const next = (stage: Stage, context: FarmerContext = {}) => ({ ...session, stage, context: { ...session.context, ...context }, error: null });
  switch (session.stage) {
    case "main": return index === 2 ? next("about") : { ...next(index === 0 ? "region" : "water"), journey: index === 0 ? "planting" : "water" };
    case "region": return next("crop", { region: regions[index]! });
    case "crop": return index === crops.length ? next("cropText") : next("rainfall", { crop: crops[index]! });
    case "cropText": return next("rainfall", { cropName: value });
    case "rainfall": return next(index === 4 ? "rainfallText" : "water", { rainfall: index });
    case "rainfallText": return next("water", { rainfallText: value });
    case "water": return next(index === 4 ? "waterText" : "result", { water: index });
    case "waterText": return next("result", { waterText: value });
    default: return session;
  }
}
