import type {
  EstimationCalculation,
  EstimationDiagnostic,
  EstimationDocument,
  EstimationEntity,
  EstimationProfile,
  EstimationRelationship,
  EstimationRollup,
  EstimationScope,
  EstimationTotals,
  EstimationTree,
  EstimationTreeNode,
  ThreePointEstimate,
} from "./contracts.ts";
import {
  type EstimationEdgeKind,
  type EstimationNodeKind,
  estimationKind,
  estimationRelationshipKind,
} from "./vocabulary.ts";

export type * from "./contracts.ts";
export { estimationKind, estimationRelationshipKind } from "./vocabulary.ts";

const pointKeys = ["optimistic", "mostLikely", "pessimistic"] as const;
const compareId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const error = (code: string, message: string, ...elementIds: string[]): EstimationDiagnostic => ({
  code,
  severity: "error",
  message,
  elementIds,
});

export function estimationNodeType(
  profile: EstimationProfile,
  kind: EstimationNodeKind,
): string | undefined {
  return profile.nodeTypes.find((type) => estimationKind(type, profile.id) === kind)?.id;
}

export function estimationEdgeType(
  profile: EstimationProfile,
  kind: EstimationEdgeKind,
): string | undefined {
  return profile.edgeTypes.find((type) => estimationRelationshipKind(type, profile.id) === kind)
    ?.id;
}

/** Missing triples stay missing. Partial, nonnumeric, unordered, or negative triples are invalid. */
export function readThreePointEstimate(entity: EstimationEntity): ThreePointEstimate | null {
  const values = pointKeys.map((key) => entity.properties[key]);
  if (values.every((value) => value === undefined)) return null;
  if (values.some((value) => typeof value !== "number" || !Number.isFinite(value) || value < 0))
    return null;
  const [optimistic, mostLikely, pessimistic] = values as [number, number, number];
  if (optimistic > mostLikely || mostLikely > pessimistic) return null;
  return { optimistic, mostLikely, pessimistic };
}

export function weightedEstimate(points: ThreePointEstimate): number {
  const numerator = points.optimistic + 4 * points.mostLikely + points.pessimistic;
  // Preserve ordinary spreadsheet arithmetic; rescale only when an intermediate would overflow.
  return Number.isFinite(numerator)
    ? numerator / 6
    : points.optimistic / 6 + points.mostLikely * (2 / 3) + points.pessimistic / 6;
}

/** Called by the shared graph validator, including ordinary graph and MCP writes. */
export function validateEstimation(
  document: Pick<EstimationDocument, "entities" | "relationships">,
  profile: EstimationProfile,
): EstimationDiagnostic[] {
  const types = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const diagnostics: EstimationDiagnostic[] = [];
  for (const node of Object.values(document.entities)) {
    const kind = estimationKind(types.get(node.type), profile.id);
    if (!kind) continue;
    if (
      kind === "estimate" &&
      pointKeys.some((key) => node.properties[key] !== undefined) &&
      !readThreePointEstimate(node)
    ) {
      diagnostics.push(
        error(
          "estimation_invalid_points",
          "Set all three finite story-point values together, with 0 ≤ optimistic ≤ most likely ≤ pessimistic, or omit all three.",
          node.id,
        ),
      );
    }
  }
  for (const edge of Object.values(document.relationships)) {
    if (estimationRelationshipKind(edgeTypes.get(edge.type), profile.id) !== "parent-of") continue;
    const order = edge.properties.order;
    if (
      order !== undefined &&
      (typeof order !== "number" || !Number.isSafeInteger(order) || order < 0)
    ) {
      diagnostics.push(
        error(
          "estimation_invalid_order",
          "Sibling order must be a nonnegative safe integer.",
          edge.id,
        ),
      );
    }
  }
  return diagnostics;
}

