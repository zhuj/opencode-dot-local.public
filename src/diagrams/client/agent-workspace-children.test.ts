import { expect, test } from "bun:test";
import type {
  AgentActivity,
  AgentChildSessionInput,
  AgentChildSessionPage,
  AgentContext,
  AgentRunState,
  AgentSession,
} from "../agent/contracts.js";
import { childDisplayLimit, createAgentChildList } from "./agent-child-list.js";
import { createAgentChildListUI } from "./agent-child-list-ui.js";
import { createAgentChildStarts } from "./agent-child-starts.js";
import {
  agentLinkedOpenFailure,
  agentParentUnavailable,
  childStartBlock,
  createAgentLinkedNavigation,
  readAgentLinkedDetail,
  saveAgentPromptSelection,
} from "./agent-workspace-children.js";
import { createAgentChildrenUI } from "./agent-workspace-children-ui.js";
import { AgentHttpError } from "./agent-workspace-transport.js";

const at = "2027-01-02T12:30:00.000Z";
const context: AgentContext = {
  modelId: "diagram",
  viewId: "root-view",
  viewName: "Overview",
  revision: 2,
  checksum: "a".repeat(64),
  capturedAt: at,
  freshness: "exact",
  nodeIds: ["one"],
};
const parent: AgentSession = {
  id: "parent/id",
  profileId: "acp",
  title: "Review",
  context,
  createdAt: at,
  updatedAt: at,
  version: 1,
  archived: false,
  holdQueue: false,
};
const child: AgentSession = {
  ...parent,
  id: "child/id",
  title: "Compare",
  parentSessionId: parent.id,
  initialRunId: "run/id",
};
const input: AgentChildSessionInput = {
  requestId: "same-key",
  context,
  prompt: "Compare sources",
  expectedModelSelection: null,
};
function detail(session = parent, sequence = 4): AgentActivity {
  return {
    workspaceId: "workspace",
    sequence,
    sessions: [session],
    runs: [],
    messages: [],
    attention: [],
    toolInvocations: [],
    counts: { active: 0, queued: 0, attention: 0, directActive: 0 },
    limits: { maxActiveRuns: 2, maxQueuedRuns: 10, maxQueuedPerSession: 2 },
  };
}
function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function memory() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}
const localLock = async <T>(_key: string, run: () => T) => run();

test("persists exact child wire input before posting and checks the original receipt by read only after reload", async () => {
  const storage = memory();
  const key = "agent-child-starts:workspace";
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  let hasReceipt = false,
    wrongWorkspace = false;
  const selected = "another conversation";
  async function request<T>(path: string, body?: unknown, method = "GET") {
    calls.push({ path, body, method });
    if (method === "POST") {
      expect(path).toBe("/sessions/parent%2Fid/children");
      expect(body).toEqual(input);
      expect(JSON.parse(storage.getItem(key) ?? "null")).toEqual({
        version: 1,
        starts: [{ kind: "pending", parentId: parent.id, input }],
      });
      throw new AgentHttpError("Lost response", 408);
    }
    if (path === "/admissions/same-key?operation=child_session")
      return (
        hasReceipt
          ? { admitted: true, operation: "child_session", recordId: child.initialRunId }
          : { admitted: false, operation: "child_session" }
      ) as T;
    if (path === "/runs/run%2Fid")
      return {
        id: child.initialRunId,
        sessionId: child.id,
        turn: 1,
        requestId: input.requestId,
      } as T;
    if (path === "/sessions/child%2Fid")
      return {
        ...detail(child),
        workspaceId: wrongWorkspace ? "other" : "workspace",
        parentAvailable: false,
      } as T;
    throw new Error(path);
  }
  const create = () =>
    createAgentChildStarts({
      request,
      lock: localLock,
      storage: () => storage,
      key: () => key,
      changed() {},
      readDetail: (id) => readAgentLinkedDetail(request, "workspace", id),
    });
  await expect(create().start(parent.id, () => input)).rejects.toThrow("Lost response");
  const reloaded = create();
  reloaded.restore();
  await expect(
    reloaded.start(parent.id, () => ({ ...input, requestId: "new-key" })),
  ).rejects.toThrow("previous start");
  await expect(reloaded.check(parent.id)).resolves.toBeUndefined();
  hasReceipt = wrongWorkspace = true;
  await expect(reloaded.check(parent.id)).rejects.toThrow("current workspace");
  expect(reloaded.records[0]?.kind).toBe("pending");
  wrongWorkspace = false;
  expect(await reloaded.check(parent.id)).toEqual({
    kind: "accepted",
    parentId: parent.id,
    childId: child.id,
    runId: "run/id",
  });
  expect(calls.slice(-3).map(({ path }) => path)).toEqual([
    "/admissions/same-key?operation=child_session",
    "/runs/run%2Fid",
    "/sessions/child%2Fid",
  ]);
  expect(calls.filter(({ method }) => method === "POST")).toHaveLength(1);
  expect(calls.some(({ path }) => path.endsWith("/models"))).toBe(false);
  expect(selected).toBe("another conversation");
  expect(storage.getItem(key)).not.toContain(input.prompt);
});

