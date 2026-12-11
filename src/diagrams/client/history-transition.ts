import type { ModelDocument, Operation } from "../contracts.js";
import { optimisticValuesEqual } from "./optimistic-projection.js";

const fields = [
  "entities",
  "relationships",
  "views",
  "allLayout",
  "flexCardTypes",
  "identityAliases",
] as const;
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Apply only this transition's changed fields, preserving unrelated concurrent edits. */
export function historyTransitionTarget(
  current: ModelDocument,
  from: ModelDocument,
  to: ModelDocument,
  check = true,
): ModelDocument {
  if (current.id !== from.id || from.id !== to.id)
    throw new Error("Undo history belongs to a different model.");
  const patch = (value: unknown, before: unknown, after: unknown, path: string[]): unknown => {
    if (optimisticValuesEqual(before, after)) return value;
    if (record(before) && record(after) && record(value)) {
      let result = value;
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        const next = patch(value[key], before[key], after[key], [...path, key]);
        if (next === value[key] && Object.hasOwn(value, key) === (next !== undefined)) continue;
        if (result === value) result = { ...value };
        if (next === undefined) delete result[key];
        else result[key] = next;
      }
      return result;
    }
    if (check && !optimisticValuesEqual(value, before) && !optimisticValuesEqual(value, after))
      throw new Error(
        `Cannot replay this edit because ${path.join(" / ")} changed elsewhere. Your other edits are preserved.`,
      );
    return after;
  };
  const result = { ...current };
  for (const field of fields) {
    const value = patch(current[field], from[field], to[field], [field]);
    if (value === undefined) delete result[field];
    else Object.assign(result, { [field]: value });
  }
  return result;
}

/** Replace a local transition's changed values with its own authoritative normalization. */
export function acknowledgedHistoryTarget(
  before: ModelDocument,
  after: ModelDocument,
  confirmed: ModelDocument,
): ModelDocument {
  const normalize = (old: unknown, local: unknown, source: unknown): unknown => {
    if (optimisticValuesEqual(old, local)) return local;
    if (record(old) && record(local) && record(source)) {
      let result = local;
      for (const key of new Set([...Object.keys(old), ...Object.keys(local)])) {
        const next = normalize(old[key], local[key], source[key]);
        if (next === local[key] && Object.hasOwn(local, key) === (next !== undefined)) continue;
        if (result === local) result = { ...local };
        if (next === undefined) delete result[key];
        else result[key] = next;
      }
      return result;
    }
    return source;
  };
  const result = { ...after };
  for (const field of fields) {
    const value = normalize(before[field], after[field], confirmed[field]);
    if (value === undefined) delete result[field];
    else Object.assign(result, { [field]: value });
  }
  return result;
}

/** Source commands materialize fields absent from their optimistic projection.
 * Record their exact authoritative transition, including removals and geometry,
 * without attributing unrelated edits already present in the send base to us. */
export function acknowledgedDerivedHistory(
  before: ModelDocument,
  after: ModelDocument,
  confirmed: ModelDocument,
  operations: readonly Operation[],
  authoritativeBefore?: ModelDocument,
): { before: ModelDocument; after: ModelDocument } {
  const result = { before, after: acknowledgedHistoryTarget(before, after, confirmed) };
  const derived = new Set([
    "setViewSources",
    "refreshViewSources",
    "setViewGeneration",
    "setViewMembership",
    "materializeView",
  ]);
  const ids = new Set(
    operations.flatMap((operation) =>
      derived.has(operation.kind) && "viewId" in operation ? [operation.viewId] : [],
    ),
  );
  if (!ids.size) return result;
  result.before = { ...before, views: { ...before.views } };
  result.after = { ...result.after, views: { ...result.after.views } };
  for (const id of ids) {
    // A view introduced by this same command must remain absent in its inverse.
    if (before.views[id] && authoritativeBefore?.views[id])
      result.before.views[id] = authoritativeBefore.views[id];
    if (confirmed.views[id]) result.after.views[id] = confirmed.views[id];
    else delete result.after.views[id];
  }
  return result;
}
