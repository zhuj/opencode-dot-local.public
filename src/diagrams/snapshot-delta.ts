import type { ModelSnapshot } from "./contracts.js";
import { type SnapshotVersion, snapshotVersion } from "./snapshot-order.js";

export interface ValueChange {
  path: string[];
  value?: unknown;
  remove?: true;
}
export interface SnapshotDelta {
  kind: "modelSnapshotDelta";
  version: 1;
  modelId: string;
  base: SnapshotVersion;
  next: SnapshotVersion;
  changes: ValueChange[];
}
export type SnapshotReceipt = ModelSnapshot | SnapshotDelta;

/** Compare the JSON value, including optional fields that disappear on the wire. */
export function equalWireValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (left instanceof Date || right instanceof Date)
    return equalWireValue(
      left instanceof Date ? left.toJSON() : left,
      right instanceof Date ? right.toJSON() : right,
    );
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) || Array.isArray(right))
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => equalWireValue(value, right[index]))
    );
  const a = left as Record<string, unknown>,
    b = right as Record<string, unknown>;
  const keys = Object.keys(a).filter((key) => a[key] !== undefined);
  return (
    keys.length === Object.keys(b).filter((key) => b[key] !== undefined).length &&
    keys.every((key) => Object.hasOwn(b, key) && equalWireValue(a[key], b[key]))
  );
}

export function sameSnapshotVersion(left: SnapshotVersion, right: SnapshotVersion): boolean {
  return (
    left.revision === right.revision &&
    left.checksum === right.checksum &&
    left.projectionEpoch === right.projectionEpoch &&
    left.projectionGeneration === right.projectionGeneration
  );
}

export function isSnapshotDelta(value: unknown): value is SnapshotDelta {
  return (
    !!value && typeof value === "object" && (value as SnapshotDelta).kind === "modelSnapshotDelta"
  );
}

/** Full snapshots remain the compatibility/fallback protocol. Deltas describe server consequences. */
export function createSnapshotDelta(
  base: ModelSnapshot | undefined,
  next: ModelSnapshot,
): SnapshotReceipt {
  if (
    !base ||
    base.document.id !== next.document.id ||
    !equalWireValue(base.document.profile, next.document.profile) ||
    !equalWireValue(base.document.systems, next.document.systems)
  )
    return next;
  const changes: ValueChange[] = [];
  const visit = (before: unknown, after: unknown, path: string[]): void => {
    if (equalWireValue(before, after)) return;
    if (
      before &&
      after &&
      typeof before === "object" &&
      typeof after === "object" &&
      !Array.isArray(before) &&
      !Array.isArray(after) &&
      !(before instanceof Date) &&
      !(after instanceof Date)
    ) {
      const a = before as Record<string, unknown>,
        b = after as Record<string, unknown>;
      for (const key of Object.keys(a))
        if (!Object.hasOwn(b, key) || b[key] === undefined)
          changes.push({ path: [...path, key], remove: true });
      for (const key of Object.keys(b))
        if (b[key] !== undefined)
          visit(Object.hasOwn(a, key) ? a[key] : undefined, b[key], [...path, key]);
    } else
      changes.push({
        path,
        ...(after === undefined ? { remove: true as const } : { value: after }),
      });
  };
  visit(base.document, next.document, ["document"]);
  // The authoritative publication envelope is tiny. Replace it in full so a
  // pending/fresh status transition never depends on a cached base's status.
  for (const key of new Set([...Object.keys(base), ...Object.keys(next)])) {
    if (key === "document") continue;
    const value = (next as unknown as Record<string, unknown>)[key];
    changes.push({ path: [key], ...(value === undefined ? { remove: true as const } : { value }) });
  }
  if (changes.length > 2048) return next;
  const result: SnapshotDelta = {
    kind: "modelSnapshotDelta",
    version: 1,
    modelId: next.document.id,
    base: snapshotVersion(base),
    next: snapshotVersion(next),
    changes,
  };
  // Large arrays, exports, and broad external changes are better sent as a baseline.
  return JSON.stringify(result).length > 256_000 ? next : result;
}

/** Copy only changed ancestors; unchanged entity/view records retain identity. Never mutate the base. */
export function applySnapshotDelta(
  base: ModelSnapshot | undefined,
  receipt: SnapshotReceipt,
): ModelSnapshot | undefined {
  if (!isSnapshotDelta(receipt)) return receipt;
  if (
    !base ||
    receipt.version !== 1 ||
    receipt.modelId !== base.document.id ||
    !sameSnapshotVersion(snapshotVersion(base), receipt.base) ||
    !Array.isArray(receipt.changes) ||
    receipt.changes.length > 2048
  )
    return;
  const result = { ...base } as unknown as Record<string, unknown>;
  const copied = new WeakSet<object>([result]);
  for (const change of receipt.changes) {
    if (
      !Array.isArray(change.path) ||
      !change.path.length ||
      change.path.length > 64 ||
      change.path.some((key) => typeof key !== "string")
    )
      return;
    let target = result;
    for (const key of change.path.slice(0, -1)) {
      if (!Object.hasOwn(target, key)) return;
      const current = target[key];
      if (!current || typeof current !== "object" || Array.isArray(current)) return;
      if (!copied.has(current)) {
        const copy = { ...current };
        Object.defineProperty(target, key, {
          value: copy,
          enumerable: true,
          writable: true,
          configurable: true,
        });
        copied.add(copy);
      }
      target = target[key] as Record<string, unknown>;
    }
    const key = change.path.at(-1)!;
    if (change.remove) delete target[key];
    else if (Object.hasOwn(change, "value"))
      Object.defineProperty(target, key, {
        value: structuredClone(change.value),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    else return;
  }
  const snapshot = result as unknown as ModelSnapshot;
  if (
    !snapshot.document ||
    snapshot.document.id !== receipt.modelId ||
    !sameSnapshotVersion(snapshotVersion(snapshot), receipt.next)
  )
    return;
  return snapshot;
}
