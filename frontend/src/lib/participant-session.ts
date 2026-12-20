import { createActionApi, type FetchLike } from "./action-api";
import { createActionController } from "./action-controller";
import type { ActionPersistence } from "./use-action-persistence";

type Session = { csrf: string; expiresAt: number };
export type ParticipantState =
  | { phase: "checking" | "anonymous" | "unavailable" | "logout-failed"; persistence: null }
  | { phase: "authorized"; persistence: ActionPersistence };

const anonymous: ParticipantState = { phase: "anonymous", persistence: null };

/** Owns all private records and requests for exactly one verified session. */
export function createParticipantSession(fetchImpl: FetchLike = (url, init) => fetch(url, init)) {
  let state: ParticipantState = anonymous;
  let active: { session: Session; controller: ReturnType<typeof createActionController>; abort: AbortController; unsubscribe: () => void } | undefined;
  let generation = 0;
  let check: Promise<void> | undefined;
  let checkAbort: AbortController | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  let signedOut = false;
  const listeners = new Set<() => void>();
  function publish(next: ParticipantState) {
    state = next;
    for (const listener of listeners) listener();
  }
  function clear(phase: "anonymous" | "unavailable" | "logout-failed") {
    generation++;
    checkAbort?.abort();
    checkAbort = undefined;
    check = undefined;
    clearTimeout(expiry);
    const previous = active;
    active = undefined;
    previous?.unsubscribe();
    previous?.abort.abort();
    previous?.controller.dispose();
    publish({ phase, persistence: null });
  }
  function showPrivate() {
    if (active) publish({ phase: "authorized", persistence: { controller: active.controller, state: active.controller.getState() } });
  }
  function accept(session: Session) {
    if (active?.session.csrf === session.csrf) {
      active.session = session;
      showPrivate();
    } else {
      const old = active;
      active = undefined;
      old?.unsubscribe();
      old?.abort.abort();
      old?.controller.dispose();
      const abort = new AbortController();
      const api = createActionApi(async (url, init) => {
        if (abort.signal.aborted || active?.abort !== abort) throw new Error("Session ended");
        if (active.session.expiresAt <= Date.now()) {
          clear("anonymous");
          throw new Error("Session expired");
        }
        const headers = new Headers(init?.headers);
        if (init?.method !== "GET") headers.set("X-CSRF-Token", active.session.csrf);
        const response = await fetchImpl(url, {
          ...init, headers, credentials: "same-origin", cache: "no-store",
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(35000)]),
        });
        if (active?.abort === abort && (response.status === 401 || response.status === 403)) clear("anonymous");
        if (abort.signal.aborted) throw new Error("Session ended");
        return response;
      });
      const controller = createActionController(api);
      const unsubscribe = controller.subscribe(() => {
        if (state.phase === "authorized" && active?.controller === controller) showPrivate();
      });
      active = { session, controller, abort, unsubscribe };
      showPrivate();
      void controller.loadActions();
    }
    clearTimeout(expiry);
    expiry = setTimeout(() => void refresh(), Math.max(0, session.expiresAt - Date.now()));
  }
  function refresh(hidePrivate = true): Promise<void> {
    if (signedOut) return Promise.resolve();
    const mustHide = hidePrivate || !active || active.session.expiresAt <= Date.now();
    if (check) {
      // A foreground or expiry check supersedes a background probe which may
      // have used the previous participant cookie. Never restore its result.
      if (!mustHide || state.phase !== "authorized") return check;
      generation++;
      checkAbort?.abort();
      check = undefined;
    }
    const ticket = generation;
    if (mustHide) publish({ phase: "checking", persistence: null });
    const abort = new AbortController();
    checkAbort = abort;
    const task = (async () => {
      try {
        const response = await fetchImpl("/auth/session", {
          credentials: "same-origin", cache: "no-store",
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
        });
        if (ticket !== generation) return;
        if (response.status === 401 || response.status === 403) { clear("anonymous"); return; }
        if (!response.ok) throw new Error("Session unavailable");
        const value: unknown = await response.json();
        if (ticket !== generation) return;
        if (typeof value !== "object" || value === null || !("authorized" in value)) throw new Error("Invalid session");
        if (value.authorized === false) { clear("anonymous"); return; }
        if (value.authorized !== true || !("csrf" in value) || typeof value.csrf !== "string" || !value.csrf ||
            !("expiresAt" in value) || typeof value.expiresAt !== "number" || !Number.isFinite(value.expiresAt) ||
            value.expiresAt <= Date.now()) throw new Error("Invalid session");
        accept({ csrf: value.csrf, expiresAt: value.expiresAt });
      } catch {
        if (ticket === generation) clear("unavailable");
      }
    })();
    check = task;
    void task.finally(() => { if (check === task) { check = undefined; checkAbort = undefined; } });
    return task;
  }
  async function logout() {
    const csrf = active?.session.csrf;
    signedOut = true;
    clear("anonymous");
    if (!csrf) return;
    try {
      const response = await fetchImpl("/auth/logout", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "content-type": "application/json", "X-CSRF-Token": csrf },
        body: "{}", signal: AbortSignal.timeout(15000),
      });
      if (!response.ok && response.status !== 401) throw new Error("Logout unavailable");
    } catch {
      // Retry obtains the current token only through an explicit new sign-in.
      publish({ phase: "logout-failed", persistence: null });
    }
  }
  return {
    getState: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    refresh,
    logout,
    suspend() { clear("anonymous"); },
    stop() { signedOut = false; clear("anonymous"); },
  };
}
