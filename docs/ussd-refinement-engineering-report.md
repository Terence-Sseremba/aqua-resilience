# Farmer USSD — user journey and assessment refinement

- **Candidate** `feature/ussd-demonstration` in `Terence-Sseremba/aqua-resilience`
- **Accepted parent** `33ef7f7c9dcbbec169606d051e20114ea754a5b6`
- **Verification date** 21 December 2026, Africa/Nairobi
- **Status** Locally implemented and verified, ready for independent engineering review.

## Changes from the accepted checkpoint

The earlier inline phone simulator is now a floating **USSD demo** launcher. A native modal opens a phone-style browser dialer with the explicitly simulated code `*000#`, keypad and typed input. The close button and Escape close the simulator and restore focus to the launcher. Closing preserves the active session, including an unfinished answer. Restart clears all session answers and returns to the example dialer. Completed journeys are terminal until restarted. The planning form remains mounted and its entered data are preserved. The native modal keeps the background inert, and opening is guarded when another modal is open. The existing product tour remains a separate native modal.

The interface has a bounded viewport-height, scrollable phone panel and a sticky close control. The floating launcher uses the existing button and color tokens with reserved bottom space on the planning page. The interface supports light and dark themes and respects reduced-motion preferences. Tour step seven highlights the launcher and introduces dialing, keypad and contextual entry. Steps one through six and the tour's browser storage, navigation and focus mechanics are preserved.

The contributor-developed assessment and menu logic remain separated. The synthetic region figures, crop-demand weights and water-access score thresholds retain the original behavior. Contributor kaksv is acknowledged in the README and assessment source, with the accepted MIT reuse provenance from revision `7fdfc03a59044b7c1405b34412246e05ccb41c17`.

## Farmer journey

1. Open the floating launcher and dial the example code inside the simulator using the keypad, typed code or the example-code button.
2. Choose Assess planting conditions, Prepare for water shortages, or About this service.
3. The planting journey asks for Central, Eastern, Northern or Western Uganda, then one of six existing crops or Other crop. It asks about recent rainfall (regular, irregular, little or no, not sure, or describe the situation), then water access (reliable, seasonal, limited/no source, not sure, or describe access).
4. The water-shortage journey asks about water access directly. The About option explains the demonstration and transient session.
5. Assessment responses show the outcome, reason, next action, simulation limitation and the user's answers. Restart or close the completed session.

### Custom and uncertain inputs

- Other crop accepts 60 characters, and rainfall or water descriptions accept 120 characters. Whitespace-only, over-limit, control-character and invisible-format input is rejected. Numbered menus reject invalid, malformed, combined and excessive selections without discarding the current context. The UI exposes the character limit and asks users to avoid personal details.
- Text is kept in transient React session state and displayed as text. It is not interpreted as markup, a command, an environmental measurement or an agricultural rule. No free-text context is transmitted to the server or stored in the action list.
- Standard crop and water inputs with a known rainfall observation retain the original synthetic result. The selected rainfall observation is recorded separately because there is no validated method to incorporate it in the existing score. The response explains that limitation explicitly.
- A custom crop (even if its typed name matches an existing crop), uncertain observation or free-text rainfall/water access produces **Insufficient information** rather than an inferred crop-specific result. The descriptions remain visible in the completed session. Unknown water-only journeys also receive general guidance and an insufficient-information outcome.

The environmental inputs remain synthetic and the original scoring is illustrative. The demonstration requires agronomic validation and verified local conditions before any real planting use. No forecast, AI agent or live telecommunications service is integrated. The simulator uses everyday language, for example, checking whether soil is still wet or has dried out and asking a local extension worker for advice.

## Changed files

| File | Change |
| --- | --- |
| `frontend/src/components/ussd-demonstration.tsx` | Floating launcher, accessible native modal, simulated dialer, keypad, text entry, close and restart |
| `frontend/src/components/assessment-app.tsx` | Remove inline link and reserve launcher space while retaining planning state |
| `frontend/src/components/product-tour.tsx` | Explain the final floating-launcher journey in step seven |
| `frontend/src/styles.css` | Responsive modal, safe viewport sizing, scroll, reduced motion and fixed positioning |
| `frontend/src/lib/ussd-menu.ts` | Explicit session stages, bounded input validation and context preservation |
| `frontend/src/lib/ussd-assessment.ts` | Structured responses, original synthetic score and insufficient-information handling |
| `frontend/src/lib/ussd-menu.test.ts` | Expanded pure journey regression and validation coverage |
| `scripts/verify-authenticated-browser.mjs` | Actual Chrome interaction, bounds, accessibility, tutorial, network and existing auth/persistence regression |
| `README.md` | Updated feature and tutorial instructions with contributor provenance |
| `docs/ussd-refinement-evidence/` | New Chrome screenshots and machine-readable summary |
| `docs/ussd-refinement-engineering-report.md` | This handoff |

No dependency, lockfile, readiness engine, shared contract, server security policy, authentication implementation, provider configuration or CI change was required. The integration checkpoint and its historical evidence remain intact.

## Actual verification results

The following ran in `C:/Users/LENOVO USER/aqua-resilience-worktrees/aq-r05s-main` on the accepted checkpoint plus the candidate changes. Approved runtime: Node **26.15.1**, npm **11.21.3**. Actual headless Chrome **159.0.8154.110**, with 1440 x 1000 and 375 x 812 viewport emulation. The local offline fixtures block unexpected outbound browser requests and use synthetic OAuth and Notion identities/data.

