"use client";

import { Slide } from "@/components/presentation/slide";
import { SectionLabel } from "@/components/presentation/section-label";
import { Reveal } from "@/components/presentation/reveal";
import { Badge } from "@/components/ui/badge";

type WorkState = "Merged" | "In review" | "In progress";

const STATE_VARIANT: Record<WorkState, "ok" | "outline" | "gold"> = {
  Merged: "ok",
  "In review": "outline",
  "In progress": "gold",
};

const WORK: { id: string; title: string; detail: string; state: WorkState }[] = [
  {
    id: "AQ-001",
    title: "Project foundation",
    detail:
      "Shared TypeScript contracts, a health endpoint and continuous integration",
    state: "Merged",
  },
  {
    id: "AQ-005",
    title: "Notion integration",
    detail: "Create, list and get preparedness actions, with typed errors",
    state: "Merged",
  },
  {
    id: "AQ-002",
    title: "Readiness engine",
    detail: "Days of cover, shortfall and status. 65 new tests, CI passing",
    state: "In review",
  },
  {
    id: "AQ-006",
    title: "Action API",
    detail: "GET, POST and PATCH for /api/actions. 147 tests pass on its branch",
    state: "In review",
  },
  {
    id: "AQ-003 · 004",
    title: "Inventory form and dashboard",
    detail: "Mobile-first entry with live readiness results",
    state: "In progress",
  },
];

const TALLY = [
  { count: 2, label: "Work packages merged to main" },
  { count: 2, label: "Open pull requests in review" },
  { count: 2, label: "Parts being built now" },
];

export default function WhatsBuiltSlide() {
  return (
    <Slide ariaLabel="What is built today">
      <Reveal>
        <SectionLabel index="07" title="What’s Built" />
      </Reveal>

      <div className="mt-6 grid gap-10 lg:grid-cols-[0.7fr_1.3fr] lg:gap-12">
        <div>
          <Reveal delay={100}>
            <h2 className="font-display text-[clamp(2rem,4.2vw,3.4rem)] leading-[1.06] font-medium text-cream">
              Real code. <span className="text-emerald-accent">Tested and open.</span>
            </h2>
          </Reveal>

          <Reveal delay={220}>
            <p className="mt-4 text-sm leading-relaxed text-fog md:text-base">
              Six work packages take the platform from a shared contract to a
              complete flow. Two are on main, two are awaiting review and two are
              being built.
            </p>
          </Reveal>

          <Reveal delay={320}>
            <div className="mt-7 grid grid-cols-3 gap-3">
              {TALLY.map((item) => (
                <div key={item.label}>
                  <div className="font-mono text-4xl font-semibold tracking-tight tabular-nums text-gold-bright">
                    {item.count}
                  </div>
                  <div className="mt-2 text-xs leading-snug text-fog">
                    {item.label}
                  </div>
                </div>
              ))}
            </div>
          </Reveal>
        </div>

        <Reveal delay={360}>
          <ul className="divide-y divide-line border-y border-line">
            {WORK.map((item) => (
              <li
                key={item.id}
                className="grid items-center gap-x-6 gap-y-2 py-4 md:grid-cols-[8rem_1fr_auto]"
              >
                <span className="font-mono text-xs tracking-[0.16em] text-gold">
                  {item.id}
                </span>
                <div>
                  <div className="text-base font-semibold text-cream">
                    {item.title}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-fog">
                    {item.detail}
                  </p>
                </div>
                <Badge variant={STATE_VARIANT[item.state]}>{item.state}</Badge>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </Slide>
  );
}