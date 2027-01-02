import {
  estimationEdgeType,
  estimationKind,
  estimationNodeType,
  readThreePointEstimate,
  type ThreePointEstimate,
} from "../subsystems/estimation/model.ts";
import type {
  EstimationEdgeKind,
  EstimationNodeKind,
} from "../subsystems/estimation/vocabulary.ts";
import {
  DomainError,
  type ModelDocument,
  type Operation,
  type Profile,
  type Properties,
} from "./contracts.js";
import { type EstimationBranchSide, withEstimationBranchSide } from "./estimation-view.js";
import { estimationViewType } from "./packs/estimation.js";
import { ALL_VIEW_ID } from "./packs/view-types.js";

function fail(message: string, ...ids: string[]): never {
  throw new DomainError(
    "ESTIMATION_INVALID_OPERATION",
    message,
    [{ code: "ESTIMATION_INVALID_OPERATION", severity: "error", message, elementIds: ids }],
    422,
  );
}
function requireType(profile: Profile, kind: EstimationNodeKind): string {
  const type = estimationNodeType(profile, kind);
  if (!type) fail("The estimation notation is unavailable in this model.");
  return type;
}
function requireEdgeType(profile: Profile, kind: EstimationEdgeKind): string {
  const type = estimationEdgeType(profile, kind);
  if (!type) fail("The estimation relationship type is unavailable in this model.");
  return type;
}
function requireNode(document: ModelDocument, profile: Profile, id: string) {
  const node = document.entities[id];
  const kind =
    node &&
    estimationKind(
      profile.nodeTypes.find((type) => type.id === node.type),
      profile.id,
    );
  if (!node || !kind) fail("Select an existing estimation node.", id);
  return { node, kind };
}
function hierarchy(document: ModelDocument, profile: Profile) {
  const type = requireEdgeType(profile, "parent-of");
  return Object.values(document.relationships).filter((edge) => edge.type === type);
}
const compareId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const siblingOrder = (properties: Properties) =>
  typeof properties.order === "number" ? properties.order : 0;
function include(
  viewId: string | undefined,
  entityIds: string[],
  relationshipIds: string[] = [],
): Operation[] {
  return viewId && viewId !== ALL_VIEW_ID
    ? [
        {
          kind: "includeObjects",
          viewId,
          entityIds,
          ...(relationshipIds.length ? { relationshipIds } : {}),
          includeRelations: true,
        },
      ]
    : [];
}

export interface EstimationCreateInput {
  rootId: string;
  label: string;
  viewId: string;
  viewName?: string;
}
/** One guarded batch creates the root and its tree view inside an existing model. */
export function estimationCreateOperations(
  document: ModelDocument,
  profile: Profile,
  input: EstimationCreateInput,
): Operation[] {
  if (
    document.entities[input.rootId] ||
    document.relationships[input.rootId] ||
    document.views[input.viewId]
  )
    fail("The requested root or view ID is already in use.", input.rootId, input.viewId);
  const viewTypeId = estimationViewType(profile);
  if (!viewTypeId) fail("The estimation view type is unavailable.");
  return [
    {
      kind: "createEntity",
      entity: {
        id: input.rootId,
        type: requireType(profile, "root"),
        label: input.label,
        properties: {},
      },
    },
    { kind: "createView", viewId: input.viewId, name: input.viewName ?? input.label, viewTypeId },
    ...include(input.viewId, [input.rootId]),
  ];
}

