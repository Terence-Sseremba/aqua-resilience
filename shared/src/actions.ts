export interface PreparednessAction {
  id?: string;
  title: string;
  description: string;
  priority: "High" | "Medium" | "Low";
  status: "Not started" | "In progress" | "Done";
  community?: string;
  scenario?: string;
}

/** Persisted API records always carry the ID assigned by the server/provider. */
export type PersistedPreparednessAction = Omit<PreparednessAction, "id"> & {
  id: string;
};

export type CreateActionRequest = Omit<PreparednessAction, "id">;

export interface ActionPatchFields {
  title: string;
  description: string;
  priority: PreparednessAction["priority"];
  status: PreparednessAction["status"];
  // Omission preserves the value; null explicitly clears an optional field.
  community: string | null;
  scenario: string | null;
}

/** Prevent an empty patch in typed consumers; AQ-006 must also validate JSON. */
export type AtLeastOne<T> = {
  [K in keyof T]-?: Required<Pick<T, K>> & Partial<Omit<T, K>>;
}[keyof T];

export interface PatchActionRequest {
  id: string;
  changes: AtLeastOne<ActionPatchFields>;
}
