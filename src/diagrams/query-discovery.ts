import { z } from "zod";
import type { ModelDocument, Profile } from "./contracts.js";
import { graphQueryEngine, graphQueryLimits, graphQueryRequestSchema } from "./graph-query.js";
import { viewSourcesSchema } from "./view-filters.js";

const jsonValue = { $ref: "#/$defs/json" };
const strings = { type: "array", items: { type: "string" } };
const attributes = {
  id: { type: "string", description: "Semantic identity; never an occurrence ID." },
  kind: { enum: ["node", "edge"] },
  type: { type: "string" },
  title: { type: "string", description: "Caption resolved using the composed profile." },
  label: { type: "string" },
  subsystem: { type: "string" },
  properties: { type: "object", additionalProperties: jsonValue },
  metadata: { type: "object", additionalProperties: jsonValue },
  tags: { type: "object", additionalProperties: { type: "string" } },
  flex: {
    type: "array",
    items: {
      type: "object",
      required: ["type", "card"],
      properties: {
        type: { type: "string" },
        card: { type: "object", additionalProperties: jsonValue },
        schemaVersion: { type: "integer", minimum: 1 },
        updatedAt: { type: "string" },
      },
    },
  },
  text: {
    ...strings,
    description: "Stable text-search corpus containing keys and values, including attributes.",
  },
  source: {
    type: "object",
    required: ["systemId"],
    properties: { systemId: { type: "string" }, kind: { type: "string" } },
  },
};

/** The versioned JSON boundary shared by the browser and server engine. */
const inputSchema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "dot-local://graph-query/input/v1",
  type: "object",
  required: ["contractVersion", "model", "scope", "context", "nodes", "edges"],
  $defs: {
    json: {
      anyOf: [
        { type: ["string", "number", "boolean", "null"] },
        { type: "array", items: jsonValue },
        { type: "object", additionalProperties: jsonValue },
      ],
    },
  },
  properties: {
    contractVersion: { const: 1 },
    model: {
      type: "object",
      required: ["id", "name", "revision"],
      properties: {
        id: { type: "string" },
        name: { type: "string" },
        revision: { type: "integer", minimum: 0 },
      },
    },
    scope: {
      type: "object",
      required: ["kind"],
      properties: { kind: { enum: ["model", "view"] }, viewId: { type: "string" } },
    },
    context: {
      type: "object",
      required: ["now"],
      properties: {
        now: {
          type: "number",
          description: "Fixed epoch seconds for this query and any derived refresh retries.",
        },
      },
    },
    nodes: {
      type: "array",
      items: {
        type: "object",
        required: Object.keys(attributes),
        properties: {
          ...attributes,
          kind: { const: "node" },
          ports: { type: "array", items: { type: "object" } },
        },
      },
    },
    edges: {
      type: "array",
      items: {
        type: "object",
        required: [...Object.keys(attributes), "sourceId", "targetId"],
        properties: {
          ...attributes,
          kind: { const: "edge" },
          sourceId: { type: "string" },
          targetId: { type: "string" },
          sourcePortId: { type: "string" },
          targetPortId: { type: "string" },
        },
      },
    },
    flexCardTypes: {
      type: "object",
      additionalProperties: { type: "object" },
      description: "The current model registry; card payload schemas use JSON Schema draft-07.",
    },
  },
};

export function describeGraphQuery(
  document: ModelDocument,
  profile: Profile,
  options: { cardOffset?: number; cardLimit?: number } = {},
) {
  const offset = options.cardOffset ?? 0,
    limit = options.cardLimit ?? 8;
  const entries = Object.entries(document.flexCardTypes ?? {}).sort(([left], [right]) =>
    left < right ? -1 : left > right ? 1 : 0,
  );
  const metadata = { io: "input", target: "draft-2020-12" } as const;
  return {
    engine: { ...graphQueryEngine },
    limits: { ...graphQueryLimits },
    requestSchema: z.toJSONSchema(graphQueryRequestSchema, metadata),
    inputSchema: structuredClone(inputSchema),
    sourceRulesSchema: z.toJSONSchema(viewSourcesSchema, metadata),
    selectionSchema: {
      type: "object",
      required: ["nodeIds", "edgeIds"],
      additionalProperties: false,
      properties: { nodeIds: strings, edgeIds: strings },
    },
    semantics: {
      identities:
        "All IDs are semantic, including a view-scoped query. Map them to occurrences only in the UI.",
      selection:
        "Return exactly one object with nodeIds and edgeIds. Unknown or out-of-scope IDs reject the query. Edge endpoints omitted from nodeIds are returned separately as contextNodeIds.",
      sources:
        "Sources union independently. A custom source expression replaces its builder predicates but retains the view-type restriction. Empty or disabled sources generate no membership.",
      attributes:
        "Missing metadata and tags become empty objects; missing flex becomes an empty array in the query snapshot. Saved source bytes are unchanged.",
      environment:
        "$params contains request parameters. $context.now is fixed. Environment is empty and time formatting is UTC. Queries have no filesystem or network access.",
    },
    examples: [
      {
        name: "All objects",
        expression: "{nodeIds:[.nodes[].id],edgeIds:[.edges[].id]}",
        resultKind: "selection",
      },
      {
        name: "Metadata parameter",
        expression: "{nodeIds:[.nodes[]|select(.metadata.team == $params.team)|.id],edgeIds:[]}",
        parameters: { team: "blue" },
        resultKind: "selection",
      },
      {
        name: "Edge matches with endpoint context",
        expression: "{nodeIds:[],edgeIds:[.edges[]|select(.tags.owner == $params.owner)|.id]}",
        parameters: { owner: "platform" },
        resultKind: "selection",
      },
      { name: "Inspect card payloads", expression: ".nodes[]|{id,flex}", resultKind: "json" },
    ],
    profile: {
      id: profile.id,
      version: profile.version,
      nodeTypes: profile.nodeTypes.map((type) => ({
        id: type.id,
        label: type.label,
        systemId: type.systemId ?? profile.id,
      })),
      edgeTypes: profile.edgeTypes.map((type) => ({
        id: type.id,
        label: type.label,
        systemId: type.systemId ?? profile.id,
      })),
      viewTypes: (profile.viewTypes ?? []).map((type) => ({ id: type.id, label: type.label })),
    },
    cardTypeNames: entries.map(([name]) => name),
    flexCardTypes: structuredClone(Object.fromEntries(entries.slice(offset, offset + limit))),
    cardTypesPage: {
      offset,
      limit,
      total: entries.length,
      nextOffset: offset + limit < entries.length ? offset + limit : null,
    },
  };
}
