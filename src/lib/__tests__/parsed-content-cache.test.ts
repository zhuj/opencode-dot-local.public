import { expect, test } from "bun:test";
import { ParsedContentCache } from "../parsed-content-cache.ts";

test("parsed content reuse requires exact bytes and owns independent input and output values", () => {
  const cache = new ParsedContentCache<{ nested: { value: string } }>(4, 4096);
  const value = { nested: { value: "original" } };
  cache.set("source", "same-size-1", value);
  value.nested.value = "changed by producer";
  const first = cache.get("source", "same-size-1")!;
  expect(first.nested.value).toBe("original");
  first.nested.value = "changed by consumer";
  expect(cache.get("source", "same-size-1")!.nested.value).toBe("original");
  expect(cache.get("source", "same-size-2")).toBeUndefined();
  expect(cache.retained.entries).toBe(0);
});

test("parsed content retains only bounded recent data, including expanded values", () => {
  const cache = new ParsedContentCache<unknown>(2, 2048);
  cache.set("first", "a", { a: 1 });
  cache.set("second", "b", { b: 2 });
  expect(cache.get("first", "a")).toEqual({ a: 1 });
  cache.set("third", "c", { c: 3 });
  expect(cache.get("second", "b")).toBeUndefined();
  cache.set(
    "expanded",
    "small alias source",
    Array.from({ length: 100 }, () => ({ text: "x".repeat(40) })),
  );
  expect(cache.get("expanded", "small alias source")).toBeUndefined();
  expect(cache.retained.entries).toBeLessThanOrEqual(2);
  expect(cache.retained.weight).toBeLessThanOrEqual(2048);
  cache.clear();
  expect(cache.retained).toEqual({ entries: 0, weight: 0 });
});
