import { expect, test } from "bun:test";
import { BoundedSnapshotStore } from "../snapshot-pages.ts";

const limits = { ttlMs: 1000, maxSnapshots: 2, maxSerializedBytes: 1000, maxItems: 3 };
const observedAt = "2026-11-11T00:00:00.000Z";

test("snapshot cursors bind scope and offset and isolate returned mutable data", () => {
  const store = new BoundedSnapshotStore<{ entries: { label: string; date: Date }[] }>(
    limits,
    () => 0,
  );
  const value = {
    entries: [
      { label: "a", date: new Date(observedAt) },
      { label: "b", date: new Date(observedAt) },
    ],
  };
  const saved = store.retain("query-a", value, { items: 2, serializedBytes: 200, observedAt });
  expect(saved.retained).toBe(true);
  if (!saved.retained) throw new Error("Fixture retention failed");
  const cursor = store.cursor(saved.metadata, 1);
  value.entries[1]!.label = "outside mutation";
  const projected = store.read(cursor, "query-a", (data, offset) => data.entries.slice(offset));
  expect(projected[0]?.label).toBe("b");
  expect(projected[0]?.date).toBeInstanceOf(Date);
  projected[0]!.label = "returned mutation";
  projected[0]!.date.setTime(0);
  const next = store.read(cursor, "query-a", (data, offset) => data.entries.slice(offset));
  expect(next[0]?.label).toBe("b");
  expect(next[0]?.date.toISOString()).toBe(observedAt);
  expect(() => store.read(cursor, "query-b", (data) => data)).toThrow("different query");
  expect(() => store.read(cursor.replace(".1.", ".2."), "query-a", (data) => data)).toThrow(
    "cursor is invalid",
  );
  expect(() => store.read("not-a-cursor", "query-a", (data) => data)).toThrow("malformed");
});

test("snapshot expiry, LRU eviction and explicit clear require a fresh request", () => {
  let now = 0;
  const store = new BoundedSnapshotStore<number[]>(limits, () => now);
  const put = (scope: string) => {
    const result = store.retain(scope, [1], { items: 1, serializedBytes: 10, observedAt });
    if (!result.retained) throw new Error("Fixture retention failed");
    return store.cursor(result.metadata, 0);
  };
  const a = put("a");
  const b = put("b");
  expect(store.read(a, "a", (value) => value)).toEqual([1]);
  const c = put("c");
  expect(() => store.read(b, "b", (value) => value)).toThrow("expired or was evicted");
  expect(store.read(a, "a", (value) => value)).toEqual([1]);
  now = 1000;
  expect(() => store.read(c, "c", (value) => value)).toThrow("expired or was evicted");
  const d = put("d");
  store.clear();
  expect(() => store.read(d, "d", (value) => value)).toThrow("expired or was evicted");
});

test("snapshot retention bounds count and aggregate bytes without consuming cancelled requests", () => {
  const store = new BoundedSnapshotStore<number[]>(limits, () => 0);
  expect(
    store.retain("too-many", [1, 2, 3, 4], { items: 4, serializedBytes: 10, observedAt }),
  ).toEqual({ retained: false, reason: "item-limit" });
  expect(store.retain("too-large", [1], { items: 1, serializedBytes: 1001, observedAt })).toEqual({
    retained: false,
    reason: "byte-limit",
  });
  const first = store.retain("a", [1], { items: 1, serializedBytes: 600, observedAt });
  if (!first.retained) throw new Error("Fixture retention failed");
  const cursor = store.cursor(first.metadata, 0);
  const abort = new AbortController();
  abort.abort(new Error("cancelled"));
  expect(() =>
    store.retain("cancelled", [2], { items: 1, serializedBytes: 600, observedAt }, abort.signal),
  ).toThrow("cancelled");
  expect(store.read(cursor, "a", (value) => value)).toEqual([1]);
  expect(() => store.read(cursor, "a", (value) => value, abort.signal)).toThrow("cancelled");
  store.retain("b", [2], { items: 1, serializedBytes: 600, observedAt });
  expect(() => store.read(cursor, "a", (value) => value)).toThrow("expired or was evicted");
});
