"use client";

import { Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  STATUS_LABELS,
  operationalStatuses,
  type OperationalStatus,
} from "@/lib/contracts/assessment";
import {
  createResourceDraft,
  fieldDomId,
  resourceErrorKey,
  type AssessmentDraft,
  type FieldErrors,
  type ResourceDraft,
} from "@/lib/inventory";

type InventoryFormProps = {
  draft: AssessmentDraft;
  errors: FieldErrors;
  visibleErrors: Record<string, boolean>;
  onDraftChange: (draft: AssessmentDraft) => void;
  onTouch: (key: string) => void;
  onLoadSample: () => void;
  onSubmit: () => void;
};

export function InventoryForm({
  draft,
  errors,
  visibleErrors,
  onDraftChange,
  onTouch,
  onLoadSample,
  onSubmit,
}: InventoryFormProps) {
  const pendingFocus = useRef<string | null>(null);

  useEffect(() => {
    if (!pendingFocus.current) return;
    const node = document.getElementById(pendingFocus.current);
    pendingFocus.current = null;
    node?.focus();
  }, [draft.resources]);

  function changePlanning(
    key: "population" | "litresPerPersonPerDay" | "planningDays",
    value: string,
  ) {
    onDraftChange({ ...draft, [key]: value, origin: "manual" });
  }

  function changeResource(id: string, patch: Partial<ResourceDraft>) {
    onDraftChange({
      ...draft,
      origin: "manual",
      resources: draft.resources.map((resource) =>
        resource.id === id ? { ...resource, ...patch } : resource,
      ),
    });
  }

  function addResource() {
    const resource = createResourceDraft();
    pendingFocus.current = fieldDomId(resourceErrorKey(resource.id, "name"));
    onDraftChange({
      ...draft,
      origin: "manual",
      resources: [...draft.resources, resource],
    });
  }

  function removeResource(id: string) {
    onDraftChange({
      ...draft,
      origin: "manual",
      resources: draft.resources.filter((resource) => resource.id !== id),
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-8" noValidate>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Water inventory</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Enter the people, the daily water they need, and each source you can use.
          </p>
        </div>
        <Button type="button" variant="outline" size="touch" onClick={onLoadSample}>
          Load simulated sample
        </Button>
      </div>

      <fieldset className="space-y-4">
        <legend className="text-base font-medium">Planning figures</legend>
        <NumberField
          id="population"
          label="Population"
          required
          value={draft.population}
          error={visibleErrors.population ? errors.population : undefined}
          hint="People who rely on these water sources."
          placeholder="420"
          inputMode="numeric"
          autoComplete="off"
          onChange={(value) => changePlanning("population", value)}
          onBlur={() => onTouch("population")}
        />
        <NumberField
          id="litres-per-person"
          label="Litres per person per day"
          required
          value={draft.litresPerPersonPerDay}
          error={
            visibleErrors.litresPerPersonPerDay
              ? errors.litresPerPersonPerDay
              : undefined
          }
          hint="Many plans use 15–20 litres. Use the figure your community agreed on."
          placeholder="20"
          inputMode="decimal"
          autoComplete="off"
          onChange={(value) => changePlanning("litresPerPersonPerDay", value)}
          onBlur={() => onTouch("litresPerPersonPerDay")}
        />
        <NumberField
          id="planning-days"
          label="Planning period (days)"
          required
          value={draft.planningDays}
          error={visibleErrors.planningDays ? errors.planningDays : undefined}
          hint="How many days this plan should cover."
          placeholder="7"
          inputMode="numeric"
          autoComplete="off"
          onChange={(value) => changePlanning("planningDays", value)}
          onBlur={() => onTouch("planningDays")}
        />
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-base font-medium">Water resources</legend>
        <p className="text-sm text-muted-foreground">
          Operational and limited sources count toward available litres. Offline
          sources stay on the list and are left out of the total.
        </p>

        {draft.resources.length === 0 ? (
          <div className="rounded-lg border border-border px-4 py-8 text-center">
            <p className="text-sm font-medium">No water resources yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Add a borehole, tank, or other source to count its usable litres.
            </p>
          </div>
        ) : (
          <ul className="space-y-4">
            {draft.resources.map((resource, index) => (
              <li key={resource.id}>
                <ResourceCard
                  resource={resource}
                  index={index}
                  errors={errors}
                  visibleErrors={visibleErrors}
                  onChange={(patch) => changeResource(resource.id, patch)}
                  onTouch={onTouch}
                  onRemove={() => removeResource(resource.id)}
                />
              </li>
            ))}
          </ul>
        )}

        <Button type="button" variant="secondary" size="touch" onClick={addResource}>
          <Plus aria-hidden="true" />
          Add water resource
        </Button>
      </fieldset>

      <Button type="submit" size="touch">
        Review readiness
      </Button>
    </form>
  );
}

function ResourceCard({
  resource,
  index,
  errors,
  visibleErrors,
  onChange,
  onTouch,
  onRemove,
}: {
  resource: ResourceDraft;
  index: number;
  errors: FieldErrors;
  visibleErrors: Record<string, boolean>;
  onChange: (patch: Partial<ResourceDraft>) => void;
  onTouch: (key: string) => void;
  onRemove: () => void;
}) {
  const nameKey = resourceErrorKey(resource.id, "name");
  const litresKey = resourceErrorKey(resource.id, "usableLitres");
  const statusKey = resourceErrorKey(resource.id, "operationalStatus");
  const name = resource.name.trim() || `Water resource ${index + 1}`;

  return (
    <fieldset className="space-y-4 rounded-lg border border-border bg-card p-4">
      <legend className="px-1 text-sm font-medium">{name}</legend>
      <div className="space-y-1.5">
        <Label htmlFor={fieldDomId(nameKey)}>
          Name <span className="text-muted-foreground">(required)</span>
        </Label>
        <Input
          id={fieldDomId(nameKey)}
          value={resource.name}
          placeholder="Community borehole"
          autoComplete="off"
          aria-invalid={visibleErrors[nameKey] && errors[nameKey] ? true : undefined}
          aria-describedby={
            visibleErrors[nameKey] && errors[nameKey] ? `${fieldDomId(nameKey)}-error` : undefined
          }
          onChange={(event) => onChange({ name: event.target.value })}
          onBlur={() => onTouch(nameKey)}
        />
        <FieldError
          id={`${fieldDomId(nameKey)}-error`}
          message={visibleErrors[nameKey] ? errors[nameKey] : undefined}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={fieldDomId(litresKey)}>
          Usable litres <span className="text-muted-foreground">(required)</span>
        </Label>
        <Input
          id={fieldDomId(litresKey)}
          value={resource.usableLitres}
          placeholder="12000"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={visibleErrors[litresKey] && errors[litresKey] ? true : undefined}
          aria-describedby={
            visibleErrors[litresKey] && errors[litresKey]
              ? `${fieldDomId(litresKey)}-error`
              : `${fieldDomId(litresKey)}-hint`
          }
          onChange={(event) => onChange({ usableLitres: event.target.value })}
          onBlur={() => onTouch(litresKey)}
        />
        <p id={`${fieldDomId(litresKey)}-hint`} className="text-xs text-muted-foreground">
          Litres you can still draw. Zero is allowed for an empty source.
        </p>
        <FieldError
          id={`${fieldDomId(litresKey)}-error`}
          message={visibleErrors[litresKey] ? errors[litresKey] : undefined}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={fieldDomId(statusKey)}>Operational status</Label>
        <select
          id={fieldDomId(statusKey)}
          className="h-11 w-full rounded-lg border border-input bg-background px-3 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          value={resource.operationalStatus}
          onChange={(event) =>
            onChange({ operationalStatus: event.target.value as OperationalStatus })
          }
          onBlur={() => onTouch(statusKey)}
        >
          {operationalStatuses.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </div>
      <Button
        type="button"
        variant="outline"
        size="touch"
        onClick={onRemove}
        aria-label={`Remove ${name}`}
      >
        <Trash2 aria-hidden="true" />
        Remove
      </Button>
    </fieldset>
  );
}

function NumberField({
  id,
  label,
  value,
  error,
  hint,
  placeholder,
  inputMode,
  autoComplete,
  required,
  onChange,
  onBlur,
}: {
  id: string;
  label: string;
  value: string;
  error?: string;
  hint: string;
  placeholder: string;
  inputMode: "numeric" | "decimal";
  autoComplete: string;
  required?: boolean;
  onChange: (value: string) => void;
  onBlur: () => void;
}) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}{" "}
        {required ? <span className="text-muted-foreground">(required)</span> : null}
      </Label>
      <Input
        id={id}
        value={value}
        placeholder={placeholder}
        inputMode={inputMode}
        autoComplete={autoComplete}
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${hintId} ${errorId}` : hintId}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
      />
      <p id={hintId} className="text-xs text-muted-foreground">
        {hint}
      </p>
      <FieldError id={errorId} message={error} />
    </div>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}
