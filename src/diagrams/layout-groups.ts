import { viewGroupFrames } from "./container-presentation.js";
import type { Bounds, DiagramDisplayOptions, ModelDocument, Profile } from "./contracts.js";
import { projectView } from "./projections.js";

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const boundsOf = ({ x, y, width, height }: Bounds): Bounds => ({ x, y, width, height });
export const groupEncloses = (outer: Bounds, inner: Bounds, tolerance = 0.002): boolean =>
  inner.x >= outer.x - tolerance &&
  inner.y >= outer.y - tolerance &&
  inner.x + inner.width <= outer.x + outer.width + tolerance &&
  inner.y + inner.height <= outer.y + outer.height + tolerance;

export interface LayoutGroup {
  occurrenceId: string;
  entityId: string;
  bounds: Bounds;
  contentBounds: Bounds;
  directMemberIds: readonly string[];
  memberIds: readonly string[];
}

export interface LayoutGroupRegion {
  /** Stable membership signature, including every owner of a shared member. */
  id: string;
  groupIds: readonly string[];
  nodeIds: readonly string[];
  /** Undefined is the ungrouped canvas; a zero-sized intersection cannot fit. */
  bounds?: Bounds;
}

export interface LayoutGroups {
  groups: ReadonlyMap<string, LayoutGroup>;
  fixedGroupIds: ReadonlySet<string>;
  memberGroupIds: ReadonlyMap<string, readonly string[]>;
  regions: readonly LayoutGroupRegion[];
  blockedNodeIds: ReadonlySet<string>;
  warnings: readonly string[];
  complete: boolean;
  workUnits: number;
}

/** Intersections retain all aggregation memberships instead of choosing an owner. */
export function intersectGroupBounds(bounds: readonly Bounds[]): Bounds | undefined {
  if (!bounds.length) return;
  const x = Math.max(...bounds.map((value) => value.x)),
    y = Math.max(...bounds.map((value) => value.y));
  const right = Math.min(...bounds.map((value) => value.x + value.width));
  const bottom = Math.min(...bounds.map((value) => value.y + value.height));
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
}

/** Freeze original appearance pairing before a planner moves any member.
 * Canonical source facts remain authoritative. The shared frame projection may
 * additionally retain unowned geometric contents of a native group shell; that
 * is a view constraint only and is never written as source membership. */
export function resolveLayoutGroups(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  display?: DiagramDisplayOptions,
  controls: { workLimit?: number; check?(): void } = {},
): LayoutGroups {
  const view = projectView(document, profile, viewId),
    nodes = Object.values(view.nodes).sort((a, b) => compare(a.id, b.id));
  const groups = new Map<string, LayoutGroup>(),
    owners = new Map<string, Set<string>>();
  const blocked = new Set<string>(),
    warnings = new Set<string>();
  const workLimit = controls.workLimit ?? 8_000_000;
  if (!Number.isFinite(workLimit) || workLimit < 0)
    throw new RangeError("Group layout work limit must be finite and nonnegative.");
  let workUnits = 0,
    complete = true;
  const spend = (work = 1) => {
    const previous = workUnits;
    workUnits += work;
    if (workUnits > workLimit) {
      complete = false;
      return false;
    }
    if (Math.floor(workUnits / 256) > Math.floor(previous / 256)) controls.check?.();
    return true;
  };
  const addOwner = (member: string, owner: string) => {
    if (member === owner) return;
    const set = owners.get(member) ?? new Set<string>();
    set.add(owner);
    owners.set(member, set);
  };
  controls.check?.();
  // A regular process/hierarchy card is not a frame merely because it has
  // children. Match the renderer's actual original containment projection.
  const exhausted = new Error("Group membership exceeded its work limit.");
  let frames: ReturnType<typeof viewGroupFrames> = new Map();
  try {
    frames = viewGroupFrames(document, profile, view, display, undefined, {
      check: (work) => {
        if (!spend(work)) throw exhausted;
      },
    });
  } catch (error) {
    if (error !== exhausted) throw error;
  }
  for (const [id, frame] of frames) {
    groups.set(id, {
      occurrenceId: id,
      entityId: view.nodes[id].entityId,
      bounds: boundsOf(frame.bounds),
      contentBounds: boundsOf(frame.content),
      directMemberIds: [...frame.directMembers].sort(compare),
      memberIds: [],
    });
  }
  membership: for (const frame of frames.values())
    for (const member of frame.effectiveMembers) {
      if (!spend()) break membership;
      if (view.nodes[member]) addOwner(member, frame.occurrenceId);
    }
  const ancestors = new Map<string, readonly string[]>();
  ancestry: for (const node of nodes) {
    const found = new Set<string>(),
      pending = [...(owners.get(node.id) ?? [])].sort(compare);
    for (let index = 0; index < pending.length; index++) {
      if (!spend()) break ancestry;
      const owner = pending[index];
      if (found.has(owner)) continue;
      found.add(owner);
      for (const parent of [...(owners.get(owner) ?? [])].sort(compare))
        if (!found.has(parent)) pending.push(parent);
    }
    if (found.has(node.id)) {
      blocked.add(node.id);
      for (const id of found) blocked.add(id);
      warnings.add(
        `Cyclic group ownership involving ${node.id} cannot be arranged safely. Existing geometry was kept.`,
      );
    }
    ancestors.set(node.id, [...found].sort(compare));
  }
  if (!complete) {
    for (const node of nodes) blocked.add(node.id);
    warnings.add(
      "Group membership exceeded the bounded layout work limit. Existing geometry was kept.",
    );
  }
  for (const node of nodes)
    if ((ancestors.get(node.id) ?? []).some((id) => blocked.has(id))) blocked.add(node.id);
  const membersByGroup = new Map<string, string[]>();
  for (const node of nodes)
    for (const id of ancestors.get(node.id) ?? []) {
      const list = membersByGroup.get(id) ?? [];
      list.push(node.id);
      membersByGroup.set(id, list);
    }
  for (const [id, group] of groups)
    groups.set(id, { ...group, memberIds: membersByGroup.get(id) ?? [] });
  const regions = new Map<
    string,
    { id: string; groupIds: readonly string[]; nodeIds: string[]; bounds?: Bounds }
  >();
  for (const node of nodes) {
    if (groups.has(node.id)) continue; // Frames and nested boundaries never move.
    const groupIds = ancestors.get(node.id) ?? [],
      id = JSON.stringify(groupIds);
    let region = regions.get(id);
    if (!region) {
      region = {
        id,
        groupIds,
        nodeIds: [],
        bounds: intersectGroupBounds(groupIds.map((id) => groups.get(id)!.contentBounds)),
      };
      regions.set(id, region);
    }
    region.nodeIds.push(node.id);
  }
  return {
    groups,
    fixedGroupIds: new Set(groups.keys()),
    memberGroupIds: ancestors,
    regions: [...regions.values()].sort(
      (a, b) => b.groupIds.length - a.groupIds.length || compare(a.id, b.id),
    ),
    blockedNodeIds: blocked,
    warnings: [...warnings],
    complete,
    workUnits,
  };
}
