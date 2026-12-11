"use client";

import { Slide } from "@/components/presentation/slide";
import { SectionLabel } from "@/components/presentation/section-label";
import { Reveal } from "@/components/presentation/reveal";
import { GoldDivider } from "@/components/presentation/gold-divider";
import { AquaMark } from "@/components/brand/aqua-mark";

export default function ClosingSlide() {
  return (
    <Slide ariaLabel="Closing — AquaResilience">
      <div className="w-full">
        <Reveal>
          <SectionLabel index="12" title="Closing" />
        </Reveal>

        <div className="mt-8 text-center">
          <Reveal>
            <p className="mx-auto max-w-4xl font-display text-[clamp(1.6rem,3.8vw,3rem)] leading-[1.15] font-medium text-cream">
              Every community should know
              <br />
              <span className="text-emerald-accent">
                how many days of water it has left,
              </span>
              <br />
              before it runs out.
            </p>
          </Reveal>

          <Reveal delay={220}>
            <GoldDivider className="mx-auto mt-8 max-w-xs" />
          </Reveal>

          <Reveal delay={300}>
            <AquaMark className="mx-auto mt-5 size-12 text-gold" />
          </Reveal>

          <Reveal delay={360}>
            <h2 className="mt-4 font-display text-[clamp(2.4rem,7vw,5.5rem)] leading-[0.95] font-semibold tracking-tight">
              <span className="text-cream">AquaResilience</span>
            </h2>
          </Reveal>

          <Reveal delay={500}>
            <p className="mt-6 font-mono text-[10px] tracking-[0.3em] text-gold-bright/90 uppercase md:text-[11px]">
              github.com/Terence-Sseremba/aqua-resilience
            </p>
          </Reveal>

          <Reveal delay={640}>
            <p className="mt-3 font-mono text-[9px] tracking-[0.3em] text-smoke uppercase">
              Open source · MIT · Competition Pitch · 2026
            </p>
          </Reveal>
        </div>
      </div>
    </Slide>
  );
}