export interface EstimationAddInput {
  id: string;
  kind: EstimationNodeKind;
  label: string;
  parentId?: string;
  relationshipId?: string;
  properties?: Properties;
  viewId?: string;
  beforeId?: string;
  afterId?: string;
  branchSide?: EstimationBranchSide;
}
export function estimationAddNodeOperations(
  document: ModelDocument,
  profile: Profile,
  input: EstimationAddInput,
): Operation[] {
  if (document.entities[input.id] || document.relationships[input.id])
    fail("The requested node ID is already in use.", input.id);
  if (input.beforeId && input.afterId) fail("Specify beforeId or afterId, not both.");
  const { side: legacySide, ...properties } = input.properties ?? {};
  const finish = (operations: Operation[]) =>
    withEstimationBranchSide(document, profile, operations, {
      nodeId: input.id,
      viewId: input.viewId,
      branchSide: input.branchSide ?? legacySide,
    });
  const operations: Operation[] = [
    {
      kind: "createEntity",
      entity: {
        id: input.id,
        type: requireType(profile, input.kind),
        label: input.label,
        properties,
      },
    },
  ];
  if (!input.parentId) {
    if (input.beforeId || input.afterId) fail("Sibling insertion needs a parent.");
    return finish([...operations, ...include(input.viewId, [input.id])]);
  }
  const { kind } = requireNode(document, profile, input.parentId);
  if ((kind === "estimate" && input.kind !== "note") || kind === "note" || input.kind === "root")
    fail(
      "Estimates can contain notes only; notes are leaves and roots cannot have parents.",
      input.parentId,
      input.id,
    );
  if (!input.relationshipId) fail("A relationshipId is required when adding a child.");
  // Insertion needs only the selected parent's edges, not cloned nodes, paths, or rollups.
  const siblingEdges = hierarchy(document, profile)
    .filter((edge) => edge.sourceId === input.parentId)
    .sort(
      (a, b) =>
        siblingOrder(a.properties) - siblingOrder(b.properties) ||
        compareId(a.targetId, b.targetId),
    );
  const siblings = siblingEdges.map((edge) => edge.targetId);
  const relative = input.beforeId ?? input.afterId;
  const index = relative ? siblings.indexOf(relative) : siblings.length;
  if (relative && index < 0)
    fail("The relative sibling does not belong to the selected parent.", relative, input.parentId);
  const position = index + (input.afterId ? 1 : 0);
  const ordered = [...siblings];
  ordered.splice(position, 0, input.id);
  const edges = new Map(siblingEdges.map((edge) => [edge.targetId, edge]));
  for (const [order, id] of ordered.entries()) {
    if (id === input.id) continue;
    const edge = edges.get(id)!;
    if (edge.properties.order !== order)
      operations.push({
        kind: "updateRelationship",
        relationshipId: edge.id,
        properties: { order },
      });
  }
  operations.push({
    kind: "createRelationship",
    relationship: {
      id: input.relationshipId,
      type: requireEdgeType(profile, "parent-of"),
      sourceId: input.parentId,
      targetId: input.id,
      properties: { order: position },
    },
  });
  return finish([
    ...operations,
    ...include(input.viewId, [input.parentId, input.id], [input.relationshipId]),
  ]);
}

export function estimationSetEstimateOperations(
  document: ModelDocument,
  profile: Profile,
  nodeId: string,
  points: ThreePointEstimate | null,
): Operation[] {
  if (requireNode(document, profile, nodeId).kind !== "estimate")
    fail("Story points belong to an estimate node.", nodeId);
  if (
    points !== null &&
    !readThreePointEstimate({ id: nodeId, type: "estimate", label: "", properties: { ...points } })
  )
    fail("Set all three finite values with 0 ≤ optimistic ≤ most likely ≤ pessimistic.", nodeId);
  return [
    points === null
      ? {
          kind: "updateEntity",
          entityId: nodeId,
          unsetProperties: ["optimistic", "mostLikely", "pessimistic"],
        }
      : { kind: "updateEntity", entityId: nodeId, properties: { ...points } },
  ];
}

export function estimationUpdateNodeOperations(
  document: ModelDocument,
  profile: Profile,
  input: {
    nodeId: string;
    label?: string;
    properties?: Properties;
    unsetProperties?: string[];
    viewId?: string;
    branchSide?: EstimationBranchSide;
  },
): Operation[] {
  requireNode(document, profile, input.nodeId);
  const { nodeId, viewId, branchSide, properties, ...changes } = input;
  const { side: legacySide, ...sourceProperties } = properties ?? {};
  const update = {
    ...changes,
    ...(Object.keys(sourceProperties).length ? { properties: sourceProperties } : {}),
  };
  if (!Object.keys(update).length && branchSide === undefined && legacySide === undefined)
    fail("Supply a label, property update, or a branch side with its viewId.", nodeId);
  const operations: Operation[] = Object.keys(update).length
    ? [{ kind: "updateEntity", entityId: nodeId, ...update }]
    : [];
  return withEstimationBranchSide(document, profile, operations, {
    nodeId,
    viewId,
    branchSide: branchSide ?? legacySide,
  });
}

