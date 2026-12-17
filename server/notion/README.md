# Notion preparedness actions integration

Server-side integration that stores AquaResilience preparedness actions in
Notion. It creates actions and reads them back, using the shared
`PreparednessAction` contract from `@aquaresilience/shared`. It has no HTTP
endpoints; those belong to the action management API (issue 2).

Nothing in this module may be imported by frontend code: it reads the Notion
integration token from the server environment, and the token must never reach
a browser.

## Set up Notion

1. Create an internal integration at https://www.notion.so/my-integrations
   (any name, for example "AquaResilience preparedness"). Copy the internal
   integration secret it shows; that is `NOTION_TOKEN`.
2. Create a full-page database named "Preparedness Actions" with exactly
   these properties:

   | Property | Type | Options |
   |---|---|---|
   | Title | Title | |
   | Description | Text | |
   | Priority | Select | High, Medium, Low |
   | Status | Select | Not started, In progress, Done |
   | Community | Text | |
   | Scenario | Text | |

   The property names must match exactly.
3. Open the database, click the ••• menu, choose Connections, and add the
   integration from step 1.
4. Get the data source ID: open the database's ••• menu and use
   "Manage data sources", then "Copy data source ID". The long code in the
   database link is the database ID, not the data source ID. You can also
   get it from the API: a retrieve-database call lists it under
   `data_sources[].id`. That value is `NOTION_DATA_SOURCE_ID`.
5. Copy `server/.env.example` to `server/.env` (git ignores it) and fill in:

   ```
   NOTION_TOKEN=paste the integration secret
   NOTION_DATA_SOURCE_ID=paste the data source ID
   ```

Never commit `.env`. Never send these values to a browser.

## Use the adapter

```ts
import { createNotionAdapter, loadNotionConfig } from "./server/notion"

const config = loadNotionConfig(process.env)
const adapter = createNotionAdapter({ config })

const action = await adapter.createAction({
  title: "Check rainwater harvesting at the school",
  description: "Before the dry season",
  priority: "High",
  status: "Not started",
  community: "Bwaise",
  scenario: "Dry season",
})
const page = await adapter.listActions({ pageSize: 50 })
const same = await adapter.getAction(action.id)
```

`community` and `scenario` are optional; omit them when they do not apply.
The create input is validated at runtime, so a route may pass parsed JSON
straight through: a missing `description` is stored as empty text, and a
missing `priority` or `status` gets the defaults Medium and Not started.

Reads always return the shared contract: `description` is a string (empty
when the property is blank), and `community` and `scenario` are present only
when they hold text. If a stored row has an empty or unsupported Priority or
Status, the read raises a `NotionRequestError` naming that action, because
the contract cannot represent such a value.

## Errors

Every failure throws a subclass of `NotionAdapterError` with a stable `code`:

| Error | Code | Meaning |
|---|---|---|
| `NotionCredentialsError` | `notion_credentials_missing` | `NOTION_TOKEN` or `NOTION_DATA_SOURCE_ID` is missing |
| `NotionInvalidInputError` | `notion_invalid_input` | The action input or the options are invalid; `field` names the first bad field |
| `NotionPermissionError` | `notion_permission` | The token is invalid, or the integration is not connected to the data source |
| `NotionRateLimitError` | `notion_rate_limited` | Notion rate limited the request; `retryAfterSeconds` when known |
| `NotionNetworkError` | `notion_network` | The request timed out or the connection failed |
| `NotionActionNotFoundError` | `notion_action_not_found` | No action with that ID in the data source |
| `NotionRequestError` | `notion_request_failed` | Any other Notion error, including properties that differ from the table above and stored values the contract cannot represent |

Public error messages never contain the token or Notion's raw response text.
The original provider error remains on the error's `cause` for internal error
chaining; never log it directly. For clients constructed by the adapter, the
adapter disables SDK diagnostic logging, including custom clientOptions.logger
callbacks, because SDK logs may contain raw provider messages or metadata.
Separately injected clients remain responsible for their own logging configuration.
HTTP routes log fixed translated codes only.

## Run the tests

```
npm test
npm run typecheck
```

The unit tests need no real token and no external network. The SDK logging
regressions use the installed SDK with an injected offline fetch and synthetic
private markers; they verify translated failures and sanitized local HTTP
responses and logs. Live Notion acceptance remains separate and requires explicit
provider-operation authorization.

## Run the live check against real Notion

From the repository root:

```
npm run notion:verify
```

With `server/.env` filled in, this creates a real action, reads it back by
ID, compares every field, finds it in the list, and archives it again so the
data source stays clean. It prints the evidence and never prints the token.
It exits with a non-zero code if any step fails.
