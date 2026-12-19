import { expect, it } from "vitest";
import { createParticipantSession } from "./participant-session";
import type { FetchLike } from "./action-api";

const action = {
  id: "22222222-2222-2222-2222-222222222222", title: "Synthetic", description: "Offline",
  priority: "High", status: "Not started",
};
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const authorized = (csrf = "synthetic") => json({ authorized: true, csrf, expiresAt: Date.now() + 60000 });
const records = () => json({ ok: true, data: { actions: [action] } });

it("checks anonymous or unavailable sessions without requesting saved actions", async () => {
  const calls: string[] = [];
  let unavailable = false;
  const session = createParticipantSession(async (url) => {
    calls.push(url);
    return unavailable ? json({}, 503) : json({ authorized: false });
  });
  await session.refresh();
  expect(session.getState()).toEqual({ phase: "anonymous", persistence: null });
  unavailable = true;
  await session.refresh();
  expect(session.getState()).toEqual({ phase: "unavailable", persistence: null });
  expect(calls).toEqual(["/auth/session", "/auth/session"]);
  session.stop();
});

it("retrieves records only after authorization and clears all state before completing logout", async () => {
  const calls: string[] = [];
  let finishLogout: (response: Response) => void = () => {};
  const session = createParticipantSession(async (url, init) => {
    calls.push(url);
    if (url === "/auth/session") return authorized();
    if (url === "/auth/logout") {
      expect(new Headers(init?.headers).get("X-CSRF-Token")).toBe("synthetic");
      return new Promise(resolve => { finishLogout = resolve; });
    }
    return records();
  });
  await session.refresh();
  const persistence = session.getState().persistence!;
  await persistence.controller.loadActions();
  expect(persistence.controller.getState().list.actions).toHaveLength(1);
  const logout = session.logout();
  expect(session.getState()).toEqual({ phase: "anonymous", persistence: null });
  expect(persistence.controller.getState().list.actions).toEqual([]);
  finishLogout(json({}));
  await logout;
  await session.refresh();
  expect(calls).toEqual(["/auth/session", "/api/actions", "/auth/logout"]);
  session.stop();
});

it("invalidates pending private responses when a later session check rejects access", async () => {
  let granted = true;
  let finishList: (response: Response) => void = () => {};
  let requestSignal: AbortSignal | null | undefined;
  const session = createParticipantSession(async (url, init) => {
    if (url === "/auth/session") return granted ? authorized() : json({ authorized: false });
    requestSignal = init?.signal;
    return new Promise(resolve => { finishList = resolve; });
  });
  await session.refresh();
  const old = session.getState().persistence!.controller;
  const pending = old.loadActions();
  granted = false;
  await session.refresh();
  expect(requestSignal?.aborted).toBe(true);
  finishList(records());
  await pending;
  expect(old.getState().list.actions).toEqual([]);
  expect(session.getState()).toEqual({ phase: "anonymous", persistence: null });
  session.stop();
});

it("includes the participant CSRF header and invalidates state on a denied mutation", async () => {
  const requests: string[] = [];
  const fake: FetchLike = async (url, init) => {
    requests.push(url);
    if (url === "/auth/session") return authorized();
    if (init?.method === "PATCH") {
      expect(new Headers(init.headers).get("X-CSRF-Token")).toBe("synthetic");
      return json({}, 403);
    }
    return records();
  };
  const session = createParticipantSession(fake);
  await session.refresh();
  const old = session.getState().persistence!.controller;
  await old.loadActions();
  await old.updateStatus(action.id, "Done");
  expect(session.getState()).toEqual({ phase: "anonymous", persistence: null });
  expect(old.getState().updates).toEqual({});
  expect(requests).toEqual(["/auth/session", "/api/actions", "/api/actions"]);
  session.stop();
});
