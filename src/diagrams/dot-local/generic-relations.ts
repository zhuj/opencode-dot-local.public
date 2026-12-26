import { Schema } from "effect";
import { type KnowledgeGraph, KnowledgeGraphSchema } from "../../knowledge-graph-schema.ts";
import type { SourceGraphNode, SourceGraphSnapshot } from "../../lib/source-graph.ts";
import type { ObjectDefinition } from "../../lib/types.ts";
import { canonicalObjectType } from "../../subsystems/domain-objects/storage.ts";
import { graphOwnedId, hasGraphAnnotations } from "../../subsystems/knowledge-graph/source.ts";
import { isMemoryDefinition } from "../../subsystems/memory/registry.ts";
import type { Diagnostic, Entity, Profile, Relationship } from "../contracts.js";
import { nativeEdgeId, nativeId } from "./source-identities.js";

const validGraph = Schema.is(KnowledgeGraphSchema);
const referenceKey = (type: string, id: string) => JSON.stringify([type, id]);

/**
 * Project authored generic links from the same native source used by graph tools.
 * The relationship is a derived edge, never a second editable source record.
 * Its identity includes the semantic verb and target instance, not its array index.
 */
export function projectKnowledgeRelations(input: {
  readonly graph: SourceGraphSnapshot;
  readonly definitions: readonly ObjectDefinition[];
  readonly profile: Profile;
  readonly entities: Readonly<Record<string, Entity>>;
}): { relationships: Relationship[]; issues: Diagnostic[] } {
  const { graph, definitions, profile, entities } = input;
  const relationships: Relationship[] = [];
  const issues: Diagnostic[] = [];
  const annotated = new Set(definitions.filter(hasGraphAnnotations).map(({ name }) => name));
  const managedMemory = definitions.some(isMemoryDefinition);
  const custom = profile.edgeTypes.find((type) => type.universalKind === "custom");
  const nodes = new Map<string, SourceGraphNode>();
  const ambiguous = new Set<string>();
  for (const node of graph.nodes) {
    const key = referenceKey(node.type, node.id);
    if (nodes.has(key)) ambiguous.add(key);
    else nodes.set(key, node);
  }
  const report = (code: string, message: string, ...elementIds: string[]) =>
    issues.push({ code, message, severity: "warning", elementIds });
  const annotations = new Map<SourceGraphNode, KnowledgeGraph | undefined>();
  const identities = new Map<SourceGraphNode, KnowledgeGraph["entity"]>();
  const annotation = (node: SourceGraphNode) => {
    if (annotations.has(node)) return annotations.get(node);
    const value = annotated.has(node.type) ? node.header.knowledgeGraph : undefined;
    const result = value !== undefined && validGraph(value) ? value : undefined;
    annotations.set(node, result);
    return result;
  };
  const owned = (node: SourceGraphNode) => {
    if (identities.has(node)) return identities.get(node);
    const value = annotation(node)?.entity;
    const result =
      managedMemory && node.type === "memory" && value && node.id === graphOwnedId(value.name)
        ? value
        : undefined;
    identities.set(node, result);
    return result;
  };
  const visible = (node: SourceGraphNode) =>
    !node.partial &&
    !ambiguous.has(referenceKey(node.type, node.id)) &&
    !(owned(node) && node.header.retiredAt !== null);
  const seen = new Set<string>();
  for (const node of graph.nodes) {
    const sourceId = nativeId(node.type, node.id);
    if (!visible(node) || !entities[sourceId] || !annotated.has(node.type)) continue;
    const value = node.header.knowledgeGraph;
    if (value === undefined) continue;
    const graphAnnotations = annotation(node);
    if (!graphAnnotations) {
      report(
        "SOURCE_GENERIC_RELATIONS_INVALID",
        "The source's generic relation block is invalid; repair its source before projecting links.",
        sourceId,
      );
      continue;
    }
    for (const relation of graphAnnotations.relations ?? []) {
      const targetNode = nodes.get(referenceKey(relation.target.type, relation.target.id));
      let targetId: string | undefined;
      if (
        targetNode &&
        visible(targetNode) &&
        owned(targetNode)?.instance === relation.target.instance
      )
        targetId = nativeId(targetNode.type, targetNode.id);
      else if (
        !targetNode &&
        relation.target.instance === undefined &&
        relation.target.type.startsWith("node:")
      ) {
        // Qualified domain source references use the same source namespace as object tools.
        const candidate = entities[relation.target.id];
        if (
          candidate &&
          canonicalObjectType("entity", candidate, profile) === relation.target.type.slice(5)
        )
          targetId = candidate.id;
      }
      if (!targetId || !entities[targetId]) {
        report(
          "SOURCE_GENERIC_RELATION_TARGET_MISSING",
          `${node.type}/${node.id}: generic relation refers to an unavailable or differently instanced ${relation.target.type}/${relation.target.id}.`,
          sourceId,
        );
        continue;
      }
      if (!custom) {
        report(
          "SOURCE_GENERIC_RELATION_TYPE_MISSING",
          "The model does not expose the universal generic relationship vocabulary.",
          sourceId,
          targetId,
        );
        continue;
      }
      const id = nativeEdgeId(
        node.type,
        node.id,
        JSON.stringify([
          "knowledgeGraph.relations",
          relation.relationType,
          relation.target.instance ?? null,
        ]),
        relation.target.type,
        relation.target.id,
      );
      if (seen.has(id)) continue;
      seen.add(id);
      relationships.push({
        id,
        type: custom.id,
        sourceId,
        targetId,
        label: relation.relationType,
        properties: { verb: relation.relationType },
      });
    }
  }
  return { relationships, issues };
}
