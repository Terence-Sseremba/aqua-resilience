# Preparedness Action API

The API lets a client list preparedness actions, create one and change the status
of one. Every request is served through the Notion adapter in `server/notion/`, so
the actions are stored for real in Notion.

The Notion credentials stay on the server. A response never contains them.

The request and response types come from the shared package,
`@aquaresilience/shared`.

## Run the server

1. Copy `server/.env.example` to `server/.env` and fill in `NOTION_TOKEN` and
   `NOTION_DATA_SOURCE_ID`. The setup steps are in `server/notion/README.md`.
2. Start the server from the repository root:

   ```sh
   npm run start:server
   ```

   The server answers on `http://127.0.0.1:3001`. It is reachable from the same
   machine only. Set `PORT` in the environment to use another port.
   `npm run dev:server` restarts the server when a file changes.

The server starts even without credentials. The health check answers, and every
action request gets a 503 until the credentials are set.

The action routes are part of the backend. `server/src/app.ts` creates the server,
answers the health check and hands the paths under `/api/actions` to the routes in
this folder. `server/src/index.ts` is the entry point.

## Run the tests

```sh
npm test            # unit and HTTP tests, no network and no token needed
npm run typecheck
npm run api:verify  # live check against real Notion, needs server/.env
```

## Endpoints

| Method and path | Success | Purpose |
|---|---|---|
| `GET /api/actions` | 200 | The newest 100 actions |
| `POST /api/actions` | 201 | Create an action |
| `PATCH /api/actions/:id` | 200 | Change the status of an action |
| `GET /api/health` | 200 | Health check |

Every response is JSON. A success wraps its data in `ok`:

```json
{ "ok": true, "data": { "action": { "id": "..." } } }
```

A failure never reports success:

```json
{ "ok": false, "error": { "code": "NOT_FOUND", "message": "No preparedness action with that ID was found." } }
```

## Sample requests and responses

The bodies below come from the tests, with a fake Notion. Run
`npm run api:verify` to produce the same requests against real Notion.

### List actions

```sh
curl http://127.0.0.1:3001/api/actions
```

```json
{
  "ok": true,
  "data": {
    "actions": [
      {
        "id": "22222222-2222-2222-2222-222222222222",
        "title": "Check the tanks",
        "description": "",
        "priority": "Medium",
        "status": "In progress"
      }
    ]
  }
}
```

`description` is always a string. `community` and `scenario` are present only
when the action holds a value for them.

### Create an action

```sh
curl -X POST http://127.0.0.1:3001/api/actions \
  -H 'Content-Type: application/json' \
  -d '{"title":"Check the tanks","description":"Before the dry season","priority":"High","community":"Bwaise","scenario":"Drought"}'
```

```json
{
  "ok": true,
  "data": {
    "action": {
      "id": "22222222-2222-2222-2222-222222222222",
      "title": "Check the tanks",
      "description": "Before the dry season",
      "priority": "High",
      "status": "Not started",
      "community": "Bwaise",
      "scenario": "Drought"
    }
  }
}
```

`title` is required. `description`, `community` and `scenario` are optional text.
`priority` is `High`, `Medium` (the default) or `Low`. `status` is `Not started`
(the default), `In progress` or `Done`. Any other field is rejected.

### Change the status of an action

```sh
curl -X PATCH http://127.0.0.1:3001/api/actions/22222222-2222-2222-2222-222222222222 \
  -H 'Content-Type: application/json' \
  -d '{"status":"In progress"}'
```

```json
{
  "ok": true,
  "data": {
    "action": {
      "id": "22222222-2222-2222-2222-222222222222",
      "title": "Check the tanks",
      "description": "Before the dry season",
      "priority": "High",
      "status": "In progress",
      "community": "Bwaise",
      "scenario": "Drought"
    }
  }
}
```

The body must contain `status` and no other field.

## Errors

| Status | Error code | When |
|---|---|---|
| 400 | `BAD_REQUEST` | The body is not valid JSON |
| 400 | `VALIDATION_ERROR` | A field is missing, invalid or unknown |
| 404 | `NOT_FOUND` | No route matches, or no action has that ID |
| 405 | `METHOD_NOT_ALLOWED` | The method is not allowed on the path |
| 413 | `BAD_REQUEST` | The body is larger than 64 KiB |
| 429 | `INTEGRATION_UNAVAILABLE` | Notion rate limited the request |
| 500 | `INTERNAL_ERROR` | The server failed unexpectedly |
| 503 | `INTEGRATION_UNAVAILABLE` | Credentials are missing, Notion refused access, or Notion cannot be reached |

A validation error lists every problem:

```sh
curl -X POST http://127.0.0.1:3001/api/actions \
  -H 'Content-Type: application/json' -d '{"title":"","priority":"Urgent","owner":"Sam"}'
```

```json
{
  "ok": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Some fields in the request are not valid.",
    "issues": [
      { "path": ["title"], "code": "required", "message": "The title must not be blank." },
      { "path": ["priority"], "code": "invalid_value", "message": "The priority must be one of: High, Medium, Low." },
      { "path": ["owner"], "code": "unknown_field", "message": "\"owner\" is not an accepted field." }
    ]
  }
}
```

A rate limit carries the wait time when Notion provides one:

```
HTTP/1.1 429 Too Many Requests
Retry-After: 7
Content-Type: application/json; charset=utf-8

{"ok":false,"error":{"code":"INTEGRATION_UNAVAILABLE","message":"The action store is limiting requests. Try again later."}}
```

An action with an unknown ID:

```sh
curl -X PATCH http://127.0.0.1:3001/api/actions/00000000-0000-0000-0000-000000000000 \
  -H 'Content-Type: application/json' -d '{"status":"Done"}'
```

```json
{ "ok": false, "error": { "code": "NOT_FOUND", "message": "No preparedness action with that ID was found." } }
```

A request while the credentials are missing:

```json
{
  "ok": false,
  "error": {
    "code": "INTEGRATION_UNAVAILABLE",
    "message": "The action store is not available right now. Try again later."
  }
}
```

## Known limitations

- `GET /api/actions` returns only the newest 100 actions. There is no pagination.
- `PATCH` changes only the status. The shared `PatchActionRequest` also allows
  changing the other fields and carries the ID in the body. This API follows
  issue #2, which specifies `PATCH /api/actions/:id` for a status change.
- The server is reachable from the same machine only, and sends no cross-origin
  headers, so a frontend on another origin cannot call it yet.
