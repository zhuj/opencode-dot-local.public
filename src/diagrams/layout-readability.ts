import { previewLayoutDocument } from "./client/layout-preview.js";
import type {
  ModelDocument,
  Operation,
  Profile,
  ViewLayoutSettings,
  ViewProjection,
} from "./contracts.js";
import { reviewLayout } from "./layout-review.js";
import type { RouteQuality } from "./typed-layout/route-quality.js";

export const readabilityDefaults = (saved?: ViewLayoutSettings) => ({
  connectionRouting: saved?.connectionRouting ?? ("perpendicular" as const),
  minimumNodeDistance: saved?.minimumNodeDistance ?? 40,
  spacing: saved?.spacing ?? 72,
});

export function compareViews(
  original: ModelDocument,
  proposed: ModelDocument,
  profile: Profile,
  viewId: string,
) {
  const before = reviewLayout(original, profile, viewId);
  const after = reviewLayout(proposed, profile, viewId);
  return {
    viewId,
    complete: before.complete && after.complete,
    before: before.metrics,
    after: after.metrics,
  };
}

/** Compare only complete candidates from one recipe. A shorter path never buys a new crossing. */
export function readableCandidate(document: ModelDocument, profile: Profile, view: ViewProjection) {
  const original = Object.values(view.nodes);
  // Reuse the worker's normal score on large views rather than repeat the rendered pair audit.
  if (original.length > 80 || Object.keys(view.edges).length > 100) return;
  return (operations: readonly Operation[], quality: RouteQuality) => {
    const proposed = previewLayoutDocument(document, profile, view, operations);
    const { metrics, complete } = reviewLayout(proposed, profile, view.id);
    if (!complete) return;
    let displacement = 0;
    for (const node of original) {
      const next = proposed.views[view.id].nodes[node.id];
      displacement += Math.hypot(node.x - next.x, node.y - next.y);
    }
    return [
      metrics.nodeOverlaps,
      metrics.routeObstacles,
      metrics.invalidRoutes,
      quality.spacingViolations,
      quality.spacingDeficit,
      quality.overlapLength,
      quality.layerSpan?.overflow ?? 0,
      metrics.backwards,
      metrics.captionCollisions,
      metrics.crossings,
      metrics.mainPathCrossings,
      metrics.bends,
      metrics.length,
      displacement,
    ];
  };
}

export function compareReadability(left: readonly number[], right: readonly number[]) {
  for (let index = 0; index < left.length; index++) {
    const delta = left[index] - right[index];
    if (Math.abs(delta) > 0.001) return delta;
  }
  return 0;
}
