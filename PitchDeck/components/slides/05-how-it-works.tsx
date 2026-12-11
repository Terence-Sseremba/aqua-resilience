"use client";

import { Slide } from "@/components/presentation/slide";
import { SectionLabel } from "@/components/presentation/section-label";
import { Reveal } from "@/components/presentation/reveal";
import { Badge } from "@/components/ui/badge";

const STEPS = [
  {
    num: "01",
    title: "Record the inventory",
    detail: "People, daily use, planning days and every water source",
    tag: "Inventory form",
  },
  {
    num: "02",
    title: "Calculate readiness",
    detail: "Available litres ÷ daily demand gives days of cover",
    tag: "Calculation engine",
  },
  {
    num: "03",
    title: "Read the dashboard",
    detail: "Days of cover, the shortfall and a clear status",
    tag: "Dashboard",
  },
  {
    num: "04",
    title: "Assign an action",
    detail: "Check a source, repair a point or arrange supply",
    tag: "Action API",
  },
  {
    num: "05",
    title: "Close the loop",
    detail: "Not started → In progress → Done",
    tag: "Notion",
  },
];

export default function HowItWorksSlide() {
  return (
    <Slide ariaLabel="How it works — from inventory to a shared plan">
      <Reveal>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <SectionLabel index="05" title="How It Works" />
          <Badge variant="gold">One flow, five steps</Badge>
        </div>
      </Reveal>

      <Reveal delay={100}>
        <h2 className="mt-6 font-display text-[clamp(2rem,4.2vw,3.4rem)] leading-[1.06] font-medium text-cream">
          From a count on a phone{" "}
          <span className="text-emerald-accent">to a shared plan.</span>
        </h2>
      </Reveal>

      <Reveal delay={240}>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {STEPS.map((step) => (
            <div
              key={step.num}
              className="editorial-card flex h-full flex-col rounded-none p-5"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex size-7 items-center justify-center rounded-none bg-ok-soft font-mono text-xs font-semibold text-gold-bright">
                  {step.num}
                </span>
                <span className="font-mono text-[9px] tracking-[0.2em] text-smoke uppercase">
                  {step.tag}
                </span>
              </div>
              <h3 className="mt-4 text-base font-semibold text-cream">
                {step.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-fog">
                {step.detail}
              </p>
            </div>
          ))}
        </div>
      </Reveal>

      <Reveal delay={520}>
        <p className="mt-8 font-mono text-[10px] tracking-wider text-smoke">
          Each step is a separate work package, joined by one shared TypeScript
          contract.
        </p>
      </Reveal>
    </Slide>
  );
}