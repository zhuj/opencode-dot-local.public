import assert from "node:assert/strict";
import { test } from "node:test";
import { isLoopbackAddress, isLoopbackBindHost } from "./network.js";

test("loopback bind admission accepts loopback literals and localhost", async () => {
  assert.equal(await isLoopbackBindHost("127.0.0.1"), true);
  assert.equal(await isLoopbackBindHost("127.0.0.2"), true);
  assert.equal(await isLoopbackBindHost("::1"), true);
  assert.equal(await isLoopbackBindHost("localhost"), true);
});

test("loopback bind admission rejects textual lookalikes and public binds", async () => {
  // The old /^127\./ prefix check admitted this hostname shape.
  assert.equal(await isLoopbackBindHost("127.evil.invalid"), false);
  assert.equal(await isLoopbackBindHost("8.8.8.8"), false);
  assert.equal(await isLoopbackBindHost("0.0.0.0"), false);
  assert.equal(await isLoopbackBindHost("::"), false);
});

test("bound-address verification understands IPv4-mapped loopback", () => {
  assert.equal(isLoopbackAddress("127.0.0.1"), true);
  assert.equal(isLoopbackAddress("::ffff:127.0.0.1"), true);
  assert.equal(isLoopbackAddress("::1"), true);
  assert.equal(isLoopbackAddress("0.0.0.0"), false);
  assert.equal(isLoopbackAddress("192.168.1.20"), false);
});
