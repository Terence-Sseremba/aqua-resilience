# AQ-005 Notion adapter design

- Date: 2026-12-10
- Issue: [Terence-Sseremba/aqua-resilience#1](https://github.com/Terence-Sseremba/aqua-resilience/issues/1)
- Branch: `feature/aq-005-notion-integration`
- Status: design approved in conversation by YodHeVauHe on 2026-12-10

## Purpose

AquaResilience helps communities assess water resources and coordinate preparedness
actions. This work adds the server-side Notion integration that lets community
coordinators create preparedness actions and read them back. The actions are stored
for real in Notion. This work does not calculate anything about water.

## Context and constraints

- The repository holds only a README, a licence and a `.gitignore`. There is no code.
- The AQ-001 shared repository contracts that issue 1 depends on do not exist yet, in
  GitHub or in any document. This work is therefore self-contained inside
  `server/notion/`.
- No shared types file and no backend entry point is created or edited.
- Because there is no project setup at all, this work adds a root `package.json`,
  `package-lock.json`, `tsconfig.json` and `vitest.config.ts`. The pull request flags
  them so they can be aligned with AQ-001 later.
- Tooling: Node 22, npm, TypeScript, the official `@notionhq/client` (version 5) and
  Vitest.
- `NOTION_TOKEN` and `NOTION_DATA_SOURCE_ID` are read from server-side environment
  variables only.

## Scope

Included:

- A reusable adapter with `createAction`, `listActions` and `getAction`.
- Input validation and typed errors for every failure the issue names: missing
  credentials, permission errors, rate limits and network failures.
- `.env.example` with placeholders only, and a setup guide in
  `server/notion/README.md`.
- Unit tests that need no network or token.
- A live check script for the real Notion test.

Not included:

- HTTP endpoints and status updates (AQ-006, issue 2).
- Shared repository contracts (AQ-001).
- Updating, archiving or deleting actions through the adapter.

## The preparedness action

| Field | Type | Required | Notion property in the data source |
|---|---|---|---|
| `id` | string | set by Notion | page ID |
| `title` | string, 1 to 2000 characters after trimming | yes | `Title` (title) |
| `description` | string, up to 2000 characters | no | `Description` (text) |
| `priority` | `High`, `Medium` or `Low` | defaults to `Medium` | `Priority` (select) |
| `status` | `Not started`, `In progress` or `Done` | defaults to `Not started` | `Status` (select) |
| `communityScenario` | string, up to 2000 characters | no | `Community/Scenario` (text) |

The limits of 2000 characters match Notion's limits for titles and text values.

The title is trimmed before it is sent to Notion. Optional text fields are `null`
when they have no value.

When an action is read back, `priority` or `status` is `null` if the Notion value is
empty or is not one of the supported values, for example an option added by hand in
Notion. Actions created through the adapter always have both. This keeps one unusual
row from breaking the whole list.

## Adapter interface

```ts
loadNotionConfig(env): NotionConfig
createNotionAdapter(options: { config: NotionConfig; client?: NotionClient }): NotionAdapter

interface NotionAdapter {
  createAction(input: CreatePreparednessActionInput): Promise<PreparednessAction>
  listActions(options?: { pageSize?: number; startCursor?: string }): Promise<ActionPage>
  getAction(id: string): Promise<PreparednessAction>
}

interface ActionPage {
  actions: PreparednessAction[]
  nextCursor: string | null
}
```

- `loadNotionConfig` throws `NotionCredentialsError` when `NOTION_TOKEN` or
  `NOTION_DATA_SOURCE_ID` is missing or blank. The message names the missing variables.
- `createNotionAdapter` builds the official Notion client from the token. Tests pass
  their own fake client instead.
- `createAction` validates the input, then creates one page in the data source and
  returns the stored action with its ID.
- `listActions` returns one page of actions, newest first. `pageSize` is 100 unless
  given, and must be from 1 to 100. A page size outside that range throws
  `NotionInvalidInputError`. `nextCursor` is `null` on the last page.
- `getAction` returns one action. A blank ID throws `NotionInvalidInputError`. If the ID
  is unknown, or the page does not belong to the configured data source, it throws
  `NotionActionNotFoundError`.
- Nothing in the adapter logs the token or the environment values.

## Notion API usage

The adapter uses Notion's data source API (version 2025-09-03) through the SDK:

- Create: `pages.create`, with the data source as the parent.
- List: `dataSources.query` on the configured data source, sorted by creation time,
  newest first.
- Get: `pages.retrieve`, followed by a check that the page belongs to the configured
  data source.

## Error handling

Every error extends `NotionAdapterError`, carries a stable `code` string for callers,
and keeps the original error as `cause` when there is one. Messages say what went
wrong and what to do about it, and never contain the token.

| Situation | Error | Code |
|---|---|---|
| An environment variable is missing or blank | `NotionCredentialsError` | `notion_credentials_missing` |
| Notion rejects the token (401) | `NotionPermissionError` | `notion_permission` |
| Notion refuses access (403), or the configured data source cannot be found or is not connected to the integration (404 on create or list) | `NotionPermissionError` | `notion_permission` |
| Notion rate limits the request and its own retries run out (429) | `NotionRateLimitError` | `notion_rate_limited` |
| The request times out or the connection fails | `NotionNetworkError` | `notion_network` |
| `getAction` receives an unknown ID, or the page is outside the data source | `NotionActionNotFoundError` | `notion_action_not_found` |
| The action input fails validation, the list page size is outside 1 to 100, or an ID passed to `getAction` is blank | `NotionInvalidInputError` | `notion_invalid_input` |
| Any other error from Notion | `NotionRequestError` | `notion_request_failed` |

- `NotionRateLimitError` carries `retryAfterSeconds` when Notion provides a wait time.
- `NotionInvalidInputError` carries the name of the first invalid field.
- When an action is read back with a priority or status that is not supported, the
  field is set to `null` instead of raising an error.
- `NotionRequestError` carries Notion's own error code. Its message points to the setup
  guide, because a data source with different property names fails this way.
- The adapter adds no retries of its own. The SDK already retries rate-limited requests,
  and not retrying means a create is never duplicated by accident.

## Files

```
server/notion/
  index.ts             public exports
  types.ts             action, input, config and adapter types
  errors.ts            error classes
  config.ts            loadNotionConfig
  mapping.ts           conversion between actions and Notion properties
  adapter.ts           createNotionAdapter
  README.md            setup guide
  *.test.ts            unit tests
  scripts/verify-live.ts   live check, run with npm run notion:verify
.env.example
package.json, package-lock.json, tsconfig.json, vitest.config.ts
docs/superpowers/specs/2026-12-10-aq-005-notion-adapter-design.md
```

## Testing

Unit tests use Vitest and a fake Notion client, so they need no network and no token.
Each test is written first and fails before the code that makes it pass.

- `loadNotionConfig`: both variables present, token missing, data source ID missing,
  blank values treated as missing.
- Validation: empty title, title over the limit, unknown priority, unknown status,
  description and community scenario over the limit, defaults applied when priority
  and status are omitted.
- `createAction`: sends the right properties, returns the stored action with its ID.
- `listActions`: returns the mapped actions and cursor, sorts newest first, passes the
  page size and cursor, rejects a page size outside 1 to 100.
- `getAction`: returns the mapped action, throws not found for an unknown ID, throws
  not found for a page outside the data source, throws invalid input for a blank ID.
- Reading: a priority or status that is missing or not supported becomes `null`.
- Error mapping: each row of the error table, and the message never containing the token.

The live check, `npm run notion:verify`, runs only when the real values are in `.env`. It
creates a real action, reads it back by ID, finds it in the list, archives it so the
data source stays clean, and prints each step. The printed output is the test evidence
for the pull request. The token is never printed, and the script exits with a failure
code if any step fails.

## Security

- The token exists only in server-side environment variables. `.env` is already
  ignored by git, and `.env.example` holds placeholders only.
- The adapter is a plain server module, so nothing in it is bundled for a browser.
- Error messages and the live check output never include the token.

## Documentation

- `.env.example` lists `NOTION_TOKEN` and `NOTION_DATA_SOURCE_ID` with empty values
  and a comment saying the values are server-side only and must not be committed.
- `server/notion/README.md` gives the setup steps: create an internal integration, create
  the data source with the property names from the table above, connect the integration
  to it, find the data source ID, and fill in `.env`.

## Risks and limitations

- The property names are fixed. Renaming a property in Notion makes calls fail with
  `NotionRequestError`, whose message points to the setup guide.
- The root setup files may conflict with what AQ-001 introduces. The pull request lists
  them so the project lead can decide.
- The live test needs credentials that only the issue owner can create. If they are not
  available before the deadline, the pull request states that the live test was not run.

## Acceptance criteria from the issue

| Criterion | How it is met |
|---|---|
| A real action is created successfully in Notion | live check creates one |
| The created action can be retrieved through the integration | live check reads it back by ID and in the list |
| API credentials are never committed or exposed to the frontend | environment variables only, `.env` ignored, server module only |
| Missing permissions and API failures produce clear errors | typed errors with a cause and a fix in each message |
| Setup instructions and redacted test evidence are included in the pull request | setup guide, `.env.example`, live check output |
| Simulated water information is not presented as verified real-world data | this work produces no water figures and its documentation shows none |
