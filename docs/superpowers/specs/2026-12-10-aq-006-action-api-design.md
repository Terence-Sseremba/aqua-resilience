# AQ-006 Preparedness Action API design

- Date: 2026-12-10
- Issue: [Terence-Sseremba/aqua-resilience#2](https://github.com/Terence-Sseremba/aqua-resilience/issues/2)
- Branch: `feature/aq-006-action-api`, built on `feature/aq-005-notion-integration`
- Status: design approved in conversation by YodHeVauHe on 2026-12-10

## Purpose

AquaResilience helps communities assess water resources and coordinate preparedness
actions. This work adds the HTTP API that lets a client list preparedness actions,
create one and change the status of one. Every request is served through the
server-side Notion adapter from AQ-005, so the actions are stored for real in Notion.
This work does not calculate anything about water.

## Context and constraints

- The Notion adapter from AQ-005 lives on the branch
  `feature/aq-005-notion-integration`. Its pull request (#6) is open and not merged,
  so this branch is built on that branch and its pull request targets that branch.
  The pull request is moved to `main` once #6 merges.
- The adapter has `createAction`, `listActions` and `getAction`. It has no operation
  for updating an action, so this work adds `updateAction` in `server/notion/`. The
  issue allows this under "Coordinate adapter changes with AQ-005".
- The AQ-001 shared contracts exist only on the branch `feature/aq-001-foundation`,
  which has no pull request. That branch uses a different repository layout and
  conflicts with the adapter branch on `package.json`, `package-lock.json` and
  `vitest.config.ts`. This work therefore follows the AQ-001 response and error shapes
  by hand, in a small local file. Replacing that file with the real shared package is a
  follow-up once AQ-001 lands.
- No new dependency is added. The server uses Node's built-in `http` module, the
  same approach as the health endpoint in the AQ-001 foundation.
- Tooling is what AQ-005 set up: Node 20 or later (22 locally), npm, TypeScript, the
  official `@notionhq/client` and Vitest.
- `NOTION_TOKEN` and `NOTION_DATA_SOURCE_ID` are read from server-side environment
  variables only.

## Scope

Included:

- `GET /api/actions`, `POST /api/actions` and `PATCH /api/actions/:id`.
- Request validation with a list of problems for each invalid request.
- One error contract for every failure, including invalid input, missing
  credentials, refused permission, rate limits and connectivity failures.
- `GET /api/health`, kept from the AQ-001 foundation.
- Unit and HTTP tests that need no network and no token.
- A live check script for the real Notion test, and documentation with sample
  requests and responses.

Not included:

- Pagination of the action list.
- Updating any field other than `status`.
- Cross-origin headers, authentication, deployment and a build step.
- Changes to how `createAction`, `listActions` and `getAction` behave.

## The action in JSON

| Field | Type | Sent by the API |
|---|---|---|
| `id` | string | always |
| `title` | string | always |
| `description` | string or `null` | always |
| `priority` | `High`, `Medium`, `Low` or `null` | always |
| `status` | `Not started`, `In progress`, `Done` or `null` | always |
| `communityScenario` | string or `null` | always |

Every response is built from these six fields only. No other value from Notion is sent
to a client.

## Response contract

Every response is JSON with the `Content-Type` `application/json; charset=utf-8`.

A success has status 200, or 201 for a created action:

```json
{ "ok": true, "data": { "action": { "id": "..." } } }
```

A failure has an error status:

```json
{ "ok": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "issues": [] } }
```

`issues` is present only for `VALIDATION_ERROR`. Each issue has a `path` to the field,
a `code` and a `message`. The error codes are the AQ-001 codes: `BAD_REQUEST`,
`VALIDATION_ERROR`, `NOT_FOUND`, `METHOD_NOT_ALLOWED`, `CONFLICT`,
`INTEGRATION_UNAVAILABLE` and `INTERNAL_ERROR`.

The error `code` and `message` are fixed for each situation. The message of an error
from the adapter or from Notion is never sent to a client; it is written to the
server log instead.

## Endpoints

| Request | Success response |
|---|---|
| `GET /api/actions` | 200 with `{ "actions": [...] }`, the newest 100 actions |
| `POST /api/actions` | 201 with `{ "action": {...} }` |
| `PATCH /api/actions/:id` | 200 with `{ "action": {...} }` after the status changes |
| `GET /api/health` | 200 with `{ "status": "ok" }`, not wrapped in the contract |

### POST body

- `title` is required: a string of 1 to 2000 characters after trimming.
- `description` and `communityScenario` are optional: a string of up to 2000
  characters, or `null`.
- `priority` is optional: `High`, `Medium` or `Low`. It defaults to `Medium`.
- `status` is optional: `Not started`, `In progress` or `Done`. It defaults to
  `Not started`.
- Any other field is rejected.

### PATCH body

- `status` is required: `Not started`, `In progress` or `Done`.
- Any other field is rejected, including the other action fields.
- `id` in the path must be a Notion page ID (a UUID). Other values are answered as
  not found, without contacting Notion.

### Request body

- A body larger than 64 KiB is refused before it is read.
- A body that is not valid JSON is a bad request.

## Status codes for failures

| Situation | Status | Error code |
|---|---|---|
| The body is not valid JSON | 400 | `BAD_REQUEST` |
| The body is larger than 64 KiB | 413 | `BAD_REQUEST` |
| A field is missing, of the wrong type, blank, too long or not an allowed value, or is unknown | 400 | `VALIDATION_ERROR` |
| No route matches the path | 404 | `NOT_FOUND` |
| The action ID in the path is not a UUID, or no action has that ID | 404 | `NOT_FOUND` |
| The method is not allowed on the path | 405 with an `Allow` header | `METHOD_NOT_ALLOWED` |
| Notion rate limited the request | 429 with `Retry-After` when Notion gives a wait time | `INTEGRATION_UNAVAILABLE` |
| Credentials are missing, Notion rejected the token or refused access, the connection failed, or Notion returned another error | 503 | `INTEGRATION_UNAVAILABLE` |
| The server failed in an unexpected way | 500 | `INTERNAL_ERROR` |

A failure never carries `ok: true`, and a success never carries `ok: false`.

## Adapter change

```ts
updateAction(id: string, changes: { status: ActionStatus }): Promise<PreparednessAction>
```

- `updateAction` first reads the page and checks it the way `getAction` does:
  a page that is missing, in the trash or outside the configured data source is
  reported as not found and is not changed. It then updates only the `Status`
  property, and checks the returned page the same way. This costs one extra
  Notion call per status change.
- A blank ID is invalid input. An unknown ID is `NotionActionNotFoundError`.
- Every other Notion failure is translated by the existing error translation, with
  `updateAction` as the failing operation.

## Server

- `createApp` returns a Node `http` server that is not yet listening, so tests can
  use a free port.
- The adapter is supplied to `createApp` by a function, so credentials are read when
  the first action request arrives. A server without credentials still starts, still
  answers the health check, and answers 503 for action requests.
- The entry point loads `.env` when the file exists, listens on `127.0.0.1` and uses
  port 3001 unless `PORT` is set.
- The log records the error code, the method and the path of a failed request. It
  never records the token or the environment values.

## Files

```
server/notion/
  adapter.ts, types.ts, mapping.ts, index.ts   add updateAction
  adapter-update.test.ts                       its tests
  test-support.ts                               fake client records update calls
server/routes/
  contracts.ts      local copy of the AQ-001 response and error types
  validate.ts       validates the POST and PATCH bodies
  errors.ts         turns an adapter error into a public error and a status
  http.ts           reads a JSON body and writes a JSON response
  actions.ts        routes /api/actions to the adapter
  app.ts            createApp, createAdapterProvider
  index.ts          entry point
  README.md         how to run the server, sample requests and responses
  *.test.ts         unit tests
  app.http.test.ts  HTTP tests over a real socket
  scripts/verify-api.ts   live check, run with npm run api:verify
package.json        adds the start and live check scripts
docs/superpowers/specs/2026-12-10-aq-006-action-api-design.md
```

## Testing

Unit tests use Vitest and the fake Notion client from AQ-005, so they need no network
and no token. Each test is written first and fails before the code that makes it pass.

- `updateAction`: sends only the status, returns the updated action, treats an
  unknown ID and a trashed page as not found, rejects a blank ID without calling
  Notion, and translates a timeout.
- Validation: each field rule for POST and PATCH, several problems reported at once,
  and a body that is not an object.
- Error mapping: each row of the status table, the fixed public message, and
  `Retry-After` and `Allow` headers.
- Routing: each endpoint, 404 for an unknown route, 405 with `Allow` for a wrong
  method, and a non-UUID ID answered without contacting Notion.
- HTTP tests start the real server on a free port and call it with `fetch`. They check
  status codes, headers, the JSON body, and that the token string appears in no
  response, including error responses.
- The server without credentials answers 503 on every action route and 200 on the
  health check.

The live check, `npm run api:verify`, runs only when the real values are in `.env`.
It starts the server, sends a GET, a POST and a PATCH over HTTP, sends a PATCH for an
unknown ID and an invalid PATCH body, archives the temporary action, and prints each
request with its status and response body. The token is never printed, and the script
exits with a failure code if any step fails. The printed output is the API testing
evidence for the pull request.

## Security

- The token exists only in server-side environment variables. `.env` is ignored by
  git, and `.env.example` holds placeholders only.
- The routes run on the server only, so nothing in them is bundled for a browser.
- A response contains only the six action fields and the fixed public messages.
- The server listens on `127.0.0.1`, so it is reachable from the same machine only
  until deployment is set up.

## Documentation

`server/routes/README.md` gives the commands to run the server and the live check, and
shows one sample request and response for each endpoint and for each main error.

## Risks and limitations

- The pull request targets `feature/aq-005-notion-integration`, not `main` as the
  issue says, because PR #6 is not merged. It must be retargeted after #6 merges.
- `GET /api/actions` returns only the newest 100 actions. Pagination is a follow-up,
  because the AQ-001 response shape has no field for a cursor.
- The API uses the adapter's `communityScenario`. AQ-001 defines separate `community`
  and `scenario` fields. This difference is resolved when the shared package lands.
- The local copy of the AQ-001 types must be replaced by the shared package later.
- The live test needs credentials that only the issue owner can create. If they are
  not available, the pull request states that the live test was not run.
- The server is local only, with no cross-origin headers and no authentication.
  Serving the frontend from another origin is separate work.
- AQ-001 requires Node 26. This work runs on Node 20 or later and is tested on Node 22.

## Acceptance criteria from the issue

| Criterion | How it is met |
|---|---|
| GET returns real actions from Notion | live check sends a GET and prints the response |
| POST creates a real Notion action | live check sends a POST and prints the created action |
| PATCH updates an existing action's status in Notion | live check sends a PATCH and prints the updated action |
| Invalid payloads return clear errors | validation with a list of problems, each naming its field |
| Integration failures do not falsely report success | every adapter error becomes an error status with `ok: false` |
| API testing evidence is attached to the PR | output of the live check, in the pull request |
