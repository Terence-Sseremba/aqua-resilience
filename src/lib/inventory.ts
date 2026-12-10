import {
  assessmentInputSchema,
  operationalStatuses,
  type AssessmentInput,
  type DataOrigin,
  type OperationalStatus,
} from "./contracts/assessment";

export type ResourceDraft = {
  id: string;
  name: string;
  usableLitres: string;
  operationalStatus: OperationalStatus;
};

export type AssessmentDraft = {
  population: string;
  litresPerPersonPerDay: string;
  planningDays: string;
  resources: ResourceDraft[];
  origin: DataOrigin;
};

export type { DataOrigin } from "./contracts/assessment";

export type FieldErrors = Record<string, string>;

export type ParseResult = {
  ok: boolean;
  input: AssessmentInput | null;
  errors: FieldErrors;
};

const INTEGER = /^\d+$/;
const DECIMAL = /^\d+(?:\.\d+)?$/;

type ParsedNumber = { value?: number; error?: string };

export function emptyDraft(): AssessmentDraft {
  return {
    population: "",
    litresPerPersonPerDay: "",
    planningDays: "",
    resources: [],
    origin: "manual",
  };
}

export function simulatedSample(): AssessmentDraft {
  return {
    population: "420",
    litresPerPersonPerDay: "20",
    planningDays: "7",
    origin: "simulated-sample",
    resources: [
      {
        id: "sample-borehole",
        name: "Community borehole",
        usableLitres: "40000",
        operationalStatus: "operational",
      },
      {
        id: "sample-tank",
        name: "School tank",
        usableLitres: "12000",
        operationalStatus: "limited",
      },
      {
        id: "sample-river",
        name: "River intake",
        usableLitres: "25000",
        operationalStatus: "offline",
      },
    ],
  };
}

export function createResourceDraft(): ResourceDraft {
  return {
    id: createResourceId(),
    name: "",
    usableLitres: "",
    operationalStatus: "operational",
  };
}

export function createResourceId(): string {
  return crypto.randomUUID();
}

export function originLabel(origin: DataOrigin): string {
  return origin === "simulated-sample" ? "Simulated sample" : "Manually entered";
}

export function parseAssessmentDraft(draft: AssessmentDraft): ParseResult {
  const errors: FieldErrors = {};

  const population = parseWholeNumber(draft.population, {
    empty: "Enter the number of people.",
    negative: "Population cannot be negative.",
    invalid: "Enter a whole number of people.",
    min: "Enter a population of at least 1.",
    max: "Enter a population of 10,000,000 or less.",
    minValue: 1,
    maxValue: 10_000_000,
  });
  if (population.error) errors.population = population.error;

  const litres = parseDecimalNumber(draft.litresPerPersonPerDay, {
    empty: "Enter litres per person per day.",
    negative: "Litres per person per day cannot be negative.",
    invalid: "Enter litres per person as a number, such as 20 or 15.5.",
    min: "Enter more than 0 litres per person per day.",
    max: "Enter 1,000 litres per person per day or less.",
    minValue: 0,
    minExclusive: true,
    maxValue: 1_000,
  });
  if (litres.error) errors.litresPerPersonPerDay = litres.error;

  const days = parseWholeNumber(draft.planningDays, {
    empty: "Enter the planning period in days.",
    negative: "Planning days cannot be negative.",
    invalid: "Enter a whole number of days.",
    min: "Enter at least 1 day.",
    max: "Enter 3,650 days or fewer.",
    minValue: 1,
    maxValue: 3_650,
  });
  if (days.error) errors.planningDays = days.error;

  const resources: AssessmentInput["resources"] = [];

  for (const resource of draft.resources) {
    const name = resource.name.trim();
    const nameKey = resourceErrorKey(resource.id, "name");
    const litresKey = resourceErrorKey(resource.id, "usableLitres");
    const statusKey = resourceErrorKey(resource.id, "operationalStatus");

    if (!name) errors[nameKey] = "Enter a name for this water source.";
    else if (name.length > 80) {
      errors[nameKey] = "Use 80 characters or fewer for the source name.";
    }

    const usable = parseDecimalNumber(resource.usableLitres, {
      empty: "Enter usable litres for this source.",
      negative: "Usable litres cannot be negative.",
      invalid: "Enter usable litres as a number, such as 12000 or 500.5.",
      min: "Usable litres cannot be negative.",
      max: "Enter a volume of 1,000,000,000,000 litres or less.",
      minValue: 0,
      maxValue: 1_000_000_000_000,
    });
    if (usable.error) errors[litresKey] = usable.error;

    if (!operationalStatuses.includes(resource.operationalStatus)) {
      errors[statusKey] = "Choose an operational status.";
    }

    if (!errors[nameKey] && !errors[litresKey] && !errors[statusKey] && usable.value !== undefined) {
      resources.push({
        id: resource.id,
        name,
        usableLitres: usable.value,
        operationalStatus: resource.operationalStatus,
      });
    }
  }

  if (
    population.value === undefined ||
    litres.value === undefined ||
    days.value === undefined ||
    resources.length !== draft.resources.length
  ) {
    return { ok: false, input: null, errors };
  }

  const candidate: AssessmentInput = {
    population: population.value,
    litresPerPersonPerDay: litres.value,
    planningDays: days.value,
    resources,
  };
  const parsed = assessmentInputSchema.safeParse(candidate);
  if (!parsed.success) {
    errors.form = "Check the planning figures and water sources.";
    return { ok: false, input: null, errors };
  }

  return { ok: true, input: parsed.data, errors };
}

export function resourceErrorKey(
  id: string,
  field: "name" | "usableLitres" | "operationalStatus",
): string {
  return `resource.${id}.${field}`;
}

export function fieldDomId(key: string): string {
  if (key === "population") return "population";
  if (key === "litresPerPersonPerDay") return "litres-per-person";
  if (key === "planningDays") return "planning-days";
  const match = /^resource\.(.+)\.(name|usableLitres|operationalStatus)$/.exec(key);
  if (!match) return key;
  const [, id, field] = match;
  if (field === "usableLitres") return `resource-${id}-litres`;
  if (field === "operationalStatus") return `resource-${id}-status`;
  return `resource-${id}-name`;
}

type NumberMessages = {
  empty: string;
  negative: string;
  invalid: string;
  min: string;
  max: string;
  minValue: number;
  maxValue: number;
  minExclusive?: boolean;
};

function parseWholeNumber(raw: string, messages: NumberMessages): ParsedNumber {
  const text = raw.trim();
  if (!text) return { error: messages.empty };
  if (text.startsWith("-")) return { error: messages.negative };
  if (!INTEGER.test(text)) return { error: messages.invalid };
  return checkRange(Number(text), messages);
}

function parseDecimalNumber(raw: string, messages: NumberMessages): ParsedNumber {
  const text = raw.trim();
  if (!text) return { error: messages.empty };
  if (text.startsWith("-")) return { error: messages.negative };
  if (!DECIMAL.test(text)) return { error: messages.invalid };
  return checkRange(Number(text), messages);
}

function checkRange(value: number, messages: NumberMessages): ParsedNumber {
  if (!Number.isFinite(value)) return { error: messages.invalid };
  if (messages.minExclusive ? value <= messages.minValue : value < messages.minValue) {
    return { error: messages.min };
  }
  if (value > messages.maxValue) return { error: messages.max };
  return { value };
}
