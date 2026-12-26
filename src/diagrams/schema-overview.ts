import { z } from "zod";
import type { EdgeType, ModelDocument, NodeType, PortDefinition, Profile } from "./contracts.js";
import { nodeSize } from "./glsp/wire.js";
import { parseInput } from "./profiles.js";

export const SCHEMA_VIEW_ID = "schema-overview";
export const schemaOverviewOptionsSchema = z
  .object({
    systemIds: z.array(z.string().min(1).max(96)).max(32).optional(),
    typeIds: z.array(z.string().min(1).max(256)).max(120).optional(),
    text: z.string().max(200).optional(),
    includeUniversal: z.boolean().default(false),
    nodeLimit: z.number().int().min(1).max(120).default(72),
    edgeLimit: z.number().int().min(0).max(600).default(240),
  })
  .strict();
export type SchemaOverviewOptions = z.input<typeof schemaOverviewOptionsSchema>;
export interface SchemaTypeNode {
  id: string;
  typeId: string;
  definition: NodeType;
}
export interface SchemaTypeEdge {
  id: string;
  typeId: string;
  sourceId: string;
  targetId: string;
  sourcePortId?: string;
  targetPortId?: string;
  definition: EdgeType;
  sameType: boolean;
  instanceSelfAllowed: boolean;
}
export interface SchemaOverview {
  kind: "schema";
  readOnly: true;
  nodes: SchemaTypeNode[];
  edges: SchemaTypeEdge[];
  nodeCount: number;
  edgeCount: number;
  truncated: boolean;
  warnings: string[];
}

function explicitPort(
  type: NodeType,
  edgeType: string,
  side: "source" | "target",
): PortDefinition | undefined {
  return type.ports?.find(
    (port) =>
      port.direction !== (side === "source" ? "in" : "out") && port.edgeTypes?.includes(edgeType),
  );
}

/** A type graph, deliberately separate from model objects and instance validation. */
export function buildSchemaOverview(
  profile: Profile,
  input: SchemaOverviewOptions = {},
): SchemaOverview {
  const options = parseInput(
    schemaOverviewOptionsSchema,
    input,
    "INVALID_SCHEMA_OPTIONS",
    "Schema overview options are invalid.",
  );
  const systems = new Set(options.systemIds ?? [profile.id]);
  const types = options.typeIds && new Set(options.typeIds);
  const query = options.text?.trim().toLocaleLowerCase();
  const ordered = [...profile.nodeTypes].sort((a, b) => a.id.localeCompare(b.id));
  const matches = ordered
    .map((definition, index) => ({ id: `schema-type-${index}`, typeId: definition.id, definition }))
    .filter(
      (node) =>
        (!systems.size || systems.has(node.definition.systemId ?? profile.id)) &&
        (!types || types.has(node.typeId)) &&
        (!query ||
          `${node.typeId} ${node.definition.label} ${node.definition.description ?? ""}`
            .toLocaleLowerCase()
            .includes(query)),
    );
  const nodes = matches.slice(0, options.nodeLimit);
  const byType = new Map(nodes.map((node) => [node.typeId, node]));
  const edges: SchemaTypeEdge[] = [];
  let edgeCount = 0;
  for (const definition of [...profile.edgeTypes].sort((a, b) => a.id.localeCompare(b.id))) {
    if (definition.universalKind && !options.includeUniversal) continue;
    const connections =
      definition.connections ??
      definition.sources
        .filter((type) => byType.has(type))
        .flatMap((source) =>
          definition.targets
            .filter((type) => byType.has(type))
            .map((target) => ({ source, target })),
        );
    const seen = new Set<string>();
    for (const connection of connections) {
      const source = byType.get(connection.source),
        target = byType.get(connection.target);
      if (!source || !target) continue;
      // An undirected association is one permitted pair; directed relations retain both directions.
      const key =
        definition.universalKind === "relates" || definition.universalKind === "is-the-same"
          ? [source.typeId, target.typeId].sort().join("\0")
          : `${source.typeId}\0${target.typeId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const sequence = edgeCount++;
      if (edges.length >= options.edgeLimit) continue;
      const sourcePort = explicitPort(source.definition, definition.id, "source");
      const targetPort = explicitPort(target.definition, definition.id, "target");
      edges.push({
        id: `schema-relation-${sequence}`,
        typeId: definition.id,
        sourceId: source.id,
        targetId: target.id,
        ...(sourcePort ? { sourcePortId: sourcePort.id } : {}),
        ...(targetPort ? { targetPortId: targetPort.id } : {}),
        definition,
        sameType: source.typeId === target.typeId,
        instanceSelfAllowed: definition.allowSelf === true,
      });
    }
  }
  const warnings = [
    "Type arrows describe permitted endpoint types. A loop permits relationships between instances of the same type; it does not authorize a record to parent or depend on itself. Instance, port and graph constraints are still checked when editing a model.",
  ];
  if (matches.length > nodes.length)
    warnings.push(
      `Showing ${nodes.length} of ${matches.length} matching types. Narrow the subsystem or text filter to inspect the remainder.`,
    );
  if (edgeCount > edges.length)
    warnings.push(
      `Showing ${edges.length} of ${edgeCount} permitted pairs among the displayed types. Narrow the type selection or disable universal relations.`,
    );
  if (!options.includeUniversal)
    warnings.push(
      "Universal relates, depends-on, custom, annotates and is-the-same are omitted from this overview. They remain available in the editor.",
    );
  return {
    kind: "schema",
    readOnly: true,
    nodes,
    edges,
    nodeCount: matches.length,
    edgeCount,
    truncated: matches.length > nodes.length || edgeCount > edges.length,
    warnings,
  };
}

/** An in-memory adapter for the shared renderer/planner. Never store or apply it as a model. */
export function schemaPreviewDocument(schema: SchemaOverview, profile: Profile): ModelDocument {
  const document: ModelDocument = {
    schemaVersion: 1,
    id: "schema-preview",
    name: "Schema overview",
    revision: 0,
    profile: { id: profile.id, version: profile.version },
    entities: {},
    relationships: {},
    views: {
      [SCHEMA_VIEW_ID]: {
        id: SCHEMA_VIEW_ID,
        name: "Schema overview",
        viewTypeId: "general",
        nodes: {},
        edges: {},
        layout: {
          preset: "schematic",
          caption: "type",
          direction: "down",
          arrangement: "staggered",
        },
      },
    },
  };
  const view = document.views[SCHEMA_VIEW_ID];
  schema.nodes.forEach((node, index) => {
    document.entities[node.id] = {
      id: node.id,
      type: node.typeId,
      label: node.definition.label,
      properties: {},
      ...(node.definition.ports ? { ports: structuredClone(node.definition.ports) } : {}),
    };
    const size = nodeSize(node.definition.shape, {
      ...node.definition,
      systemId: node.definition.systemId ?? profile.id,
    });
    view.nodes[node.id] = {
      id: node.id,
      entityId: node.id,
      x: 100 + (index % 4) * 360,
      y: 80 + Math.floor(index / 4) * 160,
      ...size,
    };
  });
  for (const edge of schema.edges) {
    document.relationships[edge.id] = {
      id: edge.id,
      type: edge.typeId,
      sourceId: edge.sourceId,
      targetId: edge.targetId,
      sourcePortId: edge.sourcePortId,
      targetPortId: edge.targetPortId,
      properties: {},
    };
    view.edges[edge.id] = {
      id: edge.id,
      relationshipId: edge.id,
      sourceOccurrenceId: edge.sourceId,
      targetOccurrenceId: edge.targetId,
    };
  }
  return document;
}