export interface EstimationReparentInput {
  nodeId: string;
  parentId: string;
  relationshipId?: string;
  viewId?: string;
}
export function estimationReparentOperations(
  document: ModelDocument,
  profile: Profile,
  input: EstimationReparentInput,
): Operation[] {
  const child = requireNode(document, profile, input.nodeId);
  const parent = requireNode(document, profile, input.parentId);
  if (
    child.kind === "root" ||
    parent.kind === "note" ||
    (parent.kind === "estimate" && child.kind !== "note")
  )
    fail(
      "Roots cannot be reparented, notes cannot contain children, and estimates may contain notes only.",
      input.nodeId,
      input.parentId,
    );
  const edges = hierarchy(document, profile);
  const parents = new Map<string, string[]>();
  for (const edge of edges) {
    const bucket = parents.get(edge.targetId) ?? [];
    bucket.push(edge.sourceId);
    parents.set(edge.targetId, bucket);
  }
  // Following parents is enough to reject descendant targets and remains bounded on malformed cycles.
  const ancestors = [input.parentId];
  const visited = new Set<string>();
  while (ancestors.length) {
    const id = ancestors.pop()!;
    if (id === input.nodeId)
      fail(
        "A node cannot move under itself or one of its descendants.",
        input.nodeId,
        input.parentId,
      );
    if (visited.has(id)) continue;
    visited.add(id);
    ancestors.push(...(parents.get(id) ?? []));
  }
  const current = edges.find((edge) => edge.targetId === input.nodeId);
  if (current?.sourceId === input.parentId) return [];
  const edgeId = current?.id ?? input.relationshipId;
  if (!edgeId) fail("A relationshipId is required to attach an unparented node.", input.nodeId);
  let maxOrder = -1;
  for (const edge of edges)
    if (edge.sourceId === input.parentId)
      maxOrder = Math.max(maxOrder, siblingOrder(edge.properties));
  if (!Number.isSafeInteger(maxOrder + 1))
    fail("Reorder the destination siblings before appending another node.", input.parentId);
  const operation: Operation = current
    ? {
        kind: "updateRelationship",
        relationshipId: current.id,
        sourceId: input.parentId,
        properties: { order: maxOrder + 1 },
      }
    : {
        kind: "createRelationship",
        relationship: {
          id: edgeId,
          type: requireEdgeType(profile, "parent-of"),
          sourceId: input.parentId,
          targetId: input.nodeId,
          properties: { order: maxOrder + 1 },
        },
      };
  return [operation, ...include(input.viewId, [input.parentId, input.nodeId], [edgeId])];
}

export function estimationReorderOperations(
  document: ModelDocument,
  profile: Profile,
  input: { parentId: string; childIds: readonly string[] },
): Operation[] {
  requireNode(document, profile, input.parentId);
  const edges = hierarchy(document, profile).filter((edge) => edge.sourceId === input.parentId);
  const byChild = new Map(edges.map((edge) => [edge.targetId, edge]));
  if (
    input.childIds.length !== edges.length ||
    new Set(input.childIds).size !== edges.length ||
    input.childIds.some((id) => !byChild.has(id))
  )
    fail("Reordering must name every child of this parent exactly once.", input.parentId);
  return input.childIds.flatMap((id, order) => {
    const edge = byChild.get(id)!;
    return edge.properties.order === order
      ? []
      : [{ kind: "updateRelationship" as const, relationshipId: edge.id, properties: { order } }];
  });
}

export function estimationLinkOperations(
  document: ModelDocument,
  profile: Profile,
  input: {
    id: string;
    kind: Exclude<EstimationEdgeKind, "parent-of">;
    sourceId: string;
    targetId: string;
    label?: string;
    viewId?: string;
  },
): Operation[] {
  requireNode(document, profile, input.sourceId);
  requireNode(document, profile, input.targetId);
  if (input.sourceId === input.targetId)
    fail("A cross-link needs two different nodes.", input.sourceId);
  const { viewId, kind, ...edge } = input;
  return [
    {
      kind: "createRelationship",
      relationship: { ...edge, type: requireEdgeType(profile, kind), properties: {} },
    },
    ...include(viewId, [input.sourceId, input.targetId], [input.id]),
  ];
}
