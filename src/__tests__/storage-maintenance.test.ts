import { expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { defaultConfig, fixture, initializeStdio } from "./storage-maintenance-fixture.ts";

test("writable startup requires an explicit offline upgrade for v2 without creating state", () => {
  using f = fixture();
  f.put(".structree/projects/sample.md", "v2 bytes");
  const result = f.run("status");
  expect(result.code).not.toBe(0);
  expect(result.stderr).toContain("doctor migrate");
  expect(readdirSync(f.root)).toEqual([".local"]);
  expect(readdirSync(f.at(""))).toEqual([".structree"]);
});

test.each([
  [".tasks/work-items/legacy.md", "unmodified v2 source"],
  [".memory/.objects/memories/legacy.md", "unmodified v2 source"],
  [".safe/safe-pis/legacy.md", "unmodified v2 source"],
  [".bpmn/nodes/legacy.yaml", "unmodified v2 source"],
  [
    ".diagram/.models/alternate/.local/.local.yaml",
    "modeler: { id: alternate, name: Alternate, managedBy: glsp-modeler, sourceScope: { version: 1, kind: project, primaryModelId: main } }",
  ],
] as const)("writable startup leaves a partial v2 source untouched: %s", (source, contents) => {
  using f = fixture();
  f.put(source, contents);
  const result = f.run("status");
  expect(result.code).not.toBe(0);
  expect(result.stderr).toContain("doctor migrate");
  expect(f.read(source)).toBe(contents);
  expect(existsSync(f.at("objects"))).toBe(false);
  expect(existsSync(f.at(".migration.yaml"))).toBe(false);
});

test("a v2 placeholder scaffold requires Doctor before starting writable storage", () => {
  using f = fixture();
  const placeholder = ".structree/projects/.placeholder";
  f.put(placeholder, "");
  const startup = f.run("status");
  expect(startup.code).not.toBe(0);
  expect(startup.stderr).toContain("doctor migrate");
  expect(existsSync(f.at("objects"))).toBe(false);
  const migration = f.run("doctor", "migrate");
  expect(migration.code).toBe(0);
  expect(JSON.parse(migration.stdout).applied).toEqual(["261217-v2-to-v3"]);
  expect(existsSync(f.at(placeholder))).toBe(false);
  expect(readFileSync(join(f.root, ".local.old", placeholder), "utf8")).toBe("");
});

test("existing v3 storage can coexist with legacy-named plugin directories", () => {
  using f = fixture();
  f.put(".config.yaml", defaultConfig);
  f.put(".diagram/.gitignore", "plugin pattern");
  const pluginModel = ".diagram/.models/.plugin/.local/.local.yaml";
  f.put(pluginModel, "plugin manifest bytes");
  f.put(".tasks/other-plugin/work-items/notes.md", "plugin notes");
  f.put(".structree/projects/cache.txt", "plugin cache");
  f.put(".structree/projects/.plugin/cache.md", "hidden plugin bytes");
  mkdirSync(f.at("objects"));
  expect(f.run("status").code).toBe(0);
  expect(f.read(".structree/projects/cache.txt")).toBe("plugin cache");
  expect(f.read(".structree/projects/.plugin/cache.md")).toBe("hidden plugin bytes");
  expect(f.read(".diagram/.gitignore")).toBe("plugin pattern");
  expect(f.read(pluginModel)).toBe("plugin manifest bytes");
  expect(f.read(".tasks/other-plugin/work-items/notes.md")).toBe("plugin notes");
  expect(parse(f.read(".migration.yaml")).migration.history).toEqual([]);
});

test("startup cannot initialize over a v2 backup when the migration was interrupted", () => {
  using f = fixture();
  const backup = join(f.root, ".local.old");
  mkdirSync(backup);
  writeFileSync(join(backup, "original.txt"), "original bytes");
  const result = f.run("serve");
  expect(result.code).not.toBe(0);
  expect(result.stderr).toContain(".local.old");
  expect(readdirSync(f.root)).toEqual([".local.old"]);
  expect(readFileSync(join(backup, "original.txt"), "utf8")).toBe("original bytes");
});

test.each(["unpublished", "config only", "manifest only", "adopted", "wrong step"])(
  "startup and explicit migration preserve ambiguous publication bytes (%s)",
  (state) => {
    using f = fixture();
    const backup = join(f.root, ".local.old");
    mkdirSync(backup);
    writeFileSync(join(backup, "original.txt"), "original bytes");
    f.put("objects/plugin.txt", "published bytes");
    const migration = {
      currentVersion: 3,
      history:
        state === "adopted"
          ? []
          : [
              {
                id: state === "wrong step" ? "another-step" : "261217-v2-to-v3",
                from: 2,
                to: 3,
                appliedAt: "2026-12-17T00:00:00.000Z",
              },
            ],
    };
    const metadata = `migration: ${JSON.stringify(migration)}\n`;
    const config =
      state === "unpublished" || state === "manifest only"
        ? defaultConfig
        : defaultConfig + metadata;
    const manifest = state === "unpublished" || state === "config only" ? undefined : metadata;
    f.put(".config.yaml", config);
    if (manifest) f.put(".migration.yaml", manifest);

    for (const args of [["status"], ["doctor", "migrate"]]) {
      const result = f.run(...args);
      expect(result.code).not.toBe(0);
      expect(result.stderr).toContain(".local.old");
      expect(f.read(".config.yaml")).toBe(config);
      if (manifest) expect(f.read(".migration.yaml")).toBe(manifest);
      else expect(existsSync(f.at(".migration.yaml"))).toBe(false);
      expect(f.read("objects/plugin.txt")).toBe("published bytes");
      expect(readFileSync(join(backup, "original.txt"), "utf8")).toBe("original bytes");
    }
  },
);

test("writable startup does not stamp an unversioned mixed layout", () => {
  using f = fixture();
  f.put(".structree/projects/sample.md", "v2 bytes");
  mkdirSync(f.at("objects"));
  const result = f.run("status");
  expect(result.code).not.toBe(0);
  expect(result.stderr).toContain("Mixed v2 and v3");
  expect(readdirSync(f.at("")).sort()).toEqual([".structree", "objects"]);
});

test("doctor migrate upgrades v2 once and preserves mirrored history on a second run", () => {
  using f = fixture();
  const record = [
    "---",
    "id: sample",
    "name: Sample",
    "title: Sample project",
    "description: This fixture retains the native project record.",
    "createdAt: 2026-12-17T00:00:00.000Z",
    "updatedAt: 2026-12-17T00:00:00.000Z",
    "retiredAt: null",
    "tags: {}",
    "metadata: {}",
    "relations: { partOf: null }",
    "---",
    "",
  ].join("\n");
  f.put(".structree/projects/sample.md", record);
  f.put(".structree/other-plugin/settings.txt", "plugin data");
  f.put(".config.yaml", defaultConfig);
  const result = f.run("doctor", "migrate", "--project", f.root);
  expect(result).toMatchObject({ code: 0 });
  expect(f.read("objects/projects/sample.md")).toBe(record);
  const manifest = f.read(".migration.yaml");
  expect(parse(manifest)).toEqual({
    migration: {
      currentVersion: 3,
      history: [
        expect.objectContaining({
          id: "261217-v2-to-v3",
          from: 2,
          to: 3,
          appliedAt: expect.any(String),
        }),
      ],
    },
  });
  expect(parse(f.read(".config.yaml")).migration).toEqual(parse(manifest).migration);
  expect(f.run("doctor", "migrate").code).toBe(0);
  expect(f.read(".migration.yaml")).toBe(manifest);
  expect(f.run("status")).toMatchObject({ code: 0 });
  expect(f.read(".structree/other-plugin/settings.txt")).toBe("plugin data");
  expect(existsSync(join(f.root, ".local.old", ".structree/projects/sample.md"))).toBe(true);
});

test("writable startup stamps an existing v3 layout without recording an upgrade or changing config values", () => {
  using f = fixture();
  f.put(".config.yaml", defaultConfig);
  mkdirSync(f.at("objects"));
  const result = f.run("status");
  expect(result).toMatchObject({ code: 0 });
  expect(f.read(".config.yaml")).toContain("# keep this comment");
  const config = parse(f.read(".config.yaml"));
  expect(Object.keys(config).at(-1)).toBe("migration");
  expect(config).toEqual({
    ...parse(defaultConfig),
    migration: { currentVersion: 3, history: [] },
  });
  expect(parse(f.read(".migration.yaml"))).toEqual({ migration: config.migration });
  expect(existsSync(join(f.root, ".local.old"))).toBe(false);
});

test("read-only status does not stamp unversioned storage", () => {
  using f = fixture();
  f.put(".config.yaml", defaultConfig);
  mkdirSync(f.at("objects"));
  expect(f.run("status", "--profile", "strict-read-only").code).toBe(0);
  expect(f.read(".config.yaml")).toBe(defaultConfig);
  expect(readdirSync(f.at("")).sort()).toEqual([".config.yaml", "objects"]);
});

test("writable startup does not overwrite divergent migration metadata", () => {
  using f = fixture();
  const configured = `${defaultConfig}migration: { currentVersion: 2, history: [] }\n`;
  const manifest = "migration: { currentVersion: 3, history: [] }\n";
  f.put(".config.yaml", configured);
  f.put(".migration.yaml", manifest);
  mkdirSync(f.at("objects"));
  const result = f.run("status");
  expect(result.code).not.toBe(0);
  expect(result.stderr).toContain("disagree");
  expect(f.read(".config.yaml")).toBe(configured);
  expect(f.read(".migration.yaml")).toBe(manifest);
});

test("writable startup reconstructs a missing version mirror from the surviving history", () => {
  using f = fixture();
  const migration = {
    currentVersion: 3,
    history: [{ id: "fixture-v2-to-v3", from: 2, to: 3, appliedAt: "2026-12-17T00:00:00.000Z" }],
  };
  f.put(".config.yaml", `${defaultConfig}migration: ${JSON.stringify(migration)}\n`);
  mkdirSync(f.at("objects"));
  expect(f.run("status").code).toBe(0);
  expect(parse(f.read(".migration.yaml"))).toEqual({ migration });
});

test.each([["CLI"], ["MCP"]] as const)(
  "writable %s startup uses Doctor to back up and repair a stale view",
  async (entry) => {
    using f = fixture();
    if (entry === "MCP") {
      const state = join(f.root, "relocated-state");
      mkdirSync(state);
      symlinkSync(state, f.at(""), "dir");
    }
    f.put(".config.yaml", defaultConfig);
    mkdirSync(f.at("objects"));
    f.put(
      "models/primary/model.yaml",
      "root: objects\nmodeler: { id: primary, name: Model, revision: 1, managedBy: glsp-modeler }\n",
    );
    const view = "models/primary/views/main.json";
    const contents = JSON.stringify({
      id: "main",
      name: "Main",
      nodes: { ghost: { id: "ghost", entityId: "missing", x: 10, y: 20, width: 120, height: 60 } },
      edges: {},
    });
    f.put(view, contents);
    if (entry === "CLI") expect(f.run("status").code).toBe(0);
    else await initializeStdio(f.root);
    expect(parse(f.read(view)).nodes).toEqual({});
    const backups = f.at("models/primary/.doctor-backups");
    const [backup] = readdirSync(backups);
    expect(backup).toBeDefined();
    if (!backup) throw new Error("Expected a Doctor backup");
    expect(readFileSync(join(backups, backup, "views/main.json"), "utf8")).toBe(contents);
  },
  15_000,
);

test("writable startup does not stamp a linked project configuration", () => {
  using f = fixture();
  mkdirSync(f.at("objects"), { recursive: true });
  const shared = join(f.root, "shared-config.yaml");
  writeFileSync(shared, defaultConfig);
  symlinkSync(shared, f.at(".config.yaml"));
  const result = f.run("status");
  expect(result.code).not.toBe(0);
  expect(result.stderr).toContain("regular files");
  expect(readFileSync(shared, "utf8")).toBe(defaultConfig);
  expect(existsSync(f.at(".migration.yaml"))).toBe(false);
});

test("startup and project Doctor do not repair through a redirected models directory", () => {
  using f = fixture();
  f.put(".config.yaml", defaultConfig);
  mkdirSync(f.at("objects"));
  const models = join(f.root, "shared-models");
  const model = join(models, "primary");
  mkdirSync(join(model, "views"), { recursive: true });
  writeFileSync(
    join(model, "model.yaml"),
    "root: objects\nmodeler: { id: primary, name: Model, revision: 1, managedBy: glsp-modeler }\n",
  );
  const view = join(model, "views/main.json");
  const original = JSON.stringify({
    id: "main",
    name: "Main",
    nodes: { ghost: { id: "ghost", entityId: "missing", x: 10, y: 20, width: 120, height: 60 } },
    edges: {},
  });
  writeFileSync(view, original);
  symlinkSync(models, f.at("models"), "dir");
  expect(f.run("status").code).not.toBe(0);
  expect(existsSync(f.at(".migration.yaml"))).toBe(false);
  expect(f.run("doctor", "--repair").code).not.toBe(0);
  expect(readFileSync(view, "utf8")).toBe(original);
  expect(readdirSync(model).sort()).toEqual(["model.yaml", "views"]);
});
