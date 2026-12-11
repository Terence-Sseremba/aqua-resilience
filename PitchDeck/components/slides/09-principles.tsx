"use client";

import { Slide } from "@/components/presentation/slide";
import { SectionLabel } from "@/components/presentation/section-label";
import { Reveal } from "@/components/presentation/reveal";

const PRINCIPLES = [
  {
    num: "01",
    name: "Reject, never guess",
    note: "Invalid input is rejected. Values are never coerced, clamped or silently trimmed.",
  },
  {
    num: "02",
    name: "Label what is simulated",
    note: "Example figures are never presented as verified measurements from a community.",
  },
  {
    num: "03",
    name: "Keep secrets server-side",
    note: "The Notion token stays on the server, out of the browser and out of error messages.",
  },
  {
    num: "04",
    name: "Fail out loud",
    note: "When an integration fails, the answer is a clear failure, never a false success.",
  },
];

export default function PrinciplesSlide() {
  return (
    <Slide ariaLabel="Principles — built to be trusted">
      <Reveal>
        <SectionLabel index="09" title="Principles" />
      </Reveal>

      <Reveal delay={100}>
        <h2 className="mt-6 font-display text-[clamp(2rem,4.2vw,3.4rem)] leading-[1.06] font-medium text-cream">
          A tool people must trust{" "}
          <span className="text-emerald-accent">when water is running out.</span>
        </h2>
      </Reveal>

      <div className="mt-10 grid gap-x-14 gap-y-9 md:grid-cols-2">
        {PRINCIPLES.map((item, i) => (
          <Reveal key={item.num} delay={240 + i * 100}>
            <div className="flex gap-5">
              <span className="font-mono text-3xl font-semibold leading-none tracking-tight text-gold-deep">
                {item.num}
              </span>
              <div>
                <h3 className="font-display text-xl font-medium text-cream">
                  {item.name}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-fog">
                  {item.note}
                </p>
              </div>
            </div>
          </Reveal>
        ))}
      </div>

      <Reveal delay={680}>
        <p className="mt-10 font-mono text-[10px] tracking-wider text-smoke">
          These are rules in the repository README and the shared contracts, and
          the tests check them.
        </p>
      </Reveal>
    </Slide>
  );
}