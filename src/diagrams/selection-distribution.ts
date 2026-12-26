import type { Bounds } from "./contracts.js";

type DistributionNode = Readonly<Bounds & { id: string; pinned?: boolean }>;
type DistributionResult =
  | { readonly kind: "distributed"; readonly bounds: Map<string, Bounds> }
  | { readonly kind: "pinned-conflict" };

function afterMinimumGap(edge: number, minimumGap: number): number {
  const next = edge + minimumGap;
  if (next - edge >= minimumGap) return next;

  // Round up by one representable coordinate to avoid rejecting a pin that just fits.
  if (next === 0) return Number.MIN_VALUE;
  const bits = new DataView(new ArrayBuffer(8));
  bits.setFloat64(0, next);
  bits.setBigUint64(0, bits.getBigUint64(0) + (next > 0 ? 1n : -1n));
  return bits.getFloat64(0);
}

export function distributeSelection(
  selection: readonly DistributionNode[],
  axis: "x" | "y",
  minimumGap: number,
): DistributionResult {
  const bounds = new Map<string, Bounds>();
  const nodes = [...selection].sort((a, b) => a[axis] - b[axis]);
  const [first] = nodes;
  const last = nodes.at(-1);
  if (!first || !last || nodes.length < 3) return { kind: "distributed", bounds };

  const dimension = axis === "x" ? "width" : "height";
  const outerEdge = nodes.reduce(
    (end, node) => Math.max(end, node[axis] + node[dimension]),
    -Infinity,
  );
  let left = 0;
  // Pins divide the selection into independent spans. Only the free final span may grow.
  for (const [right, anchor] of nodes.entries()) {
    if (right === 0 || (!anchor.pinned && anchor !== last)) continue;

    const start = nodes[left][axis];
    const packed = [start];
    let occupied = 0;
    for (let i = left; i < right; i++) {
      const size = nodes[i][dimension];
      occupied += size;
      packed.push(afterMinimumGap(packed[i - left] + size, minimumGap));
    }

    const packedEnd = packed[right - left];
    if (anchor.pinned && packedEnd > anchor[axis]) return { kind: "pinned-conflict" };
    const end = anchor.pinned
      ? anchor[axis]
      : Math.max(anchor[axis], outerEdge - anchor[dimension], packedEnd);
    const gap = (end - start - occupied) / (right - left);
    const even = [start];
    let ideal = start;
    for (let i = left; i < right - 1; i++) {
      const size = nodes[i][dimension];
      ideal += size + gap;
      even.push(Math.max(ideal, afterMinimumGap(even[i - left] + size, minimumGap)));
    }

    // If rounding the equal gaps overshoots the fixed end, use the feasible packed positions.
    const lastEvenEdge = even[right - left - 1] + nodes[right - 1][dimension];
    const positions = end - lastEvenEdge >= minimumGap ? even : packed;
    for (let i = left + 1; i <= right; i++) {
      const node = nodes[i];
      const position = i === right ? end : positions[i - left];
      if (position === node[axis]) continue;
      const { x, y, width, height } = node;
      bounds.set(node.id, { x, y, width, height, [axis]: position });
    }
    left = right;
  }
  return { kind: "distributed", bounds };
}
