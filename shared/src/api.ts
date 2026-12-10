import type { PersistedPreparednessAction } from "./actions.js";

export interface ValidationIssue {
  path: Array<string | number>;
  code:
    | "required"
    | "invalid_type"
    | "invalid_value"
    | "out_of_range"
    | "duplicate_id"
    | "unknown_field"
    | "numeric_overflow";
  message: string;
}

export type ApiErrorCode =
  | "BAD_REQUEST"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "METHOD_NOT_ALLOWED"
  | "CONFLICT"
  | "INTEGRATION_UNAVAILABLE"
  | "INTERNAL_ERROR";

/** Public errors must never contain credentials, stack traces, or raw provider errors. */
export interface ApiError {
  code: ApiErrorCode;
  message: string;
  issues?: ValidationIssue[];
}

export interface ApiSuccess<T> {
  ok: true;
  data: T;
}

export interface ApiFailure {
  ok: false;
  error: ApiError;
}

// The discriminant lets both consumers narrow success and error safely.
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;
export type GetActionsResponse = ApiResponse<{ actions: PersistedPreparednessAction[] }>;
export type PostActionResponse = ApiResponse<{ action: PersistedPreparednessAction }>;
export type PatchActionResponse = ApiResponse<{ action: PersistedPreparednessAction }>;
