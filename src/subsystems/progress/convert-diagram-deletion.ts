import { diagramArtifactPreimage } from "./convert-diagram-classify.ts";
import type {
  DiagramConversionPlan,
  DiagramKeptEdgeRepoint,
  DiagramNodeConversionCandidate,
  ResolvedDiagramSource,
} from "./convert-diagram-types.ts";
import type { PlanningDocument } from "./planning/model.ts";

export interface DiagramDeletionPlanParts {
  readonly keptEdges: DiagramKeptEdgeRepoint[];
  readonly deletedRelationshipIds: string[];
  readonly entityPreimages: Record<string, string>;
  readonly relationshipPreimages: Record<string, string>;
  readonly convertedEdges: {
    relationshipId: string;
    edgeKind: string;
    dependentSource: { sourceType: string; sourceId: string };
    predecessorSource: { sourceType: string; sourceId: string };
    dependencyType: string;
    lagDays: number;
  }[];
  readonly entityReplacements: {
    entityId: string;
    sourceType: string;
    sourceId: string;
  }[];
}

/**
 * Deletion payload construction (R4-W2 seam): kept-edge repoints,
 * deleted relationship ids, content preimages, converted-edge and
 * replacement-entity mappings for the host deletion callback.
 */
export function buildDiagramDeletionPlan(args: {
  readonly plan: DiagramConversionPlan;
  readonly document: PlanningDocument;
  readonly results: readonly { readonly id: string; readonly state: string }[];
  readonly removedEntityIds: readonly string[];
  readonly removedRelationshipIds: readonly string[];
  readonly resolveSource: (entityId: string) => ResolvedDiagramSource | undefined;
}): DiagramDeletionPlanParts {
  const { plan, document, results, removedEntityIds, removedRelationshipIds, resolveSource } = args;
  const byId = new Map(plan.candidates.map((candidate) => [candidate.id, candidate]));
  const appliedEntityIds = new Set(
    results
      .filter((result) => result.state !== "failed")
      .map((result) => byId.get(result.id))
      .filter((candidate) => candidate?.kind === "diagram-node")
      .map((candidate) => (candidate as DiagramNodeConversionCandidate).entityId),
  );
  const keptEdges: DiagramKeptEdgeRepoint[] = plan.keptEdges
    .filter(
      (edge) => appliedEntityIds.has(edge.fromEntityId) || appliedEntityIds.has(edge.toEntityId),
    )
    .map((edge) => {
      const from = resolveSource(edge.fromEntityId);
      const to = resolveSource(edge.toEntityId);
      return {
        relationshipId: edge.relationshipId,
        kind: edge.kind,
        ...(edge.kind === "other" ? { rawType: edge.rawType } : {}),
        properties: edge.properties,
        ...(from
          ? { fromSource: { sourceType: from.sourceType, sourceId: from.sourceId } }
          : { fromEntityId: edge.fromEntityId }),
        ...(to
          ? { toSource: { sourceType: to.sourceType, sourceId: to.sourceId } }
          : { toEntityId: edge.toEntityId }),
      };
    });
  const deletedRelationshipIds = [
    ...new Set([...removedRelationshipIds, ...keptEdges.map((edge) => edge.relationshipId)]),
  ];
  const entityPreimages: Record<string, string> = {};
  for (const entityId of removedEntityIds) {
    const candidate = plan.candidates.find(
      (entry) => entry.kind === "diagram-node" && entry.entityId === entityId,
    );
    if (candidate) entityPreimages[entityId] = candidate.preimage;
  }
  const relationshipPreimages: Record<string, string> = {};
  for (const relationshipId of deletedRelationshipIds) {
    const relationship = document.relationships[relationshipId];
    if (relationship) relationshipPreimages[relationshipId] = diagramArtifactPreimage(relationship);
  }
  const convertedEdges = plan.candidates.flatMap((candidate) => {
    if (candidate.kind !== "diagram-edge") return [];
    if (!removedRelationshipIds.includes(candidate.relationshipId)) return [];
    const dependent = resolveSource(candidate.dependentEntityId);
    const predecessor = resolveSource(candidate.predecessorEntityId);
    if (!dependent || !predecessor) return [];
    return [
      {
        relationshipId: candidate.relationshipId,
        edgeKind: candidate.edgeKind,
        dependentSource: { sourceType: dependent.sourceType, sourceId: dependent.sourceId },
        predecessorSource: { sourceType: predecessor.sourceType, sourceId: predecessor.sourceId },
        dependencyType: candidate.dependencyType,
        lagDays: candidate.lagDays,
      },
    ];
  });
  const entityReplacements = removedEntityIds.flatMap((entityId) => {
    const candidate = plan.candidates.find(
      (entry) => entry.kind === "diagram-node" && entry.entityId === entityId,
    );
    return candidate && candidate.kind === "diagram-node"
      ? [{ entityId, sourceType: candidate.sourceType, sourceId: candidate.sourceId }]
      : [];
  });
  return {
    keptEdges,
    deletedRelationshipIds,
    entityPreimages,
    relationshipPreimages,
    convertedEdges,
    entityReplacements,
  };
}
