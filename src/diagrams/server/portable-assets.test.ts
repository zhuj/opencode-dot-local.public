import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startServer } from "./api.js";

test("the shared WASM directory exposes only the two editor binaries", async () => {
  const directory = await mkdtemp(join(tmpdir(), "diagram-portable-assets-"));
  const publicDirectory = join(directory, "public");
  const publicWasmDirectory = join(directory, "libs");
  await mkdir(join(publicDirectory, "assets"), { recursive: true });
  await mkdir(publicWasmDirectory);
  await Promise.all([
    writeFile(join(publicDirectory, "index.html"), "editor index"),
    writeFile(join(publicDirectory, "assets", "main.js"), "browser application"),
    writeFile(join(publicDirectory, "assets", "jq.wasm"), "old browser binary"),
    writeFile(join(publicWasmDirectory, "jq.wasm"), "shared jq binary"),
    writeFile(join(publicWasmDirectory, "libavoid.wasm"), "shared layout binary"),
    writeFile(join(publicWasmDirectory, "common.js"), "private server application"),
    writeFile(join(publicWasmDirectory, "extra.wasm"), "unlisted binary"),
  ]);
  const app = await startServer({
    dataDirectory: join(directory, "data"),
    publicDirectory,
    publicWasmDirectory,
    port: 0,
  });
  try {
    assert.equal(await (await fetch(`${app.url}/`)).text(), "editor index");
    assert.equal(await (await fetch(`${app.url}/assets/main.js`)).text(), "browser application");
    for (const [name, expected] of [
      ["jq.wasm", "shared jq binary"],
      ["libavoid.wasm", "shared layout binary"],
    ]) {
      const response = await fetch(`${app.url}/assets/${name}`);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), "application/wasm");
      assert.equal(await response.text(), expected);
    }
    const head = await fetch(`${app.url}/assets/jq.wasm`, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
    for (const route of [
      "/assets/common.js",
      "/assets/extra.wasm",
      "/libs/common.js",
      "/libs/jq.wasm",
      "/assets/..%2Flibs%2Fcommon.js",
    ]) {
      assert.equal((await fetch(app.url + route)).status, 404, route);
    }
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("a replacement public tree serves its own WASM without a shared directory", async () => {
  const directory = await mkdtemp(join(tmpdir(), "diagram-replacement-assets-"));
  const publicDirectory = join(directory, "replacement");
  await mkdir(join(publicDirectory, "assets"), { recursive: true });
  await writeFile(join(publicDirectory, "assets", "jq.wasm"), "replacement jq binary");
  const app = await startServer({
    dataDirectory: join(directory, "data"),
    publicDirectory,
    port: 0,
  });
  try {
    const response = await fetch(`${app.url}/assets/jq.wasm`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "application/wasm");
    assert.equal(await response.text(), "replacement jq binary");
    assert.equal((await fetch(`${app.url}/assets/libavoid.wasm`)).status, 404);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
