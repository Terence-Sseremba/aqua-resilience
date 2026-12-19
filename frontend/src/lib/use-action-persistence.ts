import { useEffect, useState, useSyncExternalStore } from "react";
import { createActionApi, type ActionApi } from "./action-api";
import { createActionController, type ActionController, type ActionPersistenceState } from "./action-controller";

export type ActionPersistence = { state: ActionPersistenceState; controller: ActionController };

export function useActionPersistence(api?: ActionApi): ActionPersistence {
  const [controller] = useState(() => createActionController(api ?? createActionApi()));
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  useEffect(() => {
    void controller.loadActions();
  }, [controller]);
  return { state, controller };
}
