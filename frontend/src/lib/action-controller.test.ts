import type { CreateActionRequest, PersistedPreparednessAction } from "@aquaresilience/shared";
import { describe, expect, it } from "vitest";
import type { ActionApi, ActionApiError, ActionApiResult } from "./action-api";
import { createActionController, duplicateAcknowledgement, potentialMatches, submissionKey } from "./action-controller";

const ID = "22222222-2222-2222-2222-222222222222";
const saved: PersistedPreparednessAction = { id: ID, title: "Coordinate water provision", description: "Synthetic", priority: "High", status: "Not started" };
const request: CreateActionRequest = { title: saved.title, description: saved.description, priority: "High", status: "Not started", scenario: "Simulated sample" };
const key = submissionKey(request);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function error(kind: ActionApiError["kind"], uncertain = false): ActionApiError {
  return { kind, message: "synthetic", uncertain };
}

function fakeApi() {
  const calls = { list: 0, create: [] as CreateActionRequest[], update: [] as Array<[string, string]> };
  const pending = {
    list: [] as Array<(r: ActionApiResult<PersistedPreparednessAction[]>) => void>,
    create: [] as Array<(r: ActionApiResult<PersistedPreparednessAction>) => void>,
    update: [] as Array<(r: ActionApiResult<PersistedPreparednessAction>) => void>,
  };
  const api: ActionApi = {
    listActions: () => { calls.list += 1; const d = deferred<ActionApiResult<PersistedPreparednessAction[]>>(); pending.list.push(d.resolve); return d.promise; },
    createAction: (body) => { calls.create.push(body); const d = deferred<ActionApiResult<PersistedPreparednessAction>>(); pending.create.push(d.resolve); return d.promise; },
    updateActionStatus: (id, status) => { calls.update.push([id, status]); const d = deferred<ActionApiResult<PersistedPreparednessAction>>(); pending.update.push(d.resolve); return d.promise; },
  };
  return { api, calls, pending };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function loadList(c: ReturnType<typeof createActionController>, pending: ReturnType<typeof fakeApi>["pending"], actions: PersistedPreparednessAction[] = []) {
  const load = c.loadActions();
  pending.list.at(-1)!({ ok: true, value: actions });
  await load;
}

describe("reliability ordering", () => {
  it("isolates changed assessment submissions when saves finish out of order", async () => {
    const { api, pending } = fakeApi(); const c = createActionController(api);
    await loadList(c, pending);
    const changed = { ...request, scenario: "Simulated sample with edits" };
    const first = c.saveAction(request); const second = c.saveAction(changed);
    pending.create[1]!({ ok: true, value: { ...saved, id: ID.replace(/2/g, "3"), scenario: changed.scenario } }); await second;
    pending.create[0]!({ ok: true, value: { ...saved, scenario: "Simulated sample" } }); await first;
    expect(c.getState().submissions[key]?.phase).toBe("saved");
    expect(c.getState().submissions[submissionKey(changed)]?.phase).toBe("saved");
    expect(c.getState().list.phase).toBe("loading");
    expect(c.getState().list.actions).toEqual([]);
    pending.list[1]!({ ok: true, value: [{ ...saved, id: ID.replace(/2/g, "3"), scenario: changed.scenario }] }); await flush();
    expect(c.getState().list.phase).toBe("loading");
    pending.list[2]!({ ok: true, value: [{ ...saved, scenario: "Simulated sample" }, { ...saved, id: ID.replace(/2/g, "3"), scenario: changed.scenario }] }); await flush();
    expect(c.getState().list.actions).toHaveLength(2);
  });

  it("ignores an older successful list after fresh reconciliation fails", async () => {
    const { api, pending } = fakeApi(); const c = createActionController(api);
    const old = c.loadActions(); const fresh = c.loadActions(true);
    pending.list[1]!({ ok: false, error: error("unavailable") }); await fresh;
    pending.list[0]!({ ok: true, value: [saved] }); await old;
    expect(c.getState().list.phase).toBe("failed");
    const recovery = c.loadActions(); pending.list[2]!({ ok: true, value: [saved] }); await recovery;
    expect(c.getState().list.phase).toBe("loaded");
  });
  it("ignores a stale GET omitting a created record or returning an older copy", async () => {
    for (const value of [[], [saved]]) {
      const { api, pending } = fakeApi(); const c = createActionController(api);
      await loadList(c, pending);
      const save = c.saveAction(request); const load = c.loadActions();
      const created = { ...saved, scenario: "Simulated sample" };
      pending.create[0]!({ ok: true, value: created }); await save;
      pending.list[1]!({ ok: true, value }); await load;
      expect(c.getState().list.phase).toBe("loading");
      expect(c.getState().list.actions).toEqual([]);
      pending.list[2]!({ ok: true, value: [created] }); await flush();
      expect(c.getState().list.actions).toEqual([created]);
    }
  });

  it("preserves concurrent updates to different actions", async () => {
    const { api, pending } = fakeApi(); const c = createActionController(api);
    const second = { ...saved, id: ID.replace(/2/g, "3") };
    const initial = c.loadActions(); pending.list[0]!({ ok: true, value: [saved, second] }); await initial;
    const load = c.loadActions();
    const a = c.updateStatus(ID, "Done"); const b = c.updateStatus(second.id, "In progress");
    pending.update[1]!({ ok: true, value: { ...second, status: "In progress" } }); await b;
    pending.update[0]!({ ok: true, value: { ...saved, status: "Done" } }); await a;
    pending.list[1]!({ ok: true, value: [saved, second] }); await load;
    expect(c.getState().list.phase).toBe("loading");
    expect(c.getState().updates[ID]?.phase).toBe("confirmed");
    expect(c.getState().updates[second.id]?.phase).toBe("confirmed");
    pending.list[2]!({ ok: true, value: [saved, { ...second, status: "In progress" }] }); await flush();
    expect(c.getState().list.phase).toBe("loading");
    pending.list[3]!({ ok: true, value: [{ ...saved, status: "Done" }, { ...second, status: "In progress" }] }); await flush();
    expect(c.getState().list.actions.map(a => a.status)).toEqual(["Done", "In progress"]);
    expect(c.getState().updates).toEqual({});
  });

  it("keeps uncertainty after failed reconciliation and permits explicit separate creation", async () => {
    const { api, calls, pending } = fakeApi(); const c = createActionController(api);
    await loadList(c, pending);
    const save = c.saveAction(request); pending.create[0]!({ ok: false, error: error("network", true) }); await save;
    pending.list[1]!({ ok: false, error: error("unavailable") }); await flush();
    expect(c.getState().submissions[key]?.phase).toBe("uncertain");
    expect(c.getState().list.phase).toBe("failed");
    void c.saveAction(request); expect(calls.create).toHaveLength(1);
    const recovery = c.loadActions();
    pending.list[2]!({ ok: true, value: [{ ...saved, scenario: "Simulated sample" }] }); await recovery;
    void c.saveAction(request); expect(calls.create).toHaveLength(1);
    const acknowledgement = duplicateAcknowledgement(request, c.getState())!;
    void c.saveAction(request, { acknowledgement });
    void c.saveAction(request, { acknowledgement });
    expect(calls.create).toHaveLength(2);
    expect(calls.create[1]).toEqual(request);
  });

  it("finds multiple potential matches regardless of status while preserving scenario distinctions", () => {
    const record = { ...saved, scenario: "Simulated sample" };
    expect(potentialMatches(request, [record, { ...record, id: ID.replace(/2/g, "3"), status: "Done" }, { ...record, scenario: "Manual figures" }])).toHaveLength(2);
  });

  it("permits intentional separate creation after reload without bypassing pending protection", async () => {
    const { api, calls, pending } = fakeApi(); const c = createActionController(api);
    const load = c.loadActions(); pending.list[0]!({ ok: true, value: [{ ...saved, scenario: "Simulated sample" }] }); await load;
    const acknowledgement = duplicateAcknowledgement(request, c.getState())!;
    void c.saveAction(request, { acknowledgement }); void c.saveAction(request, { acknowledgement });
    expect(calls.create).toEqual([request]);
  });
  it("preserves a confirmed PATCH against an older GET", async () => {
    const { api, pending } = fakeApi();
    const c = createActionController(api);
    const initial = c.loadActions(); pending.list[0]!({ ok: true, value: [saved] }); await initial;
    const stale = c.loadActions();
    const update = c.updateStatus(ID, "Done");
    pending.update[0]!({ ok: true, value: { ...saved, status: "Done" } }); await update;
    pending.list[1]!({ ok: true, value: [saved] }); await stale;
    expect(c.getState().list.phase).toBe("loading");
    expect(c.getState().updates[ID]).toEqual({ phase: "confirmed", status: "Done" });
    pending.list[2]!({ ok: true, value: [{ ...saved, status: "Done" }] }); await flush();
    expect(c.getState().list.actions[0]?.status).toBe("Done");
  });

  it("starts fresh reconciliation after uncertainty even with an older GET pending", async () => {
    const { api, calls, pending } = fakeApi();
    const c = createActionController(api);
    await loadList(c, pending);
    const save = c.saveAction(request);
    const old = c.loadActions();
    pending.create[0]!({ ok: false, error: error("network", true) }); await save;
    expect(calls.list).toBe(3);
    pending.list[2]!({ ok: true, value: [{ ...saved, scenario: "Simulated sample" }] }); await flush();
    pending.list[1]!({ ok: true, value: [] }); await old;
    expect(c.getState().list.actions).toHaveLength(1);
    expect(c.getState().submissions[key]?.phase).toBe("uncertain");
    expect(calls.create).toHaveLength(1);
  });

  it("requires explicit duplicate confirmation after reinitialization", async () => {
    const { api, calls, pending } = fakeApi();
    const c = createActionController(api);
    const load = c.loadActions();
    pending.list[0]!({ ok: true, value: [{ ...saved, scenario: "Simulated sample", status: "Done" }] }); await load;
    void c.saveAction(request);
    expect(calls.create).toHaveLength(0);
  });
});

describe("action list", () => {
  it("moves from loading to loaded or failed and ignores duplicate loads", async () => {
    const { api, calls, pending } = fakeApi();
    const controller = createActionController(api);
    expect(controller.getState().list.phase).toBe("idle");
    void controller.loadActions();
    void controller.loadActions();
    expect(calls.list).toBe(1);
    expect(controller.getState().list.phase).toBe("loading");
    pending.list[0]?.({ ok: true, value: [] });
    await flush();
    expect(controller.getState().list).toMatchObject({ phase: "loaded", actions: [] });
    void controller.loadActions();
    pending.list[1]?.({ ok: false, error: error("unavailable") });
    await flush();
    expect(controller.getState().list).toMatchObject({ phase: "failed", error: { kind: "unavailable" } });
  });
});

describe("saving a suggestion", () => {
  it("shows pending, blocks duplicate submits and marks saved only after a persisted response", async () => {
    const { api, calls, pending } = fakeApi();
    const controller = createActionController(api);
    await loadList(controller, pending);
    const seen: string[] = [];
    controller.subscribe(() => seen.push(controller.getState().submissions[key]?.phase ?? "none"));
    void controller.saveAction(request);
    void controller.saveAction(request);
    expect(calls.create).toHaveLength(1);
    expect(controller.getState().submissions[key]).toEqual({ phase: "pending" });
    pending.create[0]?.({ ok: true, value: saved });
    await flush();
    expect(controller.getState().submissions[key]).toEqual({ phase: "saved", actionId: ID });
    expect(controller.getState().list.actions).toEqual([]);
    expect(controller.getState().list.phase).toBe("loading");
    pending.list[1]!({ ok: true, value: [saved] }); await flush();
    expect(controller.getState().list.actions).toEqual([saved]);
    expect(seen).toEqual(["pending", "saved", "saved"]);
    void controller.saveAction(request);
    expect(calls.create).toHaveLength(1);
  });

  it("keeps a definite failure retryable without saving", async () => {
    const { api, calls, pending } = fakeApi();
    const controller = createActionController(api);
    await loadList(controller, pending);
    void controller.saveAction(request);
    pending.create[0]?.({ ok: false, error: error("validation") });
    await flush();
    expect(controller.getState().submissions[key]).toMatchObject({ phase: "failed", error: { kind: "validation" } });
    expect(controller.getState().list.actions).toEqual([]);
    expect(calls.list).toBe(1);
    void controller.saveAction(request);
    expect(calls.create).toHaveLength(2);
  });

  it("never re-POSTs an uncertain outcome automatically and refreshes the saved list instead", async () => {
    const { api, calls, pending } = fakeApi();
    const controller = createActionController(api);
    await loadList(controller, pending);
    void controller.saveAction(request);
    pending.create[0]?.({ ok: false, error: error("network", true) });
    await flush();
    expect(controller.getState().submissions[key]).toMatchObject({ phase: "uncertain" });
    expect(calls.create).toHaveLength(1);
    expect(calls.list).toBe(2);
    void controller.saveAction(request);
    expect(calls.create).toHaveLength(1);
    pending.list[1]!({ ok: true, value: [] }); await flush();
    void controller.saveAction(request);
    expect(calls.create).toHaveLength(1);
    const acknowledgement = duplicateAcknowledgement(request, controller.getState())!;
    void controller.saveAction(request, { acknowledgement });
    expect(calls.create).toHaveLength(2);
  });
});

describe("status updates", () => {
  async function loadedController() {
    const fake = fakeApi();
    const controller = createActionController(fake.api);
    void controller.loadActions();
    fake.pending.list[0]?.({ ok: true, value: [saved] });
    await flush();
    return { ...fake, controller };
  }

  it("PATCHes once while pending and applies the confirmed record", async () => {
    const { controller, calls, pending } = await loadedController();
    void controller.updateStatus(ID, "In progress");
    void controller.updateStatus(ID, "Done");
    expect(calls.update).toEqual([[ID, "In progress"]]);
    expect(controller.getState().updates[ID]).toEqual({ phase: "pending", status: "In progress" });
    expect(controller.getState().list.actions[0]?.status).toBe("Not started");
    pending.update[0]?.({ ok: true, value: { ...saved, status: "In progress" } });
    await flush();
    expect(controller.getState().updates[ID]).toEqual({ phase: "confirmed", status: "In progress" });
    expect(controller.getState().list.actions[0]?.status).toBe("Not started");
    expect(controller.getState().list.phase).toBe("loading");
    pending.list[1]!({ ok: true, value: [{ ...saved, status: "In progress" }] }); await flush();
    expect(controller.getState().list.actions[0]?.status).toBe("In progress");
    expect(controller.getState().updates[ID]).toBeUndefined();
  });

  it("keeps the confirmed status after a failure and refreshes after an uncertain one", async () => {
    const { controller, calls, pending } = await loadedController();
    void controller.updateStatus(ID, "Done");
    pending.update[0]?.({ ok: false, error: error("rate-limited") });
    await flush();
    expect(controller.getState().list.actions[0]?.status).toBe("Not started");
    expect(controller.getState().updates[ID]).toMatchObject({ phase: "failed", status: "Done" });
    expect(calls.list).toBe(1);
    void controller.updateStatus(ID, "Done");
    pending.update[1]?.({ ok: false, error: error("unavailable", true) });
    await flush();
    expect(calls.list).toBe(2);
  });

  it("ignores unknown IDs and unchanged statuses", async () => {
    const { controller, calls } = await loadedController();
    void controller.updateStatus("alternatives", "Done");
    void controller.updateStatus(ID, "Not started");
    expect(calls.update).toEqual([]);
  });
});

describe("authoritative retrieval regressions", () => {
  function records100() {
    return Array.from({ length: 100 }, (_, index) => ({
      ...saved, id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      title: `Synthetic record ${index}`,
    }));
  }

  it("blocks creation before the first retrieval completes", async () => {
    const { api, calls, pending } = fakeApi();
    const c = createActionController(api);
    const initial = c.loadActions();
    void c.saveAction(request);
    expect(calls.create).toHaveLength(0);
    pending.list[0]!({ ok: true, value: [] }); await initial;
    void c.saveAction(request);
    expect(calls.create).toHaveLength(1);
  });

  it("blocks creation after failed initial retrieval until successful retry", async () => {
    const { api, calls, pending } = fakeApi();
    const c = createActionController(api);
    const initial = c.loadActions();
    pending.list[0]!({ ok: false, error: error("unavailable") }); await initial;
    void c.saveAction(request);
    expect(calls.create).toHaveLength(0);
    const retry = c.loadActions();
    pending.list[1]!({ ok: true, value: [] }); await retry;
    void c.saveAction(request);
    expect(calls.create).toHaveLength(1);
  });

  it("invalidates acknowledgement on refresh, comparison changes and failed retrieval", async () => {
    const { api, calls, pending } = fakeApi();
    const c = createActionController(api);
    const match = { ...saved, scenario: "Simulated sample" };
    const other = { ...request, title: "Separate synthetic suggestion" };
    const otherMatch = { ...match, title: other.title, id: ID.replace(/2/g, "3") };
    await loadList(c, pending, [match, otherMatch]);
    const acknowledgement = duplicateAcknowledgement(request, c.getState())!;
    await c.saveAction(other, { acknowledgement });
    expect(calls.create).toHaveLength(0);

    const refresh = c.loadActions();
    await c.saveAction(request, { acknowledgement });
    expect(calls.create).toHaveLength(0);
    pending.list[1]!({ ok: false, error: error("unavailable") }); await refresh;
    expect(c.getState().list.actions).toEqual([match, otherMatch]);
    expect(duplicateAcknowledgement(request, c.getState())).toBeUndefined();
    await c.saveAction(request, { acknowledgement });
    expect(calls.create).toHaveLength(0);

    const addedMatch = { ...match, id: ID.replace(/2/g, "4") };
    await loadList(c, pending, [match, otherMatch, addedMatch]);
    await c.saveAction(request, { acknowledgement });
    expect(calls.create).toHaveLength(0);
    const currentAcknowledgement = duplicateAcknowledgement(request, c.getState())!;
    expect(currentAcknowledgement).not.toBe(acknowledgement);
    void c.saveAction(request, { acknowledgement: currentAcknowledgement });
    expect(calls.create).toEqual([request]);
  });

  it("retains confirmed POST success through failed synchronization and recovers without another POST", async () => {
    const { api, calls, pending } = fakeApi();
    const c = createActionController(api);
    await loadList(c, pending);
    const save = c.saveAction(request);
    const created = { ...saved, scenario: "Simulated sample" };
    pending.create[0]!({ ok: true, value: created }); await save;
    pending.list[1]!({ ok: false, error: error("unavailable") }); await flush();
    expect(c.getState().submissions[key]).toEqual({ phase: "saved", actionId: ID });
    expect(c.getState().list.phase).toBe("failed");
    expect(c.getState().list.actions).toEqual([]);
    await c.saveAction(request);
    await c.saveAction({ ...request, title: "Another synthetic action" });
    expect(calls.create).toHaveLength(1);
    await loadList(c, pending, [created]);
    expect(c.getState().list.actions).toEqual([created]);
    expect(c.getState().submissions[key]?.phase).toBe("saved");
    expect(calls.create).toHaveLength(1);
  });

  it("retains confirmed PATCH status separately until successful synchronization", async () => {
    const { api, calls, pending } = fakeApi();
    const c = createActionController(api);
    await loadList(c, pending, [saved]);
    const patch = c.updateStatus(ID, "In progress");
    pending.update[0]!({ ok: true, value: { ...saved, status: "In progress" } }); await patch;
    pending.list[1]!({ ok: false, error: error("unavailable") }); await flush();
    expect(c.getState().list.phase).toBe("failed");
    expect(c.getState().list.actions).toEqual([saved]);
    expect(c.getState().updates[ID]).toEqual({ phase: "confirmed", status: "In progress" });
    await c.updateStatus(ID, "Done");
    expect(calls.update).toEqual([[ID, "In progress"]]);
    await loadList(c, pending, [{ ...saved, status: "Done" }]);
    expect(c.getState().list.actions[0]?.status).toBe("Done");
    expect(c.getState().updates[ID]).toBeUndefined();
  });

  it("invalidates overlapping PATCH retrieval and accepts newer authoritative server data", async () => {
    const { api, pending } = fakeApi();
    const c = createActionController(api);
    const initial = c.loadActions();
    pending.list[0]!({ ok: true, value: [saved] }); await initial;
    const patch = c.updateStatus(ID, "In progress");
    const overlapping = c.loadActions();
    pending.update[0]!({ ok: true, value: { ...saved, status: "In progress" } }); await patch;
    pending.list[1]!({ ok: true, value: [{ ...saved, status: "Done" }] }); await overlapping;
    expect(c.getState().list.phase).toBe("loading");
    pending.list[2]!({ ok: true, value: [{ ...saved, status: "Done" }] }); await flush();
    expect(c.getState().list.actions[0]?.status).toBe("Done");
  });

  it("does not grow the authoritative newest-100 list when a POST overlaps retrieval", async () => {
    const { api, pending } = fakeApi();
    const c = createActionController(api);
    const records = records100();
    const initial = c.loadActions();
    pending.list[0]!({ ok: true, value: records }); await initial;
    const save = c.saveAction(request);
    const overlapping = c.loadActions();
    const created = { ...saved, scenario: "Simulated sample" };
    pending.create[0]!({ ok: true, value: created }); await save;
    pending.list[1]!({ ok: true, value: records }); await overlapping;
    expect(c.getState().list.actions).toEqual(records);
    expect(c.getState().list.phase).toBe("loading");
    const newest = [created, ...records.slice(0, 99)];
    pending.list[2]!({ ok: true, value: newest }); await flush();
    expect(c.getState().list.actions).toEqual(newest);
  });

  it("does not reintroduce a PATCH record outside the newest-100 window", async () => {
    const { api, pending } = fakeApi();
    const c = createActionController(api);
    const records = records100();
    const initial = c.loadActions();
    pending.list[0]!({ ok: true, value: [saved, ...records.slice(0, 99)] }); await initial;
    const patch = c.updateStatus(ID, "Done");
    const overlapping = c.loadActions();
    pending.update[0]!({ ok: true, value: { ...saved, status: "Done" } }); await patch;
    pending.list[1]!({ ok: true, value: records }); await overlapping;
    expect(c.getState().list.phase).toBe("loading");
    pending.list[2]!({ ok: true, value: records }); await flush();
    expect(c.getState().list.actions).toEqual(records);
    expect(c.getState().list.actions.some(action => action.id === ID)).toBe(false);
  });
});
