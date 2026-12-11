"use client";

import { Database, GitPullRequest, Server, Smartphone } from "lucide-react";
import { Slide } from "@/components/presentation/slide";
import { SectionLabel } from "@/components/presentation/section-label";
import { Reveal } from "@/components/presentation/reveal";

const STACK = [
  {
    icon: Smartphone,
    layer: "Frontend",
    tech: "React · TypeScript · Vite",
    note: "Mobile-first forms and dashboard",
  },
  {
    icon: Server,
    layer: "Backend",
    tech: "Node.js · built-in http",
    note: "A small API with no web framework",
  },
  {
    icon: Database,
    layer: "Data",
    tech: "Notion",
    note: "Preparedness actions in one shared workspace",
  },
  {
    icon: GitPullRequest,
    layer: "Quality",
    tech: "Vitest · GitHub Actions",
    note: "Tests need no network. CI runs on every pull request",
  },
];

const GUARDRAILS = [
  {
    name: "Shared contracts",
    note: "One TypeScript package feeds the frontend, the server and the tests",
  },
  {
    name: "Server-side credentials",
    note: "The Notion token is read on the server and never sent to a browser",
  },
  {
    name: "Honest errors",
    note: "Every failure returns ok: false with a clear message",
  },
];

export default function TechnologySlide() {
  return (
    <Slide ariaLabel="Technology — the stack">
      <Reveal>
        <SectionLabel index="08" title="Technology" />
      </Reveal>

      <Reveal delay={100}>
        <h2 className="mt-6 font-display text-[clamp(2rem,4.2vw,3.4rem)] leading-[1.06] font-medium text-cream">
          Simple on purpose.{" "}
          <span className="text-emerald-accent">Dependable where it counts.</span>
        </h2>
      </Reveal>

      <Reveal delay={240}>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STACK.map((item) => (
            <div key={item.layer} className="editorial-card h-full rounded-none p-5">
              <item.icon className="size-5 text-gold" strokeWidth={1.6} />
              <div className="mt-3 font-mono text-[9px] tracking-[0.26em] text-smoke uppercase">
                {item.layer}
              </div>
              <div className="mt-1.5 font-display text-lg font-medium text-cream">
                {item.tech}
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-fog">
                {item.note}
              </p>
            </div>
          ))}
        </div>
      </Reveal>

      <Reveal delay={520}>
        <div className="editorial-card mt-6 rounded-none p-5">
          <div className="grid gap-5 md:grid-cols-3">
            {GUARDRAILS.map((item) => (
              <div key={item.name}>
                <div className="font-mono text-[9px] tracking-[0.26em] text-gold uppercase">
                  {item.name}
                </div>
                <p className="mt-2 text-[13px] leading-relaxed text-fog">
                  {item.note}
                </p>
              </div>
            ))}
          </div>
        </div>
      </Reveal>
    </Slide>
  );
}