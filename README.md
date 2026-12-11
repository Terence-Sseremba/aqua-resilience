# AquaResilience

A community-driven water resilience platform that helps communities anticipate water shortages, manage available resources and coordinate preparedness actions.

AQ-001 supplies the repository foundation: a minimal React shell, a Node HTTP health endpoint, and shared TypeScript contracts. Calculations, inventory forms, dashboards, Notion connectivity and action routes are separate tasks.

## Requirements and installation

Use **Node 26.x and npm 11.x** locally and in CI. CI installs npm 11.21.3, matching the verified local version; `.npmrc` enforces the declared engine ranges. Dependencies are pinned in the manifests and the single root `package-lock.json`. Registry engine and peer requirements support Node 26; Node 24 fallback was not needed.

Run all commands from the repository root:

```sh
npm ci
```

On Windows PowerShell, use `npm.cmd` in place of `npm` if execution policy blocks `npm.ps1`. Do not weaken the execution policy. The initial lockfile is generated with `npm install`; subsequent clean installs use `npm ci`.

## Development

Start these in separate terminals:

```sh
npm run dev:frontend
npm run dev:server
```

- Frontend: http://127.0.0.1:5173
- Backend: http://127.0.0.1:3001/api/health

Each consumer's `predev` script compiles shared exports automatically, including after a clean install with no `shared/dist`. The workspace-specific `npm run dev --workspace=frontend` and `npm run dev --workspace=server` commands do this too. If shared contracts change while either process is running, run `npm run build:shared` again. Restart consumers if needed.

