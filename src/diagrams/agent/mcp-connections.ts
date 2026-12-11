import {
  AgentError,
  type AgentMcpServerConfig,
  type AgentTool,
  type AgentToolCatalog,
  type AgentToolInput,
} from "./contracts.ts";

export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  annotations?: Record<string, unknown>;
}
export interface EditorMcpConnection {
  listTools(cursor?: string): Promise<{ tools: McpToolDefinition[]; nextCursor?: string }>;
  callTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<unknown>;
  close(): Promise<void>;
}
export interface EditorMcpSource {
  id: string;
  label?: string;
  enabled?: boolean;
  connect(): Promise<EditorMcpConnection>;
}
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const MAX_CATALOG_BYTES = 8 * 1024 * 1024;
const MAX_TOOL_ARGUMENT_BYTES = 512 * 1024;

/** A shared catalog owns connections; browsing never creates one connection per session. */
export class EditorMcpBroker {
  private readonly sources: Map<string, EditorMcpSource>;
  private readonly connections = new Map<string, Promise<EditorMcpConnection>>();
  private cache?: { until: number; value: AgentToolCatalog };
  private refreshing?: Promise<AgentToolCatalog>;
  private active = 0;
  private closed = false;
  constructor(
    sources: EditorMcpSource[],
    private readonly options: {
      diagnostics?: string[];
      cacheMs?: number;
      maxActiveCalls?: number;
    } = {},
  ) {
    this.sources = new Map(sources.map((source) => [source.id, source]));
    if (this.sources.size !== sources.length)
      throw new Error("MCP server identities must be unique.");
  }
  private connection(id: string): Promise<EditorMcpConnection> {
    if (this.closed)
      return Promise.reject(
        new AgentError("MCP_NOT_DISPATCHED", "The tool broker is closing.", 503),
      );
    const source = this.sources.get(id);
    if (!source || source.enabled === false)
      return Promise.reject(
        new AgentError("MCP_NOT_DISPATCHED", "The configured MCP server is unavailable.", 404),
      );
    let connecting = this.connections.get(id);
    if (!connecting) {
      connecting = source
        .connect()
        .then(async (connection) => {
          if (this.closed) {
            await connection.close();
            throw new AgentError("MCP_NOT_DISPATCHED", "The tool broker is closing.", 503);
          }
          return connection;
        })
        .catch((error) => {
          this.connections.delete(id);
          throw error;
        });
      this.connections.set(id, connecting);
    }
    return connecting;
  }
  private async drop(id: string): Promise<void> {
    const connection = this.connections.get(id);
    this.connections.delete(id);
    this.cache = undefined;
    if (connection) await connection.then((value) => value.close()).catch(() => undefined);
  }
  list(force = false): Promise<AgentToolCatalog> {
    if (this.closed)
      return Promise.reject(new AgentError("MCP_CLOSED", "The tool broker is closing.", 503));
    if (!force && this.cache && this.cache.until > Date.now())
      return Promise.resolve(structuredClone(this.cache.value));
    if (this.refreshing) return this.refreshing.then((value) => structuredClone(value));
    this.refreshing = this.discover().finally(() => {
      this.refreshing = undefined;
    });
    return this.refreshing.then((value) => structuredClone(value));
  }
  private async discover(): Promise<AgentToolCatalog> {
    const tools: AgentTool[] = [];
    const errors = [...(this.options.diagnostics ?? [])];
    const enabled = [...this.sources.values()].filter((source) => source.enabled !== false);
    let bytes = 0,
      discovered = 0;
    // Bounded batches avoid starting an arbitrary number of native servers together.
    for (let offset = 0; offset < enabled.length; offset += 4) {
      const batch = await Promise.all(
        enabled.slice(offset, offset + 4).map(async (source) => {
          const found: AgentTool[] = [];
          try {
            const connection = await this.connection(source.id);
            const cursors = new Set<string>();
            const names = new Set<string>();
            let cursor: string | undefined;
            for (let page = 0; page < 128; page++) {
              const result = await connection.listTools(cursor);
              if (!Array.isArray(result.tools)) throw new Error("Invalid tool discovery response.");
              for (const tool of result.tools) {
                if (
                  typeof tool.name !== "string" ||
                  !tool.name ||
                  tool.name.length > 256 ||
                  !object(tool.inputSchema) ||
                  names.has(tool.name)
                )
                  throw new Error("Invalid or duplicate tool identity/schema.");
                const entry: AgentTool = {
                  serverId: source.id,
                  serverName: source.label ?? source.id,
                  name: tool.name,
                  inputSchema: tool.inputSchema,
                  status: "ready",
                  ...(typeof tool.description === "string"
                    ? { description: tool.description.slice(0, 16_384) }
                    : {}),
                  ...(object(tool.annotations) ? { annotations: tool.annotations } : {}),
                };
                bytes += Buffer.byteLength(JSON.stringify(entry));
                if (bytes > MAX_CATALOG_BYTES || ++discovered > 10_000)
                  throw new Error("Catalog size limit reached; discovery is incomplete.");
                names.add(tool.name);
                found.push(entry);
              }
              if (result.nextCursor === undefined) return { found };
              if (
                typeof result.nextCursor !== "string" ||
                !result.nextCursor ||
                cursors.has(result.nextCursor)
              )
                throw new Error("Repeated or invalid discovery cursor.");
              cursors.add(result.nextCursor);
              cursor = result.nextCursor;
            }
            throw new Error("Catalog page limit reached; discovery is incomplete.");
          } catch {
            // SDK/remote error messages can contain configured URLs or credentials.
            await this.drop(source.id);
            return {
              found: found.map((tool) => ({ ...tool, status: "unavailable" as const })),
              error: `${source.label ?? source.id}: discovery incomplete or connection unavailable. Check its host configuration and authentication.`,
            };
          }
        }),
      );
      for (const item of batch) {
        tools.push(...item.found);
        if (item.error) errors.push(item.error);
      }
    }
    const value: AgentToolCatalog = {
      tools,
      complete: errors.length === 0,
      ...(errors.length ? { errors } : {}),
    };
    this.cache = {
      until:
        Date.now() +
        (errors.length
          ? Math.min(this.options.cacheMs ?? 30_000, 5_000)
          : (this.options.cacheMs ?? 30_000)),
      value,
    };
    return value;
  }
  async invoke(input: AgentToolInput, signal?: AbortSignal): Promise<unknown> {
    if (
      !object(input.arguments) ||
      Buffer.byteLength(JSON.stringify(input.arguments)) > MAX_TOOL_ARGUMENT_BYTES
    )
      throw new AgentError(
        "MCP_NOT_DISPATCHED",
        "Tool arguments must be an object no larger than 512 KiB.",
      );
    if (signal?.aborted)
      throw new AgentError(
        "MCP_NOT_DISPATCHED",
        "Tool invocation was cancelled before dispatch.",
        409,
      );
    const catalog = await this.list();
    if (
      !catalog.tools.some(
        (tool) =>
          tool.serverId === input.serverId &&
          tool.name === input.toolName &&
          tool.status === "ready",
      )
    )
      throw new AgentError(
        "MCP_NOT_DISPATCHED",
        "The tool is not in the currently available catalog.",
        409,
      );
    if (this.active >= (this.options.maxActiveCalls ?? 8))
      throw new AgentError(
        "MCP_NOT_DISPATCHED",
        "The MCP invocation limit is occupied. Retry after a running call finishes.",
        429,
      );
    let connection: EditorMcpConnection;
    try {
      connection = await this.connection(input.serverId);
    } catch {
      throw new AgentError(
        "MCP_NOT_DISPATCHED",
        "The configured MCP connection could not be established.",
        503,
      );
    }
    if (this.closed) throw new AgentError("MCP_NOT_DISPATCHED", "The tool broker is closing.", 503);
    if (signal?.aborted)
      throw new AgentError(
        "MCP_NOT_DISPATCHED",
        "Tool invocation was cancelled before dispatch.",
        409,
      );
    if (this.active >= (this.options.maxActiveCalls ?? 8))
      throw new AgentError("MCP_NOT_DISPATCHED", "The MCP invocation limit is occupied.", 429);
    this.active++;
    try {
      return await connection.callTool(input.toolName, input.arguments, signal);
    } catch {
      await this.drop(input.serverId);
      throw new AgentError(
        "MCP_OUTCOME_UNKNOWN",
        "The MCP request was dispatched, but its outcome could not be confirmed. Inspect receipts or the external system before another attempt.",
        502,
      );
    } finally {
      this.active--;
    }
  }
  async close(): Promise<void> {
    this.closed = true;
    await Promise.allSettled([...this.connections.keys()].map((id) => this.drop(id)));
  }
}

