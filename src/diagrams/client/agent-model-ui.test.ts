import { expect, test } from "bun:test";
import type { AgentSession } from "../agent/contracts.js";
import { createAgentModelControls } from "./agent-model-ui.js";
import { AgentHttpError } from "./agent-workspace-transport.js";

// The controls need only node creation and a few DOM methods; no browser harness.
class FakeElement extends EventTarget {
  readonly dataset = {};
  readonly classList = { toggle() {} };
  readonly isConnected = true;
  append() {}
  replaceChildren() {}
  setAttribute() {}
  closest() {
    return null;
  }
}

function replaceGlobal(name: string, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  return () => {
    if (original) Object.defineProperty(globalThis, name, original);
    else Reflect.deleteProperty(globalThis, name);
  };
}

test("missing choices load silently, conflicts throttle retries, and the timer rechecks while open", async () => {
  let session: AgentSession = {
    id: "session/one",
    profileId: "test",
    title: "First",
    context: {
      modelId: "diagram",
      viewId: "view",
      revision: 1,
      checksum: "a".repeat(64),
      capturedAt: "2026-12-03T10:00:00Z",
      freshness: "exact",
    },
    createdAt: "2026-12-03T10:00:00Z",
    updatedAt: "2026-12-03T10:00:00Z",
    version: 1,
    archived: false,
    holdQueue: false,
  };
  const requests: Array<{ path: string; body: unknown; method?: string }> = [];
  let tick: (() => void) | undefined;
  let time = 120_000;
  const originalNow = Date.now;
  Date.now = () => time;
  const restore = [
    replaceGlobal("document", { createElement: () => new FakeElement() }),
    replaceGlobal("Option", FakeElement),
    replaceGlobal("setInterval", (callback: () => void, delay: number) => {
      expect(delay).toBe(60_000);
      tick = callback;
      return 1;
    }),
    replaceGlobal("clearInterval", () => {
      tick = undefined;
    }),
  ];
  const signals: string[] = [];
  let readOnlyNavigation = true;
  const controls = createAgentModelControls({
    async request<T>(path: string, body?: unknown, method?: string) {
      requests.push({ path, body, method });
      if (requests.length === 1) throw new AgentHttpError("Conflict", 409, "SESSION_CHANGED");
      const result: AgentSession = { ...session, modelOptions: null, version: session.version + 1 };
      return result as T;
    },
    session: () => session,
    draft: () => undefined,
    runs: () => [],
    backgroundDisabled: () => readOnlyNavigation,
    ensureSession: async () => {
      throw new Error("Background work must not create a session");
    },
    accept: (updated) => {
      session = updated;
    },
    persist: () => false,
    changed() {},
    refresh: async () => {},
    report: () => {
      signals.push("error");
    },
    announce: () => {
      signals.push("announcement");
    },
  });
  try {
    controls.render();
    tick?.();
    expect(requests).toHaveLength(0);
    readOnlyNavigation = false;
    controls.render();
    controls.render();
    expect(requests).toHaveLength(1);
    expect(controls.busy).toBe(false);
    await Promise.resolve();
    time += 59_999;
    controls.render();
    expect(requests).toHaveLength(1);
    time += 1;
    tick?.();
    expect(requests).toHaveLength(2);
    expect(requests[1]).toEqual({
      path: "/sessions/session%2Fone/models",
      body: { requestId: expect.any(String), expectedVersion: 1 },
      method: "POST",
    });
    expect(requests[1]?.body).not.toEqual(requests[0]?.body);
    await Promise.resolve();
    expect(session.modelOptions).toBeNull();
    expect(signals).toEqual([]);
    time += 60_000;
    tick?.();
    expect(requests).toHaveLength(2);
    time += 4 * 60_000;
    tick?.();
    expect(requests).toHaveLength(3);
    await Promise.resolve();
    expect(session.version).toBe(3);
    controls.dispose();
    expect(tick).toBeUndefined();
  } finally {
    controls.dispose();
    for (const reset of restore) reset();
    Date.now = originalNow;
  }
});
