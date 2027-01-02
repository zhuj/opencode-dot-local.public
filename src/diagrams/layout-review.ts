import {
  balancedRouteProblems,
  measureBalancedPair,
  prepareBalancedRoute,
} from "./balanced-route-geometry.js";
import { effectiveEdgeRouting } from "./connection-preferences.js";
import type { ModelDocument, Profile } from "./contracts.js";
import { isAuthoredRoute, settledViewGeometry } from "./edge-route-editing.js";
import { layoutPrimary } from "./layout-direction.js";
import type { LayoutFix } from "./layout-fixes.js";
import { resolveLayoutGroups } from "./layout-groups.js";
import { reviewPeers, suggestFixes } from "./packs/archimate/layouts/review.js";
import { archimateEdge, archimateKind } from "./packs/archimate/layouts/shared.js";
import { projectView } from "./projections.js";
import { overlaps } from "./schematic-geometry.js";
import {
  preferredLayout,
  typedLayoutsForView,
  visibleLayoutDirection,
} from "./typed-layout/availability.js";
import { typedLayoutContext } from "./typed-layout/context.js";

export type LayoutFinding = {
  code: string;
  severity: "error" | "warning" | "info";
  message: string;
  targets: string[];
  protected: boolean;
  /** Diagnostic evidence only; these nodes are not repair targets. */
  obstacles?: { nodeIds: string[]; omitted: number };
  fix?: { action: LayoutFix; nodeIds: string[] };
};

const MAX_FINDINGS = 100;
const MAX_OBSTACLE_NODE_IDS = 16;

/** Presentation audit, never a semantic validation verdict or permission to move a node. */
export function reviewLayout(document: ModelDocument, profile: Profile, viewId: string) {
  return inspectLayout(document, profile, viewId).report;
}

