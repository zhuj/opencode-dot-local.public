import type { Bounds } from "./contracts.js";
import { inflate, SchematicSpatialIndex } from "./schematic-geometry.js";

/** Shortest distance between the complete node/port envelopes, including diagonal gaps. */
export function nodeEnvelopeDistance(a: Bounds, b: Bounds): number {
  return Math.hypot(
    Math.max(0, a.x - b.x - b.width, b.x - a.x - a.width),
    Math.max(0, a.y - b.y - b.height, b.y - a.y - a.height),
  );
}

/** A single actionable limitation; fixed geometry cannot be silently moved to satisfy a minimum. */
export function nodeDistanceWarning(
  nodes: Iterable<Bounds & { id: string }>,
  minimum: number,
  enclosingPair?: (a: Bounds & { id: string }, b: Bounds & { id: string }) => boolean,
): string | undefined {
  const occupied = new SchematicSpatialIndex<Bounds & { id: string }>();
  for (const node of nodes) {
    const nearby = occupied.query(inflate(node, minimum));
    const conflict = nearby.find(
      (other) =>
        !enclosingPair?.(node, other) && nodeEnvelopeDistance(node, other) < minimum - 0.002,
    );
    if (conflict)
      return `Nodes ${conflict.id} and ${node.id} remain closer than the ${minimum}-unit minimum node gap. Fixed positions or the available layout space prevent full separation.`;
    occupied.add(node);
  }
}
