"use client";

import { ArrowRight } from "lucide-react";
import { Slide } from "@/components/presentation/slide";
import { SectionLabel } from "@/components/presentation/section-label";
import { Reveal } from "@/components/presentation/reveal";

const PROCESS = [
  "Issue",
  "Design spec",
  "Feature branch",
  "Tests first",
  "Pull request",
  "CI and lead approval",
];

const TEAM = [
  {
    handle: "Terence-Sseremba",
    role: "Project owner",
    work: "Readiness calculation",
  },
  {
    handle: "YodHeVauHe",
    role: "Contributor",
    work: "Foundation, Notion integration, action API",
  },
  { handle: "kaksv", role: "Contributor", work: "Inventory form and dashboard" },
];

export default function TeamSlide() {
  return (
    <Slide ariaLabel="The team and how the project is built">
      <Reveal>
        <SectionLabel index="10" title="The Team" />
      </Reveal>

      <Reveal delay={100}>
        <h2 className="mt-6 font-display text-[clamp(2rem,4.2vw,3.4rem)] leading-[1.06] font-medium text-cream">
          AI agents write the code.{" "}
          <span className="text-emerald-accent">People own the decisions.</span>
        </h2>
      </Reveal>

      <Reveal delay={220}>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-fog md:text-base">
          Every part starts as an issue and a written design. Devin does much of
          the implementation. Nothing merges without tests, a passing CI run and
          the project lead&apos;s approval.
        </p>
      </Reveal>

      <Reveal delay={340}>
        <div className="mt-8 flex flex-wrap items-center gap-2.5 font-mono text-[11px] tracking-[0.2em] text-cream uppercase">
          {PROCESS.map((step, i) => (
            <div key={step} className="flex items-center gap-2.5">
              <span className="rounded-none border border-line bg-raise px-3 py-1.5 shadow-2xs">
                {step}
              </span>
              {i < PROCESS.length - 1 && (
                <ArrowRight className="size-3.5 text-gold-deep" />
              )}
            </div>
          ))}
        </div>
      </Reveal>

      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {TEAM.map((member, i) => (
          <Reveal key={member.handle} delay={460 + i * 100}>
            <div className="editorial-card h-full rounded-none p-5">
              <div className="font-mono text-[9px] tracking-[0.24em] text-smoke uppercase">
                {member.role}
              </div>
              <div className="mt-2 font-display text-xl font-medium text-gold-bright">
                {member.handle}
              </div>
              <p className="mt-2 text-sm leading-relaxed text-fog">
                {member.work}
              </p>
            </div>
          </Reveal>
        ))}
      </div>
    </Slide>
  );
}