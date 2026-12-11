"use client";

import { ClipboardX, EyeOff, Hourglass, Wrench } from "lucide-react";
import { Slide } from "@/components/presentation/slide";
import { SectionLabel } from "@/components/presentation/section-label";
import { Reveal } from "@/components/presentation/reveal";

const BARRIERS = [
  {
    icon: EyeOff,
    name: "No shared picture",
    detail: "Water on hand and water needed sit in separate heads",
  },
  {
    icon: ClipboardX,
    name: "Actions without owners",
    detail: "Preparedness tasks are not tracked, so follow-up depends on memory",
  },
  {
    icon: Wrench,
    name: "Broken sources miscounted",
    detail: "A failed pump or well slips into the estimate",
  },
  {
    icon: Hourglass,
    name: "Late decisions",
    detail: "Rationing and trucking start after the taps run dry",
  },
];

export default function ProblemSlide() {
  return (
    <Slide ariaLabel="The problem — shortages are noticed too late">
      <Reveal>
        <SectionLabel index="02" title="The Problem" />
      </Reveal>

      <div className="mt-6 grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:gap-12">
        <div>
          <Reveal delay={100}>
            <h2 className="font-display text-[clamp(2rem,4.2vw,3.4rem)] leading-[1.06] font-medium text-cream">
              Water runs out in plain sight.{" "}
              <span className="text-emerald-accent">
                The response starts at zero.
              </span>
            </h2>
          </Reveal>

          <Reveal delay={220}>
            <p className="mt-4 text-sm leading-relaxed text-fog md:text-base">
              Stored water can be counted and daily use is steady. Few communities
              put the two together early, so the first warning is an empty tap.
            </p>
          </Reveal>

          <Reveal delay={320}>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <div className="editorial-card rounded-none p-4">
                <div className="font-mono text-4xl font-semibold tracking-tight tabular-nums text-cream md:text-5xl">
                  2.1B
                </div>
                <div className="mt-2 text-xs text-fog">
                  People without safely managed drinking water
                </div>
              </div>
              <div className="editorial-card rounded-none border-l-2 border-l-gold p-4">
                <div className="font-mono text-4xl font-semibold tracking-tight tabular-nums text-gold-bright md:text-5xl">
                  106M
                </div>
                <div className="mt-2 text-xs text-fog">
                  People collecting untreated surface water
                </div>
              </div>
            </div>
            <p className="mt-3 font-mono text-[10px] tracking-wider text-smoke">
              Source: WHO Drinking-water fact sheet, 2024 data.
            </p>
          </Reveal>
        </div>

        <Reveal delay={360}>
          <div className="grid gap-3 sm:grid-cols-2">
            {BARRIERS.map((barrier, i) => (
              <div
                key={barrier.name}
                className="editorial-card flex items-start gap-3.5 rounded-none p-4"
              >
                <div
                  className={`flex size-9 shrink-0 items-center justify-center rounded-none ${
                    i === 0 ? "bg-teal-soft text-teal" : "bg-ink-soft text-fog"
                  }`}
                >
                  <barrier.icon className="size-4" strokeWidth={1.75} />
                </div>
                <div>
                  <div className="text-sm font-semibold text-cream">
                    {barrier.name}
                  </div>
                  <div className="mt-0.5 text-xs leading-snug text-fog">
                    {barrier.detail}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </Slide>
  );
}