/** Stable semantic projection. View filtering, folding, and canvas coordinates are intentionally absent. */
export function buildEstimationTree(
  document: EstimationDocument,
  profile: EstimationProfile,
  scope: EstimationScope = {},
): EstimationTree {
  const types = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const nodes = new Map(
    Object.values(document.entities).flatMap((node) => {
      const kind = estimationKind(types.get(node.type), profile.id);
      return kind ? [[node.id, { node, kind }] as const] : [];
    }),
  );
  const diagnostics = validateEstimation(document, profile);
  const hierarchy: EstimationRelationship[] = [];
  const parent = new Map<string, EstimationRelationship>();
  const children = new Map<string, EstimationRelationship[]>();
  for (const edge of Object.values(document.relationships).sort((a, b) => compareId(a.id, b.id))) {
    if (estimationRelationshipKind(edgeTypes.get(edge.type), profile.id) !== "parent-of") continue;
    const source = nodes.get(edge.sourceId),
      target = nodes.get(edge.targetId);
    if (!source || !target) {
      diagnostics.push(
        error(
          "estimation_invalid_parent",
          "Estimation hierarchy endpoints must be estimation nodes.",
          edge.id,
          edge.sourceId,
          edge.targetId,
        ),
      );
      continue;
    }
    hierarchy.push(edge);
    const sourceKind = source.kind;
    if (
      sourceKind === "note" ||
      (sourceKind === "estimate" && target.kind !== "note") ||
      target.kind === "root"
    ) {
      diagnostics.push(
        error(
          "estimation_invalid_parent",
          "Notes cannot contain children, estimates may contain notes only, and a root cannot have a parent.",
          edge.id,
          edge.sourceId,
          edge.targetId,
        ),
      );
    }
    if (parent.has(edge.targetId)) {
      diagnostics.push(
        error(
          "estimation_multiple_parents",
          "An estimation node must have at most one parent.",
          edge.id,
          edge.targetId,
        ),
      );
      continue;
    }
    parent.set(edge.targetId, edge);
    const bucket = children.get(edge.sourceId) ?? [];
    bucket.push(edge);
    children.set(edge.sourceId, bucket);
  }
  const orderOf = (edge: EstimationRelationship) =>
    typeof edge.properties.order === "number" ? edge.properties.order : 0;
  for (const bucket of children.values())
    bucket.sort((a, b) => orderOf(a) - orderOf(b) || compareId(a.targetId, b.targetId));
  let roots = [...nodes.keys()].filter((id) => !parent.has(id)).sort(compareId);
  if (scope.rootId !== undefined) {
    if (!nodes.has(scope.rootId))
      return {
        roots: [],
        nodes: [],
        hierarchy: [],
        crossLinks: [],
        boundaryHierarchy: [],
        externalNodes: [],
        diagnostics: [
          error(
            "estimation_root_not_found",
            "The requested estimation root or subtree does not exist.",
            scope.rootId,
          ),
        ],
        valid: false,
      };
    roots = [scope.rootId];
  }
  const visited = new Set<string>();
  const result: EstimationTreeNode[] = [];
  const visit = (root: string) => {
    const stack: { id: string; pathIds: string[]; pathLabels: string[] }[] = [
      { id: root, pathIds: [], pathLabels: [] },
    ];
    while (stack.length) {
      const pending = stack.pop();
      if (!pending) break;
      const { id, pathIds, pathLabels } = pending;
      if (visited.has(id)) {
        diagnostics.push(
          error(
            "estimation_cycle",
            "The estimation hierarchy contains a cycle or repeated ownership.",
            id,
          ),
        );
        continue;
      }
      visited.add(id);
      const entry = nodes.get(id);
      if (!entry) throw new Error("Estimation tree references a missing node.");
      const edge = parent.get(id);
      const nextPathIds = [...pathIds, id];
      const nextPathLabels = [...pathLabels, entry.node.label];
      const childEdges = children.get(id) ?? [];
      const side = entry.node.properties.side;
      result.push({
        ...structuredClone(entry.node),
        kind: entry.kind,
        parentId: edge?.sourceId ?? null,
        parentRelationshipId: edge?.id ?? null,
        childIds: childEdges.map((child) => child.targetId),
        depth: pathIds.length,
        pathIds: nextPathIds,
        pathLabels: nextPathLabels,
        order: edge ? orderOf(edge) : 0,
        side: side === "left" || side === "right" ? side : "auto",
      });
      if (nextPathIds.length > 256) {
        diagnostics.push(
          error(
            "estimation_depth_limit",
            "Estimation hierarchy exceeds the supported depth of 256; the projection is incomplete.",
            id,
          ),
        );
        continue;
      }
      for (const child of [...childEdges].reverse())
        stack.push({ id: child.targetId, pathIds: nextPathIds, pathLabels: nextPathLabels });
    }
  };
  for (const root of roots) visit(root);
  // Cyclic components have no root. Expose them as invalid components rather than silently losing data.
  if (scope.rootId === undefined)
    for (const id of [...nodes.keys()].sort(compareId))
      if (!visited.has(id)) {
        roots.push(id);
        visit(id);
      }
  const selectedHierarchy = hierarchy.filter(
    (edge) => visited.has(edge.sourceId) && visited.has(edge.targetId),
  );
  const boundaryHierarchy = hierarchy.filter(
    (edge) => visited.has(edge.sourceId) !== visited.has(edge.targetId),
  );
  const hierarchyIds = new Set(hierarchy.map((edge) => edge.id));
  const crossLinks = Object.values(document.relationships)
    .filter(
      (edge) =>
        !hierarchyIds.has(edge.id) && (visited.has(edge.sourceId) || visited.has(edge.targetId)),
    )
    .sort((a, b) => compareId(a.id, b.id));
  const externalIds = new Set(
    [...crossLinks, ...boundaryHierarchy]
      .flatMap((edge) => [edge.sourceId, edge.targetId])
      .filter((id) => !visited.has(id)),
  );
  const externalNodes = [...externalIds]
    .sort(compareId)
    .flatMap((id) => (document.entities[id] ? [structuredClone(document.entities[id])] : []));
  const relevantIds = new Set([...visited, ...selectedHierarchy.map((edge) => edge.id)]);
  const issues =
    scope.rootId === undefined
      ? diagnostics
      : diagnostics.filter((issue) => issue.elementIds.some((id) => relevantIds.has(id)));
  return {
    roots,
    nodes: result,
    hierarchy: structuredClone(selectedHierarchy),
    boundaryHierarchy: structuredClone(boundaryHierarchy),
    crossLinks: structuredClone(crossLinks),
    externalNodes,
    diagnostics: issues,
    valid: !issues.some((issue) => issue.severity === "error"),
  };
}

