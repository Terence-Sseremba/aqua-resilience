import { expect, it } from "vitest";
import { createParticipantSession } from "./participant-session";

const action = {
  id: "22222222-2222-2222-2222-222222222222",
  title: "Synthetic offline action", description: "Offline", priority: "High", status: "Not started",
};
const json = (value: unknown) => Response.json(value);
const authorized = (csrf = "synthetic") => json({ authorized: true, csrf, expiresAt: Date.now() + 60000 });
const records = () => json({ ok: true, data: { actions: [action] } });

it("keeps mounted private controls during a routine same-session probe and clears them on denial", async () => {
  let pending: ((response: Response) => void) | undefined;
  let count = 0;
  const session = createParticipantSession(async url => {
    if (url === "/api/actions") return records();
    if (++count === 1) return authorized();
    return new Promise(resolve => { pending = resolve; });
  });
  try {
    await session.refresh();
    const controller = session.getState().persistence!.controller;
    await controller.loadActions();
    const before = session.getState();
    const probe = session.refresh(false);
    expect(session.getState()).toBe(before);
    pending!(authorized());
    await probe;
    expect(session.getState().phase).toBe("authorized");
    expect(session.getState().persistence?.controller).toBe(controller);

    const denied = session.refresh(false);
    expect(session.getState().phase).toBe("authorized");
    pending!(json({ authorized: false }));
    await denied;
    expect(session.getState()).toEqual({ phase: "anonymous", persistence: null });
    expect(controller.getState().list.actions).toEqual([]);
  } finally { session.stop(); }
});

it("hides private state on foreground revalidation and ignores a superseded background probe", async () => {
  const pending: Array<(response: Response) => void> = [];
  let count = 0;
  const session = createParticipantSession(async url => {
    if (url === "/api/actions") return records();
    if (++count === 1) return authorized();
    return new Promise(resolve => { pending.push(resolve); });
  });
  try {
    await session.refresh();
    const previous = session.getState().persistence!.controller;
    await previous.loadActions();
    const background = session.refresh(false);
    expect(session.getState().phase).toBe("authorized");
    const foreground = session.refresh();
    expect(session.getState()).toEqual({ phase: "checking", persistence: null });
    expect(pending).toHaveLength(2);
    pending[0]!(authorized());
    await background;
    expect(session.getState()).toEqual({ phase: "checking", persistence: null });
    pending[1]!(authorized("different-participant"));
    await foreground;
    expect(session.getState().phase).toBe("authorized");
    expect(session.getState().persistence?.controller).not.toBe(previous);
    expect(previous.getState().list.actions).toEqual([]);
  } finally { session.stop(); }
});