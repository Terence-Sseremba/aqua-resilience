import type { AssessmentInput, AssessmentResult } from "@aquaresilience/shared";
import { CircleAlert, CircleCheck } from "lucide-react";
import { actionScenario, suggestActions, toCreateActionRequest } from "../lib/actions";
import { daysLabel, formatDays, formatLitres, litresLabel } from "../lib/format";
import { originLabel, type DataOrigin, type FieldErrors, type ResourceDraft } from "../lib/inventory";
import { STATUS_LABELS } from "../lib/statuses";
import type { ActionPersistence } from "../lib/use-action-persistence";
import { SaveSuggestion } from "./action-persistence";

type ReadinessDashboardProps = {
  origin: DataOrigin;
  /** Validated shared input and its AQ-002 result; both null while the form is invalid. */
  input: AssessmentInput | null;
  result: AssessmentResult | null;
  /** Form resources, used only for the UI status labels (Limited is not in the shared contract). */
  resources: ResourceDraft[];
  errors: FieldErrors;
  revealErrors: boolean;
  persistence: ActionPersistence | null;
};

export function ReadinessDashboard({
  origin,
  input,
  result,
  resources,
  errors,
  revealErrors,
  persistence,
}: ReadinessDashboardProps) {
  const statusById = new Map(resources.map((resource) => [resource.id, resource.operationalStatus]));
  const actions =
    input && result
      ? suggestActions(
          input.resources.map((resource) => ({
            name: resource.name,
            operationalStatus: statusById.get(resource.id) ?? "operational",
          })),
          result,
        )
      : [];
  const scenario = input && result ? actionScenario(origin, input, result) : undefined;
  const noDemand = result?.status === "no-demand";

  return (
    <section id="readiness" data-tour-target="readiness" tabIndex={-1} className="scroll-mt-6 space-y-4 outline-none">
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
              className={`mt-0.5 size-5 shrink-0 ${result?.status === "shortage" ? "text-destructive" : "text-muted-foreground"}`}
              aria-hidden="true"
            />
          )}
          <div className="space-y-1">
            <h3 className="text-base font-semibold">{statusTitle(result)}</h3>
            <p className="text-sm text-foreground">
              {input && result
                ? summary(result, input.planningDays)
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
        <Metric term="Planning demand" value={formatLitres(result?.planningDemandLitres)} label={litresLabel(result?.planningDemandLitres)} />
        <Metric
          term="Coverage"
          value={noDemand ? "N/A" : formatDays(result?.coverageDays)}
          label={noDemand ? "Not applicable: there is no daily demand" : daysLabel(result?.coverageDays)}
        />
        <Metric term="Projected deficit" value={formatLitres(result?.projectedDeficitLitres)} label={litresLabel(result?.projectedDeficitLitres)} />
        <Metric term="Status" value={result ? STATUS_TEXT[result.status] : "--"} label={result ? STATUS_TEXT[result.status] : "Not available"} />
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
              const counted = resource.operational;
              const status = statusById.get(resource.id);
              return (
                <li key={resource.id} className="flex items-baseline justify-between gap-3 px-4 py-3">
                  <div>
                    <p className="text-sm font-medium">{resource.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {status ? STATUS_LABELS[status] : null}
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

      <div data-tour-target="recommendations" className="space-y-3">
        <h3 className="text-sm font-medium">Suggested actions</h3>
        {actions.length > 0 ? (
          <>
            <p className="text-xs text-muted-foreground">
              Suggestions only. Nothing is saved until you choose Save action. A saved action records
              where these figures came from.
            </p>
            <ul className="space-y-3">
              {actions.map((action) => (
                <li key={action.id} className="rounded-lg border border-border bg-card px-4 py-3">
                  <p className="text-sm font-medium">{action.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{action.detail}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{action.priority} priority</p>
                  {persistence ? <SaveSuggestion
                    title={action.title}
                    request={toCreateActionRequest(action, scenario)}
                    persistence={persistence}
                  /> : <a href="/auth/login" className="mt-3 inline-flex min-h-11 items-center text-sm underline">Sign in to save actions</a>}
                </li>
              ))}
            </ul>
          </>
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

const STATUS_TEXT: Record<AssessmentResult["status"], string> = {
  covered: "Covered",
  shortage: "Shortage",
  "no-demand": "No demand",
};

export function statusTitle(result: AssessmentResult | null): string {
  if (!result) return "Waiting for valid figures";
  if (result.status === "covered") return "Covered for this plan";
  if (result.status === "shortage") return "Short for this plan";
  return "No water demand for this plan";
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

function summary(result: AssessmentResult, planningDays: number): string {
  const plan = `${planningDays} ${planningDays === 1 ? "day" : "days"}`;
  if (result.status === "no-demand") {
    return "Population or daily use is zero, so there is no demand to cover and coverage days do not apply.";
  }
  const coverage = formatDays(result.coverageDays);
  if (result.status === "covered") {
    return `Stored water covers ${coverage}. The plan is ${plan}, so this period is covered.`;
  }
  return `Stored water covers ${coverage}. The plan is ${plan}, so this period is short by ${formatLitres(result.projectedDeficitLitres)}.`;
}
