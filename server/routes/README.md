# Preparedness action API — AQ-R02 / AQ-R04

Single server: server/src/index.ts → server/src/app.ts → server/routes/actions.ts.
All action data goes through the existing server-side Notion adapter. It retains
source-membership and trash checks. There is no second API server.

## Request and response matrix

| Method/path | Request | Success | Extra headers |
|---|---|---|---|
| GET /api/health | none | 200, {"status":"ok"} | JSON/no-store |
| GET /api/actions | none | 200, {"ok":true,"data":{"actions":[...]}} | JSON/no-store |
| GET /api/actions/:id | UUID in path | 200, {"ok":true,"data":{"action":{...}}} | JSON/no-store |
| POST /api/actions | create body below | 201, {"ok":true,"data":{"action":{...}}} | Location: /api/actions/<id> |
| PATCH /api/actions | {"id":"<uuid>","changes":{"status":"Done"}} | 200, full action envelope | JSON/no-store |
| PATCH /api/actions/:id | {"status":"Done"} or {"changes":{"status":"Done"}} | 200, full action envelope | JSON/no-store |

Collection paths accept a trailing slash; item paths do not. IDs must be dashed
UUIDs (case-insensitive hex). A compatibility item PATCH may additionally include
an id field; it must match the path ID, ignoring hex letter case. Conflicting IDs
return 422. Do not send both top-level status and changes. Canonical collection
PATCH requires both id and changes. Only status can change, even though the shared
PatchActionRequest type reserves other fields for possible future use. Such fields
currently return 422; optional-field clearing is not implemented by this endpoint.

All JSON responses include Content-Type: application/json; charset=utf-8,
Cache-Control: no-store and X-Content-Type-Options: nosniff. Health keeps its existing
unenveloped body. Action successes use ApiResponse; failures use the same shared
failure envelope. A POST Location can be followed with item GET.

## Create body and normalization

| Field | Type/allowed values | If omitted |
|---|---|---|
| title | nonblank string | 422 |
| description | string | empty string |
| priority | High, Medium, Low | Medium |
| status | Not started, In progress, Done | Not started |
| community | string | omitted from returned action |
| scenario | string | omitted from returned action |

All explicit null field values are rejected. Optional means omission, not null.
Text is trimmed as before; blank optional text becomes empty description or omitted
community/scenario. Trimmed text has a 2,000-character limit. Unknown fields,
including a client-assigned POST id, are rejected. Missing defaults are expanded
to the existing shared CreateActionRequest before adapter execution. Existing
typed clients can continue supplying the complete CreateActionRequest.

Example (synthetic action; this documentation does not execute a request):

~~~http
POST /api/actions
{"title":"Check the synthetic tank"}

201, Location: /api/actions/22222222-2222-2222-2222-222222222222
{"ok":true,"data":{"action":{"id":"22222222-2222-2222-2222-222222222222","title":"Check the synthetic tank","description":"","priority":"Medium","status":"Not started"}}}

PATCH /api/actions
{"id":"22222222-2222-2222-2222-222222222222","changes":{"status":"Done"}}
~~~

## Error matrix and validation order

| Condition | Status | Code / headers |
|---|---|---|
| Malformed or empty JSON on a write route | 400 | BAD_REQUEST |
| Valid JSON with invalid shape/fields; null; invalid UUID/escape; conflicting IDs; non-status patch | 422 | VALIDATION_ERROR, issues array |
| Valid UUID not found, trashed or outside the configured source | 404 | NOT_FOUND |
| Unknown route | 404 | NOT_FOUND |
| Unsupported collection method | 405 | METHOD_NOT_ALLOWED; Allow: GET, POST, PATCH |
| Unsupported item method | 405 | METHOD_NOT_ALLOWED; Allow: GET, PATCH |
| Unsupported health method | 405 | METHOD_NOT_ALLOWED; Allow: GET |
| Request body exceeds 64 KiB | 413 | BAD_REQUEST; Connection: close |
| Provider rate limit | 429 | INTEGRATION_UNAVAILABLE; Retry-After when supplied |
| Missing configuration, permission, network or other provider failure | 503 | INTEGRATION_UNAVAILABLE |
| Unexpected server failure | 500 | INTERNAL_ERROR |

