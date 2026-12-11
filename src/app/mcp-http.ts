import type { IncomingMessage, ServerResponse } from "node:http";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, type McpServerFactory } from "@modelcontextprotocol/server";
import { formatLogMessage } from "../logging.ts";

const MAX_REQUEST_BODY_SIZE = 1024 * 1024;

/** Adapt the same server factory used by stdio; protocol instances remain request-scoped. */
export function createMcpHttpEndpoint(factory: McpServerFactory) {
  const report = (error: Error) =>
    process.stderr.write(`${formatLogMessage(`[mcp] ${error.message}`)}\n`);
  const handler = createMcpHandler(factory, {
    legacy: "stateless",
    maxRequestBodySize: MAX_REQUEST_BODY_SIZE,
    onerror: report,
  });
  const handleRequest = toNodeHandler(handler, {
    maxRequestBodySize: MAX_REQUEST_BODY_SIZE,
    onerror: report,
  });
  const responses = new Set<ServerResponse>();
  const pending = new Set<Promise<void>>();
  let closing: Promise<void> | undefined;
  return {
    handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
      if (closing) {
        response.writeHead(503, { "Content-Type": "application/json" });
        response.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: null,
            error: { code: -32000, message: "Server is closing." },
          }),
        );
        return Promise.resolve();
      }
      responses.add(response);
      const exchange = handleRequest(
        {
          ...(request.method === undefined ? {} : { method: request.method }),
          ...(request.url === undefined ? {} : { url: request.url }),
          headers: request.headers,
          [Symbol.asyncIterator]: () => request[Symbol.asyncIterator](),
        },
        response,
      ).finally(() => {
        responses.delete(response);
        pending.delete(exchange);
      });
      pending.add(exchange);
      return exchange;
    },
    close(): Promise<void> {
      closing ??= (async () => {
        // The SDK's close() owns modern exchanges. Destroy active responses too
        // so Node's abort signal closes legacy stateless SSE requests and tools.
        for (const response of responses) response.destroy();
        await handler.close();
        await Promise.allSettled([...pending]);
      })();
      return closing;
    },
  };
}
