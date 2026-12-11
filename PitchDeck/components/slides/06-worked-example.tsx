"use client";

import { Slide } from "@/components/presentation/slide";
import { SectionLabel } from "@/components/presentation/section-label";
import { Reveal } from "@/components/presentation/reveal";
import { Badge } from "@/components/ui/badge";

const POPULATION = 1200;
const LITRES_PER_PERSON = 15;
const PLANNING_DAYS = 14;

const RESOURCES = [
  { name: "Borehole tank", usable: 40_000, working: true },
  { name: "Rainwater jars", usable: 25_000, working: true },
  { name: "Shallow well", usable: 18_000, working: false },
];

const INPUTS = [
  { name: "Population", value: POPULATION.toLocaleString("en-US") },
  { name: "Daily use", value: `${LITRES_PER_PERSON} litres per person` },
  { name: "Planning period", value: `${PLANNING_DAYS} days` },
];

function litres(value: number) {
  return `${value.toLocaleString("en-US")} L`;
}

export default function WorkedExampleSlide() {
  const available = RESOURCES.filter((r) => r.working).reduce(
    (sum, r) => sum + r.usable,
    0,
  );
  const dailyDemand = POPULATION * LITRES_PER_PERSON;
  const planningNeed = dailyDemand * PLANNING_DAYS;
  const coverageDays = available / dailyDemand;
  const shortfall = Math.max(0, planningNeed - available);
  const coverShare = Math.round((coverageDays / PLANNING_DAYS) * 100);

  const results = [
    { name: "Available", value: litres(available) },
    { name: "Daily demand", value: litres(dailyDemand) },
    { name: "Shortfall", value: litres(shortfall) },
  ];

  return (
    <Slide ariaLabel="A worked example — days of cover">
      <Reveal>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <SectionLabel index="06" title="A Worked Example" />
          <Badge variant="neutral">Illustrative figures</Badge>
        </div>
      </Reveal>

      <Reveal delay={100}>
        <h2 className="mt-6 font-display text-[clamp(2rem,4.2vw,3.4rem)] leading-[1.06] font-medium text-cream">
          A shortage you can see coming,{" "}
          <span className="text-emerald-accent">ten days early.</span>
        </h2>
      </Reveal>

      <div className="mt-6 grid gap-6 lg:grid-cols-[0.9fr_1.1fr] lg:gap-8">
        <Reveal delay={240}>
          <div className="editorial-card h-full rounded-none p-5">
            <div className="font-mono text-[9px] tracking-[0.24em] text-smoke uppercase">
              What the community enters
            </div>
            <dl className="mt-4 divide-y divide-line">
              {INPUTS.map((input) => (
                <div
                  key={input.name}
                  className="flex items-center justify-between gap-4 py-2.5"
                >
                  <dt className="text-sm text-fog">{input.name}</dt>
                  <dd className="font-mono text-sm text-cream">{input.value}</dd>
                </div>
              ))}
              {RESOURCES.map((resource) => (
                <div
                  key={resource.name}
                  className="flex items-center justify-between gap-4 py-2.5"
                >
                  <dt className="text-sm text-fog">{resource.name}</dt>
                  <dd className="text-right">
                    <span className="font-mono text-sm text-cream">
                      {litres(resource.usable)}
                    </span>
                    <span className="ml-3 text-xs text-smoke">
                      {resource.working ? "working" : "not working, counts as 0"}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </Reveal>

        <Reveal delay={340}>
          <div className="editorial-card h-full rounded-none border-gold-line/60 p-5">
            <div className="flex items-center justify-between gap-4">
              <div className="font-mono text-[9px] tracking-[0.24em] text-smoke uppercase">
                What the engine returns
              </div>
              <Badge variant="fail">Shortage</Badge>
            </div>

            <div className="mt-5 flex items-end gap-3">
              <span className="font-mono text-6xl font-semibold tracking-tight tabular-nums text-gold-bright md:text-7xl">
                {coverageDays.toFixed(1)}
              </span>
              <span className="pb-2 text-sm text-fog">
                days of cover, of {PLANNING_DAYS} planned
              </span>
            </div>

            <div className="mt-4 h-2 bg-raise-2">
              <div className="h-full bg-gold" style={{ width: `${coverShare}%` }} />
            </div>

            <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-line pt-5">
              {results.map((result, i) => (
                <div key={result.name}>
                  <dt className="font-mono text-[9px] tracking-[0.2em] text-smoke uppercase">
                    {result.name}
                  </dt>
                  <dd
                    className={`mt-1.5 font-mono text-lg tabular-nums ${
                      i === results.length - 1 ? "text-fail" : "text-cream"
                    }`}
                  >
                    {result.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </Reveal>
      </div>

      <Reveal delay={460}>
        <p className="mt-4 text-xs leading-relaxed text-smoke">
          Illustrative figures, not a real community. 15 litres per person per day
          is the basic survival quantity in the Sphere Handbook. A source that is
          not working contributes nothing.
        </p>
      </Reveal>
    </Slide>
  );
}