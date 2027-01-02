import { expect, test } from "bun:test";
import type {
  AgentActivity,
  AgentChildSessionInput,
  AgentChildSessionPage,
} from "../agent/contracts.js";
import { createAgentChildList } from "./agent-child-list.js";
import { createAgentChildStarts } from "./agent-child-starts.js";
import { AgentHttpError } from "./agent-workspace-transport.js";

const at = "2027-01-02T12:30:00.000Z";
const input: AgentChildSessionInput = {
  requestId: "start-a",
  prompt: "Independent prompt",
  context: {
    modelId: "diagram",
    viewId: "view",
    revision: 1,
    checksum: "a".repeat(64),
    capturedAt: at,
    freshness: "exact",
  },
  expectedModelSelection: null,
};
function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function drain() {
  for (let i = 0; i < 25; i++) await Promise.resolve();
}
function shared() {
  const values = new Map<string, string>();
  const tails = new Map<string, Promise<unknown>>();
  const held = new Set<string>();
  const lock = <T>(key: string, fn: () => T): Promise<T> => {
    const next = (tails.get(key) ?? Promise.resolve()).then(() => {
      expect(held.has(key)).toBe(false);
      held.add(key);
      try {
        return fn();
      } finally {
        held.delete(key);
      }
    });
    tails.set(
      key,
      next.catch(() => undefined),
    );
    return next;
  };
  return {
    lock,
    held,
    storage: () => ({
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    }),
  };
}
const readDetail = async (): Promise<AgentActivity> => {
  throw new Error("No detail expected");
};

test("two already-open tabs cannot submit the same parent while an ACK is lost", async () => {
  const disk = shared();
  const calls: string[] = [];
  const options = {
    ...disk,
    key: () => "workspace-a",
    readDetail,
    changed() {},
    async request<T>(path: string, _body?: unknown, method?: string) {
      expect(disk.held.size).toBe(0);
      if (method !== "POST") throw new Error("No read expected");
      calls.push(path);
      if (path === "/sessions/parent-a/children") throw new AgentHttpError("Lost ACK", 408);
      return { parentSessionId: "parent-b", childSessionId: "child-b", runId: "run-b" } as T;
    },
  };
  const first = createAgentChildStarts(options);
  const second = createAgentChildStarts(options);
  first.restore();
  second.restore();
  await expect(first.start("parent-a", () => input)).rejects.toThrow("Lost ACK");
  let duplicateBuilt = false;
  await expect(
    second.start("parent-a", () => {
      duplicateBuilt = true;
      return { ...input, requestId: "duplicate" };
    }),
  ).rejects.toThrow("previous start");
  expect(duplicateBuilt).toBe(false);
  await expect(
    second.start("parent-b", () => ({ ...input, requestId: "start-b" })),
  ).resolves.toMatchObject({ kind: "accepted" });
  first.restore();
  expect(calls).toEqual(["/sessions/parent-a/children", "/sessions/parent-b/children"]);
  expect(first.records.map((entry) => [entry.parentId, entry.kind]).sort()).toEqual([
    ["parent-a", "pending"],
    ["parent-b", "accepted"],
  ]);
});

test("newer append cannot hide a changed row on the retained page", async () => {
  const requests: Array<{
    path: string;
    reply: ReturnType<typeof deferred<AgentChildSessionPage>>;
  }> = [];
  const list = createAgentChildList(
    async <T>(path: string) => {
      const reply = deferred<AgentChildSessionPage>();
      requests.push({ path, reply });
      return (await reply.promise) as T;
    },
    () => {},
  );
  const first = {
    childSessionId: "first",
    runId: "run-1",
    title: "First",
    createdAt: at,
    archived: false,
    state: "running" as const,
  };
  const older = { ...first, childSessionId: "second", runId: "run-2", title: "Second" };
  const page = (
    sequence: number,
    children: AgentChildSessionPage["children"],
    nextCursor?: string,
  ) => ({ parentSessionId: "parent", sequence, children, hasMore: !!nextCursor, nextCursor });
  list.select("parent");
  const load = list.load();
  requests[0]?.reply.resolve(page(10, [first], "older"));
  await load;
  let observed = 10;
  const more = list.load(true, () => observed);
  observed = 11;
  requests[1]?.reply.resolve(page(12, [older]));
  await drain();
  expect(list.sequence).toBe(10);
  expect(requests[2]?.path).toBe("/sessions/parent/children?limit=20");
  requests[2]?.reply.resolve(page(12, [{ ...first, state: "completed" }, older]));
  await more;
  expect(list.rows.map((row) => [row.childSessionId, row.state])).toEqual([
    ["first", "completed"],
    ["second", "running"],
  ]);
  expect(requests).toHaveLength(3);
});

