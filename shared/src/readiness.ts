import type { AssessmentInput, AssessmentResult, WaterResource } from "./assessment.js";
import type { ValidationIssue } from "./api.js";

/** Outcome of parsing untrusted assessment data; `value` is a fresh copy safe to calculate with. */
export type AssessmentValidationResult =
  | { ok: true; value: AssessmentInput }
  | { ok: false; issues: ValidationIssue[] };

/** Thrown by `assessReadiness` when a typed caller still supplies invalid data. */
export class AssessmentValidationError extends Error {
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    super(`Invalid assessment input: ${issues.map(issue => issue.message).join("; ")}`);
    this.name = "AssessmentValidationError";
    this.issues = issues;
  }
}

const INPUT_FIELDS = ["population", "litresPerPersonPerDay", "planningDays", "resources"] as const;
const RESOURCE_FIELDS = ["id", "name", "usableLitres", "operational"] as const;

type Path = ValidationIssue["path"];
type UnknownRecord = { [key: string]: unknown };

/**
 * Validates untrusted form or API data against the AQ-002 rules without coercion.
 * Structural issues are all reported together; derived-quantity overflow checks run only
 * once the structure is valid, because they need trustworthy numbers to evaluate.
 */
export function validateAssessmentInput(input: unknown): AssessmentValidationResult {
  const issues: ValidationIssue[] = [];
  if (!isRecord(input)) {
    issues.push(issue([], "invalid_type", "Assessment input must be an object."));
    return { ok: false, issues };
  }
  reportUnknownFields(input, INPUT_FIELDS, [], issues);

  const population = readField(input, "population", [], issues);
  const litresPerPersonPerDay = readField(input, "litresPerPersonPerDay", [], issues);
  const planningDays = readField(input, "planningDays", [], issues);
  const rawResources = readField(input, "resources", [], issues);

  checkSafeInteger(population, ["population"], 0, issues);
  checkSafeInteger(planningDays, ["planningDays"], 1, issues);
  checkLitres(litresPerPersonPerDay, ["litresPerPersonPerDay"], issues);
  const resources = parseResources(rawResources, issues);

  if (issues.length > 0) return { ok: false, issues };

  const value: AssessmentInput = {
    population: population as number,
    litresPerPersonPerDay: litresPerPersonPerDay as number,
    planningDays: planningDays as number,
    resources: resources as WaterResource[],
  };
  const arithmetic = findArithmeticIssues(value, calculate(value));
  return arithmetic.length > 0 ? { ok: false, issues: arithmetic } : { ok: true, value };
}

/**
 * Pure, deterministic readiness calculation. The input is validated first so the function
 * can never return NaN, Infinity or a misleading "no-demand" status, even for typed callers.
 * @throws {AssessmentValidationError} when the input breaks any AQ-002 rule.
 */
export function assessReadiness(input: AssessmentInput): AssessmentResult {
  const validation = validateAssessmentInput(input);
  if (!validation.ok) throw new AssessmentValidationError(validation.issues);
  return calculate(validation.value);
}

/** Ordinary IEEE-754 arithmetic: no rounding, epsilon or clamping beyond the deficit floor. */
function calculate(input: AssessmentInput): AssessmentResult {
  // Starting from +0 and adding +0 normalises an accepted -0 input to +0 in the outputs.
  let availableLitres = 0;
  for (const resource of input.resources) {
    if (resource.operational) availableLitres += resource.usableLitres;
  }
  const dailyDemandLitres = input.population * input.litresPerPersonPerDay + 0;
  const planningDemandLitres = dailyDemandLitres * input.planningDays;

  if (dailyDemandLitres === 0) {
    return {
      availableLitres,
      dailyDemandLitres,
      planningDemandLitres,
      coverageDays: null,
      projectedDeficitLitres: 0,
      status: "no-demand",
    };
  }
  return {
    availableLitres,
    dailyDemandLitres,
    planningDemandLitres,
    coverageDays: availableLitres / dailyDemandLitres,
    projectedDeficitLitres: Math.max(0, planningDemandLitres - availableLitres),
    status: availableLitres >= planningDemandLitres ? "covered" : "shortage",
  };
}

/**
 * Detects derived quantities that left the finite range, or positive demand that underflowed
 * to zero. Exported for direct regression testing; not part of the package's public API.
 */
