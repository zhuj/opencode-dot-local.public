import type { GModelElementSchema, GModelRootSchema } from "@eclipse-glsp/protocol";
import { equalWireValue } from "./snapshot-delta.js";

export const GRAPH_DELTA_KIND = "platformGraphDelta";
export interface GraphDelta {
  kind: typeof GRAPH_DELTA_KIND;
  version: 1;
  baseId: string;
  baseRevision: number;
  baseChecksum?: string;
  root: Omit<GModelRootSchema, "children">;
  removed: string[];
  changed: { index: number; element: GModelElementSchema }[];
  /** Only relative reorders need this; ordinary insertion carries its index. */
  order?: string[];
}

export function createGraphDelta(
  before: GModelRootSchema | undefined,
  next: GModelRootSchema,
): GraphDelta | undefined {
  if (!before || before.id !== next.id || before.type !== next.type) return;
  // The client retains its viewport and runtime root. A root-style/schema
  // change needs the ordinary complete update contract, not a topology patch.
  const {
    children: _oldChildren,
    args: _oldArgs,
    revision: _oldRevision,
    ...oldRoot
  } = before as GModelRootSchema & { args?: unknown };
  const {
    children: _nextChildren,
    args: _nextArgs,
    revision: _nextRevision,
    ...nextRoot
  } = next as GModelRootSchema & { args?: unknown };
  if (!equalWireValue(oldRoot, nextRoot)) return;
  const previous = before.children ?? [],
    children = next.children ?? [];
  const old = new Map(previous.map((element) => [element.id, element]));
  const ids = new Set(children.map((element) => element.id));
  if (old.size !== previous.length || ids.size !== children.length) return;
  const removed = previous.filter((element) => !ids.has(element.id)).map((element) => element.id);
  const changed = children.flatMap((element, index) =>
    equalWireValue(old.get(element.id), element) ? [] : [{ index, element }],
  );
  if (changed.length + removed.length > Math.max(64, children.length / 2)) return;
  const previousOrder = previous
    .filter((element) => ids.has(element.id))
    .map((element) => element.id);
  const retainedOrder = children
    .filter((element) => old.has(element.id))
    .map((element) => element.id);
  const { children: _children, ...root } = next;
  const checksum = (before as GModelRootSchema & { args?: Record<string, unknown> }).args?.checksum;
  return {
    kind: GRAPH_DELTA_KIND,
    version: 1,
    baseId: before.id,
    baseRevision: before.revision ?? 0,
    ...(typeof checksum === "string" ? { baseChecksum: checksum } : {}),
    root,
    removed,
    changed,
    ...(equalWireValue(previousOrder, retainedOrder)
      ? {}
      : { order: children.map((element) => element.id) }),
  };
}

/** Pure reconstruction used by protocol regression tests and non-rendering consumers. */
export function applyGraphDelta(
  before: GModelRootSchema,
  delta: GraphDelta,
): GModelRootSchema | undefined {
  const checksum = (before as GModelRootSchema & { args?: Record<string, unknown> }).args?.checksum;
  if (
    delta.version !== 1 ||
    before.id !== delta.baseId ||
    (before.revision ?? 0) !== delta.baseRevision ||
    delta.baseChecksum !== checksum
  )
    return;
  const replaced = new Set([...delta.removed, ...delta.changed.map((item) => item.element.id)]);
  const children = (before.children ?? []).filter((element) => !replaced.has(element.id));
  for (const { index, element } of [...delta.changed].sort((a, b) => a.index - b.index)) {
    if (index < 0 || index > children.length) return;
    children.splice(index, 0, element);
  }
  if (delta.order) {
    const byId = new Map(children.map((element) => [element.id, element]));
    if (
      delta.order.length !== children.length ||
      delta.order.some((id) => !byId.has(id)) ||
      new Set(delta.order).size !== children.length
    )
      return;
    return { ...delta.root, children: delta.order.map((id) => byId.get(id)!) } as GModelRootSchema;
  }
  return { ...delta.root, children } as GModelRootSchema;
}
