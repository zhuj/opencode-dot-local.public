import { type PoolMembership, poolMemberships } from "../subsystems/bpmn/membership.ts";
import { createContext } from "../subsystems/bpmn/model-context.ts";
import { validateBpmn } from "../subsystems/bpmn/validation.ts";
import { DomainError, type ModelDocument, type Operation, type Profile } from "./contracts.js";

export interface PoolMembershipPlan {
  operations: Operation[];
  affectedIds: string[];
  memberships: PoolMembership[];
}

/** Build a single final-state edit. The normal model writer supplies revision/source guards. */
export function planPoolMembership(
  document: ModelDocument,
  profile: Profile,
  input: { memberIds: readonly string[]; poolId: string | null },
): PoolMembershipPlan {
  const context = createContext(document, profile),
    types = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const selected = new Set(input.memberIds);
  if (!selected.size) throw new DomainError("BPMN_MEMBERS_REQUIRED", "Select BPMN members first.");
  for (const id of selected) {
    const entity = context.entities.get(id),
      type = entity && types.get(entity.type);
    if (!entity || !type?.properties?.participantId)
      throw new DomainError(
        "BPMN_MEMBER_TYPE",
        "Only BPMN elements with declared scope fields can change pool membership.",
        [],
        400,
      );
  }
  const pool = input.poolId ? context.entities.get(input.poolId) : undefined;
  if (input.poolId && (!pool || context.kind(pool) !== "participant"))
    throw new DomainError(
      "BPMN_POOL_NOT_FOUND",
      "Choose an existing BPMN Participant / Pool.",
      [],
      404,
    );
  const processId = pool && context.references.get(pool.id)?.processId;
  if (pool && !processId)
    throw new DomainError(
      "BPMN_EXTERNAL_POOL",
      "This external pool has no process. Assign its top-level Process before adding execution members.",
      [],
      409,
    );

  // Moving an activity/sub-process also updates its attached boundary events and descendants.
  // The returned affectedIds makes that complete change visible before it is submitted.
  const affected = new Set(selected);
  let changed = true;
  while (changed) {
    changed = false;
    for (const entity of context.entities.values()) {
      if (affected.has(entity.id)) continue;
      const refs = context.references.get(entity.id) ?? {};
      if (
        (refs.activityId && affected.has(refs.activityId)) ||
        (refs.processId && affected.has(refs.processId)) ||
        (refs.laneId && affected.has(refs.laneId))
      ) {
        affected.add(entity.id);
        changed = true;
      }
    }
  }
  const candidate = structuredClone(document),
    operations: Operation[] = [];
  for (const id of affected) {
    const original = document.entities[id],
      entity = candidate.entities[id];
    if (!original || !entity) continue;
    const type = types.get(original.type);
    if (!type?.properties?.participantId) continue;
    const refs = context.references.get(id) ?? {};
    const properties: Record<string, string> = {};
    const unsetProperties: string[] = [];
    const assign = (field: string, value: string | undefined) => {
      if (!type.properties?.[field]) return;
      if (value === undefined) {
        if (Object.hasOwn(entity.properties, field)) {
          delete entity.properties[field];
          unsetProperties.push(field);
        }
      } else if (entity.properties[field] !== value) {
        entity.properties[field] = value;
        properties[field] = value;
      }
    };
    // Keep an explicitly moved nested parent; otherwise reparent to the pool's process.
    const previousProcess = refs.processId ?? context.scopes.get(id)?.processId;
    assign(
      "processId",
      previousProcess && affected.has(previousProcess) ? previousProcess : processId,
    );
    assign("participantId", pool?.id);
    if (refs.laneId && !affected.has(refs.laneId)) {
      const lanePool = context.scopes.get(refs.laneId)?.participantId;
      if (!pool || lanePool !== pool.id) assign("laneId", undefined);
    }
    if (Object.keys(properties).length || unsetProperties.length)
      operations.push({
        kind: "updateEntity",
        entityId: id,
        properties,
        ...(unsetProperties.length ? { unsetProperties } : {}),
      });
  }
  const diagnostics = validateBpmn(candidate, profile).filter(
    (issue) => issue.severity === "error",
  );
  if (diagnostics[0])
    throw new DomainError("BPMN_MEMBERSHIP_INVALID", diagnostics[0].message, diagnostics, 409);
  const memberships = poolMemberships(candidate, profile);
  const unresolved = memberships.find(
    (row) => selected.has(row.memberId) && (row.poolId ?? null) !== input.poolId,
  );
  if (unresolved)
    throw new DomainError(
      "BPMN_INHERITED_MEMBERSHIP",
      "The element still inherits a different pool through its attached activity or process. Move the owning activity/scope with it.",
      [],
      409,
    );
  return { operations, affectedIds: [...affected], memberships };
}