test("does not post if recovery storage fails; distinguishes a definite rejection from a retired receipt", async () => {
  const storage = memory();
  let failStore = true;
  let reply: "rejected" | "timeout" = "rejected";
  let posts = 0;
  const starts = createAgentChildStarts({
    lock: localLock,
    storage: () =>
      failStore
        ? {
            ...storage,
            setItem() {
              throw new Error("denied");
            },
          }
        : storage,
    key: () => "workspace",
    changed() {},
    readDetail: async () => {
      throw new Error("No read needed");
    },
    async request<T>(path: string, _body?: unknown, method?: string) {
      if (method === "POST") {
        posts++;
        if (reply === "rejected")
          throw new AgentHttpError("Unsupported", 409, "CHILD_PROFILE_UNSUPPORTED");
        throw new AgentHttpError("Timeout", 408);
      }
      expect(path).toBe("/admissions/same-key?operation=child_session");
      return {
        admitted: true,
        operation: "child_session",
        recordId: "retired-run",
        retired: true,
      } as T;
    },
  });
  await expect(starts.start(parent.id, () => input)).rejects.toThrow("could not be saved");
  expect(posts).toBe(0);
  failStore = false;
  await expect(starts.start(parent.id, () => input)).rejects.toThrow("Unsupported");
  expect(starts.records).toEqual([]);
  reply = "timeout";
  await expect(starts.start(parent.id, () => input)).rejects.toThrow("Timeout");
  expect(await starts.check(parent.id)).toEqual({
    kind: "retired",
    parentId: parent.id,
    runId: "retired-run",
  });
  expect(posts).toBe(2);
});

test("commits direct linked selection only for the newest intent and never issues a second operation", async () => {
  const reads = new Map<string, ReturnType<typeof deferred<AgentActivity>>>();
  const requests: string[] = [];
  const nav = createAgentLinkedNavigation((id) =>
    readAgentLinkedDetail(
      async <T>(path: string) => {
        requests.push(path);
        const read = deferred<AgentActivity>();
        reads.set(path, read);
        return (await read.promise) as T;
      },
      "workspace",
      id,
    ),
  );
  let shown = parent.id,
    focused = "parent prompt";
  const issues: unknown[] = [];
  const callbacks = {
    current: () => true,
    accept(snapshot: AgentActivity) {
      shown = snapshot.sessions[0]?.id ?? "";
      focused = "destination heading";
    },
    reject(error: unknown) {
      issues.push(error);
    },
  };
  const first = nav.open(child.id, callbacks);
  const last = nav.open("fresh", callbacks);
  expect(shown).toBe(parent.id);
  expect(focused).toBe("parent prompt");
  reads.get("/sessions/child%2Fid")?.reject(new Error("Late failure"));
  await first;
  expect(nav.pending).toBe(true);
  expect(issues).toEqual([]);
  reads.get("/sessions/fresh")?.resolve(detail({ ...child, id: "fresh" }));
  await last;
  expect(shown).toBe("fresh");
  expect(focused).toBe("destination heading");
  const abandoned = nav.open(child.id, callbacks);
  nav.invalidate();
  reads.get("/sessions/child%2Fid")?.resolve(detail(child));
  await abandoned;
  expect(shown).toBe("fresh");
  expect(requests).toEqual(["/sessions/child%2Fid", "/sessions/fresh", "/sessions/child%2Fid"]);
});