function zero(): EstimationTotals {
  return { optimistic: 0, mostLikely: 0, pessimistic: 0, weighted: 0 };
}
function blank(nodeId: string): EstimationRollup {
  return {
    nodeId,
    unit: "SP",
    status: "empty",
    complete: false,
    estimateCount: 0,
    estimatedCount: 0,
    unestimatedCount: 0,
    unallocatedTaskCount: 0,
    unallocatedRoleCount: 0,
    knownSubtotal: zero(),
    total: null,
  };
}
function accumulate(target: EstimationRollup, source: EstimationRollup) {
  target.estimateCount += source.estimateCount;
  target.estimatedCount += source.estimatedCount;
  target.unestimatedCount += source.unestimatedCount;
  target.unallocatedTaskCount += source.unallocatedTaskCount;
  target.unallocatedRoleCount += source.unallocatedRoleCount;
  if (!target.knownSubtotal || !source.knownSubtotal) {
    target.knownSubtotal = null;
    return;
  }
  for (const key of pointKeys) target.knownSubtotal[key] += source.knownSubtotal[key];
}
function finish(rollup: EstimationRollup, valid: boolean) {
  if (rollup.knownSubtotal) rollup.knownSubtotal.weighted = weightedEstimate(rollup.knownSubtotal);
  const finite =
    !!rollup.knownSubtotal && Object.values(rollup.knownSubtotal).every(Number.isFinite);
  if (!finite) rollup.knownSubtotal = null;
  rollup.complete =
    valid &&
    finite &&
    rollup.estimateCount > 0 &&
    rollup.unestimatedCount === 0 &&
    rollup.unallocatedTaskCount === 0 &&
    rollup.unallocatedRoleCount === 0;
  rollup.status =
    !valid || !finite
      ? "invalid"
      : rollup.complete
        ? "complete"
        : rollup.estimatedCount
          ? "partial"
          : rollup.estimateCount || rollup.unallocatedTaskCount || rollup.unallocatedRoleCount
            ? "unestimated"
            : "empty";
  rollup.total = rollup.complete && rollup.knownSubtotal ? { ...rollup.knownSubtotal } : null;
}

