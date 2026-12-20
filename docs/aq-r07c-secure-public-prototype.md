# AQ-R07C secure public prototype

The production target is one Render Free Web Service, with public compiled React assets and the Notion-backed API on the same origin. The public demonstration makes no persistence requests before a verified authorized session.

## Runtime and build

Use Node 26.15.1 or a newer verified security-patched 26.x version and npm 11.21.3. Install from the root lockfile, including development dependencies, then run `npm run build`. Start using `npm run start:server`. The production environment must set NODE_ENV=production and Render supplies PORT. The listener binds to 0.0.0.0 in production; local development binds to loopback and does not enable persistence.

## Production configuration (names only)

- APP_ORIGIN: exact canonical HTTPS origin, without a trailing slash
- GITHUB_OAUTH_CLIENT_ID and GITHUB_OAUTH_CLIENT_SECRET: dedicated OAuth application configuration
- GITHUB_ALLOWED_IDS: comma-separated stable numeric GitHub account IDs approved by the owner
- NOTION_TOKEN and NOTION_DATA_SOURCE_ID: existing scoped integration configuration

The OAuth callback is APP_ORIGIN followed by /auth/callback. No credentials belong in frontend configuration or Git. Production startup validates the configuration and compiled assets before binding. Provider connectivity verification remains a separate authorized release step.

Sessions are in memory and expire after thirty minutes of inactivity or eight hours absolute lifetime. Restarts invalidate all sessions. Participant allowlist changes require controlled configuration update and restart. OAuth application registration and hosting configuration require separate owner authorization.

## Offline verification

Clear inherited provider settings, use AQ_OFFLINE=1 and run typecheck, tests, build and the startup check. Run `node scripts/verify-production-offline.mjs` after building to exercise the compiled backend and actual adapter with synthetic inputs and fake providers. The optional --serve mode serves the anonymous public frontend on loopback for browser acceptance; it never enables real credentials or OAuth. Existing live verification scripts require separate authorization.

## Release gates

Verify the Render Hobby workspace and Free compute plan without a payment method, the exact patched host runtime, GitHub OAuth registration eligibility and the participant roster, and Notion workspace capacity. Review security and deployment configuration before release. Roll back only to a security-approved build with compatible current credential configuration; suspend the service where no safe rollback is available. The historical Vercel deployment remains separate.

Queued provider calls recheck participant authorization before dispatch. Authorization is checked again before returning private data. A mutation already dispatched while authorized may complete after logout or revocation; a subsequent authorized session must reconcile the authoritative saved-action list.