test("bounded child pages reject stale sequences and old selection results without losing active rows", async () => {
  const requests: Array<{
    path: string;
    page: ReturnType<typeof deferred<AgentChildSessionPage>>;
  }> = [];
  const list = createAgentChildList(
    async <T>(path: string) => {
      const page = deferred<AgentChildSessionPage>();
      requests.push({ path, page });
      return (await page.promise) as T;
    },
    () => {},
  );
  const item = {
    childSessionId: child.id,
    runId: "run/id",
    title: child.title,
    createdAt: at,
    archived: false,
    state: "running" as const,
  };
  list.select(parent.id);
  const first = list.load();
  requests[0]?.page.resolve({
    parentSessionId: parent.id,
    sequence: 10,
    children: [item],
    hasMore: true,
    nextCursor: "opaque/cursor",
  });
  await first;
  let observed = 10;
  const stale = list.load(true, () => observed);
  observed = 12;
  expect(requests[1]?.path).toBe("/sessions/parent%2Fid/children?limit=20&before=opaque%2Fcursor");
  requests[1]?.page.resolve({
    parentSessionId: parent.id,
    sequence: 11,
    children: [{ ...item, state: "completed" }],
    hasMore: false,
  });
  await stale;
  expect(list.rows).toEqual([item]);
  expect(list.failed).toBe(true);
  const old = list.load(true);
  list.select("other");
  const newer = list.load();
  requests[2]?.page.reject(new Error("Late page error"));
  await old;
  expect(list.busy).toBe(true);
  expect(list.failed).toBe(false);
  requests[3]?.page.resolve({
    parentSessionId: "other",
    sequence: 13,
    children: [],
    hasMore: false,
  });
  await newer;
  expect(list.rows).toEqual([]);
  expect(list.cursor).toBeUndefined();
});

test("keeps parent text and directional caret on return; keeps fallback and gating honest", () => {
  const prompt = {
    value: "Unsent parent draft",
    selectionStart: 2,
    selectionEnd: 8,
    selectionDirection: "backward" as const,
    setSelectionRange: (start: number, end: number, direction?: string) =>
      selections.push([start, end, direction]),
  };
  const selections: unknown[] = [];
  const restore = saveAgentPromptSelection(prompt);
  prompt.value = "Child draft";
  restore();
  expect(selections).toEqual([]);
  prompt.value = "Unsent parent draft";
  restore();
  expect(prompt.value).toBe("Unsent parent draft");
  expect(selections).toEqual([[2, 8, "backward"]]);
  expect(childStartBlock(parent, true, context)).toBeUndefined();
  expect(childStartBlock(parent, undefined, context)).toContain("not confirmed");
  expect(childStartBlock(parent, false, context)).toContain("not available");
  expect(childStartBlock(child, true, context)).toContain("another subagent");
  expect(childStartBlock({ ...parent, archived: true }, true, context)).toContain("Restore");
  expect(childStartBlock(parent, true, { ...context, viewId: "different" })).toContain(
    "parent’s saved model and view",
  );
  expect(agentParentUnavailable(new AgentHttpError("Removed", 410, "SESSION_REMOVED"))).toBe(true);
  expect(agentParentUnavailable(new AgentHttpError("Reconnect", 403, "AGENT_AUTH_REQUIRED"))).toBe(
    false,
  );
});

