import {
  type McpServer,
  ProtocolError,
  ProtocolErrorCode,
  type TextContent,
} from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { effectMcpSchema } from "../../lib/mcp-input.ts";
import { createMcpToolContext, type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { getWorkflowProfile, workflowToolServer } from "../workflows/workflow-profiles.ts";
import {
  AddObservationsRequestSchema,
  CreateEntitiesRequestSchema,
  CreateRelationsRequestSchema,
  DeleteEntitiesRequestSchema,
  DeleteObservationsRequestSchema,
  DeleteRelationsRequestSchema,
  OpenNodesRequestSchema,
  ReadGraphRequestSchema,
  SearchNodesRequestSchema,
} from "./requests.ts";
import {
  addObservations,
  createEntities,
  createRelations,
  deleteEntities,
  deleteObservations,
  deleteRelations,
  openNodes,
  readGraph,
  searchNodes,
} from "./service.ts";
import type { GraphResult } from "./source.ts";

export const KNOWLEDGE_GRAPH_META = "object-mcp/knowledge-graph";
export const KNOWLEDGE_GRAPH_RESOURCE_URI = "memory://knowledge-graph";

const entityFields = {
  name: Schema.String,
  entityType: Schema.String,
  observations: Schema.Array(Schema.String),
};
const RelationSchema = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  relationType: Schema.String,
});
const CreatedEntitiesSchema = Schema.Struct({
  entities: Schema.Array(Schema.Struct(entityFields)),
  skipped: Schema.optionalKey(Schema.Array(Schema.String)),
});
const CreatedRelationsSchema = Schema.Struct({ relations: Schema.Array(RelationSchema) });
const AddedObservationsSchema = Schema.Struct({
  results: Schema.Array(
    Schema.Struct({ entityName: Schema.String, addedObservations: Schema.Array(Schema.String) }),
  ),
});
const DeletionSchema = Schema.Struct({ success: Schema.Literal(true), message: Schema.String });
const GraphSchema = Schema.Struct({
  entities: Schema.Array(
    Schema.Struct({
      ...entityFields,
      observationCount: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
    }),
  ),
  relations: Schema.Array(RelationSchema),
});

const jsonText = (value: unknown): TextContent[] => [{ type: "text", text: JSON.stringify(value) }];
const deletionText = ({ message }: typeof DeletionSchema.Type): TextContent[] => [
  { type: "text", text: message },
];

function registerGraphResource(server: McpServer, facade: ObjectFacade) {
  server.registerResource(
    "knowledge-graph",
    KNOWLEDGE_GRAPH_RESOURCE_URI,
    {
      title: "Knowledge Graph",
      description: "Bounded knowledge graph from the current structured sources.",
      mimeType: "application/json",
    },
    async (uri, context) => {
      try {
        const { data, coverage } = await readGraph(facade, {}, context.mcpReq.signal);
        return {
          contents: [
            { uri: uri.href, mimeType: "application/json", text: JSON.stringify(data, null, 2) },
          ],
          _meta: { [KNOWLEDGE_GRAPH_META]: coverage },
        };
      } catch {
        throw new ProtocolError(
          ProtocolErrorCode.InternalError,
          "Could not read the knowledge graph resource.",
        );
      }
    },
  );

  // The serving entry routes modern notifications through subscriptions/listen.
  // On a legacy connection the SDK's subscribe handlers track its one known resource.
  let legacySubscribed = false;
  server.server.registerCapabilities({ resources: { subscribe: true } });
  const checkResource = (uri: string) => {
    if (uri !== KNOWLEDGE_GRAPH_RESOURCE_URI)
      throw new ProtocolError(ProtocolErrorCode.InvalidParams, "Unknown knowledge graph resource.");
  };
  server.server.setRequestHandler("resources/subscribe", async ({ params }) => {
    checkResource(params.uri);
    legacySubscribed = true;
    return {};
  });
  server.server.setRequestHandler("resources/unsubscribe", async ({ params }) => {
    checkResource(params.uri);
    legacySubscribed = false;
    return {};
  });
  return (modern: boolean) => {
    if (modern || legacySubscribed)
      void server.server.sendResourceUpdated({ uri: KNOWLEDGE_GRAPH_RESOURCE_URI }).catch(() => {
        // A disconnected client cannot turn a completed source mutation into an error.
      });
  };
}

