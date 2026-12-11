"use client";

import { ArrowRight } from "lucide-react";
import { Slide } from "@/components/presentation/slide";
import { Reveal } from "@/components/presentation/reveal";
import { AquaMark } from "@/components/brand/aqua-mark";
import { Badge } from "@/components/ui/badge";

const STEPS = ["Assess", "See", "Act", "Coordinate"];

const FACTS = [
  {
    label: "What it is",
    value: "Water readiness assessments and shared preparedness actions",
  },
  {
    label: "Core principle",
    value: "Label simulated data · Keep credentials server-side",
  },
  { label: "Built with", value: "React · TypeScript · Node · Notion · Vitest" },
];

export default function CoverSlide() {
  return (
    <Slide ariaLabel="Cover — AquaResilience" className="flex items-center">
      <div className="grid w-full items-center gap-10 lg:grid-cols-[1.25fr_0.75fr] lg:gap-14">
        <div>
          <Reveal>
            <Badge variant="gold">Competition Pitch · December 2026</Badge>
          </Reveal>

          <Reveal delay={100}>
            <h1 className="mt-6 font-display text-[clamp(3rem,8vw,6.25rem)] leading-[0.96] font-semibold tracking-tight text-cream">
              AquaResilience
            </h1>
          </Reveal>

          <Reveal delay={200}>
            <p className="mt-5 max-w-xl font-display text-[clamp(1.25rem,2.4vw,1.75rem)] leading-[1.3] text-fog">
              A community-driven water resilience platform that helps communities{" "}
              <span className="text-emerald-accent font-semibold">
                anticipate shortages
              </span>{" "}
              and coordinate preparedness.
            </p>
          </Reveal>

          <Reveal delay={320}>
            <div className="mt-8 flex flex-wrap items-center gap-2.5 font-mono text-[11px] tracking-[0.2em] text-cream uppercase">
              {STEPS.map((word, i) => (
                <div key={word} className="flex items-center gap-2.5">
                  <span className="rounded-none border border-line bg-raise px-3 py-1.5 shadow-2xs">
                    {word}
                  </span>
                  {i < STEPS.length - 1 && (
                    <ArrowRight className="size-3.5 text-gold-deep" />
                  )}
                </div>
              ))}
            </div>
          </Reveal>
        </div>

        <Reveal delay={260}>
          <div className="editorial-card rounded-none border-gold-line/60 p-7 shadow-xl md:p-8">
            <div className="flex items-center justify-between">
              <AquaMark className="size-16 text-gold-bright md:size-20" />
              <span className="font-mono text-[10px] tracking-[0.24em] text-smoke uppercase">
                Communities first
              </span>
            </div>

            <div className="mt-8 space-y-4 border-t border-line pt-6">
              {FACTS.map((fact) => (
                <div key={fact.label}>
                  <div className="font-mono text-[9px] tracking-[0.22em] text-smoke uppercase">
                    {fact.label}
                  </div>
                  <div className="mt-1 text-sm font-medium text-cream">
                    {fact.value}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-8 border-t border-line pt-4 font-mono text-[9px] tracking-[0.2em] text-smoke uppercase">
              Open source · MIT · GitHub
            </div>
          </div>
        </Reveal>
      </div>
    </Slide>
  );
}