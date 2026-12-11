"use client";

import { Slide } from "@/components/presentation/slide";
import { SectionLabel } from "@/components/presentation/section-label";
import { Reveal } from "@/components/presentation/reveal";

const PARTS = [
  {
    num: "01",
    verb: "Assess",
    name: "Mobile water inventory",
    detail:
      "Population, litres per person per day, planning days and every water source, entered on a phone.",
    tag: "AQ-003",
  },
  {
    num: "02",
    verb: "See",
    name: "Readiness calculation",
    detail:
      "Available litres, daily demand, days of cover and the projected shortfall, with a covered or shortage status.",
    tag: "AQ-002 · AQ-004",
  },
  {
    num: "03",
    verb: "Act",
    name: "Preparedness actions",
    detail:
      "Practical steps with a priority and a status, stored where the whole response team can see them.",
    tag: "AQ-005 · AQ-006",
  },
];

export default function SolutionSlide() {
  return (
    <Slide ariaLabel="The solution — assess, see, act">
      <Reveal>
        <SectionLabel index="04" title="The Solution" />
      </Reveal>

      <Reveal delay={100}>
        <h2 className="mt-6 font-display text-[clamp(2rem,4.2vw,3.4rem)] leading-[1.06] font-medium text-cream">
          One platform. <span className="text-emerald-accent">Three moves.</span>
        </h2>
      </Reveal>

      <Reveal delay={240}>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {PARTS.map((part) => (
            <div key={part.num} className="editorial-card h-full rounded-none p-6">
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-5xl font-semibold tracking-tight text-gold-deep">
                  {part.num}
                </span>
                <span className="font-mono text-[9px] tracking-[0.2em] text-smoke">
                  {part.tag}
                </span>
              </div>
              <h3 className="mt-6 font-display text-2xl font-medium text-gold-bright">
                {part.verb}
              </h3>
              <div className="mt-1 text-base font-semibold text-cream">
                {part.name}
              </div>
              <p className="mt-3 text-sm leading-relaxed text-fog">
                {part.detail}
              </p>
            </div>
          ))}
        </div>
      </Reveal>

      <Reveal delay={520}>
        <p className="mt-10 font-display text-base leading-snug text-fog md:text-lg">
          Built for community coordinators.{" "}
          <span className="text-gold-bright">Mobile first.</span> Simulated data
          is always labelled.
        </p>
      </Reveal>
    </Slide>
  );
}