class FakeElement extends EventTarget {
  static focused: FakeElement | undefined;
  readonly dataset: Record<string, string> = {};
  readonly attrs = new Map<string, string>();
  readonly nodes: FakeElement[] = [];
  parent?: FakeElement;
  className = "";
  textContent = "";
  value = "";
  #hidden = false;
  get hidden() {
    return this.#hidden;
  }
  set hidden(value: boolean) {
    this.#hidden = value;
    // A browser can blur a control as soon as it is removed from presentation.
    if (value && FakeElement.focused === this) FakeElement.focused = undefined;
  }
  open = false;
  get children() {
    return { item: (i: number) => this.nodes[i] ?? null };
  }
  get lastElementChild() {
    return this.nodes.at(-1);
  }
  constructor(readonly tag = "") {
    super();
  }
  setAttribute(name: string, value: string) {
    this.attrs.set(name, value);
  }
  focus() {
    FakeElement.focused = this;
  }
  contains(node: FakeElement): boolean {
    return this === node || this.nodes.some((child) => child.contains(node));
  }
  append(...nodes: FakeElement[]) {
    for (const node of nodes) this.insertBefore(node, null);
  }
  insertBefore(node: FakeElement, next: FakeElement | null) {
    node.remove();
    this.nodes.splice(next ? this.nodes.indexOf(next) : this.nodes.length, 0, node);
    node.parent = this;
  }
  remove() {
    if (this.parent) this.parent.nodes.splice(this.parent.nodes.indexOf(this), 1);
    this.parent = undefined;
  }
  querySelector(tag: string): FakeElement | undefined {
    for (const node of this.nodes) {
      if (node.tag === tag) return node;
      const match = node.querySelector(tag);
      if (match) return match;
    }
  }
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  }
}
function override(name: string, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, value });
  return () =>
    original
      ? Object.defineProperty(globalThis, name, original)
      : Reflect.deleteProperty(globalThis, name);
}
async function drain() {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}
function fake(node: unknown) {
  return node as FakeElement;
}

async function withChildListFocus(
  run: (fixture: {
    summary: FakeElement;
    related: FakeElement;
    more: FakeElement;
    retry: FakeElement;
    outside: FakeElement;
    requests: ReturnType<typeof deferred<AgentChildSessionPage>>[];
    hideDrawer(): void;
    switchParent(): void;
  }) => Promise<void>,
) {
  const body = new FakeElement("body");
  const outside = new FakeElement("button");
  const previousFocus = FakeElement.focused;
  const restore = override("document", {
    body,
    createElement: (tag: string) => new FakeElement(tag),
    get activeElement() {
      return FakeElement.focused;
    },
  });
  const requests: ReturnType<typeof deferred<AgentChildSessionPage>>[] = [];
  let session = parent;
  let visible = true;
  const ui = createAgentChildListUI({
    async request<T>() {
      const reply = deferred<AgentChildSessionPage>();
      requests.push(reply);
      return (await reply.promise) as T;
    },
    state: () => ({
      session,
      detail: { ...detail(session), childStartEligible: true },
      visible,
      activitySequence: 4,
      modelLocked: false,
    }),
    async open() {},
    labels: {} as Record<AgentRunState, string>,
  });
  try {
    const related = fake(ui.element);
    const [summary, , , retry, more] = related.nodes;
    if (!summary || !retry || !more) throw new Error("Expected the list's pagination controls");
    body.append(related, outside, fake(ui.jump));
    ui.render();
    fake(ui.jump).dispatchEvent(new Event("click"));
    await run({
      summary,
      related,
      more,
      retry,
      outside,
      requests,
      hideDrawer() {
        visible = false;
      },
      switchParent() {
        session = { ...parent, id: "next-parent" };
        ui.render();
      },
    });
  } finally {
    ui.dispose();
    FakeElement.focused = previousFocus;
    restore();
  }
}

function childFocusPage(
  offset: number,
  size: number,
  hasMore: boolean,
  sequence = 4,
): AgentChildSessionPage {
  return {
    parentSessionId: parent.id,
    sequence,
    children: Array.from({ length: size }, (_, i) => ({
      childSessionId: `child-${offset + i}`,
      runId: `run-${offset + i}`,
      title: `Subagent ${offset + i}`,
      createdAt: at,
      archived: false,
      state: "completed",
    })),
    hasMore,
    ...(hasMore ? { nextCursor: String(offset + size) } : {}),
  };
}

