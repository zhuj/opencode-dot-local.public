import { expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, renameSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { readStorageMigration, stampStorageMigration } from "../app/storage-migration-state.ts";
import { projectStateFilesystem } from "../storage-paths.ts";
import { defaultConfig, fixture } from "./storage-maintenance-fixture.ts";

const adopted = { currentVersion: 3, history: [] };

test("concurrent v3 adoption publishes the same migration state in both files", async () => {
  using f = fixture();
  f.put(".config.yaml", defaultConfig);
  const first = projectStateFilesystem(f.root);
  const second = projectStateFilesystem(f.root);
  try {
    await Promise.all([
      stampStorageMigration(first, adopted),
      stampStorageMigration(second, adopted),
    ]);
    expect(parse(f.read(".config.yaml")).migration).toEqual(adopted);
    expect(parse(f.read(".migration.yaml")).migration).toEqual(adopted);
  } finally {
    await Promise.all([first.close(), second.close()]);
  }
});

test("metadata publication stays bound to the admitted project state directory", async () => {
  using f = fixture();
  f.put(".config.yaml", defaultConfig);
  mkdirSync(f.at("objects"));
  const files = projectStateFilesystem(f.root);
  try {
    expect(await files.readDirectory()).toHaveLength(2);
    expect((await readStorageMigration(files)).state).toBeUndefined();
    const retired = join(f.root, "retired-state");
    renameSync(f.at(""), retired);
    mkdirSync(f.at(""));
    await expect(stampStorageMigration(files, adopted)).rejects.toMatchObject({ code: "PATH" });
    expect(existsSync(f.at(".config.yaml"))).toBe(false);
    expect(existsSync(f.at(".migration.yaml"))).toBe(false);
    expect(existsSync(join(retired, ".migration.yaml"))).toBe(false);
  } finally {
    await files.close();
  }
});

test.each([false, true])("legacy diagram mounts are untouched (mixed: %s)", (mixed) => {
  using f = fixture();
  const legacy = "modeler: { id: legacy, name: Legacy, revision: 1, managedBy: glsp-modeler }\n";
  const primary = "modeler: { id: primary, name: Primary, revision: 1, managedBy: glsp-modeler }\n";
  f.put("model.yaml", legacy);
  if (mixed) f.put("models/primary/model.yaml", primary);
  for (const args of [["status"], ["doctor", "migrate"]]) {
    const result = f.run(...args);
    expect(result.code).not.toBe(0);
    expect(result.stderr).toContain("diagram storage");
    expect(readdirSync(f.at("")).sort()).toEqual(mixed ? ["model.yaml", "models"] : ["model.yaml"]);
    expect(f.read("model.yaml")).toBe(legacy);
    if (mixed) expect(f.read("models/primary/model.yaml")).toBe(primary);
  }
});

test.each([
  ["unmarked", "modeler: { id: plugin, name: Plugin }\n"],
  ["marked mismatched", "modeler: { id: other, name: Plugin, managedBy: glsp-modeler }\n"],
])("%s secondary lookalikes are neither standalone nor mixed v2 evidence", (_label, manifest) => {
  using f = fixture();
  const path = ".diagram/.models/plugin/.local/.local.yaml";
  const cache = ".diagram/.models/plugin/.local/.cache/plugin.db";
  const journal = ".diagram/.models/plugin/.local/.transactions/prepared.json";
  f.put(".config.yaml", defaultConfig);
  f.put(path, manifest);
  f.put(cache, "plugin cache");
  f.put(journal, "plugin journal");

  const explicit = f.run("doctor", "migrate");
  expect(explicit).toMatchObject({ code: 0 });
  expect(JSON.parse(explicit.stdout).applied).toEqual([]);
  expect(existsSync(f.at("objects"))).toBe(false);
  expect(existsSync(f.at(".migration.yaml"))).toBe(false);
  expect(existsSync(join(f.root, ".local.old"))).toBe(false);

  mkdirSync(f.at("objects"));
  expect(f.run("status")).toMatchObject({ code: 0 });
  expect(parse(f.read(".migration.yaml")).migration).toEqual(adopted);
  expect(f.read(path)).toBe(manifest);
  expect(f.read(cache)).toBe("plugin cache");
  expect(f.read(journal)).toBe("plugin journal");
});

test.each([
  ["malformed YAML", "modeler: [\n"],
  ["non-map YAML", "[not, a, mapping]\n"],
  ["invalid marked ID", "modeler: { id: '../other', managedBy: glsp-modeler }\n"],
])("writable startup rejects canonical secondary candidates with %s", (_label, contents) => {
  using f = fixture();
  const path = ".diagram/.models/child/.local/.local.yaml";
  f.put(path, contents);
  const result = f.run("status");
  expect(result.code).not.toBe(0);
  expect(result.stderr).toContain(path);
  expect(f.read(path)).toBe(contents);
  expect(existsSync(f.at("objects"))).toBe(false);
  expect(existsSync(f.at(".migration.yaml"))).toBe(false);
});

test("writable startup leaves an empty v2 memory reservation for explicit migration", () => {
  using f = fixture();
  const reservation = ".memory/.objects";
  mkdirSync(f.at(reservation), { recursive: true });
  f.put(".config.yaml", defaultConfig);

  const startup = f.run("status");
  expect(startup.code).not.toBe(0);
  expect(startup.stderr).toContain("doctor migrate");
  expect(readdirSync(f.at(reservation))).toEqual([]);
  expect(f.read(".config.yaml")).toBe(defaultConfig);
  expect(existsSync(f.at("objects"))).toBe(false);
  expect(existsSync(f.at(".migration.yaml"))).toBe(false);

  const migration = f.run("doctor", "migrate");
  expect(migration).toMatchObject({ code: 0 });
  expect(JSON.parse(migration.stdout).applied).toEqual(["261217-v2-to-v3"]);
  expect(readdirSync(join(f.root, ".local.old", reservation))).toEqual([]);
  expect(parse(f.read(".migration.yaml")).migration.currentVersion).toBe(3);
});

test("writable startup preserves a nonempty plugin-only memory subtree", () => {
  using f = fixture();
  const plugin = ".memory/.objects/plugin/cache.db";
  f.put(".config.yaml", defaultConfig);
  f.put(plugin, "plugin bytes");
  mkdirSync(f.at("objects"));

  expect(f.run("status")).toMatchObject({ code: 0 });
  expect(f.read(plugin)).toBe("plugin bytes");
  expect(parse(f.read(".migration.yaml")).migration).toEqual(adopted);
  expect(existsSync(join(f.root, ".local.old"))).toBe(false);
});

test.each([false, true])("Doctor checks relocated memory for legacy content (%s)", (legacy) => {
  using f = fixture();
  f.put(".config.yaml", defaultConfig);
  const memory = join(f.root, "relocated-memory");
  mkdirSync(memory);
  symlinkSync(memory, f.at(".memory"), "dir");
  f.put(legacy ? ".memory/.objects/memories/sample.md" : ".memory/notes.md", "retained bytes");
  mkdirSync(f.at("objects"));

  const result = f.run("status");

  if (legacy) {
    expect(result.stderr).toContain("Mixed v2 and v3");
    expect(result.code).not.toBe(0);
    expect(existsSync(f.at(".migration.yaml"))).toBe(false);
    expect(f.read(".memory/.objects/memories/sample.md")).toBe("retained bytes");
  } else {
    expect(result).toMatchObject({ code: 0 });
    expect(parse(f.read(".migration.yaml")).migration).toEqual(adopted);
    expect(f.read(".memory/notes.md")).toBe("retained bytes");
  }
});

test("a placeholder-only memory reservation still requires offline migration", () => {
  using f = fixture();
  f.put(".config.yaml", defaultConfig);
  f.put(".memory/.objects/.placeholder", "");

  const result = f.run("status");

  expect(result.code).not.toBe(0);
  expect(result.stderr).toContain("doctor migrate");
  expect(existsSync(f.at("objects"))).toBe(false);
  expect(existsSync(f.at(".migration.yaml"))).toBe(false);
});
