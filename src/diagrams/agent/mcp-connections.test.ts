import assert from "node:assert/strict";
import { test } from "node:test";
import { AgentError, type AgentToolInput } from "./contracts.js";
import {
  EditorMcpBroker,
  type EditorMcpConnection,
  type EditorMcpSource,
  type McpToolDefinition,
} from "./mcp-connections.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const tool = (name: string): McpToolDefinition => ({
  name,
  inputSchema: { type: "object", properties: { name: { type: "string" } } },
});
const input = (serverId = "one", toolName = "inspect"): AgentToolInput => ({
  serverId,
  toolName,
  arguments: { name: "Example" },
});
const errorIs = (code: string, status?: number) => (error: unknown) =>
  error instanceof AgentError &&
  error.code === code &&
  (status === undefined || error.status === status);
function source(
  id: string,
  connection: EditorMcpConnection,
  onConnect?: () => void,
): EditorMcpSource {
  return {
    id,
    label: `Server ${id}`,
    async connect() {
      onConnect?.();
      return connection;
    },
  };
}

test("catalog follows pagination, preserves server identities, shares connections, and protects cached data", async () => {
  const cursors: Array<string | undefined> = [];
  let connections = 0;
  let closed = 0;
  const first: EditorMcpConnection = {
    async listTools(cursor) {
      cursors.push(cursor);
      return cursor === undefined
        ? { tools: [tool("inspect")], nextCursor: "page-two" }
        : { tools: [tool("apply")] };
    },
    async callTool() {
      return { content: [] };
    },
    async close() {
      closed++;
    },
  };
  const second: EditorMcpConnection = {
    async listTools() {
      return { tools: [tool("inspect")] };
    },
    async callTool() {
      return { content: [] };
    },
    async close() {
      closed++;
    },
  };
  const broker = new EditorMcpBroker([
    source("one", first, () => {
      connections++;
    }),
    source("two", second, () => {
      connections++;
    }),
  ]);
  try {
    const catalog = await broker.list();
    assert.equal(catalog.complete, true);
    assert.deepEqual(cursors, [undefined, "page-two"]);
    assert.deepEqual(
      catalog.tools.map((value) => [value.serverId, value.name]),
      [
        ["one", "inspect"],
        ["one", "apply"],
        ["two", "inspect"],
      ],
    );
    catalog.tools[0].name = "locally-mutated";
    catalog.tools[0].inputSchema.properties = { unsafe: { type: "boolean" } };
    const cached = await broker.list();
    assert.equal(cached.tools[0].name, "inspect");
    assert.deepEqual(cached.tools[0].inputSchema, tool("inspect").inputSchema);
    assert.equal(cursors.length, 2, "a cached view does not restart discovery");
    await broker.list(true);
    assert.equal(cursors.length, 4);
    assert.equal(connections, 2, "forced discovery reuses each owned connection");
  } finally {
    await broker.close();
  }
  assert.equal(closed, 2);
});

test("concurrent catalog callers share one in-flight discovery and receive independent snapshots", async () => {
  const connecting = deferred<EditorMcpConnection>();
  const page = deferred<{ tools: McpToolDefinition[] }>();
  let connects = 0;
  let pages = 0;
  const broker = new EditorMcpBroker([
    {
      id: "one",
      async connect() {
        connects++;
        return connecting.promise;
      },
    },
  ]);
  const requests = [broker.list(), broker.list(), broker.list(true)];
  connecting.resolve({
    async listTools() {
      pages++;
      return page.promise;
    },
    async callTool() {
      return {};
    },
    async close() {},
  });
  page.resolve({ tools: [tool("inspect")] });
  try {
    const catalogs = await Promise.all(requests);
    assert.equal(connects, 1);
    assert.equal(pages, 1);
    catalogs[0].tools.length = 0;
    assert.equal(catalogs[1].tools.length, 1);
    assert.equal(catalogs[2].tools.length, 1);
  } finally {
    await broker.close();
  }
});