test("late settlement, retirement and dismiss cannot overwrite a newer same-parent reservation", async () => {
  const disk = shared();
  const oldReply = deferred<unknown>(),
    newReply = deferred<unknown>();
  const posts: string[] = [];
  const options = {
    ...disk,
    key: () => "workspace-a",
    changed() {},
    readDetail: async () =>
      ({
        sessions: [{ id: "child-old", parentSessionId: "parent-a", initialRunId: "run-old" }],
      }) as AgentActivity,
    async request<T>(path: string, body?: unknown, method?: string) {
      expect(disk.held.size).toBe(0);
      if (method === "POST") {
        const { requestId } = body as AgentChildSessionInput;
        posts.push(requestId);
        return (await (requestId === "start-a" ? oldReply : newReply).promise) as T;
      }
      if (path === "/admissions/start-a?operation=child_session")
        return { operation: "child_session", admitted: true, recordId: "run-old" } as T;
      if (path === "/runs/run-old")
        return { id: "run-old", turn: 1, requestId: "start-a", sessionId: "child-old" } as T;
      throw new Error(path);
    },
  };
  const first = createAgentChildStarts(options),
    second = createAgentChildStarts(options);
  first.restore();
  second.restore();
  const late = first.start("parent-a", () => input);
  await drain();
  const old = await second.check("parent-a");
  if (old?.kind !== "accepted") throw new Error("Expected an accepted receipt");
  expect(await second.retire(old, () => false)).toBe(false);
  const newest = second.start("parent-a", () => ({ ...input, requestId: "new" }));
  await drain();
  expect(await first.dismiss(old)).toBe(false);
  expect(await first.retire(old)).toBe(false);
  oldReply.resolve({ parentSessionId: "parent-a", childSessionId: "child-old", runId: "run-old" });
  await expect(late).resolves.toBeUndefined();
  expect(first.records[0]).toMatchObject({ kind: "pending", input: { requestId: "new" } });
  newReply.resolve({ parentSessionId: "parent-a", childSessionId: "child-new", runId: "run-new" });
  await expect(newest).resolves.toMatchObject({ kind: "accepted", childId: "child-new" });
  expect(posts).toEqual(["start-a", "new"]);
});

test("unavailable Web Locks and unverifiable workspace storage fail closed to a new start", async () => {
  const disk = shared();
  const key = "workspace-a";
  const options = {
    key: () => key,
    storage: disk.storage,
    readDetail,
    changed() {},
    async request<T>(): Promise<T> {
      throw new Error("No transport allowed");
    },
  };
  let prepared = false;
  const prepare = () => {
    prepared = true;
    return input;
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  try {
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} });
    await expect(createAgentChildStarts(options).start("parent-a", prepare)).rejects.toThrow(
      "cannot safely coordinate",
    );
    expect(disk.storage().getItem(key)).toBeNull();
  } finally {
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else Reflect.deleteProperty(globalThis, "navigator");
  }
  const malformed = JSON.stringify({
    version: 1,
    starts: [{ kind: "pending", parentId: "parent-a", input }, { kind: "unrecognized" }],
  });
  disk.storage().setItem(key, malformed);
  const starts = createAgentChildStarts({ ...options, lock: disk.lock });
  await expect(starts.start("parent-b", prepare)).rejects.toThrow("could not be verified");
  expect(disk.storage().getItem(key)).toBe(malformed);
  expect(prepared).toBe(false);
});
