import { afterEach, expect, spyOn, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  stat,
  symlink,
  unlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { ConfinedFilesystem } from "../../lib/vault/confined-filesystem.ts";
import type { FileChange } from "../../lib/vault/watcher.ts";
import { ProjectionSourceInventory, projectionSourceKey } from "../dot-local/source-inventory.js";

const directories: string[] = [];
const inventories: ProjectionSourceInventory[] = [];
afterEach(async () => {
  await Promise.all(inventories.splice(0).map((inventory) => inventory.close()));
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

async function fixture() {
  const base = await mkdtemp(path.join(tmpdir(), "projection-inventory-"));
  directories.push(base);
  const diagramRoot = path.join(base, "model");
  const root = path.join(base, "native");
  await Promise.all([
    mkdir(path.join(diagramRoot, "objects/graph/shared/nodes"), { recursive: true }),
    mkdir(path.join(diagramRoot, "objects/graph/shared/edges"), { recursive: true }),
    mkdir(path.join(diagramRoot, "objects/graph/shared/edge-attributes"), { recursive: true }),
    mkdir(path.join(diagramRoot, "views"), { recursive: true }),
    mkdir(path.join(root, "objects", "nested"), { recursive: true }),
    mkdir(path.join(root, "unregistered"), { recursive: true }),
  ]);
  await Promise.all([
    writeFile(path.join(diagramRoot, "model.yaml"), "modeler: {}\n"),
    writeFile(path.join(diagramRoot, "objects/graph/shared/nodes", "a.yaml"), "id: a\n"),
    writeFile(path.join(diagramRoot, "objects/graph/shared/edges", "r.json"), '{"id":"r"}\n'),
    writeFile(
      path.join(diagramRoot, "objects/graph/shared/edge-attributes", "note.yml"),
      "id: note\n",
    ),
    writeFile(path.join(diagramRoot, "views", ".retained.yaml"), "id: retained\n"),
    writeFile(
      path.join(root, "objects", "valid.md"),
      "---\nid: visible\nhidden: true\n---\nBody\n",
    ),
    writeFile(
      path.join(root, "objects", "partial.md"),
      "---\nnot valid yaml: [\n---\nRetained content\n",
    ),
    writeFile(path.join(root, "objects", "nested", "one.md"), "nested\n"),
    writeFile(path.join(root, "objects", ".ignored.md"), "not a native source\n"),
    writeFile(path.join(root, "unregistered", "no.md"), "not registered\n"),
  ]);
  const make = (
    extras: Partial<ConstructorParameters<typeof ProjectionSourceInventory>[0]> = {},
  ) => {
    const inventory = new ProjectionSourceInventory({
      diagramRoot,
      native: { root, directories: ["objects"] },
      ...extras,
    });
    inventories.push(inventory);
    return inventory;
  };
  return { base, diagramRoot, root, make };
}

async function eventually(condition: () => boolean): Promise<void> {
  const deadline = Date.now() + 2000;
  while (!condition()) {
    if (Date.now() >= deadline) throw new Error("The source notification was not received.");
    await delay(10);
  }
}

test("inventory enumerates authoritative paths including hidden and partial objects without reading content", async () => {
  const f = await fixture();
  const inventory = f.make();
  const hash = spyOn(ConfinedFilesystem.prototype, "hash");
  const readText = spyOn(ConfinedFilesystem.prototype, "readText");
  const readBytes = spyOn(ConfinedFilesystem.prototype, "readBytes");
  try {
    const result = await inventory.inventory();
    expect(result.complete).toBe(true);
    expect(result.issueCodes).toEqual([]);
    expect(result.keys).toEqual([
      "diagram:model.yaml",
      "diagram:objects/graph/shared/edge-attributes/note.yml",
      "diagram:objects/graph/shared/edges/r.json",
      "diagram:objects/graph/shared/nodes/a.yaml",
      "diagram:views/.retained.yaml",
      "native:objects/nested/one.md",
      "native:objects/partial.md",
      "native:objects/valid.md",
    ]);
    expect(hash).not.toHaveBeenCalled();
    expect(readText).not.toHaveBeenCalled();
    expect(readBytes).not.toHaveBeenCalled();
    const key = "native:objects/valid.md";
    expect(await inventory.fingerprint(key)).toBe(
      createHash("sha256")
        .update(await readFile(path.join(f.root, "objects", "valid.md")))
        .digest("hex"),
    );
    expect(hash).toHaveBeenCalledTimes(1);
  } finally {
    hash.mockRestore();
    readText.mockRestore();
    readBytes.mockRestore();
  }
});

test("fresh byte hashes detect equal-size edits with restored timestamps and preserve BOM/CRLF bytes", async () => {
  const f = await fixture();
  const inventory = f.make();
  const filename = path.join(f.root, "objects", "valid.md");
  const key = projectionSourceKey("native", "objects/valid.md");
  await writeFile(filename, "\ufefffirst\r\n");
  const before = await stat(filename);
  const first = await inventory.fingerprint(key);
  await writeFile(filename, "\ufeffother\r\n");
  await utimes(filename, before.atime, before.mtime);
  const after = await stat(filename);
  expect(after.size).toBe(before.size);
  expect(Math.abs(after.mtimeMs - before.mtimeMs)).toBeLessThan(1);
  const second = await inventory.fingerprint(key);
  expect(second).not.toBe(first);
  expect(second).toBe(createHash("sha256").update("\ufeffother\r\n").digest("hex"));
});

test("membership rescans discover files and directories whose add/delete/rename notifications were lost", async () => {
  const f = await fixture();
  const inventory = f.make();
  const before = await inventory.inventory();
  await mkdir(path.join(f.root, "objects", "new"));
  await writeFile(path.join(f.root, "objects", "new", "added.md"), "new");
  await rename(
    path.join(f.root, "objects", "valid.md"),
    path.join(f.root, "objects", "renamed.md"),
  );
  await rm(path.join(f.root, "objects", "nested"), { recursive: true });
  const after = await inventory.inventory();
  expect(after.complete).toBe(true);
  expect(after.keys).toContain("native:objects/new/added.md");
  expect(after.keys).toContain("native:objects/renamed.md");
  expect(after.keys).not.toContain("native:objects/valid.md");
  expect(after.keys).not.toContain("native:objects/nested/one.md");
  expect(after.keys).not.toEqual(before.keys);
  expect(await inventory.fingerprint("native:objects/valid.md")).toBeNull();
});

test("registered directory and file symlinks use allowed roots and the same byte-hash reader", async () => {
  const f = await fixture();
  const allowed = path.join(f.base, "allowed");
  await mkdir(allowed);
  await writeFile(path.join(allowed, "outside.md"), "permitted directory");
  await writeFile(path.join(allowed, "record.data"), "permitted file alias");
  await symlink(allowed, path.join(f.root, "objects", "linked"));
  await symlink(path.join(allowed, "record.data"), path.join(f.root, "objects", "alias.md"));
  const inventory = f.make({
    native: { root: f.root, directories: ["objects"], allowedSymlinkRoots: [f.root, allowed] },
  });
  const result = await inventory.inventory();
  expect(result.complete).toBe(true);
  expect(result.keys).toContain("native:objects/linked/outside.md");
  expect(result.keys).toContain("native:objects/alias.md");
  expect(await inventory.fingerprint("native:objects/alias.md")).toBe(
    createHash("sha256").update("permitted file alias").digest("hex"),
  );
});

test("unsafe symlinks and cycles make inventory incomplete without reading outside sources", async () => {
  const f = await fixture();
  const outside = path.join(f.base, "outside");
  await mkdir(outside);
  await writeFile(path.join(outside, "private.md"), "private external contents");
  await symlink(outside, path.join(f.root, "objects", "escape"));
  await symlink(path.join(f.root, "objects"), path.join(f.root, "objects", "cycle"));
  await symlink(path.join(outside, "private.md"), path.join(f.diagramRoot, "views", "escape.yaml"));
  const inventory = f.make({
    native: { root: f.root, directories: ["objects"], allowedSymlinkRoots: [f.root] },
  });
  const result = await inventory.inventory();
  expect(result.complete).toBe(false);
  expect(result.issueCodes).toContain("PATH");
  expect(result.issueCodes).toContain("SYMLINK_CYCLE");
  expect(result.issueCodes).toContain("INVALID_SOURCE_PATH");
  expect(result.keys.some((key) => key.includes("escape") || key.includes("cycle"))).toBe(false);
  expect(JSON.stringify(result.issueCodes)).not.toContain("private");
  await expect(inventory.fingerprint("native:objects/escape/private.md")).rejects.toThrow();
  await expect(inventory.fingerprint("diagram:views/escape.yaml")).rejects.toThrow();
});

test("hash requests cannot claim unregistered paths and incomplete bounded inventories report a limit", async () => {
  const f = await fixture();
  const inventory = f.make({ maxEntries: 2 });
  const result = await inventory.inventory();
  expect(result.complete).toBe(false);
  expect(result.issueCodes).toContain("SOURCE_SCAN_LIMIT");
  await expect(inventory.fingerprint("native:unregistered/no.md")).rejects.toThrow();
  await expect(inventory.fingerprint("diagram:../outside.yaml")).rejects.toThrow();
  await expect(inventory.fingerprint("foreign:objects/valid.md")).rejects.toThrow();
});

test("watchers report manifest and native rename/delete events with durable keys and close cleanly", async () => {
  const f = await fixture();
  const inventory = f.make();
  const events: FileChange[] = [];
  const errors: unknown[] = [];
  await inventory.watcher.start({
    onChange: (event) => events.push(event),
    onError: (error) => errors.push(error),
  });
  await writeFile(path.join(f.diagramRoot, "model.yaml"), "modeler: { name: changed }\n");
  await writeFile(path.join(f.root, "objects", "valid.md"), "external edit\n");
  await eventually(
    () =>
      events.some((event) => event.path === "diagram:model.yaml") &&
      events.some((event) => event.path === "native:objects/valid.md"),
  );
  await rename(
    path.join(f.root, "objects", "valid.md"),
    path.join(f.root, "objects", "renamed.md"),
  );
  await eventually(
    () =>
      events.some(
        (event) => event.path === "native:objects/valid.md" && event.event === "unlink",
      ) &&
      events.some((event) => event.path === "native:objects/renamed.md" && event.event === "add"),
  );
  await unlink(path.join(f.root, "objects", "renamed.md"));
  await eventually(() =>
    events.some((event) => event.path === "native:objects/renamed.md" && event.event === "unlink"),
  );
  await inventory.close();
  const count = events.length;
  await writeFile(path.join(f.root, "objects", "after-close.md"), "closed");
  await delay(160);
  expect(events).toHaveLength(count);
  expect(errors).toEqual([]);
});

test("shared children omit duplicate native watchers while retaining native periodic inventory", async () => {
  const f = await fixture();
  const inventory = f.make({ watchNative: false });
  const events: FileChange[] = [];
  const errors: unknown[] = [];
  await inventory.watcher.start({
    onChange: (event) => events.push(event),
    onError: (error) => errors.push(error),
  });
  await writeFile(path.join(f.root, "objects", "valid.md"), "shared-source edit");
  await writeFile(path.join(f.diagramRoot, "model.yaml"), "modeler: {} # changed\n");
  await eventually(() => events.some((event) => event.path === "diagram:model.yaml"));
  expect(events.every((event) => event.path.startsWith("diagram:"))).toBe(true);
  expect((await inventory.inventory()).keys).toContain("native:objects/valid.md");
  expect(await inventory.fingerprint("native:objects/valid.md")).toBe(
    createHash("sha256").update("shared-source edit").digest("hex"),
  );
  expect(errors).toEqual([]);
});

test("canonical domain sources join an isolated inventory without becoming view-owned", async () => {
  const f = await fixture();
  await mkdir(path.join(f.diagramRoot, "objects/graph/estimation/nodes"), { recursive: true });
  await writeFile(
    path.join(f.diagramRoot, "objects/graph/estimation/nodes", "root.yaml"),
    "id: root\n",
  );
  const inventory = f.make();
  expect((await inventory.inventory()).keys).toContain(
    "diagram:objects/graph/estimation/nodes/root.yaml",
  );
  expect(await inventory.fingerprint("diagram:objects/graph/estimation/nodes/root.yaml")).toBe(
    createHash("sha256").update("id: root\n").digest("hex"),
  );
});

test("shared domain inventory and watcher use the project owner while keeping child views local", async () => {
  const f = await fixture();
  const objectRoot = path.join(f.base, "project-objects");
  await mkdir(path.join(objectRoot, "objects/graph/shared/annotations"), { recursive: true });
  await writeFile(
    path.join(objectRoot, "objects/graph/shared/annotations", "note.yaml"),
    "id: note\n",
  );
  await mkdir(path.join(f.diagramRoot, "objects/graph/shared/annotations"), { recursive: true });
  await writeFile(
    path.join(f.diagramRoot, "objects/graph/shared/annotations", "private.yaml"),
    "id: ignored-child-copy\n",
  );
  const inventory = f.make({ objectRoot, watchNative: false });
  const before = await inventory.inventory();
  expect(before.complete).toBe(true);
  expect(before.keys).toContain("object:objects/graph/shared/annotations/note.yaml");
  expect(before.keys).toContain("diagram:views/.retained.yaml");
  expect(before.keys.some((key) => key.includes("private"))).toBe(false);
  await expect(
    inventory.fingerprint("diagram:objects/graph/shared/annotations/private.yaml"),
  ).rejects.toThrow();
  const events: FileChange[] = [],
    errors: unknown[] = [];
  await inventory.watcher.start({
    onChange: (event) => events.push(event),
    onError: (error) => errors.push(error),
  });
  await writeFile(
    path.join(objectRoot, "objects/graph/shared/annotations", "note.yaml"),
    "id: note\nlabel: Changed\n",
  );
  await eventually(() =>
    events.some((event) => event.path === "object:objects/graph/shared/annotations/note.yaml"),
  );
  expect(await inventory.fingerprint("object:objects/graph/shared/annotations/note.yaml")).toBe(
    createHash("sha256").update("id: note\nlabel: Changed\n").digest("hex"),
  );
  expect(errors).toEqual([]);
});

test("shared domain inventory rejects symlinks and never hashes unrelated project files", async () => {
  const f = await fixture();
  const objectRoot = path.join(f.base, "shared");
  await mkdir(path.join(objectRoot, "objects/graph/archimate/nodes"), { recursive: true });
  await writeFile(path.join(objectRoot, "private.json"), "private");
  await symlink(
    path.join(objectRoot, "private.json"),
    path.join(objectRoot, "objects/graph/archimate/nodes", "bad.json"),
  );
  const inventory = f.make({ objectRoot });
  expect(await inventory.inventory()).toMatchObject({
    complete: false,
    issueCodes: ["INVALID_SOURCE_PATH"],
  });
  await expect(
    inventory.fingerprint("object:objects/graph/archimate/nodes/bad.json"),
  ).rejects.toThrow();
  await expect(inventory.fingerprint("object:private.json")).rejects.toThrow();
});
