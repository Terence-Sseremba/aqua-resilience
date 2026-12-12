import {
  assessReadiness,
  AssessmentValidationError,
  validateAssessmentInput,
  type AssessmentInput,
  type AssessmentResult,
  type WaterResource,
} from "@aquaresilience/shared";
import { operationalStatuses, type OperationalStatus } from "./statuses";

export type ResourceDraft = {
  id: string;
  name: string;
  usableLitres: string;
  operationalStatus: OperationalStatus;
};

/**
 * Form state. Inputs are kept as typed strings; `simulatedFields` lists the field keys that
 * still hold unedited simulated sample values, so editing one value never relabels the
 * remaining sample values as entered (or verified) data.
 */
export type AssessmentDraft = {
  population: string;
  litresPerPersonPerDay: string;
  planningDays: string;
  resources: ResourceDraft[];
  simulatedFields: string[];
};

export type PlanningField = "population" | "litresPerPersonPerDay" | "planningDays";
export type ResourceField = "name" | "usableLitres" | "operationalStatus";

export type DataOrigin = "simulated-sample" | "partly-simulated" | "manual";

export type FieldErrors = Record<string, string>;

export type ParseResult = {
  ok: boolean;
  /** Exact shared AQ-002 input (no UI-only fields), already accepted by the shared validator. */
  input: AssessmentInput | null;
  errors: FieldErrors;
};

export type DraftAssessment = ParseResult & { result: AssessmentResult | null };

const INTEGER = /^\d+$/;
const DECIMAL = /^\d+(?:\.\d+)?$/;
const PLANNING_FIELDS: PlanningField[] = ["population", "litresPerPersonPerDay", "planningDays"];
const RESOURCE_FIELDS: ResourceField[] = ["name", "usableLitres", "operationalStatus"];

type ParsedNumber = { value?: number; error?: string };

export function emptyDraft(): AssessmentDraft {
  return {
    population: "",
    litresPerPersonPerDay: "",
    planningDays: "",
    resources: [],
    simulatedFields: [],
  };
}

