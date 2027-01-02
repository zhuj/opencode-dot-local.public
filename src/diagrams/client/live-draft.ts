const missing = Symbol("missing draft field");

function record(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Compare JSON-shaped draft values without depending on object key order. */
export function equalDraftValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((value, index) => equalDraftValue(value, right[index]))
    );
  }
  if (!record(left) || !record(right)) return false;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && equalDraftValue(left[key], right[key]))
  );
}

function rebase(base: unknown, local: unknown, remote: unknown): unknown {
  if (equalDraftValue(base, local)) return remote === missing ? missing : structuredClone(remote);
  if (record(local) && record(remote) && (base === missing || record(base))) {
    const before = base === missing ? {} : base;
    const result: Record<string, unknown> = {};
    for (const key of new Set([
      ...Object.keys(before),
      ...Object.keys(local),
      ...Object.keys(remote),
    ])) {
      const value = rebase(
        Object.hasOwn(before, key) ? before[key] : missing,
        Object.hasOwn(local, key) ? local[key] : missing,
        Object.hasOwn(remote, key) ? remote[key] : missing,
      );
      if (value !== missing)
        Object.defineProperty(result, key, {
          value,
          enumerable: true,
          writable: true,
          configurable: true,
        });
    }
    return result;
  }
  // A locally edited scalar, array, or deleted field stays in the draft. It is
  // committed only when the user saves; untouched values follow the filesystem.
  return local === missing ? missing : structuredClone(local);
}

/** Apply incoming saved data to clean fields, retaining only local edits. */
export function rebaseDraftValue<T>(base: T, local: T, remote: T): T {
  return rebase(base, local, remote) as T;
}
