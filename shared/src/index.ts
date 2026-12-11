// One public entry point keeps consumers independent of internal file locations.
export type { WaterResource, AssessmentInput, AssessmentResult } from "./assessment.js";
export { assessReadiness, validateAssessmentInput, AssessmentValidationError } from "./readiness.js";
export type { AssessmentValidationResult } from "./readiness.js";
export type {
  PreparednessAction,
  PersistedPreparednessAction,
  CreateActionRequest,
  ActionPatchFields,
  AtLeastOne,
  PatchActionRequest,
} from "./actions.js";
export type {
  ValidationIssue,
  ApiErrorCode,
  ApiError,
  ApiSuccess,
  ApiFailure,
  ApiResponse,
  GetActionsResponse,
  PostActionResponse,
  PatchActionResponse,
} from "./api.js";