/** Simulated demonstration scenario. These are not community measurements. */
export function simulatedSample(): AssessmentDraft {
  const resources: ResourceDraft[] = [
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
  ];
  return {
    population: "420",
    litresPerPersonPerDay: "20",
    planningDays: "7",
    resources,
    simulatedFields: [
      ...PLANNING_FIELDS,
      ...resources.flatMap((resource) =>
        RESOURCE_FIELDS.map((field) => resourceErrorKey(resource.id, field)),
      ),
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

export function updatePlanningField(
  draft: AssessmentDraft,
  key: PlanningField,
  value: string,
): AssessmentDraft {
  return { ...draft, [key]: value, simulatedFields: without(draft.simulatedFields, [key]) };
}

export function updateResource(
  draft: AssessmentDraft,
  id: string,
  patch: Partial<Omit<ResourceDraft, "id">>,
): AssessmentDraft {
  const edited = (Object.keys(patch) as ResourceField[]).map((field) => resourceErrorKey(id, field));
  return {
    ...draft,
    resources: draft.resources.map((resource) =>
      resource.id === id ? { ...resource, ...patch } : resource,
    ),
    simulatedFields: without(draft.simulatedFields, edited),
  };
}

export function removeResource(draft: AssessmentDraft, id: string): AssessmentDraft {
  return {
    ...draft,
    resources: draft.resources.filter((resource) => resource.id !== id),
    simulatedFields: draft.simulatedFields.filter((key) => !key.startsWith(`resource.${id}.`)),
  };
}

export const addResourceButtonId = "add-water-resource";

/** Where keyboard focus goes after removing a resource: the next card, else the previous one, else the add button. */
export function focusAfterRemoving(resources: ResourceDraft[], id: string): string {
  const index = resources.findIndex((resource) => resource.id === id);
  const neighbour = index === -1 ? undefined : (resources[index + 1] ?? resources[index - 1]);
  return neighbour ? fieldDomId(resourceErrorKey(neighbour.id, "name")) : addResourceButtonId;
}

export function isSimulated(draft: AssessmentDraft, key: string): boolean {
  return draft.simulatedFields.includes(key);
}

export function isResourceSimulated(draft: AssessmentDraft, id: string): boolean {
  return RESOURCE_FIELDS.some((field) => isSimulated(draft, resourceErrorKey(id, field)));
}

export function dataOrigin(draft: AssessmentDraft): DataOrigin {
  const total = PLANNING_FIELDS.length + draft.resources.length * RESOURCE_FIELDS.length;
  if (draft.simulatedFields.length === 0) return "manual";
  return draft.simulatedFields.length === total ? "simulated-sample" : "partly-simulated";
}

export function originLabel(origin: DataOrigin): string {
  if (origin === "simulated-sample") return "Simulated sample";
  if (origin === "partly-simulated") {
    return "Simulated sample with your edits. Values marked Simulated are still sample data, not measurements";
  }
  return "Manually entered";
}

/** UI status → shared contract. Limited sources stay operational at their entered usable litres. */
export function toSharedResource(resource: {
  id: string;
  name: string;
  usableLitres: number;
  operationalStatus: OperationalStatus;
}): WaterResource {
  return {
    id: resource.id,
    name: resource.name,
    usableLitres: resource.usableLitres,
    operational: resource.operationalStatus !== "offline",
  };
}

/**
 * Parses form strings with field-level messages, then builds the exact shared AssessmentInput
 * and runs the authoritative AQ-002 validator on it.
 */
export function parseAssessmentDraft(draft: AssessmentDraft): ParseResult {
  const errors: FieldErrors = {};

  const population = parseWholeNumber(draft.population, {
    empty: "Enter the number of people.",
    negative: "Population cannot be negative.",
    invalid: "Enter a whole number of people.",
    min: "Population cannot be negative.",
    minValue: 0,
  });
  if (population.error) errors.population = population.error;

  const litres = parseDecimalNumber(draft.litresPerPersonPerDay, {
    empty: "Enter litres per person per day.",
    negative: "Litres per person per day cannot be negative.",
    invalid: "Enter litres per person as a number, such as 20 or 15.5.",
    min: "Litres per person per day cannot be negative.",
    minValue: 0,
  });
  if (litres.error) errors.litresPerPersonPerDay = litres.error;

  const days = parseWholeNumber(draft.planningDays, {
    empty: "Enter the planning period in days.",
    negative: "Planning days cannot be negative.",
    invalid: "Enter a whole number of days.",
    min: "Enter at least 1 day.",
    minValue: 1,
  });
  if (days.error) errors.planningDays = days.error;

  const resources: WaterResource[] = [];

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
      minValue: 0,
    });
    if (usable.error) errors[litresKey] = usable.error;

    if (!operationalStatuses.includes(resource.operationalStatus)) {
      errors[statusKey] = "Choose an operational status.";
    }

    if (!errors[nameKey] && !errors[litresKey] && !errors[statusKey] && usable.value !== undefined) {
      // Only the shared contract fields are copied; the validator rejects unknown fields.
      resources.push(
        toSharedResource({
          id: resource.id,
          name,
          usableLitres: usable.value,
          operationalStatus: resource.operationalStatus,
        }),
      );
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
  const validation = validateAssessmentInput(candidate);
  if (!validation.ok) {
    for (const issue of validation.issues) {
      const key = issueKey(issue.path, draft);
      errors[key] ??= issue.message;
    }
    return { ok: false, input: null, errors };
  }

  return { ok: true, input: validation.value, errors };
}

/** Parses the draft and runs the shared engine. Never throws, so the UI cannot crash on bad input. */
export function assessDraft(draft: AssessmentDraft): DraftAssessment {
  const parsed = parseAssessmentDraft(draft);
  if (!parsed.input) return { ...parsed, result: null };
  try {
    return { ...parsed, result: assessReadiness(parsed.input) };
  } catch (error) {
    if (!(error instanceof AssessmentValidationError)) throw error;
    return {
      ok: false,
      input: null,
      result: null,
      errors: { ...parsed.errors, form: "Check the planning figures and water sources." },
    };
  }
}

export function resourceErrorKey(id: string, field: ResourceField): string {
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

/** Maps a shared ValidationIssue path back to the form field that should show it. */
function issueKey(path: Array<string | number>, draft: AssessmentDraft): string {
  const [head, index, field] = path;
  if (head === "population" || head === "litresPerPersonPerDay" || head === "planningDays") {
    return head;
  }
  if (head === "resources" && typeof index === "number") {
    const id = draft.resources[index]?.id;
    if (id && (field === "name" || field === "usableLitres")) return resourceErrorKey(id, field);
    if (id && field === "operational") return resourceErrorKey(id, "operationalStatus");
  }
  return "form";
}

function without(keys: string[], remove: string[]): string[] {
  return keys.filter((key) => !remove.includes(key));
}

type NumberMessages = {
  empty: string;
  negative: string;
  invalid: string;
  min: string;
  minValue: number;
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

// Upper limits and overflow are left to the shared AQ-002 validator.
function checkRange(value: number, messages: NumberMessages): ParsedNumber {
  if (!Number.isFinite(value)) return { error: messages.invalid };
  if (value < messages.minValue) return { error: messages.min };
  return { value };
}
