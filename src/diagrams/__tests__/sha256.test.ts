import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { queryDigest } from "../query-runtime.js";
import { sha256Hex } from "../sha256.js";

const encode = (value: string) => new TextEncoder().encode(value);
const nativeDigest = (value: Uint8Array) => createHash("sha256").update(value).digest("hex");

test("SHA-256 fallback matches standard empty, abc, multiblock and million-a vectors", () => {
  for (const [input, expected] of [
    ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
    ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
    [
      "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    ],
    [
      "abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu",
      "cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1",
    ],
    ["a".repeat(1_000_000), "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0"],
  ])
    assert.equal(sha256Hex(encode(input)), expected);
});

test("SHA-256 fallback matches node:crypto across padding boundaries and large binary inputs", () => {
  for (const length of [
    1,
    55,
    56,
    57,
    63,
    64,
    65,
    119,
    120,
    127,
    128,
    129,
    1023,
    1024,
    1025,
    2 * 1024 * 1024 + 17,
  ]) {
    const bytes = Uint8Array.from({ length }, (_, index) => (index * 131 + 17) & 255);
    assert.equal(sha256Hex(bytes), nativeDigest(bytes), `input length ${length}`);
  }
});

test("SHA-256 hashes only the supplied byte view and never mutates its buffer", () => {
  const buffer = Uint8Array.from({ length: 300 }, (_, index) => index & 255),
    before = buffer.slice();
  for (const [offset, length] of [
    [1, 0],
    [3, 55],
    [5, 56],
    [7, 64],
    [9, 129],
  ]) {
    const bytes = buffer.subarray(offset, offset + length);
    assert.equal(sha256Hex(bytes), nativeDigest(bytes));
  }
  assert.deepEqual(buffer, before);
});

test("query digests preserve UTF-8 semantics with native SubtleCrypto and its HTTP fallback", async () => {
  const inputs = [
    "",
    "abc",
    "Über · Привет · 你好 · 🧭",
    "before\0after",
    "\ud800",
    "x".repeat(56),
  ];
  const expected = inputs.map((value) => nativeDigest(encode(value)));
  for (let index = 0; index < inputs.length; index++)
    assert.equal(await queryDigest(inputs[index]), expected[index]);
  const cryptoApi = globalThis.crypto;
  const descriptor = Object.getOwnPropertyDescriptor(cryptoApi, "subtle");
  Object.defineProperty(cryptoApi, "subtle", { configurable: true, value: undefined });
  try {
    assert.equal(typeof cryptoApi.subtle, "undefined");
    for (let index = 0; index < inputs.length; index++)
      assert.equal(await queryDigest(inputs[index]), expected[index]);
    const bytes = new Uint8Array([99, 97, 98, 99, 100]).subarray(1, 4);
    assert.equal(await queryDigest(bytes), expected[1]);
  } finally {
    if (descriptor) Object.defineProperty(cryptoApi, "subtle", descriptor);
    else Reflect.deleteProperty(cryptoApi, "subtle");
  }
});