export function calculateEstimation(
  document: EstimationDocument,
  profile: EstimationProfile,
  scope: EstimationScope = {},
): EstimationCalculation {
  return calculateEstimationTree(
    buildEstimationTree(document, profile, scope),
    scope.rootId ?? document.id,
  );
}

/** Reuse a complete semantic projection; display folding and view filtering must not remove work. */
export function calculateEstimationTree(
  tree: EstimationTree,
  summaryId: string,
): EstimationCalculation {
  const rollups: Record<string, EstimationRollup> = Object.create(null);
  const hasTask = new Map<string, boolean>();
  const roots = new Set(tree.roots);
  const diagnostics = [...tree.diagnostics];
  const unestimatedTaskIds: string[] = [],
    unestimatedRoleIds: string[] = [];
  for (let index = tree.nodes.length - 1; index >= 0; index--) {
    const node = tree.nodes[index];
    if (!node) continue;
    const rollup = blank(node.id);
    let descendantTask = false;
    for (const id of node.childIds) {
      // A fallback root owns its own rollup even if the original hierarchy links to it.
      if (roots.has(id)) continue;
      if (rollups[id]) accumulate(rollup, rollups[id]);
      descendantTask ||= hasTask.get(id) ?? false;
    }
    if (node.kind === "estimate") {
      rollup.estimateCount++;
      const estimate = readThreePointEstimate(node);
      if (estimate) {
        rollup.estimatedCount++;
        for (const key of pointKeys)
          if (rollup.knownSubtotal) rollup.knownSubtotal[key] += estimate[key];
      } else rollup.unestimatedCount++;
    }
    // A leaf work item with no authored estimate is still missing estimation work.
    if (node.kind === "task" && !descendantTask && !rollup.estimateCount) {
      rollup.unallocatedTaskCount++;
      unestimatedTaskIds.push(node.id);
    }
    if (node.kind === "role" && !rollup.estimateCount) {
      rollup.unallocatedRoleCount++;
      unestimatedRoleIds.push(node.id);
    }
    hasTask.set(node.id, node.kind === "task" || descendantTask);
    finish(rollup, tree.valid);
    rollups[node.id] = rollup;
  }
  const summary = blank(summaryId);
  for (const root of tree.roots) if (rollups[root]) accumulate(summary, rollups[root]);
  finish(summary, tree.valid);
  if (!summary.knownSubtotal)
    diagnostics.push(
      error(
        "estimation_total_overflow",
        "The aggregate story points exceed finite numeric precision; reduce the scope or values.",
        ...tree.roots,
      ),
    );
  const valid = tree.valid && !diagnostics.some((issue) => issue.severity === "error");
  return {
    unit: "SP",
    formula: "(optimistic + 4 * mostLikely + pessimistic) / 6",
    roots: [...tree.roots],
    summary,
    rollups,
    unestimatedTaskIds: unestimatedTaskIds.sort(compareId),
    unestimatedRoleIds: unestimatedRoleIds.sort(compareId),
    diagnostics,
    valid,
  };
}