export function registerKnowledgeGraphTools(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions & { readonly strictReadOnly?: boolean } = {},
): void {
  if (!facade.sourceGraph) return;
  const tools = workflowToolServer(server, facade);
  const { input, toolResult } = createMcpToolContext(facade, options);
  const notifyUpdated = registerGraphResource(server, facade);

  function register<
    Request extends Schema.ConstraintDecoder<object>,
    Output extends Schema.ConstraintDecoder<Record<string, unknown>>,
  >(
    name: string,
    title: string,
    description: string,
    mode: "read" | "write" | "delete",
    request: Request,
    output: Output,
    run: (
      facade: ObjectFacade,
      args: Request["Type"],
      signal?: AbortSignal,
    ) => Promise<GraphResult<Output["Type"]>>,
    format: (data: Output["Type"]) => TextContent[] = jsonText,
  ): void {
    tools.registerTool(
      name,
      {
        title,
        description,
        inputSchema: input.schema(request),
        outputSchema: effectMcpSchema(output),
        annotations: {
          readOnlyHint: mode === "read",
          destructiveHint: mode === "delete",
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async (args, context) => {
        let reply: Awaited<ReturnType<typeof run>> | undefined;
        const result = await toolResult(args, async () => {
          reply = await run(facade, args, context.mcpReq.signal);
          return { ...reply.data };
        });
        if (!reply || result.isError) return result;
        if (mode !== "read") notifyUpdated(context.mcpReq.envelope !== undefined);
        return {
          ...result,
          content: format(reply.data),
          _meta: { ...result._meta, [KNOWLEDGE_GRAPH_META]: reply.coverage },
        };
      },
    );
  }

  register(
    "read_graph",
    "Read Graph",
    "Read a bounded page of entities and their incident relations from the current structured sources. Filter by exact entity types and use limit and offset for more results. Coverage and truncation appear in result metadata.",
    "read",
    ReadGraphRequestSchema,
    GraphSchema,
    readGraph,
  );
  register(
    "search_nodes",
    "Search Nodes",
    "Find entities by case-insensitive substring in their name, type, or authored observations. Returns matching entities and their incident relations with bounded coverage.",
    "read",
    SearchNodesRequestSchema,
    GraphSchema,
    searchNodes,
  );
  register(
    "open_nodes",
    "Open Nodes",
    "Read entities by the exact names from previous graph results, with every observed incident relation within the output bounds. Missing names are omitted.",
    "read",
    OpenNodesRequestSchema,
    GraphSchema,
    openNodes,
  );

  // Explicit read-only hosts may opt out without declaring a workflow profile.
  // For a profiled host the normal registration policy records the unavailable writes.
  if (options.strictReadOnly && getWorkflowProfile(facade) !== "strict-read-only") return;

  register(
    "create_entities",
    "Create Entities",
    "Create new concepts as draft domain memory objects. Existing or repeated exact names are skipped without adding observations. Use add_observations to extend an existing entity.",
    "write",
    CreateEntitiesRequestSchema,
    CreatedEntitiesSchema,
    createEntities,
    ({ entities, skipped }) => {
      const content = jsonText(entities);
      if (skipped?.length)
        content.push({
          type: "text",
          text: `Skipped existing names: ${skipped.join(", ")}. Their observations were left unchanged.`,
        });
      return content;
    },
  );
  register(
    "create_relations",
    "Create Relations",
    "Add directed authored links between existing entities. Choose an active-voice relation type. Exact duplicate links are skipped. Native relation types belong to their source schema.",
    "write",
    CreateRelationsRequestSchema,
    CreatedRelationsSchema,
    createRelations,
    ({ relations }) => jsonText(relations),
  );
  register(
    "add_observations",
    "Add Observations",
    "Add exact observation strings to existing entities, skipping duplicates. Observations are authored context in the entity's source document.",
    "write",
    AddObservationsRequestSchema,
    AddedObservationsSchema,
    addObservations,
    ({ results }) => jsonText(results),
  );
  register(
    "delete_entities",
    "Delete Entities",
    "Retire graph-owned memory entities and remove their incident authored links. For canonical entities, use the owning subsystem to make lifecycle changes.",
    "delete",
    DeleteEntitiesRequestSchema,
    DeletionSchema,
    deleteEntities,
    deletionText,
  );
  register(
    "delete_observations",
    "Delete Observations",
    "Remove exact authored observation strings from an entity while retaining its other fields.",
    "delete",
    DeleteObservationsRequestSchema,
    DeletionSchema,
    deleteObservations,
    deletionText,
  );
  register(
    "delete_relations",
    "Delete Relations",
    "Remove exact directed authored links. Native relations remain governed by the owning source schema.",
    "delete",
    DeleteRelationsRequestSchema,
    DeletionSchema,
    deleteRelations,
    deletionText,
  );
}
