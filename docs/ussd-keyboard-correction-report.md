# USSD custom-response keyboard correction

- **Repository** `Terence-Sseremba/aqua-resilience`
- **Branch** `feature/ussd-demonstration`
- **Reviewed parent** `47b8c1c8973105d9e4406d397247b35402f20609`
- **Initial integration** `33ef7f7c9dcbbec169606d051e20114ea754a5b6`
- **Verification date** 21 December 2026, Africa/Nairobi
- **Status** Corrected and verified locally. Ready for focused independent re-verification.

## Root cause and correction

The USSD custom-response textarea handled changes to its value but had no Enter key handler. Chrome therefore performed the textarea's default newline insertion without dispatching a form submission. This affected custom crop, rainfall and water-access responses.

A textarea-specific keydown handler now intercepts unmodified Enter, prevents the default newline, and calls the enclosing form's `requestSubmit()` once. The existing `onSubmit` handler invokes `send()` and `chooseUssd()` exactly as the onscreen Send button does. Auto-repeated Enter is suppressed. IME composition events (including the legacy key code 229) are left to the browser. Shift+Enter inserts a newline and Space inserts text normally. The existing plain-text validator still rejects newline/control characters on submission, so an inserted line break must be removed before sending. The 60-character crop and 120-character observation limits are preserved.

The correction retains the existing numbered-menu and dialing interactions, touch controls, focus handling, session state and simulated assessment. No changes were made to the menu, validation, scoring, shared readiness engine, provider, authentication, dependency or deployment code.

## Changed files

| File | Change |
| --- | --- |
| `frontend/src/components/ussd-demonstration.tsx` | Scoped custom-text keyboard handler invoking the existing form submission |
| `scripts/verify-authenticated-browser.mjs` | Focused keyboard-only acceptance mode and expanded Chrome regression in the full suite |
| `docs/ussd-keyboard-correction-evidence/` | Before/after browser assertions, screenshots and full rerun summary |
| `docs/ussd-keyboard-correction-report.md` | This handoff |

## Before-and-after evidence

Verified in actual headless Chrome **159.0.8154.110**, at 1440 x 1000 and 375 x 812 with viewport emulation, using the approved Node **26.15.1** and npm **11.21.3**. Both runs executed the same focused assertions against compiled production assets. Before correction, only the regression script was changed over the reviewed candidate; the compiled JavaScript hash matched the reviewed build. The application change was made after the observed failure.

| Assertion | Before 1440 / 375 | After 1440 / 375 |
| --- | --- | --- |
| Custom crop Enter submits once | FAIL / FAIL (0 submissions) | PASS / PASS (1 submission) |
| Custom rainfall Enter submits once | FAIL / FAIL (0 submissions) | PASS / PASS (1 submission) |
| Custom water access Enter submits once | FAIL / FAIL (0 submissions) | PASS / PASS (1 submission) |
| Shift+Enter inserts newline without submitting | PASS / PASS | PASS / PASS |
| Space inserts text without submitting | PASS / PASS | PASS / PASS |
| Enter validates blank, newline and excessive input | FAIL / FAIL (0 submissions) | PASS / PASS (1 submission, validation error retained) |
| Composition-flagged and legacy 229 Enter do not submit | PASS / PASS | PASS / PASS |
| Held Enter and focus progression | FAIL / FAIL | PASS / PASS |
| Onscreen custom journey and preserved result context | PASS / PASS | PASS / PASS |

Before: **18/42 assertions passed, 24 failed**, exit 1. After: **42/42 assertions passed**, exit 0. The observed RED and GREEN results are retained below.

| Evidence | Link |
| --- | --- |
| Failing focused assertions | [Before summary](ussd-keyboard-correction-evidence/before/browser-summary.json) |
| Passing focused assertions | [After summary](ussd-keyboard-correction-evidence/after/browser-summary.json) |
| Full Chrome acceptance rerun | [Full summary](ussd-keyboard-correction-evidence/full-browser-summary.json) |
| Before, custom crop failure | [375px](ussd-keyboard-correction-evidence/before/keyboard-failure-crop-375.png), [1440px](ussd-keyboard-correction-evidence/before/keyboard-failure-crop-1440.png) |
| Before, rainfall failure | [375px](ussd-keyboard-correction-evidence/before/keyboard-failure-rainfall-375.png), [1440px](ussd-keyboard-correction-evidence/before/keyboard-failure-rainfall-1440.png) |
| Before, water failure | [375px](ussd-keyboard-correction-evidence/before/keyboard-failure-water-375.png), [1440px](ussd-keyboard-correction-evidence/before/keyboard-failure-water-1440.png) |
| After, keyboard-submitted result | [375px](ussd-keyboard-correction-evidence/after/keyboard-result-375.png), [1440px](ussd-keyboard-correction-evidence/after/keyboard-result-1440.png) |
| After, onscreen-submitted result | [375px](ussd-keyboard-correction-evidence/after/onscreen-result-375.png), [1440px](ussd-keyboard-correction-evidence/after/onscreen-result-1440.png) |

