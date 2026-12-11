import { safeDetailEdges as edges } from "../../subsystems/safe/vocabulary/detail-edges.ts";
import { safeDetailNodes as nodes } from "../../subsystems/safe/vocabulary/detail-nodes.ts";
import { renderSafeEdge, renderSafeNode } from "./safe-appearance.js";

export {
  type SafeConnection,
  safeDetailConnections,
  safePairs,
} from "../../subsystems/safe/vocabulary/detail-edges.ts";
export { safeNumber, safeSelect, safeText } from "../../subsystems/safe/vocabulary/properties.ts";
export const safeDetailNodes = structuredClone(nodes).map(renderSafeNode);
export const safeDetailEdges = structuredClone(edges).map(renderSafeEdge);
