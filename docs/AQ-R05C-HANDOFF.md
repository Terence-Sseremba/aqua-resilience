# AQ-R05C frontend persistence handoff

Prepared for Terence's review and dispatch; no Devin task is sent by AQ-R05B.

## Candidate identity

Repository: Terence-Sseremba/aqua-resilience.
Branch: feature/aq-r05b-integration.
Worktree: C:/Users/LENOVO USER/aqua-resilience-worktrees/aq-r05b-integration.

The exact proxy candidate is the commit introducing this handoff. Resolve its
full SHA with `git log -1 --format=%H -- docs/AQ-R05C-HANDOFF.md` and compare it
with the full candidate SHA in the AQ-R05B completion report before starting.
Do not substitute a later branch HEAD silently.

Combined recovery merge: e0be47afd394bf18afe989c18a9b55330eea80c7.
Main baseline: ca20dc3317e2cd56a93ea4a4658ca57cdefa0bd9.
Preserved backend: 0be9148fc481b7ebfd962295773d962b700deb07.
Preserved frontend: bf4d8312ba5f573fde7af3c4510124f9a09ecc71,
including 115630604c6173e4295eb67a24276bb659cd9d85.

## Local API contract

Start `npm run dev:server` and `npm run dev:frontend` in separate terminals.
The existing predev hooks build shared. Use relative /api URLs through Vite
on 127.0.0.1:5173; the backend remains 127.0.0.1:3001.
This routing is development-only and does not provide production persistence.

Import existing contracts from @aquaresilience/shared:
CreateActionRequest, PersistedPreparednessAction, PatchActionRequest, ApiResponse,
ApiFailure, GetActionsResponse, PostActionResponse and PatchActionResponse.
No shared contract changes are authorized by this handoff.

| Operation | Request | Successful response |
| --- | --- | --- |
| GET /api/actions | none | 200, {ok:true,data:{actions:[...]}} |
| GET /api/actions/:id | dashed persisted UUID | 200, {ok:true,data:{action:{...}}} |
| POST /api/actions | CreateActionRequest, no client-assigned ID | 201, {ok:true,data:{action:{...}}}, Location header |
| PATCH /api/actions | {id,changes:{status}} | 200, {ok:true,data:{action:{...}}} |

Status values: Not started, In progress, Done.
PATCH is status-only even though the shared type reserves other patch fields.
Item PATCH /api/actions/:id remains a compatibility endpoint, accepting {status}
or {changes:{status}}. Prefer the canonical collection contract.

Failures use {ok:false,error:{code,message,issues?}}. Handle HTTP status and the
envelope together: 400 malformed JSON; 422 invalid shape/fields/null/status or ID;
404 missing action; 405 unsupported method (Allow header); 429 rate limiting
(Retry-After when available); 503 missing configuration/provider unavailable;
500 unexpected failure. The proxy itself may return a non-JSON failure when the
backend is unreachable. Handle parse/network failures without claiming success.

POST supports title, description, priority, status, community and scenario.
Title is required; optional fields may be omitted, but explicit nulls are rejected.
Typed consumers can use toCreateActionRequest in frontend/src/lib/actions.ts.
A recommendation's local ID is not a persisted action ID. Only use an ID returned
by a successful persisted-action response. See [full backend matrix](../server/routes/README.md).
The list is currently limited to the newest 100 actions, without HTTP pagination.

## UI behavior for the next assignment

Keep unsaved suggestions distinct from pending, failed and successfully persisted
actions. Disable duplicate submits while a request is pending. Mark saved only
after a matching successful status and ok:true response containing a persisted ID.
Preserve inputs and display actionable validation/provider errors on failure.
For an uncertain create outcome, avoid automatic POST retries that could create
duplicates: no server idempotency key is currently supported.
Apply status changes to saved records through the canonical PATCH shape.

Retain the recovered mobile/desktop layout, resource editing and removal focus,
outline borders, finite/low coverage formatting, and simulated-data disclosure.
Do not relabel simulated inputs as measurements or provider-verified data.

Use offline injected providers and synthetic records for unit/HTTP/browser tests.
Cover payloads, envelopes, validation, pending/failed/saved transitions, duplicate
submission prevention, backend loss, and rate limiting without live Notion writes.
The AQ-R05B proxy regression is server/routes/vite-proxy.test.ts; its fixed backend
port 3001 requires local listener checks to run serially.

Never put Notion credentials, SDK clients or provider environment values in
browser code, VITE_* variables, request payloads or logs. Keep configuration and
Notion access on the backend. Do not add an exposed mock-provider switch.

## Ownership and deployment boundaries

Frontend action-client/UI implementation belongs to the separately dispatched
AQ-R05C assignment. Backend runtime, shared contracts, manifests/lockfile, CI,
Vite/startup configuration and hosting settings require coordinated ownership.
Do not edit overlapping files concurrently. Preserve both original recovery
branches, main, the protected checkout and engineering records.

The frontend Vercel workspace settings are recorded in
[local integration workflow](aq-r05b-local-integration.md). Preserve the intentional
monorepo install/build commands. Production backend routing, credentials, live
Notion acceptance, publication, merging and deployment need separate authorization.
