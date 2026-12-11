import assert from "node:assert/strict";
import { createServer } from "node:http";
import test, { type TestContext } from "node:test";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { withDeadline } from "../../test/helpers/timing.ts";
import { createMcpHttpEndpoint } from "../app/mcp-http.ts";

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function listener(t: TestContext, factory: () => McpServer) {
  const endpoint = createMcpHttpEndpoint(factory);
  const server = createServer((request, response) => {
    void endpoint.handle(request, response).catch(() => response.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert(address && typeof address !== "string");
  const close = async () => {
    await withDeadline(endpoint.close());
    if (server.listening)
      await withDeadline(
        new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
          server.closeIdleConnections();
        }),
      );
  };
  t.after(async () => {
    try {
      await close();
    } finally {
      server.closeAllConnections();
    }
  });
  return {
    close,
    call(id: number, signal?: AbortSignal) {
      return fetch(`http://127.0.0.1:${address.port}/mcp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "MCP-Protocol-Version": "2025-11-25",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id,
          method: "tools/call",
          params: { name: "wait", arguments: {} },
        }),
        ...(signal ? { signal } : {}),
      }).then((response) => response.text());
    },
  };
}

test("concurrent stateless HTTP requests own distinct protocol servers until their streamed replies complete", async (t) => {
  const entered = deferred<void>(),
    first = deferred<void>(),
    second = deferred<void>();
  const closed = [deferred<void>(), deferred<void>()];
  let created = 0,
    started = 0;
  const app = await listener(t, () => {
    const instance = created++;
    const server = new McpServer({ name: `request-${instance}`, version: "1" });
    server.server.onclose = () => closed[instance]?.resolve();
    server.registerTool("wait", { inputSchema: z.object({}) }, async () => {
      if (++started === 2) entered.resolve();
      await (instance === 0 ? first : second).promise;
      return { content: [{ type: "text", text: `request-${instance}` }] };
    });
    return server;
  });
  const requests = [app.call(1), app.call(2)];
  try {
    await withDeadline(entered.promise);
    assert.equal(created, 2);
    first.resolve();
    second.resolve();
    const results = await withDeadline(Promise.all(requests));
    assert(results.some((value) => value.includes("request-0")));
    assert(results.some((value) => value.includes("request-1")));
    await withDeadline(Promise.all(closed.map((item) => item.promise)));
  } finally {
    first.resolve();
    second.resolve();
  }
});

for (const shutdown of [true, false]) {
  test(
    shutdown
      ? "HTTP endpoint shutdown aborts a pending legacy tool and closes its protocol server"
      : "disconnecting an HTTP client aborts its pending tool without closing the endpoint",
    async (t) => {
      const entered = deferred<AbortSignal>(),
        aborted = deferred<void>(),
        closed = deferred<void>();
      const app = await listener(t, () => {
        const server = new McpServer({ name: "cancellation", version: "1" });
        server.server.onclose = () => closed.resolve();
        server.registerTool("wait", { inputSchema: z.object({}) }, async (_args, context) => {
          const signal = context.mcpReq.signal;
          entered.resolve(signal);
          await new Promise<void>((resolve) => {
            if (signal.aborted) resolve();
            else signal.addEventListener("abort", () => resolve(), { once: true });
          });
          aborted.resolve();
          return { content: [{ type: "text", text: "cancelled" }] };
        });
        return server;
      });
      const controller = new AbortController();
      const request = app.call(1, controller.signal).catch(() => undefined);
      const signal = await withDeadline(entered.promise);
      if (shutdown) await withDeadline(app.close());
      else controller.abort();
      await withDeadline(Promise.all([aborted.promise, closed.promise, request]));
      assert.equal(signal.aborted, true);
    },
  );
}