The backend health endpoint returns HTTP 200 with `{"status":"ok"}`. Unsupported health methods return 405; unknown endpoints return 404. The backend also serves the preparedness action routes under `/api/actions` (issue #2, see `server/routes/README.md`). No credentials are required to start it: without them, action requests return 503 and no Notion call is made.

## Validation, tests and builds

```sh
npm run build:shared
npm run typecheck
npm test
npm run build:frontend
npm run build:server
npm run verify:startup
```

`npm run build` builds shared, server and frontend in dependency order. `npm run typecheck` first compiles shared declarations, then checks all three workspaces, consumer contract fixtures, backend tests and tool configuration. An unused `@ts-expect-error` fails validation, so fixtures also verify rejection of invalid contract examples.

Foundation tests make real local HTTP requests to an OS-assigned port. They cover health JSON, unsupported methods, unknown paths, and that action routes answer 503 when the server has no action store. No external service is used. Test discovery fails if no tests exist.

After the backend build, `verify:startup` checks both development commands, frontend TSX transformation, and compiled backend health over HTTP, then stops its own process trees. Ports 5173 and 3001 must be free. It refuses to accept an existing listener as verification evidence.

Frontend output is `frontend/dist/`. Server output is `server/dist/src/`; its layout leaves room for the issue-owned sibling `server/notion/` and `server/routes/` directories without relocating them.

After building the backend:

```sh
npm run start:server
curl http://127.0.0.1:3001/api/health
```

The compiled backend uses Node directly. Both development servers bind to loopback. Deployment is outside AQ-001.

## Repository boundaries

| Location | Purpose / ownership |
| --- | --- |
| `frontend/` | React + TypeScript + Vite (Tailwind CSS) app: AQ-003 water inventory and AQ-004 readiness dashboard, calculated by the shared AQ-002 engine |
| `server/src/` | AQ-001 startup, health endpoint, tests and import verification; also creates the server that serves the action routes |
| `server/notion/` | Reserved for AQ-005 per issue #1; no adapter is created here |
| `server/routes/` | AQ-006 action routes per issue #2, mounted by `server/src/app.ts` |
| `shared/src/` | Public contracts; AQ-002 will add pure TypeScript calculations |
| `.github/workflows/` | Foundation CI |

Coordinate changes to package manifests, the root lockfile, shared exports and backend entry points. AQ-005's existing remote design branch is not incorporated or modified by AQ-001.

## Shared contracts

Import through the workspace package, never a sibling's source or build directory:

```ts
import type {
  AssessmentInput,
  AssessmentResult,
  WaterResource,
  PreparednessAction,
  PersistedPreparednessAction,
  CreateActionRequest,
  PatchActionRequest,
  GetActionsResponse,
  PostActionResponse,
  PatchActionResponse,
  ApiResponse,
  ApiFailure,
} from "@aquaresilience/shared";
```

The exact public declarations live in `shared/src/assessment.ts`, `actions.ts`, and `api.ts`, and are re-exported by `index.ts`. The package exposes compiled ESM and declaration files with no runtime dependencies. Both consumers contain compile-only import fixtures. The backend also uses `ApiFailure` for its actual error responses.

### Assessment rules for AQ-002

These rules are implemented by `assessReadiness` (pure calculation) and `validateAssessmentInput` (runtime parsing of untrusted data, reporting `ValidationIssue`s) in `shared/src/readiness.ts`:

- Population is a nonnegative safe integer; planning days is a positive safe integer.
- Per-person daily usage and every usable-litres value must be finite and nonnegative.
- Resource IDs must be nonblank and unique using exact, case-sensitive comparison, including non-operational resources. Do not silently trim IDs.
- Non-operational resources contribute zero supply. Their invalid values still cause rejection. An empty resource list is valid and supplies zero litres.
- Daily demand is population multiplied by per-person daily usage. Planning demand is daily demand multiplied by planning days.
- Available litres is the sum of operational resources' usable litres. Deficit is `max(0, planningDemandLitres - availableLitres)`.
- Zero daily demand gives `coverageDays: null`, deficit zero and `status: "no-demand"`, regardless of supply.
- Otherwise coverage is available litres divided by daily demand. Status is `"covered"` when available litres meets or exceeds planning demand, otherwise `"shortage"`.
- Numeric outputs and intermediate sums/products must remain finite. Reject overflow, including division producing infinite coverage.
- Reject positive demand products that underflow to zero, so `"no-demand"` represents actual zero demand.
- Use ordinary JavaScript arithmetic without rounding or an epsilon in comparisons. UI formatting is separate; finite numbers do not guarantee exact decimal arithmetic.
- Reject invalid inputs; do not coerce, clamp, deduplicate or silently replace values.

### Action/API rules for AQ-005 and AQ-006

`PreparednessAction` allows an optional ID before persistence. API records use `PersistedPreparednessAction`, which requires a server/provider-assigned ID. Creation accepts `CreateActionRequest` without an ID.

The approved `PatchActionRequest` is `{ id, changes }`, with at least one changed field. Omitted fields are preserved; `null` clears optional community/scenario values, which are omitted from returned records after clearing. Titles and IDs must be nonblank; no silent trimming. Runtime validation must reject unknown fields, invalid enums, empty patches and client-supplied POST IDs. TypeScript alone does not validate incoming JSON.

Success is `{ ok: true, data: ... }`; failure is `{ ok: false, error: { code, message, issues? } }`. GET returns `{ actions: [...] }` (including an empty list); POST and PATCH return `{ action: ... }` containing the complete persisted record. Proposed HTTP statuses: GET/PATCH 200, POST 201, malformed request 400, validation 422, missing record 404, unsupported method 405, detected conflict 409, unavailable integration 503, unexpected error 500. Never expose provider credentials, stack traces or raw provider errors.

**Coordination discrepancy:** issue #2 specifies `PATCH /api/actions/:id` for status updates, while the project lead explicitly approved `PATCH /api/actions` with the body-ID contract above. AQ-001 retains that approved contract and implements neither route. AQ-006 must reconcile its issue with the lead before implementing routing; its `server/routes/` ownership is unchanged. String-length limits, community/scenario identity, pagination and concurrent-update guarantees remain future API decisions.

## Environment variables

`server/.env.example` contains only placeholders for `NOTION_TOKEN` and `NOTION_DATA_SOURCE_ID`. The action API reads them from `server/.env` when a request arrives. A local `server/.env` must remain ignored. Never put Notion credentials in frontend variables or commit real values. No environment file is needed to run the foundation.

## Continuous integration

GitHub Actions runs on pushes to every `feature/**` branch and pull requests targeting `main`. It installs with `npm ci`, validates TypeScript, runs foundation tests and builds frontend/backend on Node 26. Workflow permissions are read-only and superseded runs are cancelled. A passing local run is not proof of a completed remote CI run. Repository protection settings are not changed by AQ-001.