| Check | Observed result |
| --- | --- |
| Focused test before implementation | `npm.cmd test -- frontend/src/lib/ussd-menu.test.ts` — FAIL, five intended behavioral failures (missing dialer, response structure, custom journeys, validation and reset), 17:47 EAT. |
| Focused test after implementation | Same command — PASS, 5/5, 17:48 EAT. All 72 original region/crop/water combinations across three known rainfall choices (216 combinations), plus custom, uncertain, malformed and restart paths. |
| Complete existing regression suite | `npm.cmd test` — PASS, 34 files and 429/429 tests, 32.36 s, started 17:52 EAT. |
| TypeScript validation | `npm.cmd run typecheck` — PASS, shared build, frontend, server, shared and tools. |
| Production build | `npm.cmd run build` — PASS, shared/server/frontend, Vite production assets. |
| Compiled offline HTTP acceptance | `AQ_OFFLINE=1 node scripts/verify-production-offline.mjs` — PASS, compiled public application, zero public/unauthorized provider calls, synthetic OAuth/Notion, both PATCH forms, logout, seven fake-provider operations and private credential checks. |
| Chrome acceptance | `AQ_OFFLINE=1 node scripts/verify-authenticated-browser.mjs docs/ussd-refinement-evidence` — PASS at both widths, including launcher, dialer, keypad, custom/uncertain context, excessive text, invalid selection, terminal result, restart, About, dark mode, close/reopen, planning-state preservation and viewport checks. |
| Tutorial compatibility | PASS at both widths, seven steps, including fixed-launcher spotlight and resize in both directions, skip/replay/finish, modal accessibility, keyboard focus, dark mode, reduced motion, local storage fallback and authentication redirects. |
| Authentication and persistence | PASS at both widths, synthetic authorized and denied sign-in, create, update, delayed sign-out, history revalidation, expiry, revocation, account switch, queued authorization loss. |
| Repository integrity | Local accepted parent, branch and canonical Git common directory verified before work. Protected worktree HEADs, main and AQ-006 candidate confirmed unchanged; no historical evidence modified. The accepted checkpoint is preserved as the candidate's direct parent. |

The first Chrome attempt timed out on the CDP Enter-key activation sequence. The rerun successfully activated the native button with Space, verified real pointer hit-testing on the simulator controls, and exercised Tab/Shift+Tab, Escape and focus restoration. The second attempt detected a read-only `/auth/session` request during interaction. The final run recorded and correlated exactly one existing focus revalidation probe at each viewport. This is the application's expected security behavior. Neither simulator journey invoked OAuth, action persistence, provider access or authentication mutation. The final browser summary records the focus event and probe count. The backend authentication behavior was preserved.

Desktop and mobile screenshots were visually inspected. The modal remained within viewport bounds with no horizontal overflow, including long results. Actual Chrome hit-testing verified that controls were reachable after scrolling. The responsive test used actual Chrome with viewport emulation; physical mobile devices, virtual keyboards and assistive technologies beyond Chrome's accessibility tree and keyboard events were not independently tested.

### Build and evidence hashes

| Artifact | SHA-256 |
| --- | --- |
| `frontend/dist/assets/index-DDHphL60.js` | `67dbaca5e21df7df63fb7634b66214132abc6dceb44662c7259b757015e22a27` |
| `frontend/dist/assets/index-BF8PYTQn.css` | `df9c16f7eed6ba0005ba4f61b7883c5882cbe92a1d0e75ab311a990cd32688da` |
| `docs/ussd-refinement-evidence/browser-summary.json` | `f046b226672bc5a05daefeff858855d644336c5aabb31fdb05149a1b09e33d89` |

## Browser acceptance evidence

[Browser summary](ussd-refinement-evidence/browser-summary.json) records the actual successful run. The new evidence folder is independent of prior accepted evidence.

| Screenshot | Mobile 375px | Desktop 1440px |
| --- | --- | --- |
| Floating launcher | [Mobile](ussd-refinement-evidence/ussd-launcher-375.png) | [Desktop](ussd-refinement-evidence/ussd-launcher-1440.png) |
| Example dialer | [Mobile](ussd-refinement-evidence/ussd-dialer-375.png) | [Desktop](ussd-refinement-evidence/ussd-dialer-1440.png) |
| Main menu | [Mobile](ussd-refinement-evidence/ussd-menu-375.png) | [Desktop](ussd-refinement-evidence/ussd-menu-1440.png) |
| Supported planting assessment | [Mobile](ussd-refinement-evidence/ussd-assessment-375.png) | [Desktop](ussd-refinement-evidence/ussd-assessment-1440.png) |
| Custom water context entry | [Mobile](ussd-refinement-evidence/ussd-custom-text-375.png) | [Desktop](ussd-refinement-evidence/ussd-custom-text-1440.png) |
| Insufficient information, preserved context | [Mobile](ussd-refinement-evidence/ussd-insufficient-375.png) | [Desktop](ussd-refinement-evidence/ussd-insufficient-1440.png) |
| Water guidance, dark | [Mobile](ussd-refinement-evidence/ussd-guidance-dark-375.png) | [Desktop](ussd-refinement-evidence/ussd-guidance-dark-1440.png) |
| Tutorial step seven | [Mobile](ussd-refinement-evidence/tour-step-7-375.png) | [Desktop](ussd-refinement-evidence/tour-step-7-1440.png) |
| Dark tutorial | [Mobile](ussd-refinement-evidence/tour-ussd-dark-375.png) | [Desktop](ussd-refinement-evidence/tour-ussd-dark-1440.png) |

## Review readiness and remaining limitations

Author self-review and verification support independent review of the local refinement. Menu transitions remain isolated from the existing community readiness calculation. The simulator is browser-only; refresh clears its transient session. Free text is preserved without interpretation, and the original synthetic score is not a forecast. Physical device and agronomic validation remain future activities requiring separate scope and approval. No live provider calls, fees, pushes, pull requests, merges or deployments occurred. Independent review and owner acceptance are pending.
