import { Schema } from "effect";
import type { SourceGraphSnapshot } from "../../lib/source-graph.ts";
import { canonicalObjectType } from "../../subsystems/domain-objects/storage.ts";
import { WorkIntentReferencesSchema } from "../../subsystems/workflows/contracts.ts";
import type { Diagnostic, Entity, Profile, Relationship } from "../contracts.js";
import { relationObjectId } from "../relation-object-identity.js";
import { viewReferenceId } from "../view-references.js";
import { nativeEdgeId, nativeId } from "./source-identities.js";

/** Read projection of native slots, never an independently writable implementation edge. */
export function projectWorkRelations(input: {
  graph: SourceGraphSnapshot;
  modelId: string;
  profile: Profile;
  entities: Record<string, Entity>;
  relationships: Record<string, Relationship>;
}): { entities: Entity[]; relationships: Relationship[]; issues: Diagnostic[] } {
  const { graph, modelId, profile, entities, relationships } = input;
  const result: { entities: Entity[]; relationships: Relationship[]; issues: Diagnostic[] } = {
    entities: [],
    relationships: [],
    issues: [],
  };
  const issue = (id: string, message: string) =>
    result.issues.push({
      code: "WORK_REFERENCE_UNAVAILABLE",
      severity: "warning",
      message,
      elementIds: [id],
    });
  const types = new Map(
    profile.edgeTypes
      .filter((type) => type.systemId === "integration")
      .map((type) => [type.localTypeId, type.id]),
  );
  const viewType = profile.nodeTypes.find((type) => type.special === "view");
  for (const node of graph.nodes) {
    if (node.type !== "work_item" || node.partial) continue;
    const sourceId = nativeId(node.type, node.id);
    const source = entities[sourceId],
      sourceType = profile.nodeTypes.find((type) => type.id === source?.type);
    if (
      !source ||
      sourceType?.sourceKind !== "dot-local" ||
      sourceType.systemId !== "progress" ||
      sourceType.localTypeId !== "work_item"
    )
      continue;
    const add = (
      role: string,
      field: string,
      targetType: string,
      targetId: string,
      target: string,
      properties: Relationship["properties"] = {},
    ) => {
      const type = types.get(role);
      if (!type) return;
      result.relationships.push({
        id: nativeEdgeId(node.type, node.id, field, targetType, targetId),
        type,
        sourceId,
        targetId: target,
        properties,
      });
    };
    const raw = node.header.intentRefs;
    if (raw !== undefined && !Schema.is(WorkIntentReferencesSchema)(raw))
      issue(sourceId, "Intent references are invalid; repair the canonical work source.");
    else
      for (const ref of (raw ?? []) as typeof WorkIntentReferencesSchema.Type) {
        let target: string | undefined;
        if (ref.target.type.startsWith("node:")) {
          const candidate = entities[ref.target.id];
          if (
            ref.target.modelId === modelId &&
            candidate &&
            canonicalObjectType("entity", candidate, profile) === ref.target.type.slice(5)
          )
            target = candidate.id;
          else if (
            ref.target.modelId === modelId &&
            ref.target.type === "node:universal:relation"
          ) {
            const backing = Object.values(relationships).find(
              (edge) => relationObjectId(edge.id) === ref.target.id,
            );
            if (backing) target = relationObjectId(backing.id);
          }
        } else if (ref.target.type.startsWith("edge:")) {
          const candidate = relationships[ref.target.id];
          if (
            ref.target.modelId === modelId &&
            candidate &&
            canonicalObjectType("relationship", candidate, profile) === ref.target.type.slice(5)
          )
            target = relationObjectId(candidate.id);
        } else if (ref.target.type === "view" && ref.target.modelId && viewType) {
          target = viewReferenceId(ref.target.modelId, ref.target.id);
          if (!entities[target] && !result.entities.some((entity) => entity.id === target))
            result.entities.push({
              id: target,
              type: viewType.id,
              label: ref.target.id,
              properties: { modelId: ref.target.modelId, viewId: ref.target.id },
            });
        } else {
          const candidate = nativeId(ref.target.type, ref.target.id.toLowerCase());
          if (entities[candidate] && entities[candidate].properties.sourcePartial !== true)
            target = candidate;
        }
        // Local ID equality does not prove shared ownership across model scopes.
        // External node/edge targets stay in the native source; only addressed view
        // pointers can be projected here without importing or conflating an owner.
        if (!target) {
          issue(
            sourceId,
            `Intent ${ref.id} has no resolved ${ref.target.type}/${ref.target.id} in this model's source observation${ref.target.modelId && ref.target.modelId !== modelId ? " (cross-model target)" : ""}.`,
          );
          continue;
        }
        add(
          ref.role,
          `intentRefs.${ref.id}`,
          ref.target.type,
          ref.target.id,
          target,
          ref.expectedChecksum ? { expectedChecksum: ref.expectedChecksum } : {},
        );
      }
    const task = node.header.task;
    if (!task || typeof task !== "object" || Array.isArray(task)) continue;
    const data = task as Record<string, unknown>;
    for (const [field, role, type] of [
      ["queueId", "queued-in", "task_queue"],
      ["requiresToFinish", "requires-to-finish", "work_item"],
      ["relatesTo", "related-work", "work_item"],
    ] as const) {
      const raw = data[field],
        ids = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
      for (const id of ids) {
        if (typeof id !== "string") continue;
        const target = nativeId(type, id.toLowerCase());
        if (!entities[target]) {
          issue(sourceId, `task.${field} refers to unavailable ${type}/${id}.`);
          continue;
        }
        add(role, `task.${field}`, type, id, target);
      }
    }
  }
  return result;
}
