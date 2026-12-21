# AquaResilience

AquaResilience is a community water preparedness prototype. Communities facing water shortages need a practical way to compare water needs with available supplies and decide which actions to prioritize before a shortage occurs. The prototype brings those calculations and suggested actions into one place.

**Public prototype:** [aqua-resilience.onrender.com](https://aqua-resilience.onrender.com)

The demonstration uses a simulated sample or manually entered planning figures. Its outputs are estimates calculated from those inputs. They have no independent measurement, sensor, rainfall forecast or field-validation status. The prototype does not establish drinking-water quality or whether an actual supply is safe.

See the [prototype closure and engineering handoff](docs/PROTOTYPE-CLOSURE.md) for the accepted revision, verification evidence and outstanding work.

## How the prototype was built

- **Repository Foundation and Water Planning** established shared contracts, readiness calculations and the public assessment interface.
- **Repository Recovery and Local Integration** restored reliable backend behavior and connected the frontend to the API.
- **Action Persistence and Live Integration** connected the action workflow to Notion and verified persistence across sessions.
- **Production Security and Secure Deployment** introduced protected participant access and deployed the public demonstration to Render.
- **Interactive User Onboarding** added the guided tour and verified the final deployment.
- **Prototype Closure and Contributor Handoff** documents the accepted prototype and the boundaries of future work.
- **Farmer USSD Demonstration** integrates the contributor-developed numbered-menu journey into the browser prototype.

The [milestone history](docs/PROTOTYPE-CLOSURE.md#2-completed-milestone-history) links each theme to its original engineering assignments, pull requests and acceptance evidence.

## What you can do

- Enter a population, daily litres per person, planning period and water inventory. Add, edit or remove sources and mark them operational, limited or offline.
- Load an explicitly simulated sample and compare daily and total demand, usable supply, estimated coverage and projected shortfall.
- Review suggested preparedness actions when the complete assessment is valid.
- Explore the demonstration without an account. Approved participants can sign in with GitHub, save selected suggestions, view the shared action list and change saved-action status.
- Use the responsive layout, light or dark theme and keyboard-accessible controls.
- Try the USSD demonstration from the public planning page to explore crop planting and water preparedness in Uganda.

Operational and limited sources contribute their entered usable litres. Offline sources contribute zero. Daily demand is population multiplied by litres per person per day, planning demand is daily demand multiplied by planning days, and shortfall is the positive difference between demand and supply. Coverage is unavailable when daily demand is zero. The shared validator rejects invalid inputs and non-finite calculations.

The sample models 420 people using 20 litres per person per day over seven days. With 52,000 usable litres, it estimates 8,400 litres of daily demand, 58,800 litres of planning demand, 6.2 days of coverage and a 6,800-litre shortfall. These are simulated values.

## Interactive onboarding

A first-visit welcome offers a seven-step guided tour:

1. **Simulated sample** explains the optional example and that loading it replaces the current inputs.
2. **Planning figures** explains population, daily usage and the planning period.
3. **Water inventory** explains usable litres and operational status.
4. **Readiness dashboard** shows how to interpret demand, coverage and shortfall.
5. **Preparedness recommendations** explains why the overall assessment must be valid before suggestions appear.
6. **Saved actions and participant access** explains the public demonstration and approved participant sign-in.
7. **USSD demonstration** introduces the floating USSD launcher, simulated dialing and farmer journey.

The tour highlights the actual interface, supports Back, Next, Skip tutorial and Finish, and keeps keyboard focus inside the modal. It adapts to viewport changes and reduced-motion preferences. Dismissal is remembered in browser local storage when available. Use **Take a tour** to replay it. The tour itself does not modify assessment inputs, save records or sign anyone in.

## Farmer USSD demonstration

Select the floating **USSD demo** button and dial the explicitly simulated code `*000#` in the browser. Enter a menu number using the keypad or keyboard, then select Send. The planting journey asks for a Ugandan region, crop, recent rainfall observation and water availability. Other crop and Describe options accept bounded text. The water preparedness journey provides guidance based on water availability, and About this service explains the simulation. Invalid choices leave the active menu available for retry. Closing the simulator keeps the session and planning figures, while Restart USSD session clears answers and returns to the simulated dialer.

The original contribution was developed by [kaksv](https://github.com/kaksv) in [aqua-resilience-ussd, revision 7fdfc03](https://github.com/Terence-Sseremba/aqua-resilience-ussd/tree/7fdfc03a59044b7c1405b34412246e05ccb41c17). The project lead confirmed permission to adapt and reuse it under the project's MIT license. The TypeScript adaptation retains the synthetic rainfall thresholds and water-access scoring, with clear outcome, reason, next action and simulation limitation. Recent rainfall observations are recorded separately from the existing synthetic score. Custom crops, uncertain observations and written context receive an insufficient-information outcome with their answers preserved.

This simulation uses illustrative rainfall and crop-demand information. It requires no telephone number, carrier connection or provider data. Its outputs have no verified planting-forecast status. The menu and assessment modules run in the browser independently of the community water readiness calculation and authenticated action workflow.

## Architecture and technology

AquaResilience is an npm workspace monorepo with a React 19 and TypeScript frontend, Vite 8, Tailwind CSS 4 and Lucide icons. The Node.js backend uses the native HTTP server, TypeScript and the official Notion SDK. The shared workspace contains contracts and a pure calculation engine. Vitest runs the unit, integration and local HTTP tests.

```mermaid
flowchart TD
  Browser["Public React app"] --> Shared["Shared validation and readiness engine"]
  Browser -->|"Same-origin /auth and /api"| Server["Node HTTP server (Render)"]
  Server -->|"Identity exchange"| GitHub["GitHub OAuth"]
  Server -->|"Authorized action operations"| Notion["Notion data source"]
  Server -->|"Serves compiled assets"| Browser
```

Public assessment calculations run in the browser. The backend handles authentication, authorization and persistence. It constructs the Notion adapter server-side, applies request and provider limits, and returns only the action fields and controlled errors.

| Location | Purpose |
| --- | --- |
| [frontend/](frontend/) | Interface, inventory, readiness, onboarding and action persistence client |
| [shared/src/](shared/src/) | Shared contracts, validation and readiness calculations |
| [server/src/](server/src/) | HTTP startup, routing, authentication, security headers and static asset serving |
| [server/routes/](server/routes/) | Preparedness action API, request validation and error handling |
| [server/notion/](server/notion/) | Notion adapter, mapping, scoped access and provider limits |
| [scripts/](scripts/) | Startup, compiled offline and browser verification |
| [.github/workflows/](.github/workflows/) | Foundation CI |
| [docs/](docs/) | Architecture, milestone history and engineering handoff |

Import shared types and functions through `@aquaresilience/shared`. Coordinate changes to shared exports, package manifests, the root lockfile, server entry points, security configuration and CI with the project lead. Historical design documents describe earlier stages. The source and this README describe the current prototype.

## Requirements and installation

Use the approved runtime **Node.js 26.15.1 and npm 11.21.3**. The root manifest enforces Node >=26.15.1 and <27 and npm >=11 and <12. The lockfile is shared across all workspaces.

From the repository root:

```sh
node --version
npm --version
npm ci
```

Use a supported isolated runtime if necessary. On Windows PowerShell, use `npm.cmd` in place of `npm` if script execution policy blocks the npm PowerShell wrapper. Install from the root, including development dependencies.

## Local development

Start the backend and frontend in separate terminals from the root:

```sh
npm run dev:server
npm run dev:frontend
```

- Frontend at [http://127.0.0.1:5173](http://127.0.0.1:5173).
- Backend health at [http://127.0.0.1:3001/api/health](http://127.0.0.1:3001/api/health).

Use development mode with the normal backend port 3001. Vite proxies relative `/api` and `/auth` requests to that loopback backend. Both predev hooks build shared exports. After changing shared contracts, run `npm run build:shared` and restart affected consumers as needed.

The ordinary local server binds to loopback, supports the public demonstration and answers unauthenticated session checks. Action persistence requires an authorized session. Local persistence acceptance uses the injected offline fixtures described below.

No real credentials or environment file are required for ordinary development.

## Testing and builds

Run these from the root, sequentially:

```sh
npm run typecheck
npm test
npm run build
npm run verify:startup
```

Type checking builds shared declarations first. The full suite uses offline fixtures for provider operations and real local HTTP requests where appropriate. The build compiles shared, server and frontend into their workspace `dist/` directories. The startup check requires ports 5173 and 3001 to be free and verifies development and compiled startup.

After building, use a shell without inherited provider configuration and set `AQ_OFFLINE=1` for the compiled offline and browser checks. These scripts exercise the actual compiled application with synthetic GitHub identities and a fake Notion client.

```sh
AQ_OFFLINE=1 node scripts/verify-production-offline.mjs
AQ_OFFLINE=1 node scripts/verify-authenticated-browser.mjs
```

On PowerShell, set `$env:AQ_OFFLINE = '1'` in that shell before running the two Node commands. The browser script requires an installed Chrome executable. Set `AQ_TEST_CHROME` to its executable path when the default does not apply. Run browser and HTTP checks serially; use a fresh process environment with no inherited GitHub or Notion configuration.

For a compiled local health check after building:

```sh
npm run start:server
```

The production-mode server needs valid production configuration and is intended for the controlled release environment. Do not enable production mode with dummy credentials.

The commands `npm run notion:verify` and `npm run api:verify` are live verification helpers. They can create, update or archive real Notion records and require separate explicit authorization. They are not part of routine local testing.

## Authentication and participant access

The public assessment is available to everyone. Access to the shared Notion-backed action list requires GitHub OAuth and an owner-approved allowlist of stable numeric GitHub account IDs. A valid GitHub account alone does not grant participant access.

The server uses OAuth state and PKCE, secure HttpOnly SameSite cookies, in-memory sessions and authorization checks on private operations. Mutation requests require the canonical origin, a session CSRF token and JSON. Anonymous requests to saved-action routes return 401 before provider access. Sign-out clears the session and the UI removes private records.

Sessions expire after 30 minutes of inactivity or eight hours of total lifetime. A restart invalidates sessions. Allowlist changes require an approved configuration update and restart. The current design uses a single shared participant action list. It does not implement separate community accounts or per-record ownership.

## Notion integration and configuration

Notion stores preparedness actions through its scoped data source integration. The six properties are Title, Description, Priority, Status, Community and Scenario. Priority supports High, Medium and Low. Status supports Not started, In progress and Done.

The server supports action list and item retrieval, creation and status-only updates through `/api/actions`. The canonical collection PATCH and compatible item PATCH are documented in the [action API guide](server/routes/README.md). Read the earlier guide's local access and verification notes in their historical context. The current access rules above apply to the secure prototype.

Refer to the [Notion adapter setup guide](server/notion/README.md) and [environment template](server/.env.example) for schema details. Startup resolves the optional ignored `server/.env` independently of the working directory, with inherited environment settings taking precedence.

Keep credentials and private identifiers in an approved server-side secret store or ignored local configuration. Never place tokens, OAuth secrets, allowlist values, data source IDs or private records in frontend variables, browser code, Git, screenshots or public logs. Use synthetic examples in tests and documentation.

## Render production architecture

The approved production service is a single Render Web Service that serves compiled React assets and the Node API on the same HTTPS origin. The production listener binds to `0.0.0.0` on the Render-provided port. Startup validates required configuration and compiled static assets before accepting requests.

Build command: `node --version && npm --version && test "$(node --version)" = v26.15.1 && test "$(npm --version)" = 11.21.3 && npm ci --include=dev && npm run build`

Start command: `npm run start:server`

Configure the following server-side environment variable names through the approved hosting settings. Values remain private.

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | Set to `production` |
| `PORT` | Render-assigned listening port |
| `APP_ORIGIN` | Exact canonical HTTPS origin without a trailing slash |
| `GITHUB_OAUTH_CLIENT_ID` | Dedicated GitHub OAuth app client ID |
| `GITHUB_OAUTH_CLIENT_SECRET` | OAuth app secret |
| `GITHUB_ALLOWED_IDS` | Owner-approved numeric GitHub account IDs |
| `NOTION_TOKEN` | Scoped Notion integration secret |
| `NOTION_DATA_SOURCE_ID` | Configured preparedness-action data source |

The GitHub OAuth callback uses the canonical origin followed by `/auth/callback`. The server applies CSP, HSTS in production, frame denial, no-store defaults, request size and rate limits, provider authorization and safe error handling. See the [secure public prototype architecture](docs/aq-r07c-secure-public-prototype.md).

Public `GET /api/health` reports service health. `GET /api/ready` reports configured production readiness. These endpoints do not check live Notion connectivity or authenticate a participant. Any release must verify the exact deployed revision and relevant public and participant boundaries under separate owner authorization.

## Current prototype limitations

- Water figures are planning estimates. Rainfall, weather forecasts, live sensors, water quality and field-validated community measurements are outside the implemented scope.
- Assessment drafts live in browser memory and reset during a full page reload or OAuth navigation. The tour preference is stored locally when possible.
- The shared action list returns the newest 100 records. There is no HTTP pagination or server idempotency key. Duplicate checks are limited to retrieved records and cannot eliminate cross-client duplicates or prove an uncertain save failed.
- Only action status can be changed. There is no version control for concurrent record updates. A provider operation dispatched while authorized may finish after logout or revocation, so the next authorized session must reconcile the list.
- Sessions and quotas are process-local. The single-service prototype has not established a multi-instance or high-load operating model.
- Production mutations, live non-allowlisted OAuth testing, exact mobile production acceptance and a fresh authenticated Notion retrieval on the final onboarding deployment are outstanding verification boundaries. See the [closure report](docs/PROTOTYPE-CLOSURE.md).

## Contributing

The project lead approves the scope and acceptance criteria before work starts.

1. Start an independent feature or documentation branch from the approved main revision.
2. Agree on the assignment, file ownership, shared interfaces, exclusions and verification responsibilities. Coordinate overlapping work before editing shared files.
3. Keep changes within that assignment. Add or update relevant tests and use synthetic provider fixtures.
4. Open a pull request targeting `main` when authorized, with a short description, acceptance evidence, known limitations and the exact candidate revision. Independent review must resolve actionable findings.
5. Verify CI for the reviewed candidate. The project lead decides whether to accept, merge or deploy it.

Foundation CI runs on pushes to `feature/**` and pull requests targeting `main`. It uses the approved Node.js/npm versions, installs from the root lockfile, validates types, runs all tests and builds the production assets. A `docs/**` push and a direct main update do not trigger that workflow. Check the actual run associated with the relevant revision.

Preserve historical engineering records and other contributors' branches. Keep private engineering evidence out of public PRs. Release authorization is separate from merge approval. See [LICENSE](LICENSE).
