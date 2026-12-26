import { expect, test } from "bun:test";
import { reconcileRefUpdate } from "./git-sync.ts";

const intended = "b".repeat(40);
const old = "a".repeat(40);
const zeros = "0".repeat(40);

test("reconcileRefUpdate recognizes a landed update", () => {
  expect(reconcileRefUpdate(intended, intended, old, old)).toBe("updated");
});

test("reconcileRefUpdate recognizes a ref that never moved", () => {
  expect(reconcileRefUpdate(old, intended, old, old)).toBe("not-updated");
  expect(reconcileRefUpdate(zeros, intended, "", zeros)).toBe("not-updated");
  expect(reconcileRefUpdate("", intended, "", zeros)).toBe("not-updated");
});

test("reconcileRefUpdate flags a third-party move as ambiguous", () => {
  expect(reconcileRefUpdate("c".repeat(40), intended, old, old)).toBe("ambiguous");
});
