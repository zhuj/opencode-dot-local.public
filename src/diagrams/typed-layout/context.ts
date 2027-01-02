import { DomainError, type ModelDocument, type Profile } from "../contracts.js";
import { dotLocalTypeOrigin } from "../dot-local/catalog.js";
import { projectView } from "../projections.js";
import type { TypedLayoutContext } from "./contracts.js";

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function typedLayoutContext(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
): TypedLayoutContext {
  const view = projectView(document, profile, viewId);
  const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const origin = (type: { systemId?: string; localTypeId?: string; id: string }) => {
    let systemId = type.systemId ?? profile.id;
    const typeId = type.localTypeId ?? type.id;
    if (systemId === "dot-local") systemId = dotLocalTypeOrigin(typeId).systemId ?? systemId;
    if (systemId === "safe-core" || systemId === "safe-ai") systemId = "safe";
    return { systemId, typeId };
  };
  const nodes = Object.values(view.nodes)
    .sort((a, b) => compare(a.id, b.id))
    .map((occurrence) => {
      const entity = document.entities[occurrence.entityId],
        type = entity && nodeTypes.get(entity.type);
      if (!entity || !type)
        throw new DomainError(
          "TYPED_LAYOUT_OBJECT",
          `Node ${occurrence.id} has no available type.`,
        );
      return { id: occurrence.id, occurrence, entity, type, ...origin(type) };
    });
  const edges = Object.values(view.edges)
    .sort((a, b) => compare(a.id, b.id))
    .map((occurrence) => {
      const relationship = document.relationships[occurrence.relationshipId],
        type = relationship && edgeTypes.get(relationship.type);
      if (!relationship || !type)
        throw new DomainError(
          "TYPED_LAYOUT_OBJECT",
          `Relationship ${occurrence.id} has no available type.`,
        );
      return {
        id: occurrence.id,
        occurrence,
        relationship,
        type,
        ...origin(type),
        source: occurrence.sourceOccurrenceId,
        target: occurrence.targetOccurrenceId,
      };
    });
  return { document, profile, view, nodes, edges };
}