test.each(["final page", "display cap"] as const)(
  "child list focus: Load more hands off at %s",
  async (ending) => {
    await withChildListFocus(async ({ more, requests, summary }) => {
      const cap = ending === "display cap";
      const size = cap ? 20 : 1;
      const pages = cap ? childDisplayLimit / size : 2;
      requests[0]?.resolve(childFocusPage(0, size, true));
      await drain();
      more.focus();
      for (let index = 1; index < pages; index++) {
        expect(more.hidden).toBe(false);
        more.dispatchEvent(new Event("click"));
        expect(FakeElement.focused).toBe(more);
        requests[index]?.resolve(childFocusPage(index * size, size, cap || index < pages - 1));
        await drain();
        if (index < pages - 1) expect(FakeElement.focused).toBe(more);
      }
      expect(requests).toHaveLength(pages);
      expect(more.hidden).toBe(true);
      expect(FakeElement.focused).toBe(summary);
    });
  },
);

test("child list focus: a failed or stale retry keeps focus; success hands off to the summary", async () => {
  await withChildListFocus(async ({ requests, retry, summary }) => {
    requests[0]?.reject(new Error("Page failed"));
    await drain();
    expect(retry.hidden).toBe(false);
    retry.focus();
    retry.dispatchEvent(new Event("click"));
    requests[1]?.resolve(childFocusPage(0, 1, false, 3));
    await drain();
    expect(retry.hidden).toBe(false);
    expect(FakeElement.focused).toBe(retry);
    retry.dispatchEvent(new Event("click"));
    requests[2]?.resolve(childFocusPage(0, 1, false));
    await drain();
    expect(requests).toHaveLength(3);
    expect(retry.hidden).toBe(true);
    expect(FakeElement.focused).toBe(summary);
  });
});

test.each(["focus moved", "list closed", "drawer hidden", "parent changed"] as const)(
  "child list focus: a deferred response does not hand off when %s",
  async (change) => {
    await withChildListFocus(
      async ({ requests, more, outside, related, summary, hideDrawer, switchParent }) => {
        requests[0]?.resolve(childFocusPage(0, 1, true));
        await drain();
        more.focus();
        more.dispatchEvent(new Event("click"));
        expect(requests).toHaveLength(2);
        if (change === "focus moved") outside.focus();
        if (change === "list closed") related.open = false;
        if (change === "drawer hidden") hideDrawer();
        if (change === "parent changed") switchParent();
        requests[1]?.resolve(childFocusPage(1, 1, false));
        await drain();
        expect(FakeElement.focused).not.toBe(summary);
        if (change === "focus moved") expect(FakeElement.focused).toBe(outside);
        if (change === "parent changed") expect(related.querySelector("li")).toBeUndefined();
      },
    );
  },
);

