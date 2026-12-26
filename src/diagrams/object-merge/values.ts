import type { JsonValue } from "../../subsystems/domain-objects/contracts.js";
import type {
  MergeJsonContext,
  MergeJsonResult,
  ObjectMergeConflict,
  ObjectMergeValue,
} from "./contracts.js";

export const compareIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** Order-independent JSON equality, without interpreting authored strings as references. */
export function stableMergeJson(value: unknown): string {
  if (value === undefined) return "undefined";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableMergeJson).join(",")}]`;
  return `{${Object.keys(value)
    .sort(compareIds)
    .filter((key) => Reflect.get(value, key) !== undefined)
    .map((key) => `${JSON.stringify(key)}:${stableMergeJson(Reflect.get(value, key))}`)
    .join(",")}}`;
}
export const mergeValuesEqual = (a: unknown, b: unknown): boolean =>
  stableMergeJson(a) === stableMergeJson(b);
/** Reversible, collision-free path identity; no runtime/time/random state enters a preview. */
export function mergeConflictId(
  kind: ObjectMergeConflict["kind"],
  objectId: string,
  path: readonly string[] = [],
): string {
  return [kind, objectId, ...path]
    .map((part) => encodeURIComponent(part).replaceAll(".", "%2E"))
    .join(".");
}
const object = (value: JsonValue | undefined): value is Record<string, JsonValue> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Merge absent and nonconflicting values; scalar/ordered-array disagreements require a decision.
 * Candidates are survivor-first, so unresolved previews use an intelligible provisional value.
 */
export function mergeJsonValues(
  candidates: readonly ObjectMergeValue[],
  context: MergeJsonContext,
): MergeJsonResult {
  const path = context.path ?? [];
  const present = candidates.filter((candidate) => candidate.present);
  if (!present.length) return { present: false, conflicts: [] };
  const first = present[0]!;
  if (present.every((candidate) => mergeValuesEqual(candidate.value, first.value)))
    return { present: true, value: structuredClone(first.value!), conflicts: [] };
  if (present.every((candidate) => object(candidate.value))) {
    const entries: [string, JsonValue][] = [];
    const conflicts: ObjectMergeConflict[] = [];
    for (const key of [
      ...new Set(present.flatMap((candidate) => Object.keys(candidate.value as object))),
    ].sort(compareIds)) {
      const nested = candidates.map((candidate) => {
        const value = object(candidate.value) ? candidate.value : undefined;
        return {
          memberId: candidate.memberId,
          label: candidate.label,
          present: value !== undefined && Object.hasOwn(value, key),
          ...(value !== undefined && Object.hasOwn(value, key) ? { value: value[key]! } : {}),
        };
      });
      const merged = mergeJsonValues(nested, { ...context, path: [...path, key] });
      if (merged.present) entries.push([key, merged.value!]);
      conflicts.push(...merged.conflicts);
    }
    return { present: true, value: Object.fromEntries(entries), conflicts };
  }
  if (
    context.setPaths?.includes(path.join(".")) &&
    present.every((candidate) => Array.isArray(candidate.value))
  ) {
    const items = new Map<string, JsonValue>();
    for (const candidate of present)
      for (const item of candidate.value as JsonValue[]) items.set(stableMergeJson(item), item);
    return {
      present: true,
      value: [...items]
        .sort(([a], [b]) => compareIds(a, b))
        .map(([, value]) => structuredClone(value)),
      conflicts: [],
    };
  }
  const id = mergeConflictId(context.kind, context.objectId, path);
  const resolution = context.resolutions?.[id];
  const selected =
    resolution?.choice === "member"
      ? candidates.find((candidate) => candidate.memberId === resolution.memberId)
      : undefined;
  const resolved =
    resolution?.choice === "omit" || resolution?.choice === "value" || selected !== undefined;
  const conflict: ObjectMergeConflict = {
    id,
    kind: context.kind,
    code: "VALUE_CONFLICT",
    objectId: context.objectId,
    path,
    message: `Choose the value of ${path.join(".") || "this field"} for ${context.objectId}.`,
    values: structuredClone([...candidates]),
    allowedChoices: ["member", "value", "omit"],
    resolved,
    ...(resolution ? { resolution: structuredClone(resolution) } : {}),
  };
  if (resolution?.choice === "omit" || (selected && !selected.present))
    return { present: false, conflicts: [conflict] };
  return {
    present: true,
    value: structuredClone(
      resolution?.choice === "value" ? resolution.value : selected ? selected.value! : first.value!,
    ),
    conflicts: [conflict],
  };
}
