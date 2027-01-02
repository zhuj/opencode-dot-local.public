import assert from "node:assert/strict";
import test from "node:test";
import { createUuid } from "../client/id.js";
import { createQueryRunner } from "../query-runner.js";
import { graphQueryFixture } from "./graph-query-fixtures.js";

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test("UUID generation prefers the native API and retains its receiver", () => {
  const source = {
    randomUUID() {
      assert.equal(this, source);
      return "b529e524-1c41-4fd5-8ab2-3193bdb961ef";
    },
    getRandomValues() {
      throw new Error("The native API should be used.");
    },
  };
  assert.equal(createUuid(source), "b529e524-1c41-4fd5-8ab2-3193bdb961ef");
});

test("HTTP-compatible UUID fallback uses secure bytes with the correct version and variant", () => {
  const source = {
    getRandomValues(bytes: Uint8Array) {
      assert.equal(this, source);
      assert.equal(bytes.length, 16);
      for (let index = 0; index < bytes.length; index++) bytes[index] = index;
      return bytes;
    },
  };
  assert.equal(createUuid(source), "00010203-0405-4607-8809-0a0b0c0d0e0f");
  assert.match(createUuid({ getRandomValues: (bytes) => bytes.fill(255) }), uuidV4);
});

test("UUID generation reports missing cryptographic randomness rather than using a weak fallback", () => {
  assert.throws(() => createUuid({}), /cryptographic randomness is unavailable/);
});

test("queries execute and retain distinct diagnostic IDs when randomUUID is unavailable", async () => {
  const { snapshot } = graphQueryFixture();
  const runner = createQueryRunner();
  const descriptor = Object.getOwnPropertyDescriptor(globalThis.crypto, "randomUUID");
  try {
    let pending: ReturnType<typeof runner.run>[];
    // ID allocation is synchronous. Restore the process API before awaiting the
    // real worker so this regression cannot affect other tests or host tasks.
    Object.defineProperty(globalThis.crypto, "randomUUID", {
      value: undefined,
      configurable: true,
    });
    try {
      assert.equal(typeof globalThis.crypto.randomUUID, "undefined");
      assert.equal(typeof globalThis.crypto.getRandomValues, "function");
      pending = [
        runner.run(snapshot, { expression: '{nodeIds:["a"],edgeIds:[]}' }),
        runner.run(snapshot, { expression: '{nodeIds:["b"],edgeIds:[]}' }),
      ];
    } finally {
      if (descriptor) Object.defineProperty(globalThis.crypto, "randomUUID", descriptor);
      else Reflect.deleteProperty(globalThis.crypto, "randomUUID");
    }
    const [first, second] = await Promise.all(pending);
    assert.deepEqual(first.selection?.nodeIds, ["a"]);
    assert.deepEqual(second.selection?.nodeIds, ["b"]);
    assert.match(first.diagnostics.queryId, uuidV4);
    assert.match(second.diagnostics.queryId, uuidV4);
    assert.notEqual(first.diagnostics.queryId, second.diagnostics.queryId);
  } finally {
    runner.dispose();
  }
});