export function findArithmeticIssues(input: AssessmentInput, result: AssessmentResult): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const overflow = (path: Path, quantity: string) =>
    issues.push(issue(path, "numeric_overflow", `${quantity} exceeds the finite numeric range.`));

  // Report only the first quantity to overflow, not the ones that inherit its Infinity.
  const supplyFinite = Number.isFinite(result.availableLitres);
  const dailyFinite = Number.isFinite(result.dailyDemandLitres);
  if (!supplyFinite) overflow(["resources"], "Available litres");
  if (!dailyFinite) overflow([], "Daily demand");
  else if (!Number.isFinite(result.planningDemandLitres)) overflow([], "Planning demand");
  if (supplyFinite && dailyFinite && result.coverageDays !== null && !Number.isFinite(result.coverageDays)) {
    overflow([], "Coverage days");
  }

  const positiveInputs = input.population > 0 && input.litresPerPersonPerDay > 0;
  // ValidationIssue has no underflow code; numeric_overflow covers both range failures.
  if (positiveInputs && (result.dailyDemandLitres === 0 || result.planningDemandLitres === 0)) {
    issues.push(issue([], "numeric_overflow", "Positive demand underflowed to zero litres."));
  }
  return issues;
}

function parseResources(value: unknown, issues: ValidationIssue[]): WaterResource[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    issues.push(issue(["resources"], "invalid_type", "Resources must be an array."));
    return undefined;
  }

  const resources: WaterResource[] = [];
  const firstIndexById = new Map<string, number>();
  // Index loop (not forEach) so sparse-array holes are visited and rejected.
  for (let index = 0; index < value.length; index += 1) {
    const path: Path = ["resources", index];
    const raw: unknown = value[index];
    if (!isRecord(raw)) {
      issues.push(issue(path, "invalid_type", `Resource ${index} must be an object.`));
      continue;
    }
    const before = issues.length;
    reportUnknownFields(raw, RESOURCE_FIELDS, path, issues);
    const id = readField(raw, "id", path, issues);
    const name = readField(raw, "name", path, issues);
    const usableLitres = readField(raw, "usableLitres", path, issues);
    const operational = readField(raw, "operational", path, issues);

    checkNonBlankString(id, [...path, "id"], issues);
    checkNonBlankString(name, [...path, "name"], issues);
    checkLitres(usableLitres, [...path, "usableLitres"], issues);
    if (operational !== undefined && typeof operational !== "boolean") {
      issues.push(issue([...path, "operational"], "invalid_type", "Operational must be a boolean."));
    }

    // Exact, case-sensitive comparison across all resources, operational or not.
    if (typeof id === "string" && id.trim() !== "") {
      const firstIndex = firstIndexById.get(id);
      if (firstIndex === undefined) firstIndexById.set(id, index);
      else issues.push(issue([...path, "id"], "duplicate_id", `Resource ID duplicates resource ${firstIndex}.`));
    }

    if (issues.length === before) {
      resources.push({
        id: id as string,
        name: name as string,
        usableLitres: usableLitres as number,
        operational: operational as boolean,
      });
    }
  }
  return resources;
}

function readField(record: UnknownRecord, key: string, parent: Path, issues: ValidationIssue[]): unknown {
  // Own properties only, so prototype values cannot satisfy required fields.
  // Read once so an accessor cannot return different values to validation and the copy.
  const value = Object.hasOwn(record, key) ? record[key] : undefined;
  if (value === undefined) issues.push(issue([...parent, key], "required", `${key} is required.`));
  return value;
}

function reportUnknownFields(record: UnknownRecord, allowed: readonly string[], parent: Path, issues: ValidationIssue[]): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) issues.push(issue([...parent, key], "unknown_field", `${key} is not a recognised field.`));
  }
}

function checkSafeInteger(value: unknown, path: Path, minimum: number, issues: ValidationIssue[]): void {
  if (value === undefined) return;
  const label = String(path[path.length - 1]);
  if (typeof value !== "number") {
    issues.push(issue(path, "invalid_type", `${label} must be a number.`));
  } else if (!Number.isFinite(value) || !Number.isInteger(value)) {
    issues.push(issue(path, "invalid_value", `${label} must be a whole number.`));
  } else if (!Number.isSafeInteger(value) || value < minimum) {
    issues.push(issue(path, "out_of_range", `${label} must be a safe integer of at least ${minimum}.`));
  }
}

function checkLitres(value: unknown, path: Path, issues: ValidationIssue[]): void {
  if (value === undefined) return;
  const label = String(path[path.length - 1]);
  if (typeof value !== "number") {
    issues.push(issue(path, "invalid_type", `${label} must be a number.`));
  } else if (!Number.isFinite(value)) {
    issues.push(issue(path, "invalid_value", `${label} must be finite.`));
  } else if (value < 0) {
    issues.push(issue(path, "out_of_range", `${label} must not be negative.`));
  }
}

function checkNonBlankString(value: unknown, path: Path, issues: ValidationIssue[]): void {
  if (value === undefined) return;
  const label = String(path[path.length - 1]);
  if (typeof value !== "string") {
    issues.push(issue(path, "invalid_type", `${label} must be a string.`));
  } else if (value.trim() === "") {
    // Blankness is checked on a trimmed view, but the original string is kept untouched.
    issues.push(issue(path, "invalid_value", `${label} must not be blank.`));
  }
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function issue(path: Path, code: ValidationIssue["code"], message: string): ValidationIssue {
  return { path, code, message };
}
