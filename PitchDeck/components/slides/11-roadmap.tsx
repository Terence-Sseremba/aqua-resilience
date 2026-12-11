"use client";

import { Slide } from "@/components/presentation/slide";
import { SectionLabel } from "@/components/presentation/section-label";
import { Reveal } from "@/components/presentation/reveal";

type PhaseState = "done" | "review" | "building" | "proposed";

const PHASES: {
  state: PhaseState;
  tag: string;
  title: string;
  note: string;
}[] = [
  {
    state: "done",
    tag: "Merged",
    title: "Foundation and Notion integration",
    note: "Shared contracts, a health check and stored preparedness actions",
  },
  {
    state: "review",
    tag: "In review",
    title: "Calculation engine and action API",
    note: "Two open pull requests. Next is a live check against Notion",
  },
  {
    state: "building",
    tag: "In progress",
    title: "Inventory form and dashboard",
    note: "Mobile-first entry with live readiness results",
  },
  {
    state: "proposed",
    tag: "Proposed",
    title: "First community pilot",
    note: "One real inventory and one real action list",
  },
  {
    state: "proposed",
    tag: "Proposed",
    title: "Offline use and alerts",
    note: "Low-bandwidth access and early shortage warnings",
  },
];

const CARD: Record<PhaseState, string> = {
  done: "corner-frame border border-gold-line bg-gold/[0.06]",
  review: "editorial-card border-gold-line",
  building: "editorial-card",
  proposed: "border border-dashed border-line-strong",
};

export default function RoadmapSlide() {
  return (
    <Slide ariaLabel="Roadmap — from merged work to a first pilot">
      <Reveal>
        <SectionLabel index="11" title="Roadmap" />
      </Reveal>

      <Reveal delay={100}>
        <h2 className="mt-6 font-display text-[clamp(2rem,4.2vw,3.4rem)] leading-[1.06] font-medium text-cream">
          Six work packages.{" "}
          <span className="text-emerald-accent">
            Then one real community.
          </span>
        </h2>
      </Reveal>

      <div className="relative mt-10">
        <div
          aria-hidden
          className="absolute top-1.5 right-4 left-4 hidden h-px bg-gradient-to-r from-gold/55 via-gold/25 to-transparent md:block"
        />
        <div className="grid gap-5 md:grid-cols-5 md:gap-3">
          {PHASES.map((phase, i) => {
            const live = phase.state === "done" || phase.state === "review";
            return (
              <Reveal key={phase.title} delay={260 + i * 100}>
                <div className="relative flex flex-col">
                  <span
                    className={`relative z-10 mb-4 hidden size-3 rotate-45 border md:block ${
                      phase.state === "done"
                        ? "border-gold bg-gold shadow-[0_0_12px_rgba(79,196,178,0.45)]"
                        : live
                          ? "border-gold bg-ink"
                          : "border-smoke bg-ink"
                    }`}
                  />
                  <div className={`h-full rounded-none p-4 ${CARD[phase.state]}`}>
                    <div className="font-mono text-[9px] tracking-[0.26em] uppercase md:tracking-[0.2em]">
                      <span className={phase.state === "proposed" ? "text-smoke" : "text-gold-bright"}>
                        {phase.tag}
                      </span>
                    </div>
                    <h3 className="mt-3 font-display text-sm font-medium leading-snug text-cream">
                      {phase.title}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-fog">
                      {phase.note}
                    </p>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>

      <Reveal delay={800}>
        <p className="mt-8 font-mono text-[10px] tracking-wider text-smoke">
          Status on 11 December 2026. Items marked proposed are not yet scoped.
        </p>
      </Reveal>
    </Slide>
  );
}