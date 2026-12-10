/**
 * Response and error shapes of the API.
 *
 * This is a local copy of the AQ-001 shared contracts (shared/src/api.ts on the
 * branch feature/aq-001-foundation). That branch is not merged and uses a
 * different repository layout, so its package cannot be imported here. Replace
 * this file with the shared package once AQ-001 lands.
 */
import type { PreparednessAction } from "../notion/types"

export interface ValidationIssue {
  path: Array<string | number>
  code:
    | "required"
    | "invalid_type"
    | "invalid_value"
    | "out_of_range"
    | "duplicate_id"
    | "unknown_field"
    | "numeric_overflow"
  message: string
}

export type ApiErrorCode =
  | "BAD_REQUEST"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "METHOD_NOT_ALLOWED"
  | "CONFLICT"
  | "INTEGRATION_UNAVAILABLE"
  | "INTERNAL_ERROR"

/** Public errors never contain credentials, stack traces, or raw provider errors. */
export interface ApiError {
  code: ApiErrorCode
  message: string
  issues?: ValidationIssue[]
}

export interface ApiSuccess<T> {
  ok: true
  data: T
}

export interface ApiFailure {
  ok: false
  error: ApiError
}

// The discriminant lets both consumers narrow success and error safely.
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure
export type GetActionsResponse = ApiResponse<{ actions: PreparednessAction[] }>
export type PostActionResponse = ApiResponse<{ action: PreparednessAction }>
export type PatchActionResponse = ApiResponse<{ action: PreparednessAction }>