The sequential focused regression explicitly used `Input.dispatchKeyEvent` with carriage-return text for Enter, captured real browser form submissions, exercised held-key repeat events and checked focus. Composition flags were exercised using browser-dispatched composition-marked key events, including legacy 229; physical hardware IME testing was not performed. The mobile onscreen journey used Chrome CDP touch events. Both result screens preserved the synthetic custom crop, rainfall and water responses and remained explicitly insufficient-information outcomes. No actual carrier, provider, authentication mutation or persistence call was made by the USSD journeys.

## Sequential verification

Working directory `C:/Users/LENOVO USER/aqua-resilience-worktrees/aq-r05s-main`.

| Command / check | Actual outcome |
| --- | --- |
| `AQ_OFFLINE=1 node scripts/verify-authenticated-browser.mjs docs/ussd-keyboard-correction-evidence/before --custom-keyboard-only` | FAIL, expected RED, 24/42 failures on reviewed compiled artifact |
| `npm.cmd test -- frontend/src/lib/ussd-menu.test.ts` | PASS, 5/5 |
| `npm.cmd run build:frontend` | PASS, prerequisite compiled assets for focused Chrome |
| `AQ_OFFLINE=1 node scripts/verify-authenticated-browser.mjs docs/ussd-keyboard-correction-evidence/after --custom-keyboard-only` | PASS, 42/42, all three workflows at both widths |
| `npm.cmd test` | PASS, 34 files, 429/429, 16.50 s |
| `npm.cmd run typecheck` | PASS, all workspaces and tools |
| `npm.cmd run build` | PASS, shared, server and Vite frontend build |
| `AQ_OFFLINE=1 node scripts/verify-production-offline.mjs` | PASS, public compiled application, fake provider and OAuth, PATCH operations, logout and credential isolation |
| `AQ_OFFLINE=1 node scripts/verify-authenticated-browser.mjs <temporary evidence directory>` | PASS on retry, both widths including custom keyboard, all existing USSD/tutorial/authentication/persistence checks, and authorization-loss fixture |

The first full Chrome run reported `interception failure` after the desktop checks. The unchanged build passed the subsequent complete rerun (exit 0); the failure was not suppressed or waived. As in the prior review, one read-only existing focus revalidation probe occurred per viewport during the public simulation. The browser blocked external requests, and all provider/OAuth interactions in authentication acceptance were synthetic fixtures only.

### Evidence hashes

| Item | SHA-256 |
| --- | --- |
| Reviewed JavaScript `index-DDHphL60.js` | `67dbaca5e21df7df63fb7634b66214132abc6dceb44662c7259b757015e22a27` |
| Corrected JavaScript `index-DiiU13Iu.js` | `48ab77175fa96971be569611727746712836a110506b99b2c9a9f44ae3e5075f` |
| CSS `index-BF8PYTQn.css` (unchanged) | `df9c16f7eed6ba0005ba4f61b7883c5882cbe92a1d0e75ab311a990cd32688da` |
| Before summary | `464a1c537ba84f0e870fc68022c4feec6acf7436337c1909901c56928ec282f9` |
| After summary | `2e3452cb2b400dc9b6e92d5ff39776c65d75f94055156de3d4f92f334f1b8465` |
| Full browser summary | `9508e731682437efdb441383bb64879e7dd450e90fcfbc0752fc7f5f6e639d00` |

## Handoff

Both implementation checkpoints, original contributor attribution, main, AQ-006 and all protected worktree revisions and historical evidence are preserved. The sole identified publication blocker has been corrected and passed the actual Chrome regression. Local candidate is ready for focused independent re-verification. No push, PR, merge, deployment or live provider operation was performed.