Example validation error:

{"ok":false,"error":{"code":"VALIDATION_ERROR","message":"Some fields in the request are not valid.","issues":[{"path":["changes","status"],"code":"invalid_value","message":"The status must be one of: Not started, In progress, Done."}]}}

Order is route → allowed method → path ID → JSON/body validation → configuration
and adapter → provider. Thus invalid requests return 400/422/405 even when Notion
configuration is missing. A valid request that needs the unconfigured store returns
503. Invalid path IDs return 422 before parsing a write body. Unknown routes and
health never require Notion. Unsupported methods do not parse request bodies.

Logs contain fixed error codes only. No provider messages, request paths, raw
responses, arbitrary error names, stacks, credentials or private records are logged
by the request handlers. Ordinary rejected requests are not logged.

## Startup and environment

Use npm run dev:server, or npm run build:server followed by npm run start:server.
Direct source/compiled launches also resolve server/.env relative to the server
package, independently of the shell working directory. Inherited environment values
take precedence. A missing .env is allowed; malformed/unreadable files fail startup
with a fixed message, without printing file paths or contents.

Supported dotenv syntax: assignments with ordinary variable names, optional export,
comments, empty values, and single/double/backtick quoted multiline values. Invalid
assignment lines, unterminated quotes and text after a closing quote are rejected.
PORT is decimal digits (surrounding whitespace allowed), from 0 through 65535;
omission defaults to 3001. Blank values, signs, decimals, hex and exponent notation
are rejected. Zero intentionally requests an ephemeral port for offline checks.

NOTION_TOKEN and NOTION_DATA_SOURCE_ID stay server-side; see server/.env.example
and server/notion/README.md. Never copy real .env files into tests or frontend code.
The listener remains local-only at 127.0.0.1. No CORS, authentication, production
proxy or hosting changes are introduced by this recovery.

## Offline verification and limitations

npm run typecheck
npm test
npm run build
npm run verify:startup

recovery.http.test.ts uses a fake provider and verifies the API boundary, response
headers, membership, no configuration/provider execution for invalid requests and
safe logging. environment.test.ts copies the real entry/loader into synthetic
source and JavaScript dist/src layouts, with a provider-free HTTP stub, to test
environment resolution, syntax failures and PORT behavior. JavaScript fixtures use
Node's native TypeScript stripping; the real emitted server build is also checked
separately during recovery verification. No real credentials are needed.

The list returns the newest 100 actions without HTTP pagination. Updates are
status-only, with no version/concurrency control. Live Notion compatibility remains
unverified. notion:verify and api:verify create/update/archive real records: do not
run them without separate mutation authorization. The live verifier's expected
invalid-status code is updated to 422, but the script was not executed here.

See [Devin API handoff](DEVIN-HANDOFF.md) for consumer integration guidance.

## AQ-R05 corrective verification

The API live helper's checkStep accepts a step only when both the HTTP status
and the boolean ok outcome match expectations. Offline regressions cover wrong
statuses with matching success/failure outcomes, correct matches, mismatched
outcomes, and missing/nonboolean ok values. The helper is imported for these
unit tests; its live main function is never invoked.

For clients constructed by the adapter, the adapter disables the Notion SDK
diagnostic callback, including when a caller supplies clientOptions.logger or
enables DEBUG. SDK messages and arbitrary metadata are never forwarded by this
callback. Separately injected clients remain responsible for their own logging
configuration. Errors still propagate through the existing adapter translator;
HTTP routes retain their fixed diagnostic codes.

adapter-logging.test.ts exercises the installed SDK with an injected offline fetch,
synthetic credentials, and synthetic private markers in provider errors. It checks
SDK error causes, error translation, HTTP status/envelopes, Retry-After, captured
console output and route logs. No external provider request or mutation occurs.

Run the focused regressions with:

~~~sh
npm test -- server/routes/scripts/verify-api.test.ts server/notion/adapter-logging.test.ts
~~~

These checks do not establish real Notion schema, permission or persistence
compatibility. Live Notion acceptance remains pending separate authorization for
creating, reading, updating and archiving real records. Do not run api:verify or
notion:verify as part of offline verification.
