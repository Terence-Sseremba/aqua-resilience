"use client";

import { Droplets, Moon, Sun } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { InventoryForm } from "@/components/inventory-form";
import { ReadinessDashboard } from "@/components/readiness-dashboard";
import { Button } from "@/components/ui/button";
import { assessReadiness } from "@/lib/readiness";
import { formatDays } from "@/lib/format";
import {
  emptyDraft,
  fieldDomId,
  originLabel,
  parseAssessmentDraft,
  simulatedSample,
  type AssessmentDraft,
} from "@/lib/inventory";

export function AssessmentApp() {
  const [draft, setDraft] = useState<AssessmentDraft>(emptyDraft);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [dark, setDark] = useState(false);
  const parsed = useMemo(() => parseAssessmentDraft(draft), [draft]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  const visibleErrors = Object.fromEntries(
    Object.keys(parsed.errors).map((key) => [key, Boolean(touched[key] || submitted)]),
  );
  const revealErrors = submitted || Object.values(touched).some(Boolean);
  const liveStatus = parsed.input ? assessReadiness(parsed.input) : null;

  function review() {
    setSubmitted(true);
    if (!parsed.ok) {
      const firstKey = Object.keys(parsed.errors)[0];
      if (firstKey) document.getElementById(fieldDomId(firstKey))?.focus();
      return;
    }
    document.getElementById("readiness")?.focus();
    document.getElementById("readiness")?.scrollIntoView({ block: "start" });
  }

  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4 md:px-6">
          <div className="flex items-center gap-3">
            <Droplets className="size-6 text-foreground" aria-hidden="true" />
            <div>
              <p className="text-base font-semibold tracking-tight">AquaResilience</p>
              <p className="text-xs text-muted-foreground">Community water planning</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="touch"
            aria-pressed={dark}
            onClick={() => setDark((value) => !value)}
          >
            {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
            {dark ? "Light" : "Dark"}
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 md:px-6">
        <div className="mb-6 rounded-lg border border-border bg-muted px-4 py-3" role="note">
          <p className="text-sm font-medium">Simulation</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Figures on this page are calculated from the numbers you enter. They are not a
            measurement, a sensor reading, or a forecast.
          </p>
          <p className="mt-2 text-sm">Source of these numbers: {originLabel(draft.origin)}.</p>
          <p className="mt-3 flex items-baseline justify-between gap-3 text-sm font-medium lg:hidden">
            <span>
              {liveStatus
                ? liveStatus.status === "covered"
                  ? "Covered for this plan"
                  : "Short for this plan"
                : "Readiness is waiting"}
            </span>
            <span className="font-mono tabular-nums">
              {liveStatus ? formatDays(liveStatus.coverageDays) : "--"}
            </span>
          </p>
        </div>

        <div className="grid gap-10 lg:grid-cols-2 lg:items-start">
          <InventoryForm
            draft={draft}
            errors={parsed.errors}
            visibleErrors={visibleErrors}
            onDraftChange={setDraft}
            onTouch={(key) => setTouched((current) => ({ ...current, [key]: true }))}
            onLoadSample={() => {
              setDraft(simulatedSample());
              setTouched({});
              setSubmitted(false);
            }}
            onSubmit={review}
          />
          <div className="lg:sticky lg:top-6">
            <ReadinessDashboard
              origin={draft.origin}
              input={parsed.input}
              errors={parsed.errors}
              revealErrors={revealErrors}
            />
          </div>
        </div>
      </main>

    </div>
  );
}