test("child start re-reviews scope and a server-rejected model change; Close never opens the child", async () => {
  const body = new FakeElement("body");
  const rollback = [
    override("document", {
      body,
      get activeElement() {
        return FakeElement.focused;
      },
      createElement: (tag: string) => new FakeElement(tag),
    }),
    override("localStorage", memory()),
    override("HTMLElement", FakeElement),
  ];
  let currentSession = parent,
    snapshot: AgentActivity = { ...detail(parent), childStartEligible: true },
    live = context;
  const response = deferred<{ parentSessionId: string; childSessionId: string; runId: string }>();
  const posts: unknown[] = [],
    opened: string[] = [];
  const captures: boolean[] = [];
  let sessionFallback = 0;
  const ui = createAgentChildrenUI({
    lock: localLock,
    async request<T>(path: string, body?: unknown, method?: string) {
      expect(path).toBe("/sessions/parent%2Fid/children");
      expect(method).toBe("POST");
      posts.push(body);
      if (posts.length === 1) {
        snapshot = { ...detail({ ...parent, version: 3 }, 6), childStartEligible: true };
        throw new AgentHttpError("The parent’s saved model changed.", 409, "SESSION_CHANGED");
      }
      return (await response.promise) as T;
    },
    readDetail: async () => snapshot,
    getContext: async (flush) => {
      captures.push(flush);
      return live;
    },
    state: () => ({
      session: currentSession,
      detail: snapshot,
      context: live,
      activitySequence: 4,
      modelLocked: false,
      visible: true,
    }),
    runtimeLabel: () => "ACP runtime",
    storageKey: () => "workspace",
    generation: () => 0,
    open: async (id) => {
      opened.push(id);
    },
    sessions: () => {
      sessionFallback++;
    },
    announce() {},
    labels: {} as Record<AgentRunState, string>,
  });
  try {
    ui.render();
    const start = fake(ui.line).nodes[0];
    expect(start?.textContent).toBe("Start subagent…");
    start?.dispatchEvent(new Event("click"));
    const modal = body.querySelector("dialog");
    const prompt = modal?.querySelector("textarea");
    expect(modal?.attrs.get("aria-labelledby")).toBe("agent-child-dialog-title");
    expect(prompt?.value).toBe("");
    expect(FakeElement.focused).toBe(prompt);
    expect(posts).toEqual([]);
    modal?.close();
    expect(FakeElement.focused).toBe(start);
    expect(posts).toEqual([]);
    start?.dispatchEvent(new Event("click"));
    const reviewed = body.querySelector("dialog");
    const textarea = reviewed?.querySelector("textarea");
    if (!reviewed || !textarea) throw new Error("Expected a dialog with a prompt");
    textarea.value = "Independent prompt";
    live = { ...context, nodeIds: ["two"] };
    reviewed.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
    await drain();
    expect(posts).toEqual([]);
    expect(textarea.value).toBe("Independent prompt");
    const changedModel = {
      ...parent,
      modelSelection: { modelId: "new-model", variantId: "new-variant" },
      version: 2,
    };
    snapshot = { ...detail(changedModel, 5), childStartEligible: true };
    reviewed.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
    await drain();
    expect(posts).toEqual([]);
    reviewed.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
    await drain();
    expect(posts).toEqual([
      {
        requestId: expect.any(String),
        prompt: "Independent prompt",
        context: live,
        expectedModelSelection: changedModel.modelSelection,
      },
    ]);
    expect(textarea.value).toBe("Independent prompt");
    const submit = reviewed.querySelector("button");
    expect(submit?.textContent).toBe("Review current model");
    expect(reviewed.querySelector("form")?.querySelector("p")?.textContent).toContain(
      "Subagent wasn’t started",
    );
    captures.length = 0;
    expect(opened).toEqual([]);
    reviewed.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
    await drain();
    expect(posts).toHaveLength(1);
    expect(captures).toEqual([false, false]);
    expect(reviewed.querySelector("p")?.textContent).toContain("LLM: Runtime default");
    expect(submit?.textContent).toBe("Start subagent");
    reviewed.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
    await drain();
    expect(posts).toHaveLength(2);
    expect(posts[1]).toEqual({
      requestId: expect.any(String),
      prompt: "Independent prompt",
      context: live,
      expectedModelSelection: null,
    });
    expect(posts[1]).not.toMatchObject({
      requestId: (posts[0] as AgentChildSessionInput).requestId,
    });
    reviewed.close();
    response.resolve({ parentSessionId: parent.id, childSessionId: child.id, runId: "run/id" });
    await drain();
    expect(opened).toEqual([]);
    expect(FakeElement.focused).toBe(start);
    currentSession = child;
    snapshot = { ...detail(child), childStartEligible: false, parentAvailable: false };
    ui.render();
    const back = fake(ui.line).nodes[2];
    expect(start?.hidden).toBe(true);
    expect(back?.textContent).toBe("Back to sessions");
    back?.dispatchEvent(new Event("click"));
    expect(sessionFallback).toBe(1);
    expect(opened).toEqual([]);
  } finally {
    ui.dispose();
    rollback.reverse().forEach((restore) => restore());
  }
});