/** Production SDK adapter. Dependency loading does not occur on disabled editor startup. */
export function configuredMcpSource(
  config: AgentMcpServerConfig,
  projectRoot: string,
): EditorMcpSource {
  return {
    id: config.id,
    label: config.label,
    enabled: config.enabled,
    async connect() {
      const { Client, StreamableHTTPClientTransport } = await import(
        "@modelcontextprotocol/client"
      );
      const client = new Client({ name: "dot-local-editor", version: "1" });
      const transport =
        config.type === "http"
          ? new StreamableHTTPClientTransport(new URL(config.url), {
              requestInit: { headers: config.headers, redirect: "error" },
            })
          : new (await import("@modelcontextprotocol/client/stdio")).StdioClientTransport({
              command: config.command,
              args: config.args,
              cwd: config.cwd ?? projectRoot,
              env: config.env,
              stderr: "ignore",
              maxBufferSize: 8 * 1024 * 1024,
            });
      try {
        await client.connect(transport, { timeout: 15_000 });
      } catch (error) {
        await client.close().catch(() => undefined);
        throw error;
      }
      return {
        async listTools(cursor) {
          const page = await client.listTools(cursor ? { cursor } : undefined, { timeout: 15_000 });
          return page as { tools: McpToolDefinition[]; nextCursor?: string };
        },
        callTool(name, args, signal) {
          return client.callTool({ name, arguments: args }, { signal, timeout: 120_000 });
        },
        async close() {
          if (transport instanceof StreamableHTTPClientTransport) {
            let timer: ReturnType<typeof setTimeout> | undefined;
            try {
              await Promise.race([
                transport.terminateSession().catch(() => undefined),
                new Promise<void>((resolve) => {
                  timer = setTimeout(resolve, 2_000);
                  timer.unref?.();
                }),
              ]);
            } finally {
              if (timer) clearTimeout(timer);
            }
          }
          await client.close();
        },
      };
    },
  };
}
