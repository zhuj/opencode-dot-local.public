import { expect, test } from "bun:test";
import { getScannedObject, getScannedObjectForMutation, type ScanResult } from "../filesystem.ts";
import type { ReadDocument } from "../types.ts";

function doc(id: string): ReadDocument {
  return { key: `thing:${id}`, object: { id } } as unknown as ReadDocument;
}

function scan(overrides: Partial<ScanResult>): ScanResult {
  return {
    documents: [],
    issues: [],
    complete: true,
    scanned: 0,
    conflictedKeys: [],
    ...overrides,
  };
}

const incompleteFound = scan({ documents: [doc("a")], complete: false, scanned: 1 });

test("qualified reads return found documents from incomplete scans", () => {
  expect(getScannedObject(incompleteFound, "thing", "a").key).toBe("thing:a");
  expect(() => getScannedObject(incompleteFound, "thing", "missing")).toThrow(
    expect.objectContaining({ code: "SCAN" }),
  );
});

test("mutation authority requires complete, unconflicted identity evidence", () => {
  expect(getScannedObjectForMutation(scan({ documents: [doc("a")] }), "thing", "a").key).toBe(
    "thing:a",
  );
  // Found but scan incomplete: uniqueness was never established.
  expect(() => getScannedObjectForMutation(incompleteFound, "thing", "a")).toThrow(
    expect.objectContaining({ code: "SCAN" }),
  );
  // Positively conflicting duplicate: refused even on a complete scan.
  expect(() =>
    getScannedObjectForMutation(
      scan({ documents: [doc("a")], conflictedKeys: ["thing:a"] }),
      "thing",
      "a",
    ),
  ).toThrow(expect.objectContaining({ code: "DUPLICATE_ID" }));
  // Absent on a complete scan remains a plain NOT_FOUND.
  expect(() => getScannedObjectForMutation(scan({}), "thing", "a")).toThrow(
    expect.objectContaining({ code: "NOT_FOUND" }),
  );
});
