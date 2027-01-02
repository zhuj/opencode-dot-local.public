import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  type CallToolResult,
  fromJsonSchema,
  McpServer,
  type ServerExtension,
} from "@modelcontextprotocol/server";
import { createMcpHttpEndpoint } from "../../app/mcp-http.ts";
import {
  type AgentContext,
  AgentError,
  type AgentRuntimeOrigin,
  type AgentTool,
  type AgentToolInput,
} from "./contracts.ts";
import type { EditorMcpBroker } from "./mcp-connections.ts";

export function editorToolName(serverId: string, toolName: string): string {
  const digest = createHash("sha256")
    .update(JSON.stringify([serverId, toolName]))
    .digest("hex")
    .slice(0, 16);
  return `${`${serverId}__${toolName}`.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 108)}_${digest}`;
}

export interface EditorToolOrigin {
  sessionId?: string;
  runId?: string;
  invocationId?: string;
  context?: AgentContext;
}
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const semanticSnapshot = (snapshot: Record<string, unknown>) => {
  const result = structuredClone(snapshot);
  if (object(result.preview)) delete result.preview.svg;
  return result;
};
const result = (value: unknown): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(value) }],
});

/** A revocable credential and fixed context for one owned ACP process generation. */
export class EditorMcpGateway {
  private readonly grants = new Map<
    string,
    { secret: Buffer; endpoint: ReturnType<typeof createMcpHttpEndpoint> }
  >();
  private origin?: string;
  private closed = false;
  constructor(
    private readonly broker: EditorMcpBroker,
    private readonly readContext: (context: AgentContext) => Promise<unknown>,
    private readonly options: {
      dotLocalSkills?: ServerExtension;
      invokeTool?(
        input: AgentToolInput,
        signal?: AbortSignal,
        origin?: EditorToolOrigin,
      ): Promise<unknown>;
    } = {},
  ) {}
  bind(origin: string): void {
    this.origin = new URL(origin).origin;
  }
  async grant(
    context: AgentContext,
    allowedServers?: ReadonlySet<string>,
    signal?: AbortSignal,
    origin?: AgentRuntimeOrigin & { sessionId: string },
  ) {
    signal?.throwIfAborted();
    if (this.closed || !this.origin)
      throw new AgentError("AGENT_STARTING", "The editor agent host is not ready.", 503);
    const catalog = await this.broker.list();
    signal?.throwIfAborted();
    if (this.closed) throw new AgentError("AGENT_CLOSED", "The editor agent host is closing.", 503);
    const allowsServer = (id: string) => !allowedServers || allowedServers.has(id);
    const tools = catalog.tools.filter(
      (tool) => tool.status === "ready" && allowsServer(tool.serverId),
    );
    const dotLocalSkills = allowsServer("dot-local") ? this.options.dotLocalSkills : undefined;
    const frozen = structuredClone(context);
    const captured = origin?.editorSnapshot ? structuredClone(origin.editorSnapshot) : undefined;
    const attachments = new Map(
      (origin?.attachments ?? []).map((value) => [value.id, structuredClone(value)]),
    );
    const attachmentCatalog = () =>
      [...attachments.values()].map((value) => ({
        id: value.id,
        label: value.label,
        context: value.context,
        sourceDigest: value.sourceDigest,
        use: value.use,
        counts: object(value.snapshot.graph) ? value.snapshot.graph.counts : undefined,
      }));
    const capturedContext = {
      ...frozen,
      ...(captured && object(captured.source) ? captured.source : {}),
      ...(captured && typeof captured.viewName === "string" ? { viewName: captured.viewName } : {}),
    };
    const actor: EditorToolOrigin = {
      ...(origin ? { sessionId: origin.sessionId, runId: origin.runId } : {}),
      context: structuredClone(capturedContext),
    };
    const id = randomUUID(),
      token = randomBytes(32).toString("base64url");
    const endpoint = createMcpHttpEndpoint(() => {
      const server = new McpServer(
        { name: "dot-local-editor", version: "1" },
        dotLocalSkills ? { extensions: [dotLocalSkills] } : undefined,
      );
      server.registerTool(
        "editor_context",
        {
          description:
            "Read the saved view and selection captured when THIS PROMPT was sent, plus its explicit sub-diagram attachment references. Later navigation and source edits do not replace this snapshot.",
          inputSchema: fromJsonSchema({
            type: "object",
            properties: {},
            additionalProperties: false,
          }),
        },
        async () => {
          if (!captured)
            return result({
              context: capturedContext,
              submittedContext: capturedContext,
              captured: false,
              attachments: attachmentCatalog(),
              instructions:
                "This older run has no retained prompt-time diagram snapshot. Its context identifies the original view and selection only. Call editor_read_current explicitly for current saved data; that read is not a historical prompt snapshot.",
            });
          const graph = object(captured.graph) ? captured.graph : {};
          return result({
            context: capturedContext,
            submittedContext: capturedContext,
            dispatchContext: frozen,
            captured: true,
            modelName: captured.modelName,
            viewName: captured.viewName,
            selection: {
              nodeIds: capturedContext.nodeIds ?? [],
              edgeIds: capturedContext.edgeIds ?? [],
            },
            nodes: graph.nodes,
            edges: graph.edges,
            counts: graph.counts,
            truncated: graph.truncated,
            snapshot: semanticSnapshot(captured),
            attachments: attachmentCatalog(),
          });
        },
      );
      server.registerTool(
        "editor_selection",
        {
          description:
            "Read the selected node and edge occurrences from this prompt snapshot. Selected edges include their endpoints with includedForEdge=true. Empty selection is distinct from the whole view.",
          inputSchema: fromJsonSchema({
            type: "object",
            properties: {},
            additionalProperties: false,
          }),
        },
        async () => {
          const graph = captured && object(captured.graph) ? captured.graph : {};
          const nodes = Array.isArray(graph.nodes)
            ? graph.nodes.filter((node) => object(node) && (node.selected || node.includedForEdge))
            : [];
          const ids = new Set(nodes.flatMap((node) => (object(node) ? [node.occurrenceId] : [])));
          const edges = Array.isArray(graph.edges)
            ? graph.edges.filter(
                (edge) =>
                  object(edge) &&
                  (edge.selected ||
                    (ids.has(edge.sourceOccurrenceId) && ids.has(edge.targetOccurrenceId))),
              )
            : [];
          return result({
            context: capturedContext,
            selection: {
              nodeIds: capturedContext.nodeIds ?? [],
              edgeIds: capturedContext.edgeIds ?? [],
            },
            nodes,
            edges,
            counts: graph.counts,
            truncated: graph.truncated,
            captured: !!captured,
            instructions: captured
              ? "These are the occurrences selected at Send. They are context, not a write authorization or a limit on shared-object impact."
              : "This older run has no retained selection snapshot. The selection IDs identify its original context; call editor_read_current explicitly for current data.",
          });
        },
      );
      server.registerTool(
        "editor_attachment",
        {
          description:
            "Read a frozen sub-diagram explicitly attached to this prompt. Only attachment IDs listed by editor_context are available. The source link points to the current original view.",
          inputSchema: fromJsonSchema({
            type: "object",
            properties: { attachmentId: { type: "string" }, includePreview: { type: "boolean" } },
            required: ["attachmentId"],
            additionalProperties: false,
          }),
        },
        async (args) => {
          if (!object(args))
            throw new AgentError("INVALID_INPUT", "Use an attachment reference object.");
          const attachment = attachments.get(String(args.attachmentId));
          if (!attachment)
            throw new AgentError(
              "ATTACHMENT_NOT_GRANTED",
              "That excerpt was not attached to this prompt.",
              404,
            );
          return result({
            ...attachment,
            snapshot:
              args.includePreview === true
                ? attachment.snapshot
                : semanticSnapshot(attachment.snapshot),
          });
        },
      );
      server.registerTool(
        "editor_read_current",
        {
          description:
            "Explicitly read CURRENT saved source for this prompt view, or one attached view. This may differ from editor_context and never replaces the captured prompt/attachment snapshot.",
          inputSchema: fromJsonSchema({
            type: "object",
            properties: { attachmentId: { type: "string" } },
            additionalProperties: false,
          }),
        },
        async (args) => {
          if (!object(args))
            throw new AgentError("INVALID_INPUT", "Use a source reference object.");
          const attachment =
            args.attachmentId === undefined
              ? undefined
              : attachments.get(String(args.attachmentId));
          if (args.attachmentId !== undefined && !attachment)
            throw new AgentError(
              "ATTACHMENT_NOT_GRANTED",
              "That excerpt was not attached to this prompt.",
              404,
            );
          const historical = attachment?.use?.policy === "historical";
          return result({
            source: "current",
            ...(historical
              ? {
                  historicalReference: attachment.context,
                  instructions:
                    "This current view read clears historical selection/filter IDs that may have disappeared. It supplies current source observations, not a replacement for the captured reference.",
                }
              : {}),
            value: await this.readContext({
              ...(attachment?.context ?? frozen),
              freshness: "latest",
              ...(historical ? { nodeIds: [], edgeIds: [], scope: undefined } : {}),
            }),
          });
        },
      );
      for (const tool of tools) this.register(server, tool, actor);
      return server;
    });
    this.grants.set(id, { secret: Buffer.from(token), endpoint });
    let revoked = false;
    return {
      descriptor: {
        name: "dot-local-editor",
        type: "http" as const,
        url: `${this.origin}/api/agent/mcp/${id}`,
        headers: [{ name: "Authorization", value: `Bearer ${token}` }],
      },
      diagnostics: catalog.errors ?? [],
      revoke: async () => {
        if (revoked) return;
        revoked = true;
        this.grants.delete(id);
        await endpoint.close();
      },
    };
  }
  private register(server: McpServer, tool: AgentTool, origin: EditorToolOrigin): void {
    server.registerTool(
      editorToolName(tool.serverId, tool.name),
      {
        description: `[${tool.serverName ?? tool.serverId}] ${tool.name}${tool.description ? ` — ${tool.description}` : ""}`,
        inputSchema: fromJsonSchema(tool.inputSchema),
      },
      async (args, context) => {
        const input = {
          serverId: tool.serverId,
          toolName: tool.name,
          arguments: args as Record<string, unknown>,
        };
        return (await (this.options.invokeTool
          ? this.options.invokeTool(input, context.mcpReq.signal, origin)
          : this.broker.invoke(input, context.mcpReq.signal))) as CallToolResult;
      },
    );
  }
  async handle(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
    const match = /^\/api\/agent\/mcp\/([a-f0-9-]+)$/.exec(url.pathname);
    if (!match) return false;
    const grant = this.grants.get(match[1]);
    const authorization = request.headers.authorization ?? "";
    const supplied = Buffer.from(authorization.startsWith("Bearer ") ? authorization.slice(7) : "");
    if (
      !grant ||
      supplied.length !== grant.secret.length ||
      !timingSafeEqual(supplied, grant.secret)
    ) {
      response.writeHead(403, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      response.end(
        JSON.stringify({
          error: {
            code: "INVALID_AGENT_GRANT",
            message: "This agent connection is unavailable or expired.",
          },
        }),
      );
      return true;
    }
    await grant.endpoint.handle(request, response);
    return true;
  }
  async close(): Promise<void> {
    this.closed = true;
    const endpoints = [...this.grants.values()].map((value) => value.endpoint);
    this.grants.clear();
    await Promise.allSettled(endpoints.map((endpoint) => endpoint.close()));
  }
}
