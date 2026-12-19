import type { ActionController, ActionPersistenceState } from "./action-controller";

/** Private state exists only while the participant session is authorized. */
export type ActionPersistence = { state: ActionPersistenceState; controller: ActionController };
