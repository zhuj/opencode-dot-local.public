import { type BpmnTypeIdentity, bpmnNodeSize } from "../bpmn-appearance.js";
import type { NodeShape } from "../contracts.js";
import { dfdNodeSize } from "../dfd-appearance.js";

export const DIAGRAM_TYPE = "local-diagrams";
export const nodeType = (type: string): string => `node:platform:${type}`;
export const edgeType = (type: string): string => `edge:platform:${type}`;
export const PORT_TYPE = "port:platform";
export const SMOOTH_ROUTER = "platform-smooth";
export const nodeKey = (id: string): string => `node:${id}`;
export const edgeKey = (id: string): string => `edge:${id}`;
export const portKey = (occurrenceId: string, portId: string): string =>
  `port:${occurrenceId.length}:${occurrenceId}:${portId}`;
export const endpointKey = (occurrenceId: string, portId?: string): string =>
  portId === undefined ? nodeKey(occurrenceId) : portKey(occurrenceId, portId);
export function decodeEndpointKey(
  key: string,
): { occurrenceId: string; portId?: string } | undefined {
  if (key.startsWith("node:") && key.length > 5) return { occurrenceId: key.slice(5) };
  if (!key.startsWith("port:")) return undefined;
  const end = key.indexOf(":", 5);
  const length = Number(key.slice(5, end));
  const start = end + 1;
  if (
    end < 0 ||
    !Number.isSafeInteger(length) ||
    length <= 0 ||
    key[start + length] !== ":" ||
    key.length <= start + length + 1
  )
    return undefined;
  return { occurrenceId: key.slice(start, start + length), portId: key.slice(start + length + 1) };
}
export const externalUpdateKind = "platformSnapshotChanged";
export const NODE_SIZE = { width: 172, height: 62 } as const;
export const nodeSize = (
  shape: NodeShape,
  type?: BpmnTypeIdentity,
): { width: number; height: number } =>
  (type && (bpmnNodeSize(type) ?? dfdNodeSize(type))) ??
  (shape === "junction" ? { width: 30, height: 30 } : NODE_SIZE);
