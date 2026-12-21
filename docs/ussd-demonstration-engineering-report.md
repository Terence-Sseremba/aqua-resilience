# Farmer USSD Demonstration — engineering handoff

**Status:** implemented and locally verified on `feature/ussd-demonstration`, ready for independent review.

**Assessment and verification date:** 21 December 2026 (Africa/Nairobi).

## Compatibility and provenance

| Repository | Verified revision |
| --- | --- |
| [AquaResilience](https://github.com/Terence-Sseremba/aqua-resilience) | `93cbc9cc70df14081e1c744fc99938409d7561e2` (accepted main) |
| [AquaResilience USSD](https://github.com/Terence-Sseremba/aqua-resilience-ussd) | `7fdfc03a59044b7c1405b34412246e05ccb41c17` (contributor HEAD) |

Both live Git references matched the assigned revisions. The primary worktree resolved to the canonical AquaResilience common Git directory. It started clean on main with matching fetch and push origins. The contributor commit identified **kaksv** as author and committer. Its nine files were inspected in the first-commit diff, including the callback, simulator, tests, regional and crop data, package manifest, configuration and README. The contributor repository has no LICENSE file at the verified revision. Its README invites integrating the implementation into AquaResilience. During this assignment, the project lead explicitly confirmed kaksv's authorization for adaptation and reuse under AquaResilience's MIT license. Attribution is retained in the README and adapted assessment source.

The original contribution is a dependency-free CommonJS Node application with a stateless USSD history handler, a local HTTP server, a Vercel callback, a command-line simulator and four Node test cases. The primary application is a React and TypeScript npm workspace with its own authentication, persistence, security and compiled static serving. The original menu and pure synthetic assessment are compatible with a browser-only TypeScript adaptation. Its deployment configuration and carrier callback would introduce an unnecessary public endpoint for the authorized demonstration.

Original response length could exceed 300 characters. Invalid inputs terminated the session, and the callback accepted history strings with surplus segments and object-property keys. The adaptation accepts one bounded numeric choice at a time, retains the menu on invalid input, treats completed journeys as terminal and keeps each assessment response within 160 characters. The original score thresholds and synthetic regional values are retained. The resulting guidance is concise and explicitly qualified as a demonstration.

## Local integration

- The public simulation banner links directly to the USSD demonstration section. The responsive phone-style interface follows the existing neutral palette and light/dark mode.
- Menu navigation supports a number keypad, typed numeric choices, Send, and Restart USSD session. Crop planting supports four Ugandan regions, six crops and three water availability levels. Water preparedness offers three source-specific guidance paths.
- `ussd-menu.ts` owns the numbered menu and valid session transitions. `ussd-assessment.ts` owns the synthetic inputs, crop water-demand penalties and preparedness guidance. A React component owns the transient session state and rendering.
- The existing public readiness calculation and authenticated action persistence architecture are preserved. The USSD journey itself requires no API call, contact information or account.
- The guided product tutorial now has seven steps. The first six retain their order and wording. Step seven spotlights the USSD entry point, explains the simulated farmer journey and uses the existing modal, persistence, focus restoration and responsive positioning behavior. Existing browser-local dismissals continue to be respected; replay exposes the new step.
- No dependency, lockfile, shared contract, server, authentication, CI, deployment or provider configuration changes were needed.

## Changed files

| File | Purpose |
| --- | --- |
| `frontend/src/lib/ussd-assessment.ts` | Adapted synthetic assessment and water guidance, contributor attribution |
| `frontend/src/lib/ussd-menu.ts` | Numbered menu transitions and input validation |
| `frontend/src/lib/ussd-menu.test.ts` | Regression, complete path coverage, validation and restart tests |
| `frontend/src/components/ussd-demonstration.tsx` | Responsive interactive phone simulation |
| `frontend/src/components/assessment-app.tsx` | Public entry point and section integration |
| `frontend/src/components/product-tour.tsx` | Seventh tutorial step |
| `scripts/verify-authenticated-browser.mjs` | Seven-step tutorial and USSD Chrome acceptance |
| `README.md` | Feature documentation, milestone name and contributor provenance |
| `docs/ussd-demonstration-evidence/` | Actual Chrome screenshots and acceptance summary |
| `docs/ussd-demonstration-engineering-report.md` | Consolidated engineering handoff |

## Verification

All primary checks ran sequentially from `aq-r05s-main`, with the feature changes present over the accepted main revision. The approved runtime was the existing isolated Node **26.15.1** and npm **11.21.3**. Chrome version **159.0.8154.110** ran headless with actual browser viewport emulation. The contribution was separately reconstructed from its verified first-commit diff in a temporary directory for the original tests and CLI simulator. Its Node 18+ requirement was satisfied by Node 26.14.0 used for those original checks.

| Check | Command / result |
| --- | --- |
| Original regression | `node --test` — PASS, 4/4, exit 0. |
| Original interactive simulator | `node simulator.js` — PASS, selected Central/Maize/reliable, restarted, completed limited-water guidance, restarted and rejected invalid crop 9. |
| New focused integration | `npm.cmd test -- frontend/src/lib/ussd-menu.test.ts` — PASS, 4/4, including all 72 planting combinations and three water guidance choices. |
| Full regression | `npm.cmd test` — PASS, 34 test files, 428/428 tests, 20.67 s. The first sandboxed run failed 17 source-startup tests because `tsx` could not access Windows user information (`uv_os_get_passwd ENOMEM`). The approved rerun outside the sandbox passed the entire suite without altering those tests or server code. |
| TypeScript | `npm.cmd run typecheck` — PASS, shared build, frontend, server, shared and tools checks. |
| Production build | `npm.cmd run build` — PASS, compiled shared/server/frontend, Vite production assets. |
| Compiled offline production | `AQ_OFFLINE=1 node scripts/verify-production-offline.mjs` — PASS. Public application, zero public/unauthorized provider calls, fake OAuth/Notion, both PATCH forms, logout, seven fake-provider operations and private credential checks. |
| Actual Chrome acceptance | `AQ_OFFLINE=1 node scripts/verify-authenticated-browser.mjs docs/ussd-demonstration-evidence` — PASS, exit 0 at 1440 × 1000 and 375 × 812. |
| Authentication and persistence | PASS in both the full regression and compiled checks. Chrome covered synthetic authorized and denied sign-in, save, status update, logout, delayed logout, history revalidation, expiry, revocation, account switch and queued authorization loss. |
| Repository integrity | PASS, primary and contribution live revisions matched at assessment. All protected worktree HEADs matched the initial snapshot. Main remained at the accepted revision, AQ-006 remained at `c3f8912dd6b1da3bb140ddceaa7a842d0587a7c3`, and the change list was restricted to the feature, tests, docs and new evidence. `git -c core.whitespace=cr-at-eol diff --check` passed with existing Windows line endings. |

The Chrome acceptance completed the crop and water-guidance flows, invalid-choice retry, terminal session and restart, dark mode, layout bounds, and zero public provider/OAuth operations. Tutorial acceptance covered seven steps, Back/Next/Finish, skip, replay, Escape, modal accessibility, tab focus trapping and restoration, responsive spotlight changes, reduced motion, browser storage persistence and fallback, recommendation validity, form input preservation and authentication redirects. The existing resize checks retained their planning, readiness and recommendation targets. Chrome's network interception blocked unexpected external requests; OAuth and Notion were synthetic fixtures only.

### Compiled artifacts

| Artifact | SHA-256 |
| --- | --- |
| `frontend/dist/assets/index-DZ9jdhpt.js` | `1252c6a15a04f21b6c3a2c5291272a95e05c014548ea5ec2f1743fab16641455` |
| `frontend/dist/assets/index-C8fNqSnS.css` | `6133171d27bdaa0d0045f32f9a70be6bd582e0e5145356d6702e5446540c2849` |
| `docs/ussd-demonstration-evidence/browser-summary.json` | `e93e05e852775918a924ae704d48f2dba5ec45a689aac155f8a10296b21cd152` |

### Browser evidence

The [browser summary](ussd-demonstration-evidence/browser-summary.json) records both viewport results. Principal screenshots are linked below. The evidence directory also contains the existing tutorial, authentication and responsive transition screenshots from this new execution.

| Evidence | 375px | 1440px |
| --- | --- | --- |
| Main USSD menu | [Mobile](ussd-demonstration-evidence/ussd-menu-375.png) | [Desktop](ussd-demonstration-evidence/ussd-menu-1440.png) |
| Planting result | [Mobile](ussd-demonstration-evidence/ussd-assessment-375.png) | [Desktop](ussd-demonstration-evidence/ussd-assessment-1440.png) |
| Water guidance, dark | [Mobile](ussd-demonstration-evidence/ussd-guidance-dark-375.png) | [Desktop](ussd-demonstration-evidence/ussd-guidance-dark-1440.png) |
| Tutorial step seven | [Mobile](ussd-demonstration-evidence/tour-step-7-375.png) | [Desktop](ussd-demonstration-evidence/tour-step-7-1440.png) |
| Tutorial step seven, dark | [Mobile](ussd-demonstration-evidence/tour-ussd-dark-375.png) | [Desktop](ussd-demonstration-evidence/tour-ussd-dark-1440.png) |

## Remaining limitations and review readiness

This is a browser demonstration of the original farmer journey. All environmental values are synthetic. Crop rules and recommendations require agronomic field validation before real farmer use. The session is transient; refreshing the page starts a new one. Carrier-specific message encoding, session timeouts, callback authentication and network behavior require future engineering and approval if real USSD is pursued. No live weather, soil data, AI agent, carrier, SMS, Notion or live OAuth operations were performed. The original USSD repository and historical engineering evidence were preserved. No push, PR, merge or deployment occurred.

The local candidate is ready for independent engineering review against this report. Owner acceptance and future production integration remain separate decisions.