/** Keep crossing identities independent of the truncated diagnostic list. */
export function inspectLayout(document: ModelDocument, profile: Profile, viewId: string) {
  const view = projectView(document, profile, viewId);
  const crossedEdges = new Set<string>();
  type Findings = Record<LayoutFinding["severity"], LayoutFinding[]>;
  const buckets: Findings = { error: [], warning: [], info: [] };
  let count = 0;
  const fixed = new Set<string>();
  const add = (
    severity: LayoutFinding["severity"],
    code: string,
    message: string,
    ...targets: string[]
  ) => {
    count++;
    if (buckets[severity].length >= MAX_FINDINGS) return;
    const finding: LayoutFinding = {
      severity,
      code,
      message,
      targets,
      protected: targets.some((key) => fixed.has(key)),
    };
    buckets[severity].push(finding);
    return finding;
  };
  const metrics = {
    nodes: Object.keys(view.nodes).length,
    routes: 0,
    nodeOverlaps: 0,
    routeObstacles: 0,
    captionCollisions: 0,
    invalidRoutes: 0,
    sharedSegments: 0,
    crossings: 0,
    mainPathCrossings: 0,
    backwards: 0,
    bends: 0,
    length: 0,
  };
  const finish = (complete: boolean) => ({
    complete,
    metrics,
    findings: [...buckets.error, ...buckets.warning, ...buckets.info].slice(0, MAX_FINDINGS),
    omitted: Math.max(0, count - MAX_FINDINGS),
  });
  if (metrics.nodes > 20)
    add(
      metrics.nodes > 40 ? "warning" : "info",
      "density",
      `${metrics.nodes} occurrences. Aim for 20; consider splitting a view above 40.`,
    );
  const limit = (message: string) => {
    add("warning", "review-limit", message);
    return { report: finish(false), crossedEdges, groups: undefined };
  };
  const edges = Object.values(view.edges);
  if (
    metrics.nodes > 500 ||
    edges.length > 250 ||
    edges.reduce((n, edge) => n + (edge.routingPoints?.length ?? 0), 0) > 1500
  )
    return limit("Geometry not measured. Review up to 500 nodes, 250 edges and 1500 bends.");
  const { nodes, routes, preferences } = settledViewGeometry(document, profile, viewId);
  const bodies = [...nodes.values()];
  const prepared = [];
  let pieces = 0;
  for (const route of routes) {
    const { occurrence } = route.edge;
    const routing = effectiveEdgeRouting(occurrence, preferences);
    const path = prepareBalancedRoute(
      { ...route, edge: { ...route.edge, occurrence: { ...occurrence, routing } } },
      bodies,
    );
    // Bound both self/pair comparisons and piece-to-node checks before starting either audit.
    pieces += path.pieces.length;
    if (pieces * (pieces + nodes.size) > 1_000_000)
      return limit("Rendered paths exceed the review budget. Simplify curves or split the view.");
    prepared.push(path);
  }
  const groups = resolveLayoutGroups(document, profile, viewId);
  for (const node of bodies) {
    const id = node.occurrence.id;
    if (view.nodeHints?.[id]?.pinned || groups.fixedGroupIds.has(id)) fixed.add(`node:${id}`);
  }
  for (const edge of edges) {
    if (!isAuthoredRoute(edge)) continue;
    fixed.add(`edge:${edge.id}`);
    fixed.add(`node:${edge.sourceOccurrenceId}`);
    fixed.add(`node:${edge.targetOccurrenceId}`);
  }
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    for (let j = 0; j < i; j++) {
      const b = bodies[j];
      if (!overlaps(a.envelope, b.envelope)) continue;
      const x = a.occurrence.id,
        y = b.occurrence.id;
      if (groups.memberGroupIds.get(x)?.includes(y) || groups.memberGroupIds.get(y)?.includes(x))
        continue;
      metrics.nodeOverlaps++;
      add(
        "error",
        "node-overlap",
        "Separate overlapping node or port envelopes.",
        `node:${x}`,
        `node:${y}`,
      );
    }
  }
  const main = new Set<string>();
  const context = typedLayoutContext(document, profile, viewId);
  const recipe = preferredLayout(typedLayoutsForView(profile, view.viewTypeId), view.layout);
  const direction = visibleLayoutDirection(
    view.layout?.direction ?? recipe?.defaultDirection ?? "right",
    view.layout?.relationDirection ?? "forward",
  );
  reviewPeers(context, { groups, direction }, add);
  const visible = new Set(routes.map(({ edge }) => edge.occurrence.id));
  for (const edge of context.edges) {
    if (!visible.has(edge.id)) continue;
    const target = `edge:${edge.id}`;
    if (archimateEdge(edge, "flow") && !edge.relationship.label?.trim())
      add("info", "flow-label", "Label what flows between these elements.", target);
    if (
      !archimateEdge(edge, "triggering") &&
      !(recipe?.id === "archimate.application-cooperation" && archimateEdge(edge, "flow"))
    )
      continue;
    const source = view.nodes[edge.source],
      destination = view.nodes[edge.target];
    if (!source || !destination || source === destination) continue;
    main.add(edge.id);
    if (layoutPrimary(source, direction) > layoutPrimary(destination, direction)) {
      metrics.backwards++;
      add(
        "warning",
        "sequence-direction",
        "Sequence runs against the reading direction. Check for a loop before moving nodes.",
        target,
      );
    }
  }
  if (context.nodes.some((node) => archimateKind(node)))
    add(
      "info",
      "presentation-check",
      "Check the title, scope, legend, nesting meaning and print legibility with the intended reader.",
    );
  metrics.routes = prepared.length;
  for (const [i, route] of prepared.entries()) {
    const id = route.route.edge.occurrence.id,
      key = `edge:${id}`;
    let obstacleNodes: ReadonlySet<string> | undefined;
    const own = balancedRouteProblems(route, bodies, preferences, (nodeIds) => {
      obstacleNodes = nodeIds;
    });
    metrics.length += route.length;
    metrics.bends += route.bends.length;
    metrics.routeObstacles += own.nodeCollisions;
    metrics.captionCollisions += own.captionCollisions;
    metrics.invalidRoutes += own.invalidRoutes + own.selfIntersections;
    if (obstacleNodes) {
      const finding = add(
        "error",
        "route-obstacle",
        "Route intersects a node or its clearance. Repair the connection.",
        key,
      );
      if (finding) {
        const nodeIds = [...obstacleNodes].sort().slice(0, MAX_OBSTACLE_NODE_IDS);
        finding.obstacles = { nodeIds, omitted: obstacleNodes.size - nodeIds.length };
      }
    }
    if (own.captionCollisions)
      add("warning", "caption-collision", "Move the caption clear of nodes and connections.", key);
    if (own.invalidRoutes || own.selfIntersections)
      add("error", "route-geometry", own.problem ?? "Review this path for invalid geometry.", key);
    for (let j = 0; j < i; j++) {
      const other = prepared[j];
      const second = other.route.edge.occurrence.id;
      const pair = measureBalancedPair(route, other, preferences.minimumEdgeDistance);
      const crossings = pair.cleanCrossings + pair.invalidCrossings;
      const onPath = main.has(id) || main.has(second);
      metrics.crossings += crossings;
      if (onPath) metrics.mainPathCrossings += crossings;
      metrics.sharedSegments += pair.overlaps;
      metrics.captionCollisions += pair.captionCollisions;
      if (pair.captionCollisions)
        add(
          "warning",
          "caption-collision",
          "Separate captions from other paths.",
          key,
          `edge:${second}`,
        );
      if (
        pair.overlaps &&
        (preferences.edgeOverlap === "none" ||
          route.route.edge.type.id !== other.route.edge.type.id)
      )
        add(
          "warning",
          "shared-segment",
          "Separate overlapping connections so the reader can follow each path.",
          key,
          `edge:${second}`,
        );
      if (crossings) {
        crossedEdges.add(id);
        crossedEdges.add(second);
        add(
          onPath || pair.invalidCrossings ? "warning" : "info",
          "crossing",
          onPath
            ? "A crossing interrupts the main path. Try reordering peers."
            : "Check whether a different track would remove this crossing.",
          key,
          `edge:${second}`,
        );
      }
    }
  }
  metrics.length = Math.round(metrics.length * 10) / 10;
  const report = finish(groups.complete);
  if (report.complete) suggestFixes(context, report.findings, fixed);
  return { report, crossedEdges, groups };
}
