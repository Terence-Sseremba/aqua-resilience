"use client";

import { Fragment } from "react";
import { Slide } from "@/components/presentation/slide";
import { SectionLabel } from "@/components/presentation/section-label";
import { Reveal } from "@/components/presentation/reveal";

const EQUATION = [
  { term: "Available litres", note: "Usable water in sources that work" },
  { term: "Daily demand", note: "People × litres per person per day" },
  { term: "Days of cover", note: "How long the supply lasts" },
];
const OPERATORS = ["÷", "="];

const OUTPUTS = [
  {
    name: "Days of cover",
    detail: "How long the water on hand lasts at today's rate of use",
  },
  {
    name: "Projected shortfall",
    detail: "Litres still needed to reach the end of the planning period",
  },
  {
    name: "Status",
    detail: "Covered or shortage, measured against the planning period",
  },
];

export default function InsightSlide() {
  return (
    <Slide ariaLabel="The insight — readiness is a countdown">
      <Reveal>
        <SectionLabel index="03" title="The Insight" />
      </Reveal>

      <Reveal delay={100}>
        <h2 className="mt-6 font-display text-[clamp(2rem,4.2vw,3.4rem)] leading-[1.06] font-medium text-cream">
          Two numbers decide readiness.{" "}
          <span className="text-emerald-accent">Their ratio is a countdown.</span>
        </h2>
      </Reveal>

      <Reveal delay={240}>
        <div className="mt-10 grid items-center gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:gap-6">
          {EQUATION.map((item, i) => (
            <Fragment key={item.term}>
              {i > 0 && (
                <span
                  aria-hidden
                  className="font-mono text-3xl text-gold md:text-4xl"
                >
                  {OPERATORS[i - 1]}
                </span>
              )}
              <div className="editorial-card rounded-none p-5">
                <div className="font-mono text-[9px] tracking-[0.22em] text-smoke uppercase">
                  {i === EQUATION.length - 1 ? "Result" : "Input"}
                </div>
                <div className="mt-2 font-display text-xl font-medium text-cream">
                  {item.term}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-fog">
                  {item.note}
                </p>
              </div>
            </Fragment>
          ))}
        </div>
      </Reveal>

      <Reveal delay={420}>
        <div className="mt-10 grid gap-8 border-t border-line pt-8 md:grid-cols-3">
          {OUTPUTS.map((output) => (
            <div key={output.name}>
              <div className="font-mono text-[9px] tracking-[0.24em] text-gold uppercase">
                {output.name}
              </div>
              <p className="mt-2 text-sm leading-relaxed text-fog">
                {output.detail}
              </p>
            </div>
          ))}
        </div>
      </Reveal>
    </Slide>
  );
}