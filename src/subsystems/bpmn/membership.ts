import { createContext, type ModelDocument, type Profile } from "./model-context.ts";

export interface PoolMembership {
  memberId: string;
  poolId?: string;
  processId?: string;
  basis: "direct" | "lane" | "activity" | "process" | "unassigned" | "ambiguous";
  sourceFields: { entityId: string; field: string; targetId: string }[];
}

/** A read projection of the owner's references, never an independently authored edge. */
export function poolMemberships(document: ModelDocument, profile: Profile): PoolMembership[] {
  const context = createContext(document, profile);
  return [...context.entities.values()]
    .filter((entity) => {
      const type = profile.nodeTypes.find((type) => type.id === entity.type);
      return !!type?.properties?.participantId;
    })
    .map<PoolMembership>((entity) => {
      const refs = context.references.get(entity.id) ?? {},
        scope = context.scopes.get(entity.id);
      const fields: PoolMembership["sourceFields"] = [];
      const visited = new Set<string>();
      const explain = (id: string) => {
        if (visited.has(id)) return;
        visited.add(id);
        const references = context.references.get(id) ?? {};
        for (const field of ["participantId", "laneId", "activityId", "processId"] as const) {
          const targetId = references[field];
          if (!targetId) continue;
          fields.push({ entityId: id, field, targetId });
          if (field !== "participantId") explain(targetId);
        }
      };
      explain(entity.id);
      if (scope?.participantId) {
        const process = context.references.get(scope.participantId)?.processId;
        if (
          process &&
          !fields.some(
            (field) => field.entityId === scope.participantId && field.field === "processId",
          )
        )
          fields.push({ entityId: scope.participantId, field: "processId", targetId: process });
      }
      return {
        memberId: entity.id,
        ...(scope?.participantId ? { poolId: scope.participantId } : {}),
        ...(scope?.processId ? { processId: scope.processId } : {}),
        sourceFields: fields,
        basis: context.ambiguousParticipants.has(entity.id)
          ? "ambiguous"
          : !scope?.participantId
            ? "unassigned"
            : refs.participantId
              ? "direct"
              : refs.laneId
                ? "lane"
                : refs.activityId
                  ? "activity"
                  : "process",
      };
    });
}