test("failed later pages retain unavailable discoveries, expose safe diagnostics, and do not disable healthy servers", async () => {
  let brokenClosed = 0;
  let healthyCalls = 0;
  let brokenCalls = 0;
  const secret = "https://private.example/?token=do-not-expose";
  const broken: EditorMcpConnection = {
    async listTools(cursor) {
      if (cursor) throw new Error(secret);
      return { tools: [tool("partial")], nextCursor: "later" };
    },
    async callTool() {
      brokenCalls++;
      return {};
    },
    async close() {
      brokenClosed++;
    },
  };
  const healthy: EditorMcpConnection = {
    async listTools() {
      return { tools: [tool("inspect")] };
    },
    async callTool() {
      healthyCalls++;
      return { content: [] };
    },
    async close() {},
  };
  const broker = new EditorMcpBroker([source("broken", broken), source("healthy", healthy)]);
  try {
    const catalog = await broker.list();
    assert.equal(catalog.complete, false);
    assert.equal(brokenClosed, 1);
    assert.equal(catalog.tools.find((value) => value.serverId === "broken")?.status, "unavailable");
    assert.equal(catalog.tools.find((value) => value.serverId === "healthy")?.status, "ready");
    assert.ok(catalog.errors?.some((error) => error.includes("Server broken")));
    assert.ok(!JSON.stringify(catalog).includes(secret));
    await assert.rejects(
      broker.invoke(input("broken", "partial")),
      errorIs("MCP_NOT_DISPATCHED", 409),
    );
    assert.equal(brokenCalls, 0);
    await broker.invoke(input("healthy"));
    assert.equal(healthyCalls, 1);
  } finally {
    await broker.close();
  }
});

test("malformed schemas, repeated cursors, and duplicate names cannot produce an available catalog", async () => {
  const cases: Array<(cursor?: string) => { tools: McpToolDefinition[]; nextCursor?: string }> = [
    () => ({ tools: [{ name: "invalid", inputSchema: [] as unknown as Record<string, unknown> }] }),
    (cursor) => ({ tools: [tool(cursor ? "second" : "first")], nextCursor: "repeated" }),
    () => ({ tools: [tool("duplicate"), tool("duplicate")] }),
  ];
  for (const response of cases) {
    let closed = 0;
    const broker = new EditorMcpBroker([
      source("one", {
        async listTools(cursor) {
          return response(cursor);
        },
        async callTool() {
          throw new Error("No call should be dispatched.");
        },
        async close() {
          closed++;
        },
      }),
    ]);
    try {
      const catalog = await broker.list();
      assert.equal(catalog.complete, false);
      assert.equal(closed, 1);
      assert.ok(catalog.tools.every((value) => value.status === "unavailable"));
      assert.equal(catalog.errors?.length, 1);
    } finally {
      await broker.close();
    }
  }
});

test("call capacity rejects excess work before dispatch and is released by a terminal result", async () => {
  const firstResult = deferred<unknown>();
  const started = deferred<void>();
  let calls = 0;
  const connection: EditorMcpConnection = {
    async listTools() {
      return { tools: [tool("inspect")] };
    },
    async callTool() {
      calls++;
      if (calls === 1) {
        started.resolve();
        return firstResult.promise;
      }
      return { content: [] };
    },
    async close() {},
  };
  const broker = new EditorMcpBroker([source("one", connection)], { maxActiveCalls: 1 });
  try {
    const running = broker.invoke(input());
    await started.promise;
    await assert.rejects(broker.invoke(input()), errorIs("MCP_NOT_DISPATCHED", 429));
    assert.equal(calls, 1);
    firstResult.resolve({ content: [] });
    await running;
    await broker.invoke(input());
    assert.equal(calls, 2);
  } finally {
    firstResult.resolve({ content: [] });
    await broker.close();
  }
});

test("dispatched transport failure is uncertain, never retried, and reconnects only for a later explicit call", async () => {
  let connects = 0;
  let calls = 0;
  let firstClosed = 0;
  const broker = new EditorMcpBroker(
    [
      {
        id: "one",
        async connect() {
          connects++;
          const first = connects === 1;
          return {
            async listTools() {
              return { tools: [tool("inspect")] };
            },
            async callTool() {
              calls++;
              if (first) throw new Error("Secret transport credential");
              return { content: [] };
            },
            async close() {
              if (first) firstClosed++;
            },
          };
        },
      },
    ],
    { maxActiveCalls: 1 },
  );
  try {
    await assert.rejects(
      broker.invoke(input()),
      (error) =>
        errorIs("MCP_OUTCOME_UNKNOWN", 502)(error) &&
        !String(error).includes("Secret transport credential"),
    );
    assert.equal(connects, 1);
    assert.equal(calls, 1);
    assert.equal(firstClosed, 1);
    await broker.invoke(input());
    assert.equal(connects, 2);
    assert.equal(calls, 2);
  } finally {
    await broker.close();
  }
});

