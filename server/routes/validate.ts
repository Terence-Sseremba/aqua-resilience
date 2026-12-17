import { PRIORITIES, STATUSES, TEXT_LIMIT } from "../notion/mapping.js";
import type {
  ActionPriority,
  ActionStatus,
  CreateActionRequest,
  UpdateActionChanges,
} from "../notion/types.js";
import type { PatchActionRequest, ValidationIssue } from "@aquaresilience/shared";

/** The result of checking a request body: the typed value, or every problem found. */
export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; issues: ValidationIssue[] };

const CREATE_FIELD_NAMES = ["title", "description", "priority", "status", "community", "scenario"];
const PATCH_FIELD_NAMES = ["status"];

const NOT_AN_OBJECT: ValidationIssue = {
  path: [],
  code: "invalid_type",
  message: "The request body must be a JSON object.",
};

function issue(
  path: Array<string | number>,
  code: ValidationIssue["code"],
  message: string
): ValidationIssue {
  return { path, code, message };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unknownFieldIssues(
  record: Record<string, unknown>,
  allowed: readonly string[]
): ValidationIssue[] {
  return Object.keys(record)
    .filter(key => !allowed.includes(key))
    .map(key => issue([key], "unknown_field", `"${key}" is not an accepted field.`));
}

function validateTitle(value: unknown): ValidationIssue | null {
  if (value === undefined) return issue(["title"], "required", "The title is required.");
  if (typeof value !== "string") return issue(["title"], "invalid_type", "The title must be text.");
  if (value.trim() === "") return issue(["title"], "required", "The title must not be blank.");
  if (value.trim().length > TEXT_LIMIT) {
    return issue(["title"], "out_of_range", `The title must be at most ${TEXT_LIMIT} characters.`);
  }
  return null;
}

function validateOptionalText(
  value: unknown,
  field: "description" | "community" | "scenario"
): ValidationIssue | null {
  if (value === undefined) return null;
  if (typeof value !== "string") return issue([field], "invalid_type", `The ${field} must be text.`);
  if (value.trim().length > TEXT_LIMIT) {
    return issue([field], "out_of_range", `The ${field} must be at most ${TEXT_LIMIT} characters.`);
  }
  return null;
}

function validateEnumValue(
  value: unknown,
  field: "priority" | "status",
  allowed: readonly string[]
): ValidationIssue | null {
  if (value === undefined) return null;
  if (typeof value !== "string" || !allowed.includes(value)) {
    return issue([field], "invalid_value", `The ${field} must be one of: ${allowed.join(", ")}.`);
  }
  return null;
}

/** Blank or omitted optional text is stored as no value. Called only after validation. */
function textOrNull(value: unknown): string | null {
  if (value === undefined) return null;
  const trimmed = (value as string).trim();
  return trimmed === "" ? null : trimmed;
}

/** Checks the body of POST /api/actions and returns the input for the adapter. */
export function validateCreateAction(
  body: unknown
): ValidationResult<CreateActionRequest> {
  if (!isRecord(body)) return { ok: false, issues: [NOT_AN_OBJECT] };
  const issues = [
    validateTitle(body.title),
    validateOptionalText(body.description, "description"),
    validateEnumValue(body.priority, "priority", PRIORITIES),
    validateEnumValue(body.status, "status", STATUSES),
    validateOptionalText(body.community, "community"),
    validateOptionalText(body.scenario, "scenario"),
    ...unknownFieldIssues(body, CREATE_FIELD_NAMES),
  ].filter((found): found is ValidationIssue => found !== null);
  if (issues.length > 0) return { ok: false, issues };
  // Every value was checked above. The casts only state what the checks proved.
  const value: CreateActionRequest = {
    title: (body.title as string).trim(),
    description: textOrNull(body.description) ?? "",
    priority: (body.priority ?? "Medium") as ActionPriority,
    status: (body.status ?? "Not started") as ActionStatus,
  };
  const community = textOrNull(body.community);
  if (community !== null) value.community = community;
  const scenario = textOrNull(body.scenario);
  if (scenario !== null) value.scenario = scenario;
  return { ok: true, value };
}

/** Checks the body of PATCH /api/actions/:id and returns the change. */
export function validateStatusPatch(
  body: unknown
): ValidationResult<UpdateActionChanges> {
  if (!isRecord(body)) return { ok: false, issues: [NOT_AN_OBJECT] };
  const statusIssue =
    body.status === undefined
      ? issue(["status"], "required", "The status is required.")
      : validateEnumValue(body.status, "status", STATUSES);
  const issues = [statusIssue, ...unknownFieldIssues(body, PATCH_FIELD_NAMES)].filter(
    (found): found is ValidationIssue => found !== null
  );
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, value: { status: body.status as ActionStatus } };
}


const ACTION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type StatusPatchRequest = PatchActionRequest & { changes: UpdateActionChanges };

/** IDs are provider UUIDs. Invalid input is a semantic failure, not a store lookup. */
export function validateActionId(id: unknown): ValidationResult<string> {
  return typeof id === "string" && ACTION_ID.test(id)
    ? { ok: true, value: id }
    : { ok: false, issues: [issue(["id"], "invalid_value", "A valid action UUID is required.")] };
}

/** Canonical body-ID patch plus the two existing path-ID compatibility forms. */
export function validatePatchAction(body: unknown, pathId?: string): ValidationResult<StatusPatchRequest> {
  if (!isRecord(body)) return { ok: false, issues: [NOT_AN_OBJECT] };
  const nested = pathId === undefined || Object.hasOwn(body, "changes");
  const id = validateActionId(pathId ?? body.id);
  const issues: ValidationIssue[] = id.ok ? [] : [...id.issues];
  if (pathId !== undefined && Object.hasOwn(body, "id")) {
    const bodyId = validateActionId(body.id);
    if (!bodyId.ok) issues.push(...bodyId.issues);
    else if (bodyId.value.toLowerCase() !== pathId.toLowerCase()) {
      issues.push(issue(["id"], "invalid_value", "The body ID must match the path ID."));
    }
  }
  const changes = validateStatusPatch(nested ? body.changes : { status: body.status });
  if (!changes.ok) issues.push(...changes.issues.map(found => ({ ...found, path: nested ? ["changes", ...found.path] : found.path })));
  issues.push(...unknownFieldIssues(body, nested ? ["id", "changes"] : ["id", "status"]));
  if (!id.ok || !changes.ok || issues.length > 0) return { ok: false, issues };
  return { ok: true, value: { id: id.value, changes: changes.value } };
}
