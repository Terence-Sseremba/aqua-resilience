import { Droplets, Moon, Sun } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { SavedActions } from "./action-persistence";
import { InventoryForm } from "./inventory-form";
import { ProductTour } from "./product-tour";
import { UssdDemonstration } from "./ussd-demonstration";
import { ReadinessDashboard, statusTitle } from "./readiness-dashboard";
import { Button } from "./ui/button";
import { formatDays } from "../lib/format";
import {
  assessDraft,
  dataOrigin,
  emptyDraft,
  fieldDomId,
  originLabel,
  simulatedSample,
  type AssessmentDraft,
} from "../lib/inventory";
import { useParticipantSession } from "../lib/use-participant-session";

export function AssessmentApp() {
  const [draft, setDraft] = useState<AssessmentDraft>(emptyDraft);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [dark, setDark] = useState(false);
  // Single pass through the shared AQ-002 validator and engine per draft change.
  const parsed = useMemo(() => assessDraft(draft), [draft]);
  const origin = dataOrigin(draft);
  const participant = useParticipantSession();
  const persistence = participant.state.persistence;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  const visibleErrors = Object.fromEntries(
    Object.keys(parsed.errors).map((key) => [key, Boolean(touched[key] || submitted)]),
  );
  const revealErrors = submitted || Object.values(touched).some(Boolean);
  const liveStatus = parsed.result;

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
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-6">
          <div className="flex items-center gap-3">
            <Droplets className="size-6 text-foreground" aria-hidden="true" />
            <div>
              <p className="text-base font-semibold tracking-tight">AquaResilience</p>
              <p className="text-xs text-muted-foreground">Community water planning</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ProductTour />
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
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 md:px-6">
        <div className="mb-6 rounded-lg border border-border bg-muted px-4 py-3" role="note">
          <p className="text-sm font-medium">Simulation</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Figures on this page are calculated from the numbers you enter. They are not a
            measurement, a sensor reading, or a forecast.
          </p>
          <p className="mt-2 text-sm">Source of these numbers: {originLabel(origin)}.</p>
          <a href="#ussd-demonstration" data-tour-target="ussd" className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-border bg-background px-4 text-sm font-medium">Try the USSD demonstration</a>
          <p className="mt-3 flex items-baseline justify-between gap-3 text-sm font-medium lg:hidden">
            <span>
              {liveStatus ? statusTitle(liveStatus) : "Readiness is waiting"}
            </span>
            <span className="font-mono tabular-nums">
              {liveStatus?.status === "no-demand" ? "N/A" : formatDays(liveStatus?.coverageDays)}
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
              origin={origin}
              input={parsed.input}
              result={parsed.result}
              resources={draft.resources}
              errors={parsed.errors}
              revealErrors={revealErrors}
              persistence={persistence}
            />
          </div>
        </div>
        <div data-tour-target="saved">
          {persistence ? (
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm text-muted-foreground">Approved participant</p>
              <Button type="button" variant="outline" onClick={() => void participant.logout()}>Sign out</Button>
            </div>
          ) : null}
          {persistence ? <SavedActions persistence={persistence} /> : (
            <section className="mt-10 space-y-3" aria-labelledby="saved-actions-title">
              <h2 id="saved-actions-title" className="text-xl font-semibold tracking-tight">Saved actions</h2>
              <p className="text-sm text-muted-foreground">Saving and viewing the shared preparedness action list is available to approved participants.</p>
              {participant.state.phase === "checking" ? <p role="status">Checking participant access…</p> : (
                <>
                  {new URLSearchParams(window.location.search).get("auth") === "denied" ? <p role="alert">Sign-in was not authorized. Only approved participant accounts can access saved actions.</p> : null}
                  {participant.state.phase === "unavailable" ? <p role="status">Participant sign-in is temporarily unavailable. You can continue exploring the demonstration.</p> : null}
                  {participant.state.phase === "logout-failed" ? <p role="alert">Private records were cleared, but server sign-out could not be confirmed. Clear cookies for this site or sign in again to retry.</p> : null}
                  <a href="/auth/login" className="inline-flex min-h-11 items-center rounded-md border border-border px-4 text-sm font-medium">Sign in with GitHub</a>
                </>
              )}
            </section>
          )}
        </div>
        <UssdDemonstration />
      </main>

    </div>
  );
}
