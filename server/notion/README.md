# Notion preparedness actions integration

Server-side integration that stores AquaResilience preparedness actions in
Notion. It creates actions and reads them back. It has no HTTP endpoints;
those belong to the action management API (issue 2).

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
   | Community/Scenario | Text | |

   The property names must match exactly, including "Community/Scenario".
3. Open the database, click the ••• menu, choose Connections, and add the
   integration from step 1.
4. Get the data source ID: open the database's ••• menu and use
   "Manage data sources", then "Copy data source ID". The long code in the
   database link is the database ID, not the data source ID. You can also
   get it from the API: a retrieve-database call lists it under
   `data_sources[].id`. That value is `NOTION_DATA_SOURCE_ID`.
5. In the repository root, create a file named `.env` (git ignores it) with:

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
})
const page = await adapter.listActions({ pageSize: 50 })
const same = await adapter.getAction(action.id)
```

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
| `NotionRequestError` | `notion_request_failed` | Any other Notion error, including property names that differ from the table above |

## Run the tests

```
npm test
npm run typecheck
```

The unit tests need no token and no network.

## Run the live check against real Notion

```
npm run notion:verify
```

With `.env` filled in, this creates a real action, reads it back by ID, finds
it in the list, and archives it again so the data source stays clean. It
prints the evidence and never prints the token. It exits with a non-zero code
if any step fails.
