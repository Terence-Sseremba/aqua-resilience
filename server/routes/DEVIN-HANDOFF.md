# Devin API handoff — AQ-R02 / AQ-R04

Prepared for owner review, not dispatched. Base:
f29bb1b70c130c943d2a88005e838bf730054d19. Recovery branch:
recovery/aq-r01-api-contracts. The consolidated report supplies the exact local
candidate SHA; no remote branch, PR, deployment or agent run is implied.

Use the existing shared ApiResponse, CreateActionRequest, PersistedPreparednessAction
and PatchActionRequest exports. Persisted records always have IDs. Send the canonical
status update as PATCH /api/actions with {id, changes:{status}}. The existing
path-ID {status} consumer remains supported; path-ID {changes:{status}} also works.
Do not use the broader shared patch field set: this implementation updates status
only and rejects every other change with 422. No shared types were removed or narrowed.

POST returns 201 plus Location and a complete action. GET collection returns
data.actions; GET item and POST/PATCH return data.action. Reject explicit nulls;
omit defaulted create fields or send a full shared CreateActionRequest. See
[complete matrix](README.md) for validation/error details.

Handle error.code and error.issues, not only HTTP 400. Syntax errors remain 400;
semantic errors now use 422, including conflicting IDs. Preserve pending/failure
states, avoid duplicate submissions and mark a recommendation saved only after
an ok:true response with a persisted ID. Health remains {status:"ok"}.

Keep Notion credentials and SDK imports out of the browser. Backend remains
127.0.0.1 with no CORS or production rewrite; a consumer API URL/proxy needs its
own coordinated configuration. No frontend persistence is implemented in this
assignment. No live Notion acceptance or deployed service is claimed.

Ownership: frontend components/styles may be handled in the separately approved
Devin assignment. Server files, shared contracts/exports, root and workspace
manifests/lockfile, CI, startup and deployment configuration remain with Codex
until an explicit ownership handoff. Do not overwrite these concurrently.
