"use client";

import { CircleAlert, CircleCheck } from "lucide-react";
import { STATUS_LABELS, type AssessmentInput } from "@/lib/contracts/assessment";
import { daysLabel, formatDays, formatLitres, litresLabel } from "@/lib/format";
import { originLabel, type DataOrigin, type FieldErrors } from "@/lib/inventory";
import { assessReadiness, suggestActions } from "@/lib/readiness";

type ReadinessDashboardProps = {
  origin: DataOrigin;
  input: AssessmentInput | null;
  errors: FieldErrors;
  revealErrors: boolean;
};

export function ReadinessDashboard({
  origin,
  input,
  errors,
  revealErrors,
}: ReadinessDashboardProps) {
  const result = input ? assessReadiness(input) : null;
  const actions = input && result ? suggestActions(input, result) : [];
  const statusTitle = !result
    ? "Waiting for valid figures"
    : result.status === "covered"
      ? "Covered for this plan"
      : "Short for this plan";

  return (
    <section id="readiness" tabIndex={-1} className="scroll-mt-6 space-y-4 outline-none">
      <div className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight">Readiness</h2>
        <p className="text-sm text-muted-foreground">
          Source of these numbers: {originLabel(origin)}.
        </p>
        <p className="text-sm text-muted-foreground">
          Calculated from the figures you enter. This is not a measurement, a sensor
          reading, or a forecast.
        </p>
      </div>

      <div
        className={
          result?.status === "covered"
            ? "rounded-lg border border-success bg-success/10 p-4"
            : result?.status === "shortage"
              ? "rounded-lg border border-destructive bg-destructive/10 p-4"
              : "rounded-lg border border-border bg-card p-4"
        }
        aria-live="polite"
      >
        <div className="flex items-start gap-3">
          {result?.status === "covered" ? (
            <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
          ) : (
            <CircleAlert
              className={`mt-0.5 size-5 shrink-0 ${result ? "text-destructive" : "text-muted-foreground"}`}
              aria-hidden="true"
            />
          )}
          <div className="space-y-1">
            <h3 className="text-base font-semibold">{statusTitle}</h3>
            <p className="text-sm text-foreground">
              {input && result
                ? summary(
                    result.coverageDays,
                    input.planningDays,
                    result.status,
                    result.projectedDeficitLitres,
                  )
                : revealErrors
                  ? "Correct the inventory before reading a shortage or covered result."
                  : "Enter population, daily water use, and the planning period."}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Metric term="Available" value={formatLitres(result?.availableLitres)} label={litresLabel(result?.availableLitres)} />
        <Metric term="Daily demand" value={formatLitres(result?.dailyDemandLitres)} label={litresLabel(result?.dailyDemandLitres)} />
        <Metric term="Coverage" value={formatDays(result?.coverageDays)} label={daysLabel(result?.coverageDays)} />
        <Metric term="Projected deficit" value={formatLitres(result?.projectedDeficitLitres)} label={litresLabel(result?.projectedDeficitLitres)} />
      </div>

      {input && input.resources.length === 0 ? (
        <div className="rounded-lg border border-border px-4 py-6 text-center">
          <p className="text-sm font-medium">No resources to count</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Add at least one operational or limited source. Until then, available water stays at 0 litres.
          </p>
        </div>
      ) : null}

      {input && input.resources.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">How each source is counted</h3>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {input.resources.map((resource) => {
              const counted = resource.operationalStatus !== "offline";
              return (
                <li key={resource.id} className="flex items-baseline justify-between gap-3 px-4 py-3">
                  <div>
                    <p className="text-sm font-medium">{resource.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {STATUS_LABELS[resource.operationalStatus]}
                      {counted ? " · counted" : " · not counted"}
                    </p>
                  </div>
                  <p
                    className="font-mono text-sm tabular-nums"
                    aria-label={
                      counted
                        ? litresLabel(resource.usableLitres)
                        : `Excluded, ${litresLabel(resource.usableLitres)} not counted`
                    }
                  >
                    {counted ? formatLitres(resource.usableLitres) : "Excluded"}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div className="space-y-3">
        <h3 className="text-sm font-medium">Suggested actions</h3>
        {actions.length > 0 ? (
          <ul className="space-y-3">
            {actions.map((action) => (
              <li key={action.id} className="rounded-lg border border-border bg-card px-4 py-3">
                <p className="text-sm font-medium">{action.title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{action.detail}</p>
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-lg border border-border px-4 py-4">
            <p className="text-sm font-medium">Fix the inventory first</p>
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              {(revealErrors && Object.keys(errors).length > 0
                ? Object.values(errors)
                : ["Fill in the planning figures to see actions."]
              ).map((message, index) => (
                <li key={`${message}-${index}`}>{message}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

function Metric({ term, value, label }: { term: string; value: string; label: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{term}</p>
      <p className="mt-2 font-mono text-xl leading-tight tabular-nums break-words" aria-label={label}>
        {value}
      </p>
    </div>
  );
}

function summary(
  coverageDays: number | null,
  planningDays: number,
  status: "covered" | "shortage",
  deficitLitres: number,
): string {
  const coverage = formatDays(coverageDays);
  if (status === "covered") {
    return `Stored water covers ${coverage}. The plan is ${planningDays} ${planningDays === 1 ? "day" : "days"}, so this period is covered.`;
  }
  return `Stored water covers ${coverage}. The plan is ${planningDays} ${planningDays === 1 ? "day" : "days"}, so this period is short by ${formatLitres(deficitLitres)}.`;
}
