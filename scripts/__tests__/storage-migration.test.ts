import { expect, test } from "bun:test";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempDisposableSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parse } from "yaml";

const script = resolve(import.meta.dir, "../../dist/migration/261217-v2-to-v3.mjs");

function fixture(seedProject = true) {
  const temp = mkdtempDisposableSync(join(tmpdir(), "storage-migration-"));
  const source = join(temp.path, ".local");
  const backup = join(temp.path, ".local.old");
  function put(path: string, data: string | Uint8Array) {
    const file = join(source, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
  }
  function run(...args: string[]) {
    const child = Bun.spawnSync([process.execPath, script, source, ...args], { cwd: temp.path });
    return { code: child.exitCode, text: child.stdout.toString() + child.stderr.toString() };
  }
  mkdirSync(source);
  if (seedProject) put(".structree/projects/p.md", "---\nid: p\n---\nProject\n");
  return { source, backup, put, run, [Symbol.dispose]: () => temp.remove() };
}

test("preview writes nothing; apply renames the original and activates v3 without links or journals", () => {
  using f = fixture();
  f.put(".tasks/work-items/t.md", "task\r\n");
  f.put(".memory/.objects/memories/m.md", "native");
  f.put(".memory/notes/m.md", "file memory");
  f.put(".progress/item.md", "progress");
  f.put(".safe/safe-teams/team.md", "team");
  f.put(".safe/nodes/n.yaml", "id: n\ntype: safe-core:team\n");
  f.put(".structree/.object-mcp-operations/requests/x.json", '{"state":"committed"}');
  f.put(".transactions/receipt-abc.json", "receipt");
  f.put(".cache/index.sqlite", "cache");
  f.put(".config.yaml", "root: .local/.structree\n# keep my comment\n");
  const link = join(f.source, ".structree/work-items");
  symlinkSync("../.tasks/work-items", link);
  mkdirSync(join(f.source, ".structree/.domains/safe"), { recursive: true });
  symlinkSync("../../../.safe/nodes", join(f.source, ".structree/.domains/safe/nodes"));
  expect(f.run()).toMatchObject({ code: 0, text: expect.stringContaining("Dry run") });
  expect(existsSync(f.backup)).toBe(false);
  expect(existsSync(`${f.source}.v3`)).toBe(false);
  expect(existsSync(join(f.source, ".migration.yaml"))).toBe(false);
  expect(readFileSync(join(f.source, ".config.yaml"), "utf8")).toBe(
    "root: .local/.structree\n# keep my comment\n",
  );
  const original = lstatSync(f.source);
  expect(f.run("--apply").code).toBe(0);
  expect(lstatSync(f.backup).ino).toBe(original.ino);
  expect(existsSync(`${f.source}.v3`)).toBe(false);
  const read = (path: string) => readFileSync(join(f.source, path), "utf8");
  expect(read("objects/projects/p.md")).toBe("---\nid: p\n---\nProject\n");
  expect(read("objects/work-items/t.md")).toBe("task\r\n");
  expect(read("objects/memories/m.md")).toBe("native");
  expect(read("objects/safe-teams/team.md")).toBe("team");
  expect(read("objects/graph/safe/nodes/n.yaml")).toContain("safe-core:team");
  expect(read(".memory/notes/m.md")).toBe("file memory");
  expect(read(".progress/item.md")).toBe("progress");
  expect(read(".config.yaml")).toContain("root: .local/objects");
  expect(read(".config.yaml")).toContain("# keep my comment");
  expect(lstatSync(join(f.source, "objects/work-items")).isDirectory()).toBe(true);
  for (const old of [
    ".structree",
    ".memory/.objects",
    ".tasks",
    ".safe",
    ".transactions",
    ".cache",
    "objects/.object-mcp-operations",
  ])
    expect(existsSync(join(f.source, old))).toBe(false);
  expect(readlinkSync(join(f.backup, ".structree/work-items"))).toBe("../.tasks/work-items");
  expect(readFileSync(join(f.backup, ".cache/index.sqlite"), "utf8")).toBe("cache");
  writeFileSync(join(f.backup, ".tasks/work-items/t.md"), "updated");
  expect(f.run("--apply").code).not.toBe(0);
  expect(read("objects/work-items/t.md")).toBe("task\r\n");
});

test("flat native records, typed graph sources and model-local views retain their identities", () => {
  using f = fixture();
  f.put(".structree/work-items/t.md", "old flat owner");
  const second = ".diagram/.models/alt/.local";
  f.put(".diagram/.local.yaml", "root: .structree\nmodeler: { id: main, revision: 7 }\n");
  f.put(
    `${second}/.local.yaml`,
    "modeler: { id: alt, name: Alternate, managedBy: glsp-modeler, sourceScope: { version: 1, kind: project, primaryModelId: main } }",
  );
  f.put(".diagram/views/%40all.yaml", "layout: {}\n");
  f.put(".diagram/views/v.yaml", "id: v\nname: original\n");
  f.put(`${second}/views/v.json`, '{"id":"v","name":"other"}');
  f.put(".diagram/diagram/entities/e.yaml", "id: e\ntype: archimate4:component\n");
  f.put(".diagram/diagram/entities/u.yml", "id: u\ntype: concept\n");
  f.put(".diagram/diagram/relationships/local.json", '{"id":"local","type":"relates"}');
  f.put(".diagram/diagram/relationships/r.yaml", "id: r\ntype: estimation:parent-of\n");
  f.put(".diagram/diagram/annotations/rel.yaml", "id: rel\nkind: edge\n");
  f.put(".annotations/nodes/n.yaml", "id: n\ntype: universal:annotation\n");
  f.put(".relations/edges/custom.json", '{"id":"custom","type":"mine:edge"}');
  expect(f.run("--apply").code).toBe(0);
  const read = (path: string) => readFileSync(join(f.source, path), "utf8");
  expect(read("objects/work-items/t.md")).toBe("old flat owner");
  expect(parse(read("models/main/model.yaml"))).toEqual({ modeler: { id: "main", revision: 7 } });
  expect(read("models/alt/model.yaml")).toContain("primaryModelId: main");
  expect(read("models/main/views/%40all.yaml")).toBe("layout: {}\n");
  expect(read("models/main/views/v.yaml")).toContain("original");
  for (const path of [".config.yaml", ".migration.yaml"]) {
    expect(parse(read(path))).toEqual({
      migration: {
        currentVersion: 3,
        history: [{ id: "261217-v2-to-v3", from: 2, to: 3, appliedAt: expect.any(String) }],
      },
    });
  }
  expect(read(".config.yaml")).toBe(read(".migration.yaml"));
  expect(read("models/alt/views/v.json")).toContain("other");
  expect(parse(read("objects/graph/shared/nodes/u.yml"))).toEqual({
    id: "u",
    type: "universal:concept",
  });
  expect(JSON.parse(read("objects/graph/shared/edges/local.json"))).toEqual({
    id: "local",
    type: "universal:relates",
  });
  for (const path of [
    "archimate/nodes/e.yaml",
    "estimation/edges/r.yaml",
    "shared/nodes/u.yml",
    "shared/edges/custom.json",
    "shared/annotations/n.yaml",
    "shared/edge-attributes/rel.yaml",
  ])
    expect(read(`objects/graph/${path}`)).toContain("id");
});

for (const [name, path, data] of [
  ["pending transaction", ".transactions/prepared.json", "{}"],
  ["pending mutation", ".structree/.object-mcp-operations/pending/a.md", "x"],
  ["pending model evolution", ".diagram/.model-evolution/view-updates/i.json", "{}"],
  ["invalid model ID", ".diagram/.local.yaml", "modeler: { id: ../escape }"],
  ["custom root", ".config.yaml", "root: ./custom"],
  ["mixed layouts", "objects/projects/q.md", "new"],
  ["standalone diagram storage", "model.yaml", "modeler: { id: standalone }"],
  ["v1 data", ".progress/.objects/work-items/t.md", "v1"],
  [
    "unsettled request",
    ".structree/.object-mcp-operations/requests/r.json",
    '{"state":"prepared"}',
  ],
  ["invalid graph record", ".dfd/nodes/n.yml", "id: n\nid: b\n"],
  [
    "isolated model",
    ".diagram/.local.yaml",
    "modeler: { id: solo, sourceScope: { kind: isolated } }",
  ],
  ["non-directory object root", "objects", "owned file"],
] as const) {
  test(`refuses ${name} before creating output`, () => {
    using f = fixture();
    if (name === "pending model evolution") f.put(".diagram/.local.yaml", "modeler: { id: main }");
    f.put(path, data);
    const result = f.run("--apply");
    expect(result.code).toBe(1);
    expect(result.text).toContain(path);
    expect(existsSync(f.backup)).toBe(false);
    expect(existsSync(`${f.source}.v3`)).toBe(false);
  });
}

test("refuses conflicting owners and duplicate graph identities even under different filenames", () => {
  using f = fixture();
  f.put(".tasks/work-items/t.md", "task");
  f.put(".structree/work-items/t.md", "other task");
  expect(f.run("--apply").text).toContain("Conflict");
  expect(existsSync(f.backup)).toBe(false);
  using g = fixture();
  g.put(".bpmn/nodes/start.yaml", "id: shared\ntype: bpmn:start\n");
  g.put(".objects/nodes/other.yml", "id: shared\ntype: concept\n");
  expect(g.run("--apply").text).toContain("Conflict");
  expect(existsSync(g.backup)).toBe(false);
});

test("never follows unexpected source links or writes through a destination link", () => {
  using f = fixture();
  symlinkSync("..", join(f.source, ".structree/work-items"));
  expect(f.run("--apply").text).toContain(".structree/work-items");
  expect(existsSync(f.backup)).toBe(false);
  using g = fixture();
  symlinkSync(g.source, g.backup);
  expect(g.run("--apply").code).toBe(1);
  expect(existsSync(join(g.source, "objects"))).toBe(false);
});

test("a preexisting backup or staging directory never gets replaced", () => {
  for (const suffix of [".old", ".v3"]) {
    using f = fixture();
    const existing = f.source + suffix;
    mkdirSync(existing);
    const original = lstatSync(existing);
    expect(f.run("--apply").code).toBe(1);
    expect(lstatSync(existing).ino).toBe(original.ino);
    expect(existsSync(join(f.source, ".structree/projects/p.md"))).toBe(true);
  }
});

test("failed staging cannot move or overwrite the original vault", () => {
  using f = fixture();
  f.put(".structree/work-items", "not a directory");
  f.put(".tasks/work-items/child.md", "child");
  expect(f.run("--apply").code).toBe(1);
  expect(existsSync(f.backup)).toBe(false);
  expect(readFileSync(join(f.source, ".structree/work-items"), "utf8")).toBe("not a directory");
});

test.each([
  ["Objects/plugin.bin", "objects/plugin.bin"],
  ["Models/plugin.bin", "models/plugin.bin"],
  [".CONFIG.YAML", ".config.yaml"],
  [".MIGRATION.YAML", ".migration.yaml"],
])(
  "migration preserves distinct plugin spelling or refuses a staged alias: %s",
  (plugin, alias) => {
    using f = fixture();
    const data = new Uint8Array([0, 255, 13, 10]);
    f.put(plugin, data);
    const equivalent = existsSync(join(f.source, alias));
    const original = lstatSync(f.source);

    const result = f.run("--apply");

    expect(readFileSync(join(f.source, plugin))).toEqual(Buffer.from(data));
    if (equivalent) {
      expect(result.code).toBe(1);
      expect(result.text).toContain("Destination path conflict");
      expect(lstatSync(f.source).ino).toBe(original.ino);
      expect(readdirSync(dirname(f.source))).toEqual([".local"]);
    } else {
      expect(result.code).toBe(0);
      expect(lstatSync(f.backup).ino).toBe(original.ino);
      expect(readFileSync(join(f.source, "objects/projects/p.md"), "utf8")).toBe(
        "---\nid: p\n---\nProject\n",
      );
      expect(
        parse(readFileSync(join(f.source, ".migration.yaml"), "utf8")).migration.currentVersion,
      ).toBe(3);
    }
  },
);

test("mapped directory siblings cannot merge through an equivalent staged destination", () => {
  using f = fixture();
  f.put(".structree/work-items/Group/one.md", "first bytes");
  f.put(".tasks/work-items/group/two.md", "second bytes");
  const equivalent = existsSync(join(f.source, ".structree/work-items/group"));

  const result = f.run("--apply");

  if (equivalent) {
    expect(result.code).toBe(1);
    expect(result.text).toContain("Destination path conflict");
    expect(readFileSync(join(f.source, ".structree/work-items/Group/one.md"), "utf8")).toBe(
      "first bytes",
    );
    expect(readFileSync(join(f.source, ".tasks/work-items/group/two.md"), "utf8")).toBe(
      "second bytes",
    );
    expect(readdirSync(dirname(f.source))).toEqual([".local"]);
  } else {
    expect(result.code).toBe(0);
    expect(readFileSync(join(f.source, "objects/work-items/Group/one.md"), "utf8")).toBe(
      "first bytes",
    );
    expect(readFileSync(join(f.source, "objects/work-items/group/two.md"), "utf8")).toBe(
      "second bytes",
    );
  }
});

test("preserves unmanaged artifacts in place and omits only empty placeholder files", () => {
  using f = fixture();
  f.put(".diagram/.local.yaml", "modeler: { id: main }");
  f.put(".structree/projects/.placeholder", "non-empty");
  f.put(".dfd/nodes/readme.txt", "not a graph record");
  f.put(".safe/safe-plugin/note.md", "not a SAFe record");
  f.put(".tasks/plugin.txt", "not a task collection");
  f.put(".memory/.objects/plugin/note.md", "not a memory record");
  f.put(".diagram/plugin/note.md", "not a model source");
  f.put(".diagram/other-plugin/.transactions/prepared.json", "not a transaction");
  f.put(".structree/plugin/.object-mcp-operations/requests/config.json", "not a request");
  f.put("plugin/.model-evolution/view-updates/local.yml", "not an evolution intent");
  f.put("plugin/.cache/index.sqlite", new Uint8Array([0, 255, 13, 10]));
  f.put("plugin/.cache/.placeholder", "");
  f.put(".diagram/.model-evolution/.leases/empty/.placeholder", "");
  f.put("other.sqlite", "plugin data at the root");
  f.put(".logs/plugin.log", "not a dot-local log");
  f.put(".dfd/nodes/.placeholder", "");
  f.put("plugin/subdir/.placeholder/data", "not a placeholder file");
  mkdirSync(join(f.source, "plugin/empty"));

  const result = f.run("--apply");

  expect(result).toMatchObject({ code: 0 });
  for (const path of [
    ".structree/projects/.placeholder",
    ".dfd/nodes/readme.txt",
    ".safe/safe-plugin/note.md",
    ".tasks/plugin.txt",
    ".memory/.objects/plugin/note.md",
    ".diagram/plugin/note.md",
    ".diagram/other-plugin/.transactions/prepared.json",
    ".structree/plugin/.object-mcp-operations/requests/config.json",
    "plugin/.model-evolution/view-updates/local.yml",
    "plugin/.cache/index.sqlite",
    "other.sqlite",
    ".logs/plugin.log",
    "plugin/subdir/.placeholder/data",
  ]) {
    expect(readFileSync(join(f.source, path))).toEqual(readFileSync(join(f.backup, path)));
  }
  expect(lstatSync(join(f.source, "plugin/empty")).isDirectory()).toBe(true);
  expect(existsSync(join(f.source, "plugin/.cache/.placeholder"))).toBe(false);
  expect(existsSync(join(f.source, ".dfd/nodes/.placeholder"))).toBe(false);
  expect(existsSync(join(f.source, ".diagram/.model-evolution/.leases/empty/.placeholder"))).toBe(
    false,
  );
  expect(existsSync(join(f.source, "objects/projects/.placeholder"))).toBe(false);
  expect(existsSync(join(f.source, "objects/plugin"))).toBe(false);
  expect(existsSync(join(f.source, "models/main/plugin"))).toBe(false);
});

test("keeps confined unmanaged links verbatim without copying their targets as files", () => {
  using f = fixture();
  f.put("plugin/data/item", "plugin content");
  mkdirSync(join(f.source, "plugin/links"));
  symlinkSync("../data", join(f.source, "plugin/links/items"));
  symlinkSync("../data/missing", join(f.source, "plugin/links/.placeholder"));

  const result = f.run("--apply");

  expect(result).toMatchObject({ code: 0 });
  expect(readlinkSync(join(f.source, "plugin/links/items"))).toBe("../data");
  expect(readlinkSync(join(f.source, "plugin/links/.placeholder"))).toBe("../data/missing");
  expect(readFileSync(join(f.source, "plugin/links/items/item"), "utf8")).toBe("plugin content");
});

test("rejects an unmanaged link escaping the vault before staging", () => {
  using f = fixture();
  mkdirSync(join(f.source, "plugin"));
  symlinkSync("../../.local.old", join(f.source, "plugin/forbidden"));

  const result = f.run("--apply");

  expect(result).toMatchObject({ code: 1, text: expect.stringContaining("plugin/forbidden") });
  expect(existsSync(f.backup)).toBe(false);
  expect(existsSync(`${f.source}.v3`)).toBe(false);
});

const prior =
  "migration:\n  currentVersion: 2\n  history:\n    - id: prior\n      from: 1\n      to: 2\n      appliedAt: 2026-01-02T03:04:05Z\n";

test("preserves prior history and existing config while writing matching final YAML sections", () => {
  using f = fixture();
  f.put(
    ".config.yaml",
    `# leading\nroot: .local/.structree # root\n${prior}# setting\nplugin: { value: true }\n# closing\n`,
  );
  f.put(".migration.yaml", "# existing meta\nnote: keep\n");

  const result = f.run("--apply");

  expect(result).toMatchObject({ code: 0 });
  const config = readFileSync(join(f.source, ".config.yaml"), "utf8");
  const state = readFileSync(join(f.source, ".migration.yaml"), "utf8");
  for (const comment of ["# leading", "# root", "# setting", "# closing"]) {
    expect(config).toContain(comment);
  }
  expect(state).toContain("# existing meta");
  expect(Object.keys(parse(config))).toEqual(["root", "plugin", "migration"]);
  expect(Object.keys(parse(state))).toEqual(["note", "migration"]);
  expect(parse(config)).toMatchObject({ root: ".local/objects", plugin: { value: true } });
  expect(parse(state)).toMatchObject({ note: "keep" });
  const { migration } = parse(config);
  expect(parse(state).migration).toEqual(migration);
  expect(migration).toEqual({
    currentVersion: 3,
    history: [
      { id: "prior", from: 1, to: 2, appliedAt: "2026-01-02T03:04:05Z" },
      {
        id: "261217-v2-to-v3",
        from: 2,
        to: 3,
        appliedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
      },
    ],
  });
});

test("refuses conflicting or malformed migration metadata before creating output", () => {
  for (const metadata of [
    "migration: { currentVersion: 3, history: [] }",
    "migration: [2]",
    prior.replace("id: prior", "id: different"),
    prior.replace("2026-01-02", "2026-02-31"),
  ]) {
    using f = fixture();
    f.put(".config.yaml", prior);
    f.put(".migration.yaml", metadata);

    const result = f.run("--apply");

    expect(result).toMatchObject({ code: 1, text: expect.stringContaining(".migration.yaml") });
    expect(existsSync(f.backup)).toBe(false);
    expect(existsSync(`${f.source}.v3`)).toBe(false);
    expect(readFileSync(join(f.source, ".config.yaml"), "utf8")).toBe(prior);
  }
});

test("admits each canonical v2 record owner without a .structree directory", () => {
  for (const [path, destination, content] of [
    [".tasks/work-items/t.md", "objects/work-items/t.md", "task content"],
    [".memory/.objects/memories/m.md", "objects/memories/m.md", "memory content"],
    [".safe/safe-teams/t.md", "objects/safe-teams/t.md", "team content"],
    [".dfd/nodes/n.yml", "objects/graph/dfd/nodes/n.yml", "id: n\ntype: dfd:external-entity\n"],
  ] as const) {
    using f = fixture(false);
    f.put(path, content);

    expect(f.run("--apply")).toMatchObject({ code: 0 });
    expect(readFileSync(join(f.source, destination), "utf8")).toBe(content);
  }
});

test("admits a v2 marker, explicit v2 metadata, legacy config root, or empty native scaffold", () => {
  for (const [name, text] of [
    [".subsystem-layout-v2", undefined],
    [".config.yaml", "root: .local/.structree\n"],
    [".config.yaml", "root: ./.local/.structree\n"],
    [".migration.yaml", "migration: { currentVersion: 2, history: [] }\n"],
    [".structree/projects/.placeholder", ""],
  ] as const) {
    using f = fixture(false);
    if (text === undefined) mkdirSync(join(f.source, name));
    else f.put(name, text);

    expect(f.run("--apply")).toMatchObject({ code: 0 });
    expect(parse(readFileSync(join(f.source, ".migration.yaml"), "utf8"))).toMatchObject({
      migration: { currentVersion: 3 },
    });
  }
});

test("does not admit plugin-only trees or record suffix lookalikes", () => {
  using f = fixture(false);
  f.put(".structree/plugin/p.md", "not a registered collection");
  f.put(".structree/projects/settings.yml", "not a native record format");
  f.put(".tasks/not-work-items/task.md", "not a task");
  f.put(".dfd/nodes/n.yaml.bak", "not a graph record format");
  f.put("plugin/.migration.yaml", "migration: { currentVersion: 2, history: [] }\n");

  expect(f.run("--apply")).toMatchObject({
    code: 1,
    text: expect.stringContaining("No v2 project"),
  });
  expect(existsSync(f.backup)).toBe(false);
  expect(existsSync(`${f.source}.v3`)).toBe(false);
});

test("recognizes a secondary v2 manifest without weakening primary-model validation", () => {
  using f = fixture(false);
  f.put(
    ".diagram/.models/secondary/.local/.local.yaml",
    "modeler: { id: secondary, name: Secondary, managedBy: glsp-modeler, sourceScope: { version: 1, kind: project, primaryModelId: main } }",
  );

  expect(f.run("--apply")).toMatchObject({
    code: 1,
    text: expect.stringContaining("Missing or mismatched primary model"),
  });
  expect(existsSync(f.backup)).toBe(false);
  expect(existsSync(`${f.source}.v3`)).toBe(false);
});

test("leaves an unowned .diagram gitignore at its original path", () => {
  using f = fixture();
  f.put(".diagram/.gitignore", "/plugin-cache/\n");

  expect(f.run("--apply")).toMatchObject({ code: 0 });
  expect(readFileSync(join(f.source, ".diagram/.gitignore"), "utf8")).toBe("/plugin-cache/\n");
});

test("keeps confined plugin links inside managed trees without traversing them", () => {
  using f = fixture();
  f.put(".diagram/.local.yaml", "modeler: { id: main }");
  f.put(".diagram/.gitignore", "/.cache/\n");
  f.put("plugin/item.md", "plugin source");
  const pluginLinks = [".structree/projects/assets", ".dfd/nodes/notes", ".diagram/views/docs"];
  for (const path of pluginLinks) {
    const link = join(f.source, path);
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync("../../plugin", link);
  }

  expect(f.run("--apply")).toMatchObject({ code: 0 });
  for (const path of pluginLinks) expect(readlinkSync(join(f.source, path))).toBe("../../plugin");
  expect(readFileSync(join(f.source, "models/main/.gitignore"), "utf8")).toBe("/.cache/\n");
  expect(existsSync(join(f.source, "objects/projects/assets"))).toBe(false);
  expect(existsSync(join(f.source, "objects/graph/dfd/nodes/notes"))).toBe(false);
  expect(existsSync(join(f.source, "models/main/views/docs"))).toBe(false);
});

test("does not admit links masquerading as records, views, or recovery journals", () => {
  for (const path of [
    ".structree/projects/other.md",
    ".dfd/nodes/other.yaml",
    ".diagram/views/other.yml",
    ".diagram/.model-evolution/object-merges",
  ]) {
    using f = fixture();
    f.put(".diagram/.local.yaml", "modeler: { id: main }");
    const link = join(f.source, path);
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync("plugin-target", link);

    expect(f.run("--apply")).toMatchObject({ code: 1, text: expect.stringContaining(path) });
    expect(existsSync(f.backup)).toBe(false);
    expect(existsSync(`${f.source}.v3`)).toBe(false);
  }
});

test("drops only byte-exact markers at historical additive owner routes", () => {
  using f = fixture();
  const genuine = ".tasks/planning-scopes/.structree-layout-owner";
  f.put(genuine, "dot-local subsystem layout owner: planning-scopes\n");
  const lookalikes = [
    [".structree/planning-scopes/.structree-layout-owner", "planning-scopes\n"],
    [".tasks/work-items/.structree-layout-owner", "work-items\n"],
    [".tasks/planning-phases/.structree-layout-owner", "planning-phases\r"],
    [".dfd/nodes/.structree-layout-owner", "nodes\n"],
  ] as const;
  for (const [path, name] of lookalikes) f.put(path, `dot-local subsystem layout owner: ${name}`);

  expect(f.run("--apply")).toMatchObject({ code: 0 });
  expect(existsSync(join(f.source, genuine))).toBe(false);
  expect(existsSync(join(f.backup, genuine))).toBe(true);
  for (const [path, name] of lookalikes) {
    expect(readFileSync(join(f.source, path), "utf8")).toBe(
      `dot-local subsystem layout owner: ${name}`,
    );
  }
});

for (const path of [".config.yaml", ".migration.yaml"]) {
  for (const [phase, size] of [
    ["input", 5_000_002],
    ["output", 5_000_000],
  ] as const) {
    test(`rejects ${path} if ${phase} exceeds the migration byte limit`, () => {
      using f = fixture();
      const input = `#x ${"é".repeat((size - 4) / 2)}\n`;
      expect(Buffer.byteLength(input)).toBe(size);
      f.put(path, input);

      expect(f.run("--apply")).toMatchObject({ code: 1, text: expect.stringContaining(path) });
      expect(existsSync(f.backup)).toBe(false);
      expect(existsSync(`${f.source}.v3`)).toBe(false);
      expect(lstatSync(join(f.source, path)).size).toBe(size);
    });
  }
}

test("moves native records without reclassifying hidden native plugin paths", () => {
  using f = fixture();
  const retained = [
    ".structree/projects/.notes.md",
    ".structree/projects/nested/.plugin/record.md",
    ".memory/.objects/memories/.plugin/item.md",
  ];
  for (const path of retained) f.put(path, "---\nid: plugin\n---\nPlugin data\n");
  const empty = ".structree/projects/.empty-plugin";
  mkdirSync(join(f.source, empty));

  expect(f.run("--apply")).toMatchObject({ code: 0 });

  expect(readFileSync(join(f.source, "objects/projects/p.md"), "utf8")).toContain("id: p");
  for (const path of retained) {
    expect(readFileSync(join(f.source, path))).toEqual(readFileSync(join(f.backup, path)));
  }
  expect(lstatSync(join(f.source, empty)).isDirectory()).toBe(true);
  expect(existsSync(join(f.source, "objects/projects/.notes.md"))).toBe(false);
  expect(existsSync(join(f.source, "objects/projects/nested/.plugin"))).toBe(false);
  expect(existsSync(join(f.source, "objects/memories/.plugin"))).toBe(false);
});

test("does not detect v2 from hidden native or reader-excluded graph content", () => {
  using f = fixture(false);
  f.put(".structree/projects/.plugin/note.md", "---\nid: note\n---\nPlugin data\n");
  f.put(".structree/projects/.plugin.md", "---\nid: settings\n---\nPlugin data\n");
  f.put(".dfd/nodes/.CACHE/plugin.yaml", "id: plugin\ntype: dfd:external-entity\n");
  f.put(".dfd/nodes/.json", '{"id":"other-plugin","type":"dfd:external-entity"}');

  expect(f.run("--apply")).toMatchObject({
    code: 1,
    text: expect.stringContaining("No v2 project"),
  });
  expect(existsSync(f.backup)).toBe(false);
  expect(existsSync(`${f.source}.v3`)).toBe(false);
});

test("moves graph and view dotfiles only if the v2 model reader sees them", () => {
  using f = fixture();
  f.put(".diagram/.local.yaml", "modeler: { id: main }");
  f.put(".diagram/.cache/studio.sqlite", "owned model cache");
  const graph = "id: graph\ntype: dfd:external-entity\n";
  const view = '{"id":"view","name":"View"}';
  f.put(".dfd/nodes/.draft/.node.yml", graph);
  f.put(".diagram/views/.draft/.view.json", view);
  const retained = [
    ".dfd/nodes/.cache/plugin.yaml",
    ".dfd/nodes/.yaml",
    ".diagram/views/.Git/plugin.json",
    ".diagram/views/.json",
    ".diagram/.models/plugin/.local/.cache/plugin.db",
  ];
  for (const path of retained) f.put(path, "not a graph or view record");

  expect(f.run("--apply")).toMatchObject({ code: 0 });

  expect(readFileSync(join(f.source, "objects/graph/dfd/nodes/.draft/.node.yml"), "utf8")).toBe(
    graph,
  );
  expect(readFileSync(join(f.source, "models/main/views/.draft/.view.json"), "utf8")).toBe(view);
  expect(existsSync(join(f.source, ".diagram/.cache/studio.sqlite"))).toBe(false);
  expect(existsSync(join(f.source, "models/main/views/.Git/plugin.json"))).toBe(false);
  for (const path of retained) {
    expect(readFileSync(join(f.source, path))).toEqual(readFileSync(join(f.backup, path)));
  }
});

test("preserves binary cache content when .diagram has no manifest", () => {
  using f = fixture();
  const cache = ".diagram/.cache/plugin.db";
  const bytes = new Uint8Array([0, 255, 13, 10]);
  f.put(cache, bytes);

  expect(f.run("--apply")).toMatchObject({ code: 0 });

  expect(readFileSync(join(f.source, cache))).toEqual(Buffer.from(bytes));
});

test("preserves model-like plugin content when .diagram has no manifest", () => {
  using f = fixture();
  f.put(".diagram/.transactions/prepared.json", "plugin journal, not a transaction");
  f.put(".diagram/.model-evolution/view-updates/plugin.json", "plugin history");
  f.put(".diagram/views/plugin.yml", "plugin presentation");

  expect(f.run("--apply")).toMatchObject({ code: 0 });

  expect(readFileSync(join(f.source, ".diagram/.transactions/prepared.json"), "utf8")).toBe(
    "plugin journal, not a transaction",
  );
  expect(
    readFileSync(join(f.source, ".diagram/.model-evolution/view-updates/plugin.json"), "utf8"),
  ).toBe("plugin history");
  expect(readFileSync(join(f.source, ".diagram/views/plugin.yml"), "utf8")).toBe(
    "plugin presentation",
  );
});

test("preserves unexpected empty directories but retires managed scaffold and moved-file parents", () => {
  using f = fixture();
  mkdirSync(join(f.source, ".dfd/nodes/plugin-empty/deeper"), { recursive: true });
  f.put(".dfd/nodes/relocated/record.yml", "id: record\ntype: dfd:external-entity\n");
  f.put(".structree/projects/relocated/other.md", "---\nid: other\n---\nProject\n");
  f.put(".bpmn/nodes/.placeholder", "");

  expect(f.run("--apply")).toMatchObject({ code: 0 });

  expect(lstatSync(join(f.source, ".dfd/nodes/plugin-empty/deeper")).isDirectory()).toBe(true);
  expect(existsSync(join(f.source, "objects/graph/dfd/nodes/plugin-empty"))).toBe(false);
  expect(existsSync(join(f.source, ".dfd/nodes/relocated"))).toBe(false);
  expect(existsSync(join(f.source, ".structree/projects/relocated"))).toBe(false);
  expect(existsSync(join(f.source, ".bpmn"))).toBe(false);
  expect(existsSync(join(f.source, "objects/graph/bpmn/nodes"))).toBe(false);
  expect(readFileSync(join(f.source, "objects/graph/dfd/nodes/relocated/record.yml"), "utf8")).toBe(
    "id: record\ntype: dfd:external-entity\n",
  );
  expect(readFileSync(join(f.source, "objects/projects/relocated/other.md"), "utf8")).toBe(
    "---\nid: other\n---\nProject\n",
  );
});

test("preserves manifests and caches of ineligible child paths alongside genuine secondary models", () => {
  using f = fixture();
  f.put(".diagram/.local.yaml", "modeler: { id: main }");
  const unusable = [".plugin", "constructor", "prototype", "__proto__", "9plugin", "a".repeat(97)];
  const bytes = new Uint8Array([0, 255, 13, 10]);
  for (const child of unusable) {
    const mount = `.diagram/.models/${child}/.local`;
    f.put(`${mount}/.local.yaml`, "not: [model YAML\n");
    f.put(`${mount}/.cache/plugin.db`, bytes);
  }
  f.put(
    ".diagram/.models/valid-secondary/.local/.local.yaml",
    "modeler: { id: valid-secondary, name: Secondary, managedBy: glsp-modeler, sourceScope: { version: 1, kind: project, primaryModelId: main } }",
  );

  expect(f.run("--apply")).toMatchObject({ code: 0 });

  expect(parse(readFileSync(join(f.source, "models/main/model.yaml"), "utf8"))).toEqual({
    modeler: { id: "main" },
  });
  expect(parse(readFileSync(join(f.source, "models/valid-secondary/model.yaml"), "utf8"))).toEqual({
    modeler: {
      id: "valid-secondary",
      name: "Secondary",
      managedBy: "glsp-modeler",
      sourceScope: { version: 1, kind: "project", primaryModelId: "main" },
    },
  });
  for (const child of unusable) {
    const mount = join(f.source, ".diagram/.models", child, ".local");
    expect(readFileSync(join(mount, ".local.yaml"), "utf8")).toBe("not: [model YAML\n");
    expect(readFileSync(join(mount, ".cache/plugin.db"))).toEqual(Buffer.from(bytes));
    expect(existsSync(join(f.source, "models", child))).toBe(false);
  }
});

test("does not use a manifest below a hidden child path as v2 evidence", () => {
  using f = fixture(false);
  f.put(".diagram/.models/.plugin/.local/.local.yaml", "modeler: { id: plugin }");

  expect(f.run("--apply")).toMatchObject({
    code: 1,
    text: expect.stringContaining("No v2 project"),
  });
  expect(existsSync(f.backup)).toBe(false);
  expect(existsSync(`${f.source}.v3`)).toBe(false);
});

test("still refuses malformed data at an eligible secondary model path", () => {
  using f = fixture();
  const path = ".diagram/.models/secondary/.local/.local.yaml";
  f.put(".diagram/.local.yaml", "modeler: { id: main }");
  f.put(path, "not: [model YAML\n");

  expect(f.run("--apply")).toMatchObject({ code: 1, text: expect.stringContaining(path) });
  expect(existsSync(f.backup)).toBe(false);
  expect(existsSync(`${f.source}.v3`)).toBe(false);
});

test("refuses to publish a primary model with a child source binding", () => {
  using f = fixture(false);
  const path = ".diagram/.local.yaml";
  const manifest =
    "modeler: { id: main, sourceScope: { version: 1, kind: project, primaryModelId: upstream } }";
  f.put(path, manifest);

  expect(f.run("--apply")).toMatchObject({
    code: 1,
    text: expect.stringContaining("Primary model must be unbound"),
  });
  expect(existsSync(f.backup)).toBe(false);
  expect(existsSync(`${f.source}.v3`)).toBe(false);
  expect(readFileSync(join(f.source, path), "utf8")).toBe(manifest);
});

test.each([
  ["unmarked", "modeler: { id: candidate, name: Plugin }\n"],
  ["marked mismatched", "modeler: { id: another, name: Plugin, managedBy: glsp-modeler }\n"],
])("preserves %s secondary lookalikes and their auxiliary data", (_label, manifest) => {
  using f = fixture();
  f.put(".diagram/.local.yaml", "modeler: { id: main, name: Primary }");
  const candidate = ".diagram/.models/candidate/.local";
  const paths = [
    [`${candidate}/.local.yaml`, manifest],
    [`${candidate}/.cache/plugin.db`, new Uint8Array([0, 255])],
    [`${candidate}/.transactions/prepared.json`, "plugin journal bytes"],
    [`${candidate}/views/plugin.yml`, "plugin settings"],
  ] as const;
  for (const [path, bytes] of paths) f.put(path, bytes);

  expect(f.run("--apply")).toMatchObject({ code: 0 });

  for (const [path] of paths) {
    expect(readFileSync(join(f.source, path))).toEqual(readFileSync(join(f.backup, path)));
  }
  expect(existsSync(join(f.source, "models/candidate"))).toBe(false);
  expect(existsSync(join(f.source, "models/another"))).toBe(false);
});

test.each([
  ["non-map manifest", "[not, a, mapping]\n"],
  ["invalid marked ID", "modeler: { id: '../other', managedBy: glsp-modeler }\n"],
  [
    "invalid admitted binding version",
    "modeler: { id: child, managedBy: glsp-modeler, sourceScope: { version: 2, kind: project, primaryModelId: main } }",
  ],
])("rejects a canonical child with %s before staging", (_label, manifest) => {
  using f = fixture();
  const path = ".diagram/.models/child/.local/.local.yaml";
  f.put(".diagram/.local.yaml", "modeler: { id: main, name: Primary }");
  f.put(path, manifest);

  expect(f.run("--apply")).toMatchObject({ code: 1, text: expect.stringContaining(path) });
  expect(existsSync(f.backup)).toBe(false);
  expect(existsSync(`${f.source}.v3`)).toBe(false);
  expect(readFileSync(join(f.source, path), "utf8")).toBe(manifest);
});

test("upgrades a genuinely empty initializer memory reservation without a .structree vault", () => {
  using f = fixture(false);
  const reservation = ".memory/.objects";
  mkdirSync(join(f.source, reservation), { recursive: true });

  expect(f.run("--apply")).toMatchObject({ code: 0 });

  expect(lstatSync(join(f.backup, reservation)).isDirectory()).toBe(true);
  expect(existsSync(join(f.source, reservation))).toBe(false);
  expect(parse(readFileSync(join(f.source, ".migration.yaml"), "utf8"))).toMatchObject({
    migration: { currentVersion: 3 },
  });
});

test("does not detect v2 from a nonempty memory reservation containing only plugin data", () => {
  using f = fixture(false);
  const path = ".memory/.objects/plugin/data.sqlite";
  f.put(path, "plugin bytes");

  expect(f.run("--apply")).toMatchObject({
    code: 1,
    text: expect.stringContaining("No v2 project"),
  });
  expect(existsSync(f.backup)).toBe(false);
  expect(readFileSync(join(f.source, path), "utf8")).toBe("plugin bytes");
});

test("upgrades a placeholder-only memory reservation without moving its placeholder", () => {
  using f = fixture(false);
  const placeholder = ".memory/.objects/.placeholder";
  f.put(placeholder, "");

  expect(f.run("--apply")).toMatchObject({ code: 0 });
  expect(readFileSync(join(f.backup, placeholder), "utf8")).toBe("");
  expect(existsSync(join(f.source, placeholder))).toBe(false);
  expect(existsSync(join(f.source, ".memory/.objects"))).toBe(false);
});

test("a nonempty memory placeholder is not an empty reservation", () => {
  using f = fixture(false);
  const placeholder = ".memory/.objects/.placeholder";
  f.put(placeholder, "plugin bytes");
  expect(f.run("--apply")).toMatchObject({
    code: 1,
    text: expect.stringContaining("No v2 project"),
  });
  expect(readFileSync(join(f.source, placeholder), "utf8")).toBe("plugin bytes");
  expect(existsSync(f.backup)).toBe(false);
});

for (const extra of [0, 1]) {
  test(`rejects a primary manifest that exceeds the editor size cap on ${extra ? "input" : "serialization"}`, () => {
    using f = fixture(false);
    const path = ".diagram/.local.yaml";
    const prefix = "modeler:\n  id: main\n# ";
    const size = 64 * 1024 * 1024 + extra;
    f.put(path, prefix + "a".repeat(size - prefix.length));

    expect(f.run("--apply")).toMatchObject({ code: 1, text: expect.stringContaining(path) });
    expect(existsSync(f.backup)).toBe(false);
    expect(existsSync(`${f.source}.v3`)).toBe(false);
    expect(lstatSync(join(f.source, path)).size).toBe(size);
  });
}
