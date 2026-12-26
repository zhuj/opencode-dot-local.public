import type {
  DiagramConversionHost,
  DiagramConversionSourceRecord,
} from "./convert-diagram-types.ts";
import { conversionSourceTypes, stampOf } from "./convert-diagram-types.ts";

export type IndexedDiagramSources = {
  readonly recordsByTypeId: Map<
    string,
    DiagramConversionSourceRecord & { readonly type: string; readonly id: string }
  >;
  readonly stampIndex: Map<
    string,
    { readonly type: string; readonly id: string; readonly preimage?: string }
  >;
};

export async function indexDiagramSources(
  host: DiagramConversionHost,
): Promise<IndexedDiagramSources> {
  const recordsByTypeId = new Map<
    string,
    DiagramConversionSourceRecord & { readonly type: string; readonly id: string }
  >();
  const stampIndex = new Map<
    string,
    { readonly type: string; readonly id: string; readonly preimage?: string }
  >();
  for (const type of conversionSourceTypes) {
    for (const record of await host.listSources(type)) {
      const id = typeof record.object.id === "string" ? record.object.id : undefined;
      if (!id) continue;
      recordsByTypeId.set(`${type}:${id}`, { ...record, type, id });
      const stamp = stampOf(record.object);
      if (stamp && typeof stamp.entityId === "string" && typeof stamp.storageId === "string")
        stampIndex.set(`${stamp.storageId}:${stamp.entityId}`, {
          type,
          id,
          ...(typeof stamp.preimage === "string" ? { preimage: stamp.preimage } : {}),
        });
    }
  }
  return { recordsByTypeId, stampIndex };
}

import type {
  DiagramConversionCandidate,
  DiagramConversionInvalid,
  DiagramEdgeConversionCandidate,
  DiagramIncidentEdge,
  DiagramIncidentMapping,
  DiagramKeptEdge,
} from "./convert-diagram-types.ts";
import type { PlanningDocument } from "./planning/model.ts";

/**
 * Incident mapping: every relationship touching a node candidate is
 * classified converted/kept/unconvertible so apply can refuse deletions
 * that would silently drop an edge (C1). Kept "other" edges for
 * unclassified-but-harmless types are synthesized here.
 */
export function buildDiagramIncidentMappings(
  document: PlanningDocument,
  candidates: readonly DiagramConversionCandidate[],
  invalid: readonly DiagramConversionInvalid[],
  keptEdges: DiagramKeptEdge[],
): DiagramIncidentMapping[] {
  const convertedEdgeIds = new Map(
    candidates
      .filter((candidate) => candidate.kind === "diagram-edge")
      .map((candidate) => [
        (candidate as DiagramEdgeConversionCandidate).relationshipId,
        candidate,
      ]),
  );
  const invalidIds = new Set(invalid.map((entry) => entry.elementId));
  const keptById = new Map(keptEdges.map((edge) => [edge.relationshipId, edge]));
  const incidents: DiagramIncidentMapping[] = [];
  for (const candidate of candidates) {
    if (candidate.kind !== "diagram-node") continue;
    const incidentRelationships: DiagramIncidentEdge[] = [];
    for (const relationship of Object.values(document.relationships)) {
      if (
        relationship.sourceId !== candidate.entityId &&
        relationship.targetId !== candidate.entityId
      )
        continue;
      const converted = convertedEdgeIds.get(relationship.id);
      if (converted) {
        incidentRelationships.push({
          relationshipId: relationship.id,
          disposition: "converted",
          edgeKind: converted.edgeKind,
          fromEntityId: relationship.sourceId,
          toEntityId: relationship.targetId,
        });
        continue;
      }
      const endpointsExist =
        document.entities[relationship.sourceId] !== undefined &&
        document.entities[relationship.targetId] !== undefined;
      if (invalidIds.has(relationship.id) || !endpointsExist) {
        incidentRelationships.push({
          relationshipId: relationship.id,
          disposition: "unconvertible",
          rawType: relationship.type,
          fromEntityId: relationship.sourceId,
          toEntityId: relationship.targetId,
        });
        continue;
      }
      if (!keptById.has(relationship.id)) {
        const kept: DiagramKeptEdge = {
          relationshipId: relationship.id,
          kind: "other",
          rawType: relationship.type,
          fromEntityId: relationship.sourceId,
          toEntityId: relationship.targetId,
          properties: { ...relationship.properties },
        };
        keptEdges.push(kept);
        keptById.set(kept.relationshipId, kept);
      }
      incidentRelationships.push({
        relationshipId: relationship.id,
        disposition: "kept",
        rawType: relationship.type,
        fromEntityId: relationship.sourceId,
        toEntityId: relationship.targetId,
      });
    }
    incidents.push({ entityId: candidate.entityId, relationships: incidentRelationships });
  }
  return incidents;
}
