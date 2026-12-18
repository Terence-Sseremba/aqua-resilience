import type { CreateActionRequest, PersistedPreparednessAction } from "@aquaresilience/shared";
import { describe, expect, it } from "vitest";
import type { ActionApi, ActionApiError, ActionApiResult } from "./action-api";
import { createActionController, potentialMatches, submissionKey } from "./action-controller";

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

describe("reliability ordering", () => {
  it("isolates changed assessment submissions when saves finish out of order", async () => {
    const { api, pending } = fakeApi(); const c = createActionController(api);
    const changed = { ...request, scenario: "Simulated sample with edits" };
    const first = c.saveAction(request); const second = c.saveAction(changed);
    pending.create[1]!({ ok: true, value: { ...saved, id: ID.replace(/2/g, "3"), scenario: changed.scenario } }); await second;
    pending.create[0]!({ ok: true, value: { ...saved, scenario: "Simulated sample" } }); await first;
    expect(c.getState().submissions[key]?.phase).toBe("saved");
    expect(c.getState().submissions[submissionKey(changed)]?.phase).toBe("saved");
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
  it("keeps a created record when a stale GET omits it or returns an older copy", async () => {
    for (const value of [[], [saved]]) {
      const { api, pending } = fakeApi(); const c = createActionController(api);
      const load = c.loadActions(); const save = c.saveAction(request);
      const created = { ...saved, scenario: "Simulated sample" };
      pending.create[0]!({ ok: true, value: created }); await save;
      pending.list[0]!({ ok: true, value }); await load;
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
    expect(c.getState().list.actions.map(a => a.status)).toEqual(["Done", "In progress"]);
  });

  it("keeps uncertainty after failed reconciliation and permits explicit separate creation", async () => {
    const { api, calls, pending } = fakeApi(); const c = createActionController(api);
    const save = c.saveAction(request); pending.create[0]!({ ok: false, error: error("network", true) }); await save;
    pending.list[0]!({ ok: false, error: error("unavailable") }); await flush();
    expect(c.getState().submissions[key]?.phase).toBe("uncertain");
    expect(c.getState().list.phase).toBe("failed");
    void c.saveAction(request); expect(calls.create).toHaveLength(1);
    const recovery = c.loadActions();
    pending.list[1]!({ ok: true, value: [{ ...saved, scenario: "Simulated sample" }] }); await recovery;
    void c.saveAction(request, { confirmUncertain: true }); expect(calls.create).toHaveLength(1);
    void c.saveAction(request, { confirmUncertain: true, confirmDuplicate: true });
    void c.saveAction(request, { confirmUncertain: true, confirmDuplicate: true });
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
    void c.saveAction(request, { confirmDuplicate: true }); void c.saveAction(request, { confirmDuplicate: true });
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
    expect(c.getState().list.actions[0]?.status).toBe("Done");
  });

  it("starts fresh reconciliation after uncertainty even with an older GET pending", async () => {
    const { api, calls, pending } = fakeApi();
    const c = createActionController(api);
    const old = c.loadActions();
    const save = c.saveAction(request);
    pending.create[0]!({ ok: false, error: error("network", true) }); await save;
    expect(calls.list).toBe(2);
    pending.list[1]!({ ok: true, value: [{ ...saved, scenario: "Simulated sample" }] }); await flush();
    pending.list[0]!({ ok: true, value: [] }); await old;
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
    const seen: string[] = [];
    controller.subscribe(() => seen.push(controller.getState().submissions[key]?.phase ?? "none"));
    void controller.saveAction(request);
    void controller.saveAction(request);
    expect(calls.create).toHaveLength(1);
    expect(controller.getState().submissions[key]).toEqual({ phase: "pending" });
    pending.create[0]?.({ ok: true, value: saved });
    await flush();
    expect(controller.getState().submissions[key]).toEqual({ phase: "saved", actionId: ID });
    expect(controller.getState().list.actions).toEqual([saved]);
    expect(seen).toEqual(["pending", "saved"]);
    void controller.saveAction(request);
    expect(calls.create).toHaveLength(1);
  });

  it("keeps a definite failure retryable without saving", async () => {
    const { api, calls, pending } = fakeApi();
    const controller = createActionController(api);
    void controller.saveAction(request);
    pending.create[0]?.({ ok: false, error: error("validation") });
    await flush();
    expect(controller.getState().submissions[key]).toMatchObject({ phase: "failed", error: { kind: "validation" } });
    expect(controller.getState().list.actions).toEqual([]);
    expect(calls.list).toBe(0);
    void controller.saveAction(request);
    expect(calls.create).toHaveLength(2);
  });

  it("never re-POSTs an uncertain outcome automatically and refreshes the saved list instead", async () => {
    const { api, calls, pending } = fakeApi();
    const controller = createActionController(api);
    void controller.saveAction(request);
    pending.create[0]?.({ ok: false, error: error("network", true) });
    await flush();
    expect(controller.getState().submissions[key]).toMatchObject({ phase: "uncertain" });
    expect(calls.create).toHaveLength(1);
    expect(calls.list).toBe(1);
    void controller.saveAction(request);
    expect(calls.create).toHaveLength(1);
    void controller.saveAction(request, { confirmUncertain: true });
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