test("a definite MCP tool error is retained as a result and does not reconnect or retry", async () => {
  let connects = 0;
  let calls = 0;
  let closes = 0;
  const result = {
    isError: true,
    content: [{ type: "text", text: "Source revision is outdated." }],
  };
  const broker = new EditorMcpBroker([
    source(
      "one",
      {
        async listTools() {
          return { tools: [tool("inspect")] };
        },
        async callTool() {
          calls++;
          return result;
        },
        async close() {
          closes++;
        },
      },
      () => {
        connects++;
      },
    ),
  ]);
  try {
    assert.deepEqual(await broker.invoke(input()), result);
    assert.equal(calls, 1);
    assert.equal(connects, 1);
    assert.equal(closes, 0);
  } finally {
    await broker.close();
  }
});

test("disabled servers, invalid arguments, cancelled intent, and missing tools are definite pre-dispatch failures", async () => {
  let disabledConnects = 0;
  let calls = 0;
  const enabled: EditorMcpConnection = {
    async listTools() {
      return { tools: [tool("inspect")] };
    },
    async callTool() {
      calls++;
      return {};
    },
    async close() {},
  };
  const broker = new EditorMcpBroker([
    source("one", enabled),
    {
      id: "disabled",
      enabled: false,
      async connect() {
        disabledConnects++;
        return enabled;
      },
    },
  ]);
  try {
    const abort = new AbortController();
    abort.abort();
    await assert.rejects(broker.invoke(input(), abort.signal), errorIs("MCP_NOT_DISPATCHED", 409));
    await assert.rejects(
      broker.invoke({ ...input(), arguments: [] as unknown as Record<string, unknown> }),
      errorIs("MCP_NOT_DISPATCHED"),
    );
    await assert.rejects(
      broker.invoke({ ...input(), arguments: { huge: "x".repeat(512 * 1024) } }),
      errorIs("MCP_NOT_DISPATCHED"),
    );
    await assert.rejects(broker.invoke(input("disabled")), errorIs("MCP_NOT_DISPATCHED", 409));
    await assert.rejects(broker.invoke(input("one", "absent")), errorIs("MCP_NOT_DISPATCHED", 409));
    assert.equal(disabledConnects, 0);
    assert.equal(calls, 0);
  } finally {
    await broker.close();
  }
});

test("a cancelled invocation awaiting discovery never reaches the external tool", async () => {
  const discovery = deferred<{ tools: McpToolDefinition[] }>();
  const entered = deferred<void>();
  let calls = 0;
  const broker = new EditorMcpBroker([
    source("one", {
      async listTools() {
        entered.resolve();
        return discovery.promise;
      },
      async callTool() {
        calls++;
        return {};
      },
      async close() {},
    }),
  ]);
  const abort = new AbortController();
  const invocation = broker.invoke(input(), abort.signal);
  try {
    await entered.promise;
    abort.abort();
    discovery.resolve({ tools: [tool("inspect")] });
    await assert.rejects(invocation, errorIs("MCP_NOT_DISPATCHED", 409));
    assert.equal(calls, 0);
  } finally {
    discovery.resolve({ tools: [] });
    await broker.close();
  }
});

test("closing during connection startup closes the arriving connection without dispatching work", async () => {
  const connecting = deferred<EditorMcpConnection>();
  let closes = 0;
  let calls = 0;
  let pages = 0;
  const broker = new EditorMcpBroker([
    {
      id: "one",
      async connect() {
        return connecting.promise;
      },
    },
  ]);
  const invocation = broker.invoke(input());
  const shuttingDown = broker.close();
  connecting.resolve({
    async listTools() {
      pages++;
      return { tools: [tool("inspect")] };
    },
    async callTool() {
      calls++;
      return {};
    },
    async close() {
      closes++;
    },
  });
  await assert.rejects(invocation, errorIs("MCP_NOT_DISPATCHED"));
  await shuttingDown;
  assert.equal(calls, 0);
  assert.equal(pages, 0);
  assert.equal(closes, 1);
});

test("closing before an acquired connection dispatches prevents a new external call", async () => {
  let closed = false;
  let calls = 0;
  const broker = new EditorMcpBroker([
    source("one", {
      async listTools() {
        return { tools: [tool("inspect")] };
      },
      async callTool() {
        calls++;
        assert.equal(closed, false, "no external request may begin after connection shutdown");
        return {};
      },
      async close() {
        closed = true;
      },
    }),
  ]);
  await broker.list();
  const invocation = broker.invoke(input());
  const closing = new Promise<void>((resolve, reject) => {
    queueMicrotask(() => {
      void broker.close().then(resolve, reject);
    });
  });
  await assert.rejects(invocation, errorIs("MCP_NOT_DISPATCHED"));
  await closing;
  assert.equal(calls, 0);
});
