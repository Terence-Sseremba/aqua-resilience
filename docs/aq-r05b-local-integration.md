# AQ-R05B local integration

## Baseline and history

Repository: Terence-Sseremba/aqua-resilience.
Local branch: feature/aq-r05b-integration.
Worktree: C:/Users/LENOVO USER/aqua-resilience-worktrees/aq-r05b-integration.

- Verified main: ca20dc3317e2cd56a93ea4a4658ca57cdefa0bd9.
- Backend recovery ancestor: 0be9148fc481b7ebfd962295773d962b700deb07.
- Frontend recovery: bf4d8312ba5f573fde7af3c4510124f9a09ecc71.
- Frontend commits preserved: 115630604c6173e4295eb67a24276bb659cd9d85 and bf4d8312ba5f573fde7af3c4510124f9a09ecc71.
- Normal local merge: e0be47afd394bf18afe989c18a9b55330eea80c7.

The merge preserves the eight frontend recovery files exactly and leaves every
other file identical to main. The subsequent AQ-R05B commit adds the development
proxy, its offline HTTP regression, and documentation. No frontend action client
or persistence UI is implemented here. Publication requires a separate dispatch.

## Development workflow

Use Node 26.x and npm 11.x (verified: Node 26.14.0, npm 11.21.3).
Install from the repository root with `npm ci`; do not install inside frontend.
Retain the existing dependency installation policy and root lockfile.

Start these commands from the integration worktree in separate terminals:

~~~sh
npm run dev:server
npm run dev:frontend
~~~

On Windows, use npm.cmd if PowerShell blocks npm.ps1; do not weaken execution policy.
Both predev hooks build the shared workspace. Rebuild with `npm run build:shared`
after shared changes; restart consumers if needed. The proxy does not change these
hooks, package scripts, dependencies or shared contracts.

Open http://127.0.0.1:5173. Vite forwards /api requests to
http://127.0.0.1:3001 with the original path, query, method and body.
Use relative URLs such as /api/actions. There is no path rewrite or CORS change.
Backend JSON status codes and headers including Location, Allow, Retry-After,
Cache-Control and Content-Type pass through.

The backend must use its normal port 3001; an inherited PORT override must be
aligned before starting. It continues to bind only to 127.0.0.1.
Health works with blank credentials; valid action requests without a configured
store return 503. Do not use synthetic credentials against a live Notion provider.

If the backend is stopped, Vite returns an HTTP failure, not a successful SPA
page or fabricated action. That proxy-level failure may lack a JSON envelope:
future consumers must handle network failures and non-JSON responses.

This is local Vite tooling, not a production routing solution. The installed
Vite version also inherits server.proxy for its local preview server by default;
preview is not a production backend. Static production assets do not configure
API routing. Production routing and secure backend deployment require separate
authorization.

## Offline regression and verification

~~~sh
npm test -- server/routes/vite-proxy.test.ts
npm test
npm run typecheck
npm run build
npm run verify:startup
~~~

The proxy regression loads the actual frontend/vite.config.ts, starts a real
loopback Vite server and the real backend on 127.0.0.1:3001, and injects an offline
Notion client into the existing adapter. It verifies successful GET/POST/PATCH,
body transport, 400/422 validation, 404/405, 429/503, public error sanitization,
response headers, frontend navigation and backend-unavailable behavior.
There is no publicly accessible mock-provider application mode.

Port 3001 must be free for this test. It fails on a busy port rather than accepting
another process. The regular startup check also requires port 5173 and stops only
its own process trees. Run local-server checks serially.

Use blank credentials for normal startup and synthetic fixtures for action tests.
Do not run api:verify or notion:verify: they mutate real Notion records.
The simulated demonstration scenario is 420 people, 20 litres/person/day and
7 days, with 52,000 usable litres: 8,400 daily demand, 58,800 total demand,
approximately 6.2 days of coverage, and a 6,800-litre projected deficit.
These figures are simulated, not verified community measurements.

## Preserved Vercel frontend configuration

Project: the-codebreakers/frontend.
Owner-supplied previously verified deployment:
https://vercel.com/the-codebreakers/frontend/EHmoKBXhKjtj1bVsy2W3EEoDjPJ3

| Setting | Preserved value |
| --- | --- |
| Root Directory | frontend |
| Framework Preset | Vite |
| Install Command | cd .. && npm ci --include=dev |
| Build Command | cd .. && npm run build:frontend |
| Output Directory | dist |
| Node.js Version | 26.x |
| Include source files outside the Root Directory | Enabled |

These custom commands are intentional: installation runs at the monorepo root
and the workspace build compiles shared before frontend. Do not replace them with
frontend-only install/build commands. PitchDeck/vercel.json belongs to a separate
project and is unrelated to this frontend deployment.

Read-only dashboard inspection on 2026-12-17 confirmed every setting above.
Output Directory is the Vite default dist (its override is disabled); the custom
install/build overrides and outside-root inclusion are enabled. Production
deployment https://vercel.com/the-codebreakers/frontend/3sAb23BEbjNYXjYjbB57rhx8mzT1
is Ready, from main at ca20dc3317e2cd56a93ea4a4658ca57cdefa0bd9.
No settings, environment variables or secret values were changed or revealed,
and no redeployment was initiated.

## Rendered browser acceptance (AQ-R05B.1)

Chrome responsive emulation at 375px and 1440px CSS viewport widths passed on
2026-12-17 with normal page zoom. Full-page mobile and desktop PNG captures
are supplied with the handoff report (2x pixel density, not different CSS widths).

The sample rendered 420 people, 20 litres/person/day and 7 days, with 52,000 L
available, 8,400 L daily demand, 58,800 L planning demand, 6.2 days of coverage
and 6,800 L deficit. Mobile stacks the form and dashboard; desktop uses two
columns. No clipping remained after resetting retained browser page zoom.

Keyboard checks used Tab and Enter on the rendered controls: removing the
first resource focused the next resource name, removing the final resource
focused Add, and Add focused the new name input. Focus rings and text carets
were observed directly, separately from the automated focus-target tests.
Adding and editing a synthetic 200 L resource rendered <0.1 days; Review
readiness scrolled/focused the dashboard. Mixed sample/manual data retained
its disclosure. Outline controls and the droplet tab favicon were visible.

No application console errors or warnings were observed; React's development
tools notice was informational. DevTools' self-XSS paste safeguard blocked a
read-only inspection expression; it was not bypassed and no inspection code
was evaluated. The standard sample was restored after interaction checks.

## AQ-R05C

See [Devin handoff](AQ-R05C-HANDOFF.md). Full revision-specific execution results
and browser observations are supplied in the consolidated assignment report.
