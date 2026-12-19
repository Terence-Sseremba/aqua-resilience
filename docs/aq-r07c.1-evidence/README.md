# AQ-R07C.1 independent acceptance evidence

Original candidate: 810464c59bc92b69ac49d3cfd9b07161c25c10c9. Approved main: c561f9d09f045b0eecfa5195b6a50ef84951841c. Date: 2026-12-19. All records, identity accounts and tokens in the browser and HTTP acceptance are synthetic. No provider credentials or live provider requests were used.

Three reviewers independently inspected authentication/production, provider/runtime and frontend boundaries. The authentication and frontend reviewers rechecked integrated corrections.

## Findings corrected

- Medium: delayed provider errors after revocation could return a record-specific 404 instead of 401 (routes/actions.ts). Reproduced and corrected by rechecking authorization in the error response path.
- Medium: routine periodic same-session checks unmounted private controls, losing keyboard focus and duplicate acknowledgement (participant-session.ts). Reproduced and corrected by retaining the authorized snapshot during routine probes, while foreground/expiry checks hide and invalidate superseded responses.
- Low: .env-only production mode was evaluated before loading configuration (index.ts). Reproduced in source and compiled fixtures, corrected by evaluating mode after loading configuration. Inherited environment precedence preserved.

Focused RED evidence: 5 failed, 33 passed (38 tests across three files), including delayed 404 vs 401, two frontend state failures and two production-mode failures. After correction: full suite 424 passed, 33 files. Typecheck, build, compiled offline acceptance, startup checks and both npm audits passed. Both audit reports returned zero reported vulnerabilities. Isolated Node 26.15.1 and npm 11.21.3.

## Browser acceptance

Run after building, with AQ_OFFLINE=1 and inherited provider settings absent: node scripts/verify-authenticated-browser.mjs. The harness uses the compiled app, real server authentication routes, synthetic OAuth identity exchange, browser-level interception of the GitHub authorization navigation, explicit external DNS blocking and loopback-only networking. It uses isolated browser profiles. Sign-in controls receive keyboard focus and Enter; a real control click is used if navigation does not occur after revalidation. Status controls receive focus and native change events. No artificial frontend authorization state is injected.

The 1440px and 375px scenarios passed public simulated inventory and recommendations, zero anonymous saved-action requests, OAuth sign-in, saved-action list, explicit creation, status change, authoritative refresh, logout during held retrieval, browser history restoration, unapproved account denial and public functionality afterward. Each viewport had eight actual authorized provider operations, including one create and one update, zero public or unapproved provider operations, zero page exceptions and no horizontal overflow. Desktop authorization-loss scenario verified expiry, revocation, transition to another approved participant, and zero dispatch of the queued provider operation after revocation. Seven PNG screenshots and browser-summary.json are retained here. The documented in-flight mutation limitation remains.

Production hosting and actual HTTPS/GitHub/Notion provider acceptance are pending separately authorized release steps. The browser uses a trustworthy loopback origin, not a deployed HTTPS hostname. Public draft state is in memory and resets on full OAuth navigation. Remote cross-tab/session revocation is observed on revalidation, rather than immediate broadcast. Significant client clock skew can fail closed. The full historical standalone AQ-R07A/A.1 report was unavailable in the earlier repository inspection; supplied acceptance requirements were reviewed.
