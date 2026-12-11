# AquaResilience Pitch Deck

An interactive competition pitch deck for **AquaResilience** — a community-driven
water resilience platform that helps communities anticipate water shortages, manage
available resources and coordinate preparedness actions.

Built using the same design system and code architecture as the
[TokenWork PitchDeck](https://github.com/FoundationStoneAlgorithms/TokenWork), restyled
with a deep-water palette, an aqua accent and the Fraunces / Geist / IBM Plex Mono
type triad.

## Running locally

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

## Deploying to Vercel

The app lives in the `PitchDeck` directory of this repository. It has its own
`package.json` and is not an npm workspace of the root project.

1. Import the repository into Vercel.
2. Set **Root Directory** to `PitchDeck` when prompted.
3. Keep the detected Next.js preset. `vercel.json` pins `npm ci` for installs,
   `npm run build` for builds, and `npm run dev` for local Vercel development.
4. Deploy — no environment variables are required.

Each slide has a stable route (`/cover`, `/problem`, and so on), so preview
deployments can be shared with a direct link to any slide.

## Navigation

| Input | Action |
|---|---|
| ↑ / ↓ or ← / → | Previous / next slide |
| Space | Next slide |
| Shift + Space | Previous slide |
| Home / End | First / last slide |
| F | Toggle fullscreen |
| ? | Keyboard help |
| Scroll / Swipe | Navigate slides |

## Typography

Press `?` to open Presentation Controls. The Typography section lets you choose
fonts independently for headings, body text, and labels/numbers. Choices apply to
all slides immediately and are remembered in the browser; **Reset** restores the
Fraunces / Geist / IBM Plex Mono triad.

## Slides

| # | Slide | Key content |
|---|---|---|
| 01 | Cover | AquaResilience brand mark, tagline |
| 02 | The Problem | Shortages are noticed late; 2.1B and 106M without safe water |
| 03 | The Insight | Available litres ÷ daily demand = days of cover |
| 04 | The Solution | Assess, see, act |
| 05 | How It Works | Five steps from inventory to a shared plan |
| 06 | A Worked Example | 3.6 days of cover and a 187,000 L shortfall |
| 07 | What's Built | Two work packages merged, two in review, two in progress |
| 08 | Technology | React · Node.js · Notion · Vitest |
| 09 | Principles | Reject invalid input, label simulated data, keep secrets server-side |
| 10 | The Team | AI-assisted delivery with human approval |
| 11 | Roadmap | Merged, in review, in progress, proposed |
| 12 | Closing | Vision and the next step |

## Notes

- Water access figures come from the WHO Drinking-water fact sheet (2024 data).
- The worked example uses illustrative figures, not a real community. Its results
  follow the assessment rules in the root README and are computed in the slide.
- Project status reflects pull requests and issues on 11 December 2026. Update
  slides 07 and 11 when work merges.
- Roadmap items marked "Proposed" are not yet scoped.
