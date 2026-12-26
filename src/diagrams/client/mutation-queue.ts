import type { ModelSnapshot, Operation } from "../contracts.js";
import { ALL_VIEW_ID } from "../packs/view-types.js";

/** Serial durable writes, independent of the immediately rendered pending layer. */
export class MutationQueue {
  private readonly lanes = new Map<string, { tail: Promise<void>; pending: number }>();
  constructor(private readonly limit = 64) {}
  get size(): number {
    return [...this.lanes.values()].reduce((sum, lane) => sum + lane.pending, 0);
  }
  async idle(id: string): Promise<void> {
    // A receipt's completion hooks can admit the next dependent write after the
    // current lane is removed. Observe an empty microtask turn before returning.
    for (;;) {
      const lane = this.lanes.get(id);
      if (lane) await lane.tail;
      else {
        await Promise.resolve();
        if (!this.lanes.has(id)) return;
      }
    }
  }
  enqueue<T>(id: string, run: () => Promise<T>): Promise<T> {
    if (this.size >= this.limit)
      return Promise.reject(new Error("The edit queue is full. Wait for pending saves to finish."));
    let lane = this.lanes.get(id);
    if (!lane) {
      lane = { tail: Promise.resolve(), pending: 0 };
      this.lanes.set(id, lane);
    }
    const owned = lane;
    owned.pending++;
    const result = owned.tail.then(run);
    const settled = result.then(
      () => undefined,
      () => undefined,
    );
    owned.tail = settled;
    void settled.then(() => {
      owned.pending--;
      if (!owned.pending && this.lanes.get(id) === owned) this.lanes.delete(id);
    });
    return result;
  }
}

const equal = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Rebase only when the user's touched values/deletion closure remain unchanged.
 * This does not retry an unknown outcome or weaken the server's source guards. */
export function canRebaseQueuedOperations(
  base: ModelSnapshot,
  latest: ModelSnapshot,
  operations: readonly Operation[],
): boolean {
  if (base.document.id !== latest.document.id) return false;
  if (base.document === latest.document) return true;
  const before = base.document,
    after = latest.document;
  if (
    !equal(before.profile, after.profile) ||
    !equal(before.systems, after.systems) ||
    !equal(before.flexCardTypes, after.flexCardTypes)
  )
    return false;
  const created = new Set(
    operations.flatMap((op) => (op.kind === "createEntity" ? [op.entity.id] : [])),
  );
  const relationships = new Set(
    operations.flatMap((op) => (op.kind === "createRelationship" ? [op.relationship.id] : [])),
  );
  const newViews = new Set(
    operations.flatMap((op) => (op.kind === "createView" ? [op.viewId] : [])),
  );
  const entityExists = (id: string) =>
    created.has(id) ||
    (!!after.entities[id] &&
      (!before.entities[id] || before.entities[id].type === after.entities[id].type));
  const viewExists = (id: string) =>
    id === ALL_VIEW_ID ||
    newViews.has(id) ||
    (!!before.views[id] &&
      !!after.views[id] &&
      before.views[id].viewTypeId === after.views[id].viewTypeId &&
      equal(before.views[id].sources, after.views[id].sources));
  const adjacency = (model: typeof before, id: string) =>
    Object.values(model.relationships)
      .filter((edge) => edge.sourceId === id || edge.targetId === id)
      .sort((a, b) => a.id.localeCompare(b.id));
  for (const op of operations) {
    if (op.kind === "createEntity") {
      if (after.entities[op.entity.id]) return false;
    } else if (op.kind === "createRelationship") {
      if (
        after.relationships[op.relationship.id] ||
        !entityExists(op.relationship.sourceId) ||
        !entityExists(op.relationship.targetId)
      )
        return false;
    } else if (op.kind === "updateEntity" || op.kind === "updateRelationship") {
      const left =
        op.kind === "updateEntity"
          ? before.entities[op.entityId]
          : before.relationships[op.relationshipId];
      const right =
        op.kind === "updateEntity"
          ? after.entities[op.entityId]
          : after.relationships[op.relationshipId];
      if (!left || !right || left.type !== right.type) return false;
      for (const key of Object.keys(op)) {
        if (["kind", "entityId", "relationshipId"].includes(key)) continue;
        if (key === "properties" || key === "unsetProperties") {
          for (const property of [
            ...Object.keys(op.properties ?? {}),
            ...(op.unsetProperties ?? []),
          ])
            if (!equal(left.properties[property], right.properties[property])) return false;
        } else if (!equal(Reflect.get(left, key), Reflect.get(right, key))) return false;
      }
    } else if (op.kind === "deleteEntity") {
      if (
        !before.entities[op.entityId] ||
        !equal(before.entities[op.entityId], after.entities[op.entityId]) ||
        !equal(adjacency(before, op.entityId), adjacency(after, op.entityId))
      )
        return false;
    } else if (op.kind === "deleteRelationship") {
      if (
        !before.relationships[op.relationshipId] ||
        !equal(before.relationships[op.relationshipId], after.relationships[op.relationshipId])
      )
        return false;
    } else if (op.kind === "setEntityPorts") {
      if (!equal(before.entities[op.entityId], after.entities[op.entityId])) return false;
    } else if (op.kind === "createView") {
      if (after.views[op.viewId] || (op.parentViewId && !viewExists(op.parentViewId))) return false;
    } else if (op.kind === "includeObjects") {
      if (
        !viewExists(op.viewId) ||
        op.entityIds?.some((id) => !entityExists(id)) ||
        op.relationshipIds?.some((id) => !relationships.has(id) && !after.relationships[id])
      )
        return false;
    } else if (op.kind === "addNodeOccurrence") {
      if (
        !viewExists(op.viewId) ||
        after.views[op.viewId]?.nodes[op.occurrence.id] ||
        !entityExists(op.occurrence.entityId)
      )
        return false;
    } else if (op.kind === "addEdgeOccurrence") {
      if (
        !viewExists(op.viewId) ||
        after.views[op.viewId]?.edges[op.occurrence.id] ||
        (!relationships.has(op.occurrence.relationshipId) &&
          !after.relationships[op.occurrence.relationshipId])
      )
        return false;
    } else if (
      op.kind === "updateNodeOccurrence" &&
      op.viewId === ALL_VIEW_ID &&
      created.has(op.occurrenceId)
    ) {
      // A placement in the same changeset as a new stable-ID entity.
    } else if (
      op.kind === "updateNodeOccurrence" ||
      op.kind === "updateEdgeOccurrence" ||
      op.kind === "removeOccurrence"
    ) {
      if (!viewExists(op.viewId)) return false;
      const left = op.viewId === ALL_VIEW_ID ? before.allLayout : before.views[op.viewId];
      const right = op.viewId === ALL_VIEW_ID ? after.allLayout : after.views[op.viewId];
      if (
        !equal(left?.nodes[op.occurrenceId], right?.nodes[op.occurrenceId]) ||
        !equal(left?.edges[op.occurrenceId], right?.edges[op.occurrenceId])
      )
        return false;
    } else {
      // Whole-view/source/schema edits need their exact displayed snapshot.
      return false;
    }
  }
  return true;
}