export function buildEstimationExport(
  snapshot: { document: EstimationDocument; checksum: string },
  profile: EstimationProfile,
  scope: EstimationScope = {},
) {
  const { document } = snapshot;
  const tree = buildEstimationTree(document, profile, scope);
  const calculation = calculateEstimationTree(tree, scope.rootId ?? document.id);
  const byId = new Map(tree.nodes.map((node) => [node.id, node]));
  const nearest = (node: EstimationTreeNode, kind: EstimationNodeKind) =>
    [...node.pathIds]
      .reverse()
      .map((id) => byId.get(id))
      .find((entry) => entry?.kind === kind);
  return {
    schema: "dot-local.estimation",
    schemaVersion: 1,
    unit: "SP",
    model: {
      id: document.id,
      name: document.name,
      revision: document.revision,
      checksum: snapshot.checksum,
    },
    scope: { rootIds: tree.roots, requestedRootId: scope.rootId ?? null },
    policy: {
      hierarchyRelationship: "parent-of",
      aggregation: "unique-estimate-nodes",
      formula: calculation.formula,
      unknown: "null",
      partialTotals: "knownSubtotal",
      crossLinksContribute: false,
      conversionToTime: null,
      correctionFactor: 1,
    },
    valid: calculation.valid,
    diagnostics: calculation.diagnostics,
    nodes: tree.nodes.map((node) => {
      const entity = document.entities[node.id];
      if (!entity) throw new Error("Estimation export references a missing node.");
      return structuredClone(entity);
    }),
    edges: [...tree.hierarchy, ...tree.boundaryHierarchy, ...tree.crossLinks].sort((a, b) =>
      compareId(a.id, b.id),
    ),
    externalNodes: tree.externalNodes,
    boundaryEdgeIds: tree.boundaryHierarchy.map((edge) => edge.id),
    hierarchy: tree.nodes.map((node) => ({
      id: node.id,
      parentId: node.parentId,
      parentRelationshipId: node.parentRelationshipId,
      childIds: node.childIds,
      order: node.order,
      depth: node.depth,
      pathIds: node.pathIds,
      pathLabels: node.pathLabels,
      side: node.side,
    })),
    calculation,
    rows: tree.nodes.map((node) => {
      const input = node.kind === "estimate" ? readThreePointEstimate(node) : null;
      const role = nearest(node, "role"),
        category = nearest(node, "category"),
        task = nearest(node, "task"),
        section = nearest(node, "section"),
        root = nearest(node, "root");
      const rollup = calculation.rollups[node.id];
      if (!rollup) throw new Error("Estimation export references a missing rollup.");
      return {
        id: node.id,
        type: node.type,
        kind: node.kind,
        label: node.label,
        isContribution: node.kind === "estimate",
        parentId: node.parentId,
        parentRelationshipId: node.parentRelationshipId,
        depth: node.depth,
        order: node.order,
        pathIds: node.pathIds,
        pathLabels: node.pathLabels,
        path: node.pathLabels.join(" / "),
        roleId: role?.id ?? null,
        role: role?.label ?? null,
        categoryId: category?.id ?? null,
        category: category?.label ?? null,
        taskId: task?.id ?? null,
        task: task?.label ?? null,
        sectionId: section?.id ?? null,
        section: section?.label ?? null,
        rootId: root?.id ?? null,
        root: root?.label ?? null,
        unit: "SP",
        optimistic: input?.optimistic ?? null,
        mostLikely: input?.mostLikely ?? null,
        pessimistic: input?.pessimistic ?? null,
        weighted: input ? weightedEstimate(input) : null,
        status: rollup.status,
        rollup,
        description:
          typeof node.properties.description === "string" ? node.properties.description : "",
      };
    }),
  };
}

export type EstimationExport = ReturnType<typeof buildEstimationExport>;
