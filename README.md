<<<<<<< HEAD
# aqua-resilience
A community-driven water resilience platform that helps communities anticipate water shortages, manage available resources and coordinate preparedness actions.
=======
# AquaResilience

A community water planning app. Enter how many people need water, how many litres each person uses in a day, and the sources you can draw from. The readiness view shows available litres, daily demand, coverage days, the projected deficit, and whether the planning period is covered or short.

Figures are calculated from what you type. They are not a measurement or a forecast. A simulated sample is labeled separately from numbers you enter yourself.

## Run

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

```bash
npm test
npm run lint
```

## Scope

The inventory form emits `{ population, litresPerPersonPerDay, planningDays, resources }`. Each resource has `id`, `name`, `usableLitres`, and `operationalStatus` (`operational`, `limited`, or `offline`). Offline sources stay on the list and are excluded from available litres. The readiness calculation lives in `src/lib/readiness.ts` so the dashboard can update immediately; a shared engine can replace that function later.
>>>>>>> 64e594d (working on issues 3 and 4)