test("legacy Check start keeps an unresolved start and focus, then needs explicit Open if the parent is gone", async () => {
  const body = new FakeElement("body");
  const storage = memory();
  storage.setItem(
    "workspace",
    JSON.stringify({
      version: 1,
      starts: [
        {
          kind: "pending",
          parentId: parent.id,
          input: { requestId: input.requestId, prompt: input.prompt, context: input.context },
        },
      ],
    }),
  );
  const rollback = [
    override("document", {
      body,
      get activeElement() {
        return FakeElement.focused;
      },
      createElement: (tag: string) => new FakeElement(tag),
    }),
    override("localStorage", storage),
    override("HTMLElement", FakeElement),
  ];
  const calls: Array<[string, string]> = [];
  const opened: string[] = [];
  let selectedNavigation = true,
    retries = 0;
  let openError = new AgentHttpError("Missing", 404, "SESSION_NOT_FOUND");
  const navigation = createAgentLinkedNavigation(async () => {
    throw openError;
  });
  let admitted = false;
  async function request<T>(path: string, _body?: unknown, method = "GET") {
    calls.push([method, path]);
    if (path === "/admissions/same-key?operation=child_session")
      return {
        admitted,
        operation: "child_session",
        ...(admitted ? { recordId: "run/id" } : {}),
      } as T;
    if (path === "/runs/run%2Fid")
      return { id: "run/id", requestId: "same-key", sessionId: child.id, turn: 1 } as T;
    if (path === "/sessions/child%2Fid") return { ...detail(child), parentAvailable: false } as T;
    throw new Error(path);
  }
  const ui = createAgentChildrenUI({
    lock: localLock,
    request,
    readDetail: (id) => readAgentLinkedDetail(request, "workspace", id),
    getContext: async () => undefined,
    state: () => ({ activitySequence: 4, visible: false, modelLocked: false }),
    storageKey: () => "workspace",
    runtimeLabel: () => "ACP",
    generation: () => 0,
    open: async (id, link) => {
      opened.push(id);
      await navigation.open(id, {
        current: () => selectedNavigation,
        accept() {
          throw new Error("Deleted target should not open");
        },
        async reject(error, current) {
          if (agentLinkedOpenFailure(error, link) === "retired") await link.retired?.(current);
          else retries++;
        },
      });
    },
    sessions() {},
    announce() {},
    labels: {} as Record<AgentRunState, string>,
  });
  try {
    ui.restore();
    const recovery = fake(ui.recovery);
    const check = recovery.querySelector("button");
    expect(check?.textContent).toBe("Check start");
    expect(calls).toEqual([]);
    check?.focus();
    check?.dispatchEvent(new Event("click"));
    await drain();
    expect(check?.textContent).toBe("Check start");
    expect(storage.getItem("workspace")).toContain(input.requestId);
    expect(FakeElement.focused).toBe(check);
    admitted = true;
    check?.dispatchEvent(new Event("click"));
    await drain();
    expect(calls).toEqual([
      ["GET", "/admissions/same-key?operation=child_session"],
      ["GET", "/admissions/same-key?operation=child_session"],
      ["GET", "/runs/run%2Fid"],
      ["GET", "/sessions/child%2Fid"],
    ]);
    expect(FakeElement.focused).toBe(check);
    expect(recovery.querySelector("button")).toBe(check);
    expect(check?.textContent).toBe("Open subagent");
    expect(opened).toEqual([]);
    check?.dispatchEvent(new Event("click"));
    expect(opened).toEqual([child.id]);
    await drain();
    expect(check?.textContent).toBe("Open subagent");
    expect(retries).toBe(1);
    openError = new AgentHttpError("Removed", 410, "SESSION_REMOVED");
    check?.dispatchEvent(new Event("click"));
    selectedNavigation = false;
    await drain();
    expect(check?.textContent).toBe("Open subagent");
    expect(FakeElement.focused).toBe(check);
    selectedNavigation = true;
    check?.dispatchEvent(new Event("click"));
    await drain();
    expect(recovery.querySelector("span")?.textContent).toContain("history was removed");
    expect(check?.textContent).toBe("Dismiss");
    expect(FakeElement.focused).toBe(check);
    check?.dispatchEvent(new Event("click"));
    await drain();
    expect(recovery.hidden).toBe(true);
    expect(calls.every(([method]) => method === "GET")).toBe(true);
  } finally {
    ui.dispose();
    rollback.reverse().forEach((restore) => restore());
  }
});
