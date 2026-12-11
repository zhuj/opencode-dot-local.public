import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { AgentContext, AgentRuntimeOrigin } from "./contracts.js";
import { EditorMcpBroker, type EditorMcpSource } from "./mcp-connections.js";
import { EditorMcpGateway, type EditorToolOrigin, editorToolName } from "./mcp-gateway.js";

const context = (): AgentContext => ({
  modelId: "model",
  viewId: "view",
  viewName: "Dispatch name",
  nodeIds: ["selected-node"],
  edgeIds: [],
  revision: 2,
  checksum: "b".repeat(64),
  freshness: "latest",
  capturedAt: "2026-12-02T12:00:00.000Z",
});
const decoded = (value: { content?: unknown[] }) => {
  const content = value.content?.find(
    (item) => !!item && typeof item === "object" && "type" in item && item.type === "text",
  ) as { text: string } | undefined;
  assert.ok(content);
  return JSON.parse(content.text) as Record<string, unknown>;
};
async function fixture(
  options: {
    origin?: AgentRuntimeOrigin & { sessionId: string };
    sources?: EditorMcpSource[];
    invokeTool?: (origin?: EditorToolOrigin) => Promise<unknown>;
  },
  run: (value: { client: Client; reads: () => number }) => Promise<void>,
) {
  let reads = 0;
  const broker = new EditorMcpBroker(options.sources ?? []);
  const gateway = new EditorMcpGateway(
    broker,
    async (current) => {
      reads++;
      return { context: current, liveValue: `Current ${reads}` };
    },
    options.invokeTool
      ? { invokeTool: (_input, _signal, origin) => options.invokeTool!(origin) }
      : {},
  );
  const server = createServer((request, response) => {
    void gateway
      .handle(request, response, new URL(request.url ?? "/", "http://localhost"))
      .then((handled) => {
        if (!handled) {
          response.writeHead(404);
          response.end();
        }
      })
      .catch((error) => {
        response.writeHead(500);
        response.end(String(error));
      });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  gateway.bind(`http://127.0.0.1:${address.port}`);
  const grant = await gateway.grant(context(), undefined, undefined, options.origin);
  const client = new Client({ name: "gateway-context-test", version: "1" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(grant.descriptor.url), {
        requestInit: {
          headers: Object.fromEntries(
            grant.descriptor.headers.map((value) => [value.name, value.value]),
          ),
        },
      }),
    );
    await run({ client, reads: () => reads });
  } finally {
    await client.close();
    await grant.revoke();
    await gateway.close();
    await broker.close();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

test("legacy runs without a prompt snapshot require an explicit current-source read", async () => {
  await fixture({}, async ({ client, reads }) => {
    const first = decoded(await client.callTool({ name: "editor_context", arguments: {} }));
    assert.equal(first.captured, false);
    assert.equal(reads(), 0);
    assert.ok(!Object.hasOwn(first, "nodes"));
    assert.ok(!Object.hasOwn(first, "snapshot"));
    assert.deepEqual(
      decoded(await client.callTool({ name: "editor_context", arguments: {} })),
      first,
    );
    const selection = decoded(await client.callTool({ name: "editor_selection", arguments: {} }));
    assert.equal(selection.captured, false);
    assert.equal(reads(), 0);
    const current = decoded(await client.callTool({ name: "editor_read_current", arguments: {} }));
    assert.equal(current.source, "current");
    assert.equal(reads(), 1);
    assert.deepEqual(
      decoded(await client.callTool({ name: "editor_context", arguments: {} })),
      first,
    );
  });
});

test("tool attribution uses immutable prompt-time provenance while dispatch guards remain separate", async () => {
  const submitted = {
    ...context(),
    viewName: "Name at Send",
    revision: 1,
    checksum: "a".repeat(64),
    capturedAt: "2026-12-02T11:00:00.000Z",
  };
  const origin: AgentRuntimeOrigin & { sessionId: string } = {
    sessionId: "session",
    runId: "run",
    editorSnapshot: {
      source: submitted,
      viewName: submitted.viewName,
      modelName: "Model at Send",
      graph: {
        nodes: [{ occurrenceId: "selected-node", entityId: "entity", selected: true }],
        edges: [],
        counts: { nodes: 1 },
        truncated: false,
      },
    },
  };
  let actor: EditorToolOrigin | undefined;
  const sources: EditorMcpSource[] = [
    {
      id: "dot-local",
      async connect() {
        return {
          async listTools() {
            return {
              tools: [{ name: "inspect", inputSchema: { type: "object", properties: {} } }],
            };
          },
          async callTool() {
            throw new Error("The host observer wrapper owns this invocation.");
          },
          async close() {},
        };
      },
    },
  ];
  await fixture(
    {
      origin,
      sources,
      invokeTool: async (value) => {
        actor = value;
        return { content: [{ type: "text", text: "ok" }] };
      },
    },
    async ({ client, reads }) => {
      const captured = decoded(await client.callTool({ name: "editor_context", arguments: {} }));
      assert.equal(captured.captured, true);
      assert.deepEqual(captured.context, submitted);
      assert.equal((captured.dispatchContext as AgentContext).revision, 2);
      await client.callTool({ name: editorToolName("dot-local", "inspect"), arguments: {} });
      assert.deepEqual(actor, { sessionId: "session", runId: "run", context: submitted });
      assert.equal(reads(), 0);
    },
  );
});

test("historical excerpts are labeled in the run grant and current reads clear stale selection and filter provenance explicitly", async () => {
  const historicalContext: AgentContext = {
    ...context(),
    revision: 1,
    checksum: "a".repeat(64),
    nodeIds: ["deleted-node"],
    scope: {
      kind: "viewport",
      bounds: { x: 10, y: 20, width: 100, height: 80 },
      zoom: 2,
      filter: { nodeIds: ["deleted-node"], edgeIds: [] },
    },
  };
  const origin: AgentRuntimeOrigin & { sessionId: string } = {
    sessionId: "session",
    runId: "run",
    attachments: [
      {
        id: "baseline",
        requestId: "capture",
        kind: "subdiagram",
        createdAt: historicalContext.capturedAt,
        label: "Baseline",
        context: historicalContext,
        sourceDigest: "c".repeat(64),
        digest: "d".repeat(64),
        use: { policy: "historical", acknowledgedDigest: "d".repeat(64) },
        snapshot: {
          source: historicalContext,
          graph: { nodes: [{ occurrenceId: "deleted-node", label: "Before" }], edges: [] },
        },
      },
    ],
  };
  await fixture({ origin }, async ({ client, reads }) => {
    const captured = decoded(await client.callTool({ name: "editor_context", arguments: {} }));
    assert.equal(
      (captured.attachments as Array<{ use: { policy: string } }>)[0].use.policy,
      "historical",
    );
    const baseline = decoded(
      await client.callTool({ name: "editor_attachment", arguments: { attachmentId: "baseline" } }),
    );
    assert.equal(reads(), 0);
    assert.deepEqual(baseline.context, historicalContext);
    const current = decoded(
      await client.callTool({
        name: "editor_read_current",
        arguments: { attachmentId: "baseline" },
      }),
    );
    assert.equal(current.source, "current");
    assert.deepEqual(current.historicalReference, historicalContext);
    const read = current.value as { context: AgentContext };
    assert.equal(read.context.freshness, "latest");
    assert.deepEqual(read.context.nodeIds, []);
    assert.deepEqual(read.context.edgeIds, []);
    assert.equal(read.context.scope, undefined);
    assert.equal(reads(), 1);
    assert.deepEqual(
      decoded(
        await client.callTool({
          name: "editor_attachment",
          arguments: { attachmentId: "baseline" },
        }),
      ),
      baseline,
    );
    const denied = await client.callTool({
      name: "editor_read_current",
      arguments: { attachmentId: "another-run-capture" },
    });
    assert.equal(denied.isError, true);
    assert.equal(reads(), 1);
  });
});
