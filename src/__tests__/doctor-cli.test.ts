import { afterEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { type DoctorNativeSourceOwner, runDiagramDoctor } from "#diagram/dot-local/doctor.js";
import { hashSource, SourceFiles } from "#diagram/dot-local/source-files.js";
import { projectMergeOwnership } from "#diagram/object-merge/native-ownership.js";
import { buildBunServer } from "../../scripts/build-server.ts";
import { withChildTimeout } from "../../test/helpers/timing.ts";
import { resolveDoctorTarget } from "../app/doctor-target.ts";
import { buildDoctorCliProbes, runApplicationDoctor } from "../doctor-cli.ts";
import { defineConfig } from "../lib/config.ts";
import { doctorExitCode, runDoctorReport } from "../lib/doctor/index.ts";
import { FileStore } from "../lib/filesystem.ts";
import { ObjectRegistry } from "../lib/registry.ts";
import { coreDefinitions } from "../registry.ts";

const roots: string[] = [];
async function root(): Promise<string> {
  const directory = await fs.mkdtemp(path.join(tmpdir(), "doctor-cli-"));
  roots.push(directory);
  return fs.realpath(directory);
}
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((directory) => fs.rm(directory, { recursive: true, force: true })),
  );
});

type ChildResult = {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
};
test("doctor preview-placement refuses an unbound empty vault without bootstrapping", async () => {
  const directory = await root();
  const cli = path.resolve(import.meta.dir, "../cli.ts");
  const result = await run(cli, directory, ["doctor", "preview-placement", "--project", directory]);
  expect(result.code).toBe(3);
  expect(JSON.parse(result.stdout)).toMatchObject({
    schema: "object-placement-preview/v1",
    complete: false,
  });
  expect(await fs.readdir(directory)).toEqual([]);
});

async function run(
  entry: string,
  cwd: string,
  args: readonly string[],
  timeoutMs = 10_000,
): Promise<ChildResult> {
  const child = Bun.spawn([process.execPath, "--no-install", entry, ...args], {
    cwd: await fs.realpath(cwd),
    stdout: "pipe",
    stderr: "pipe",
  });
  const exit = child.exited;
  const stdout = new Response(child.stdout).text();
  const stderr = new Response(child.stderr).text();
  let timedOut = false;
  const guard = withChildTimeout(child, timeoutMs, () => {
    timedOut = true;
  });
  // The guard SIGKILLs the child on timeout, which lets the exit/output
  // promises settle; timedOut is read only after that settlement.
  try {
    await Promise.all([exit, stdout, stderr]);
    if (!timedOut) {
      const [code, output, errors] = await Promise.all([exit, stdout, stderr]);
      return { code, stdout: output, stderr: errors, timedOut: false };
    }
    const [code, output, errors] = await Promise.all([exit, stdout, stderr]);
    return { code, stdout: output, stderr: errors, timedOut: true };
  } catch (error) {
    child.kill("SIGKILL");
    await Promise.allSettled([exit, stdout, stderr]);
    throw error;
  } finally {
    guard.clear();
  }
}

test("doctor diagnoses explicit existing root despite malformed normal configuration", async () => {
  const directory = await root();
  const localConfig = path.join(directory, ".local", ".config.yaml");
  await fs.mkdir(path.dirname(localConfig), { recursive: true });
  await fs.writeFile(localConfig, "invalid: [\n");
  const result = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, [
    "doctor",
    "--root",
    directory,
  ]);
  expect(result.timedOut).toBe(false);
  expect(result.code).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    version: 1,
    status: "complete",
    requestedProbes: ["root", "inventory"],
  });
  expect(result.stderr).toBe("");
  expect(await fs.readdir(directory)).toEqual([".local"]);
  expect(await fs.readdir(path.dirname(localConfig))).toEqual([".config.yaml"]);
});

test("doctor initializes an empty project vault on first writable access only", async () => {
  const directory = await root();
  const state = path.join(directory, ".local");
  await fs.mkdir(state);
  const cli = path.resolve(import.meta.dir, "../cli.ts");
  const checked = await run(cli, directory, ["doctor", "--check"]);
  expect(checked.code).toBe(3);
  expect(await fs.readdir(state)).toEqual([]);
  const opened = await run(cli, directory, ["doctor"]);
  expect(opened.code).toBe(0);
  expect(JSON.parse(opened.stdout)).toMatchObject({ status: "complete", mode: "repair" });
  expect(await fs.readdir(path.join(state, "objects/projects"))).toEqual([]);
  expect(await fs.readdir(path.join(state, ".progress"))).toEqual([]);
  const names = await fs.readdir(state);
  expect(names).toContain(".migration.yaml");
  for (const name of [".memory", "models", ".cache"]) expect(names).not.toContain(name);
  expect((await run(cli, directory, ["doctor"])).code).toBe(0);
  expect(await fs.readdir(state)).toEqual(names);
  const preview = await run(cli, directory, [
    "doctor",
    "preview-placement",
    "--project",
    await fs.realpath(directory),
  ]);
  expect(preview.code).toBe(0);
  expect(JSON.parse(preview.stdout)).toMatchObject({ complete: true, candidates: [] });
  expect(await fs.readdir(state)).toEqual(names);
});

test("doctor runs without arguments over existing project sources and does not initialize diagrams", async () => {
  const directory = await root();
  await fs.mkdir(path.join(directory, ".local", "objects"), { recursive: true });
  const result = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, ["doctor"]);
  expect(result.timedOut).toBe(false);
  expect(result.code).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    version: 1,
    status: "complete",
    mode: "repair",
    requestedProbes: ["root", "inventory", "source-validation"],
    diagram: { status: "not-applicable", storageCount: 0, repairs: [] },
  });
  expect(result.stderr).toBe("");
  expect(await fs.readdir(path.join(directory, ".local"))).toEqual(["objects"]);
});

test("doctor --check discovers an ancestor project and honors its configured source root", async () => {
  const directory = await root();
  const nested = path.join(directory, "src", "nested");
  await fs.mkdir(nested, { recursive: true });
  await fs.mkdir(path.join(directory, ".local"));
  await fs.mkdir(path.join(directory, "configured-sources"));
  const configuration = "root: configured-sources\nembeddings:\n  provider: disabled\n";
  await fs.writeFile(path.join(directory, ".local", ".config.yaml"), configuration);
  const result = await run(path.resolve(import.meta.dir, "../cli.ts"), nested, [
    "doctor",
    "--check",
  ]);
  expect(result.timedOut).toBe(false);
  expect(result.code).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    status: "complete",
    mode: "check",
    diagram: { status: "not-applicable", repairs: [] },
  });
  expect(await fs.readFile(path.join(directory, ".local", ".config.yaml"), "utf8")).toBe(
    configuration,
  );
  expect(await fs.readdir(path.join(directory, ".local"))).toEqual([".config.yaml"]);
  expect(await fs.readdir(nested)).toEqual([]);
});

test("bare doctor repairs a missing diagram occurrence with a backup after --check leaves it untouched", async () => {
  const directory = await root();
  const storage = path.join(directory, ".local", "models", "doctor-project");
  await fs.mkdir(path.join(directory, ".local", "objects"), { recursive: true });
  await fs.mkdir(path.join(storage, "views"), { recursive: true });
  await fs.writeFile(
    path.join(storage, "model.yaml"),
    JSON.stringify({
      root: "objects",
      modeler: {
        id: "doctor-project",
        name: "Doctor project",
        revision: 1,
        managedBy: "glsp-modeler",
      },
    }),
  );
  const view = path.join(storage, "views", "main.json");
  const contents = JSON.stringify({
    id: "main",
    name: "Main",
    nodes: {
      ghost: {
        id: "ghost",
        entityId: "missing-diagram-node",
        x: 10,
        y: 20,
        width: 120,
        height: 60,
      },
    },
    edges: {},
  });
  await fs.writeFile(view, contents);

  const checked = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, [
    "doctor",
    "--check",
  ]);
  expect(checked.timedOut).toBe(false);
  expect(checked.code).toBe(2);
  expect(JSON.parse(checked.stdout)).toMatchObject({
    mode: "check",
    diagram: { status: "findings", repairs: [] },
  });
  expect(await fs.readFile(view, "utf8")).toBe(contents);

  const fixed = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, ["doctor"]);
  expect(fixed.timedOut).toBe(false);
  expect(fixed.code).toBe(0);
  const report = JSON.parse(fixed.stdout);
  expect(report).toMatchObject({
    mode: "repair",
    diagram: { status: "repaired", storageCount: 1 },
  });
  expect(report.diagram.repairs).toHaveLength(1);
  expect(report.diagram.repairs[0]).toMatchObject({
    storageId: "doctor-project",
    path: "views/main.json",
    removedNodeIds: ["ghost"],
  });
  expect(typeof report.diagram.repairs[0].backupPath).toBe("string");
  expect(await fs.readFile(path.join(storage, report.diagram.repairs[0].backupPath), "utf8")).toBe(
    contents,
  );
  expect(JSON.parse(await fs.readFile(view, "utf8"))).toMatchObject({
    id: "main",
    nodes: {},
    edges: {},
  });

  const again = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, ["doctor"]);
  expect(again.code).toBe(0);
  expect(JSON.parse(again.stdout)).toMatchObject({ diagram: { status: "ok", repairs: [] } });
  const state = path.join(directory, ".local");
  expect(await fs.readdir(state)).not.toContain(".config.yaml");
  expect(await fs.readdir(state)).not.toContain(".migration.yaml");
});

test.each([
  ["mixed layout", false],
  ["unproven backup", false],
  ["mixed layout", true],
  ["unproven backup", true],
])("Doctor refuses project repair in a %s (explicit model: %s)", async (layout, explicit) => {
  const directory = await root();
  const state = path.join(directory, ".local");
  const storage = path.join(state, "models", "primary");
  const model = "modeler: { id: primary, name: Model, revision: 1 }\n";
  await fs.mkdir(path.join(storage, "views"), { recursive: true });
  await fs.writeFile(path.join(storage, "model.yaml"), model);
  const view = path.join(storage, "views", "main.json");
  const viewData = { id: "main", name: "Main", nodes: {}, edges: {} };
  const originalView = JSON.stringify(viewData);
  await fs.writeFile(view, originalView);
  const otherState =
    layout === "mixed layout"
      ? path.join(state, ".structree", "projects")
      : path.join(directory, ".local.old");
  await fs.mkdir(otherState, { recursive: true });
  const source = path.join(otherState, "original.md");
  await fs.writeFile(source, "Original project bytes.\n");
  const writer = new SourceFiles(storage, {
    existing: true,
    onPhase: async (phase) => {
      if (phase === "prepared") throw new Error("Prepared an isolated view update");
    },
  });
  const stagedView = JSON.stringify({ ...viewData, name: "New name" });
  await expect(
    writer.withLock(() =>
      writer.commit([
        {
          path: "views/main.json",
          expectedChecksum: hashSource(originalView),
          contents: stagedView,
        },
      ]),
    ),
  ).rejects.toThrow("Prepared an isolated view update");
  const journal = path.join(storage, ".transactions", "prepared.json");
  const originalJournal = await fs.readFile(journal, "utf8");
  const cli = path.resolve(import.meta.dir, "../cli.ts");
  const args = ["doctor", ...(explicit ? ["--root", storage] : [])];

  const repair = await run(cli, directory, [...args, "--repair"]);

  expect(repair.code).toBe(3);
  expect(JSON.parse(repair.stdout)).toMatchObject({
    status: "incomplete",
    diagram: {
      status: "blocked",
      recoveredTransactions: 0,
      repairs: [],
      findings: [
        {
          code: "DOCTOR_PROJECT_LAYOUT_BLOCKED",
          message: expect.stringContaining(
            layout === "mixed layout" ? "Mixed v2 and v3" : ".local.old",
          ),
        },
      ],
    },
  });
  const checked = await run(cli, directory, [...args, "--check"]);
  expect(JSON.parse(checked.stdout).diagram.findings).toContainEqual(
    expect.objectContaining({ code: "SOURCE_RECOVERY_REQUIRED" }),
  );
  expect(await fs.readFile(view, "utf8")).toBe(originalView);
  expect(await fs.readFile(source, "utf8")).toBe("Original project bytes.\n");
  expect(await fs.readFile(journal, "utf8")).toBe(originalJournal);
  expect(await fs.readdir(path.dirname(journal))).toEqual(["prepared.json"]);
  expect((await fs.readdir(storage)).sort()).toEqual([".transactions", "model.yaml", "views"]);
  expect(await fs.readFile(path.join(storage, "model.yaml"), "utf8")).toBe(model);
  expect(await fs.readdir(state)).not.toContain(".config.yaml");
  expect(await fs.readdir(state)).not.toContain(".migration.yaml");
});

test("doctor reports malformed configuration without initializing or repairing a guessed root", async () => {
  const directory = await root();
  await fs.mkdir(path.join(directory, ".local"));
  const contents = "private-configuration-marker: [\n";
  await fs.writeFile(path.join(directory, ".local", ".config.yaml"), contents);
  const result = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, ["doctor"]);
  expect(result.timedOut).toBe(false);
  expect(result.code).toBe(3);
  expect(JSON.parse(result.stdout)).toMatchObject({
    status: "incomplete",
    findings: [{ code: "DOCTOR_CONFIG_INVALID" }],
  });
  expect(result.stdout).not.toContain(directory);
  expect(result.stdout).not.toContain("private-configuration-marker");
  expect(await fs.readdir(path.join(directory, ".local"))).toEqual([".config.yaml"]);
  expect(await fs.readFile(path.join(directory, ".local", ".config.yaml"), "utf8")).toBe(contents);
});

test("doctor with no existing storage reports incomplete without creating local state", async () => {
  const directory = await root();
  const result = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, ["doctor"]);
  expect(result.timedOut).toBe(false);
  expect(result.code).toBe(3);
  expect(JSON.parse(result.stdout)).toMatchObject({
    status: "incomplete",
    diagram: { status: "not-applicable", storageCount: 0 },
  });
  expect(await fs.readdir(directory)).toEqual([]);
});

test("doctor rejects incompatible check and repair modes and explains no-argument usage", async () => {
  const directory = await root();
  const invalid = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, [
    "doctor",
    "--check",
    "--repair",
  ]);
  expect(invalid.code).toBe(1);
  expect(JSON.parse(invalid.stdout)).toMatchObject({ status: "failed" });
  const help = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, [
    "doctor",
    "--help",
  ]);
  expect(help.code).toBe(0);
  expect(help.stdout).toContain("Usage: bun src/cli.ts doctor");
  expect(help.stdout).toContain("--check performs the same diagnosis without writing");
  expect(await fs.readdir(directory)).toEqual([]);
});

test("doctor --check with an explicit source root does not select unrelated project diagram storage", async () => {
  const directory = await root();
  await fs.mkdir(path.join(directory, "sources"));
  await fs.mkdir(path.join(directory, ".local", "models"), { recursive: true });
  const result = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, [
    "doctor",
    "--root",
    "sources",
    "--check",
  ]);
  expect(result.code).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    status: "complete",
    mode: "check",
    diagram: { status: "not-applicable", storageCount: 0 },
  });
  expect(await fs.readdir(path.join(directory, ".local", "models"))).toEqual([]);
});

test("explicit primary storage repair uses the owning project's configured native sources", async () => {
  const directory = await root();
  const storage = path.join(directory, ".local", "models", "primary-doctor");
  await fs.mkdir(path.join(storage, "views"), { recursive: true });
  await fs.writeFile(
    path.join(directory, ".local", ".config.yaml"),
    "root: native\nembeddings:\n  provider: disabled\n",
  );
  const config = defineConfig({ root: "native", embeddings: { provider: "disabled" } }, directory);
  const registry = new ObjectRegistry(coreDefinitions);
  for (const definition of coreDefinitions)
    await fs.mkdir(path.join(config.root, definition.directory), { recursive: true });
  const reader = new FileStore(registry, config, { access: "read-only" });
  try {
    await reader.initialize();
    const source = reader.serialize(
      "project",
      {
        id: "active-project",
        name: "Active",
        title: "Active",
        description: "",
        createdAt: "2026-10-31T12:00:00.000Z",
        updatedAt: "2026-10-31T12:00:00.000Z",
        retiredAt: null,
        tags: {},
        metadata: {},
        relations: { partOf: null },
      },
      "",
    );
    await fs.writeFile(
      path.join(config.root, registry.get("project").directory, "active-project.md"),
      source.raw,
    );
  } finally {
    await reader.close();
  }
  const sourceId = `source-${createHash("sha256")
    .update(JSON.stringify(["project", "active-project"]))
    .digest("hex")
    .slice(0, 40)}`;
  await fs.writeFile(
    path.join(storage, "model.yaml"),
    JSON.stringify({
      modeler: { id: "primary-doctor", name: "Primary", managedBy: "glsp-modeler" },
    }),
  );
  const view = path.join(storage, "views", "main.json");
  await fs.writeFile(
    view,
    JSON.stringify({
      id: "main",
      name: "Main",
      nodes: {
        active: { id: "active", entityId: sourceId, x: 0, y: 0, width: 100, height: 70 },
        ghost: {
          id: "ghost",
          entityId: "missing-diagram-node",
          x: 200,
          y: 0,
          width: 100,
          height: 70,
        },
      },
      edges: {},
    }),
  );
  const result = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, [
    "doctor",
    "--root",
    storage,
    "--repair",
  ]);
  expect(result.code).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ diagram: { status: "repaired" } });
  expect(Object.keys(JSON.parse(await fs.readFile(view, "utf8")).nodes)).toEqual(["active"]);
  expect(await fs.readdir(path.join(config.root, registry.get("project").directory))).toEqual([
    "active-project.md",
  ]);
});

test.each([
  ["logical", "project-state"],
  ["logical from another project", ".local"],
  ["physical", "project-state"],
  ["explicit owner", "project-state"],
  ["physical", ".local"],
  ["explicit owner", ".local"],
])("Doctor uses the relocated shared graph (%s, %s)", async (selection, stateName) => {
  const directory = await root();
  const state = path.join(directory, "relocated", stateName);
  const physical = path.join(state, "models", "primary");
  const logical = path.join(directory, ".local", "models", "primary");
  const graph = path.join(state, "objects", "graph", "shared", "nodes");
  await fs.mkdir(graph, { recursive: true });
  await fs.mkdir(path.join(physical, "views"), { recursive: true });
  await fs.symlink(state, path.join(directory, ".local"), "dir");
  const sourceRoot = path.join(directory, "native");
  await fs.mkdir(sourceRoot);
  await fs.writeFile(
    path.join(state, ".config.yaml"),
    "root: native\nembeddings:\n  provider: disabled\n",
  );
  await fs.writeFile(path.join(physical, "model.yaml"), "modeler: { id: primary, name: Model }\n");
  await fs.writeFile(
    path.join(graph, "present.json"),
    JSON.stringify({
      id: "present",
      type: "universal:concept",
      label: "Present",
      properties: {},
    }),
  );
  const view = path.join(physical, "views", "main.json");
  const box = { x: 0, y: 0, width: 100, height: 70 };
  await fs.writeFile(
    view,
    JSON.stringify({
      id: "main",
      name: "Main",
      nodes: {
        keep: { id: "keep", entityId: "present", ...box },
        stale: { id: "stale", entityId: "missing", ...box },
      },
      edges: {},
    }),
  );
  const explicitOwner = selection === "explicit owner";
  const outside = explicitOwner || selection === "logical from another project";
  const cwd = outside ? await root() : directory;

  const result = await run(path.resolve(import.meta.dir, "../cli.ts"), cwd, [
    "doctor",
    "--root",
    selection.startsWith("logical") ? logical : physical,
    "--repair",
    ...(explicitOwner ? ["--project", directory] : []),
  ]);

  expect(result.code).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    diagram: {
      status: "repaired",
      storages: [{ id: "primary", storagePath: physical, sourceRoot }],
    },
  });
  expect(Object.keys(JSON.parse(await fs.readFile(view, "utf8")).nodes)).toEqual(["keep"]);
});

test("Doctor rejects a stale selection for a different directory with the same model ID", async () => {
  const directory = await root();
  const state = path.join(directory, ".local");
  const storage = path.join(state, "models", "primary");
  const manifest = "modeler: { id: primary, name: Model }\n";
  await fs.mkdir(storage, { recursive: true });
  await fs.writeFile(path.join(storage, "model.yaml"), manifest);
  const selected = await resolveDoctorTarget({ cwd: directory, root: storage, application: true });
  if (selected.status !== "ready") throw new Error("The original fixture should be admitted");

  // Separate, offline fixture states; no operations are pending during replacement.
  const archive = path.join(directory, "archived-model");
  await fs.rename(storage, archive);
  const replacementViews = path.join(storage, "views");
  await fs.mkdir(replacementViews, { recursive: true });
  await fs.writeFile(path.join(storage, "model.yaml"), manifest);
  const viewPath = path.join(replacementViews, "main.json");
  const view = JSON.stringify({
    id: "main",
    name: "Main",
    nodes: {
      orphan: {
        id: "orphan",
        entityId: "missing",
        x: 0,
        y: 0,
        width: 100,
        height: 70,
      },
    },
    edges: {},
  });
  await fs.writeFile(viewPath, view);

  const result = await runApplicationDoctor(selected.target, true);

  expect(result.diagram).toMatchObject({
    status: "blocked",
    repairs: [],
    recoveredTransactions: 0,
    findings: expect.arrayContaining([
      expect.objectContaining({ code: "STORAGE_ADMISSION_CHANGED" }),
    ]),
  });
  expect(await fs.readdir(state)).toEqual(["models"]);
  expect((await fs.readdir(storage)).sort()).toEqual(["model.yaml", "views"]);
  expect(await fs.readFile(viewPath, "utf8")).toBe(view);
  expect(await fs.readFile(path.join(archive, "model.yaml"), "utf8")).toBe(manifest);
});

test("a failed optional probe loader retains core probes and emits a blocked selection", async () => {
  const directory = await root();
  const builtins = await buildDoctorCliProbes(
    ["root", "inventory", "config"],
    { sourceRoot: directory, projectRoot: directory },
    async () => {
      throw new Error(`Optional loader failed at ${directory}`);
    },
  );
  const report = await runDoctorReport({
    root: directory,
    probes: ["root", "inventory", "config"],
    builtinProbes: builtins,
  });
  const output = JSON.stringify(report);
  expect(doctorExitCode(report)).toBe(3);
  expect(output).toContain('"id":"root","status":"ok"');
  expect(output).toContain('"id":"inventory","status":"ok"');
  expect(output).toContain('"id":"config","status":"blocked"');
  expect(output).not.toContain(directory);
  expect(output).not.toContain("Optional loader failed");
});

test("doctor CLI supplies trusted built-in definitions for an explicitly selected source check", async () => {
  const directory = await root();
  const result = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, [
    "doctor",
    "--root",
    directory,
    "--checks",
    "source-validation",
  ]);
  expect(result.timedOut).toBe(false);
  expect(result.code).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    status: "complete",
    requestedProbes: ["source-validation"],
    probes: expect.arrayContaining([
      expect.objectContaining({ id: "source-validation", status: "ok", coverage: "complete" }),
    ]),
  });
  expect(result.stderr).toBe("");
  expect(await fs.readdir(directory)).toEqual([]);
});

test("doctor rejects unknown checks without revealing selected paths", async () => {
  const directory = await root();
  const result = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, [
    "doctor",
    "--root",
    directory,
    "--checks",
    "root,evil",
  ]);
  expect(result.timedOut).toBe(false);
  expect(result.code).toBe(1);
  expect(result.stdout).not.toContain(directory);
  expect(JSON.parse(result.stdout)).toMatchObject({ status: "failed" });
});

test("requested unavailable doctor checks report incomplete with exit code three", async () => {
  const directory = await root();
  const result = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, [
    "doctor",
    "--root",
    directory,
    "--checks",
    "config",
  ]);
  expect(result.timedOut).toBe(false);
  expect(result.code).toBe(3);
  expect(JSON.parse(result.stdout)).toMatchObject({
    status: "incomplete",
    requestedProbes: ["config"],
    probes: expect.arrayContaining([expect.objectContaining({ id: "config", status: "blocked" })]),
  });
  expect(result.stderr).toBe("");
});

test("minimal recovery doctor runs through the unified CLI", async () => {
  const directory = await root();
  const result = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, [
    "recover",
    "doctor",
    "--root",
    directory,
  ]);
  expect(result.timedOut).toBe(false);
  expect(result.code).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ version: 1, status: "complete" });
  expect(result.stderr).toBe("");
});

test("CLI child timeout terminates and reaps its process while retaining output", async () => {
  const directory = await root();
  const entry = path.join(directory, "hang.ts");
  await fs.writeFile(entry, 'process.stdout.write("started\\n"); setInterval(() => {}, 1000);');
  const result = await run(entry, directory, [], 50);
  expect(result.timedOut).toBe(true);
  expect(result.stdout).toContain("started");
});

test("minimal recovery doctor reports invalid checks safely", async () => {
  const directory = await root();
  const result = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, [
    "recover",
    "doctor",
    "--root",
    directory,
    "--checks",
    "root,config",
  ]);
  expect(result.timedOut).toBe(false);
  expect(result.code).toBe(1);
  expect(result.stdout).not.toContain(directory);
  expect(JSON.parse(result.stdout)).toMatchObject({ version: 1, status: "failed" });
  expect(result.stderr).toBe("");
});

test("regular bundled CLI runs both doctors from an isolated working directory", async () => {
  const directory = await root();
  const output = path.join(directory, "build");
  await buildBunServer({
    entrypoints: [path.resolve(import.meta.dir, "../cli.ts")],
    outdir: output,
  });
  // The regular build declares external packages; portable packaging checks installation separately.
  await fs.symlink(
    path.resolve(import.meta.dir, "../../node_modules"),
    path.join(output, "node_modules"),
    "dir",
  );
  const isolated = path.join(directory, "empty-cwd");
  await fs.mkdir(isolated);
  for (const command of [["recover", "doctor"], ["doctor"]]) {
    const result = await run(path.join(output, "cli.js"), isolated, [
      ...command,
      "--root",
      isolated,
    ]);
    expect(result.timedOut).toBe(false);
    expect(result.code).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ version: 1, status: "complete" });
    expect(result.stderr).toBe("");
  }
  expect((await fs.readdir(directory)).toSorted()).toEqual(["build", "empty-cwd"]);
});

async function legacyNativeFixture(nativePath = ".local/models/doctor-project/native"): Promise<{
  directory: string;
  nativeRoot: string;
  files: Record<string, string>;
}> {
  const directory = await root();
  const storage = path.join(directory, ".local", "models", "doctor-project");
  await fs.mkdir(path.join(directory, ".local"), { recursive: true });
  await fs.writeFile(
    path.join(directory, ".local", ".config.yaml"),
    `root: ${nativePath}\nembeddings:\n  provider: disabled\n`,
  );
  await fs.mkdir(path.join(storage, "views"), { recursive: true });
  await fs.writeFile(
    path.join(storage, "model.yaml"),
    JSON.stringify({
      root: "native",
      modeler: {
        id: "doctor-project",
        name: "Doctor project",
        revision: 1,
        managedBy: "glsp-modeler",
      },
    }),
  );
  const config = defineConfig(
    { root: nativePath, embeddings: { provider: "disabled" } },
    directory,
  );
  const registry = new ObjectRegistry(coreDefinitions);
  for (const definition of coreDefinitions)
    await fs.mkdir(path.join(config.root, definition.directory), { recursive: true });
  const item = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    name: id,
    title: id,
    description: id,
    createdAt: new Date("2026-10-31T12:00:00.000Z"),
    updatedAt: new Date("2026-10-31T12:00:00.000Z"),
    retiredAt: null,
    tags: {},
    metadata: {},
    outcome: id,
    acceptance: [],
    status: "planned",
    nextAction: "Begin",
    blockers: [],
    verification: { state: "pending" },
    checkpoints: [],
    relations: { parent: null, dependencies: [] },
    ...extra,
  });
  const targetId = "target-item";
  const unclaimedId = "unclaimed-item";
  const claimedId = "claimed-item";
  const write = async (id: string, relations: Record<string, unknown>, extra = {}) => {
    const { stringify } = await import("yaml");
    const encoded = registry.encode("work_item", item(id, extra)) as Record<string, unknown>;
    encoded.relations = relations;
    const raw = `---\n${stringify(encoded, { lineWidth: 0, sortMapEntries: false })}---\n`;
    const file = path.join(config.root, registry.get("work_item").directory, `${id}.md`);
    await fs.writeFile(file, raw);
    return { file, raw };
  };
  const written = {
    target: await write(targetId, { parent: null, dependencies: [] }),
    unclaimed: await write(unclaimedId, { parent: null, dependsOn: [targetId] }),
    claimed: await write(
      claimedId,
      { parent: null, dependsOn: [targetId] },
      {
        claim: {
          owner: "someone",
          token: "tok-1",
          fence: 1,
          expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        },
      },
    ),
  };
  return {
    directory,
    nativeRoot: config.root,
    files: Object.fromEntries(Object.entries(written).map(([key, value]) => [key, value.file])),
  };
}

test.each(["pending check", "pending repair", "clean check", "clean repair"])(
  "Doctor fences the sibling-vault project journal (%s)",
  async (mode) => {
    const { directory, nativeRoot, files } = await legacyNativeFixture("native");
    const state = path.join(directory, ".local");
    const storage = path.join(state, "models", "doctor-project");
    const view = path.join(storage, "views", "main.json");
    const viewData = { id: "main", name: "Main", nodes: {}, edges: {} };
    const viewBefore = JSON.stringify(viewData);
    await fs.writeFile(view, viewBefore);
    const native = files.unclaimed;
    if (!native) throw new Error("Missing sibling-vault fixture record");
    const nativeBefore = await fs.readFile(native, "utf8");
    const transactions = path.join(directory, ".transactions");
    const pending = path.join(transactions, "prepared.json");
    let journal = "";
    if (mode.startsWith("pending")) {
      const ownership = projectMergeOwnership(directory, state, nativeRoot, coreDefinitions);
      const owner = new SourceFiles(directory, {
        existing: true,
        ownsSource: ownership.owns,
        onPhase: async (phase) => {
          if (phase === "prepared") throw new Error("Stop after preparing the fixture journal");
        },
      });
      await expect(
        owner.withLock(() =>
          owner.commit([
            {
              path: path.relative(directory, view),
              expectedChecksum: hashSource(viewBefore),
              contents: JSON.stringify({ ...viewData, name: "Updated view" }),
            },
            {
              path: path.relative(directory, native),
              expectedChecksum: hashSource(nativeBefore),
              contents: `${nativeBefore}\nA native edit.\n`,
            },
          ]),
        ),
      ).rejects.toThrow("Stop after preparing the fixture journal");
      journal = await fs.readFile(pending, "utf8");
    }

    const result = await run(path.resolve(import.meta.dir, "../cli.ts"), directory, [
      "doctor",
      mode.endsWith("check") ? "--check" : "--repair",
    ]);
    const { diagram } = JSON.parse(result.stdout);

    expect(await fs.readFile(view, "utf8")).toBe(viewBefore);
    if (mode === "clean repair") {
      expect(diagram.nativeConversion?.results).toContainEqual(
        expect.objectContaining({ recordId: "unclaimed-item", state: "applied" }),
      );
      expect(await fs.readFile(native, "utf8")).not.toContain("dependsOn:");
      expect(await fs.readdir(transactions)).toEqual([]);
      return;
    }
    expect(diagram.nativeConversion).toBeUndefined();
    expect(await fs.readFile(native, "utf8")).toBe(nativeBefore);
    expect((await fs.readdir(storage)).sort()).toEqual(["model.yaml", "views"]);
    if (mode === "clean check") {
      expect(diagram.status).toBe("findings");
      await expect(fs.readdir(transactions)).rejects.toMatchObject({ code: "ENOENT" });
    } else {
      expect(result.code).toBe(3);
      expect(diagram).toMatchObject({
        status: "blocked",
        repairs: [],
        recoveredTransactions: 0,
        findings: [expect.objectContaining({ code: "PROJECT_JOURNAL_RECOVERY_REQUIRED" })],
      });
      expect(await fs.readFile(pending, "utf8")).toBe(journal);
      expect(await fs.readdir(transactions)).toEqual(["prepared.json"]);
    }
  },
);

test("explicit native conversion reacquires the admitted leases without replaying a model journal", async () => {
  const { directory, files } = await legacyNativeFixture("native");
  const state = path.join(directory, ".local");
  const storage = path.join(state, "models", "doctor-project");
  const selected = await resolveDoctorTarget({ cwd: directory, root: storage, application: true });
  if (selected.status !== "ready" || !selected.target.projectModel || !selected.target.config)
    throw new Error("Expected an admitted project fixture");
  let owner: DoctorNativeSourceOwner | undefined;
  await runDiagramDoctor({
    projectRoot: directory,
    projectModel: selected.target.projectModel,
    config: selected.target.config,
    repair: true,
    onNativeSourceOwner: (source) => {
      owner = source;
    },
  });
  if (!owner) throw new Error("Expected a native conversion handoff");
  await owner.withEffectLease(async (verify) => {
    await verify();
    for (const root of [directory, state, storage])
      expect(await fs.readdir(path.join(root, ".transactions"))).toContain("write.lock");
  });
  const model = new SourceFiles(storage, {
    existing: true,
    onPhase: async (phase) => {
      if (phase === "prepared") throw new Error("Prepared a fixture view");
    },
  });
  const view = "views/prepared.json";
  await expect(
    model.withLock(() =>
      model.commit([
        {
          path: view,
          expectedChecksum: null,
          contents: '{"id":"prepared","name":"Prepared","nodes":{},"edges":{}}',
        },
      ]),
    ),
  ).rejects.toThrow("Prepared a fixture view");
  const pending = path.join(storage, ".transactions", "prepared.json");
  const journal = await fs.readFile(pending, "utf8");
  const native = files.unclaimed;
  if (!native) throw new Error("Expected a legacy fixture record");
  const before = await fs.readFile(native);
  const effect = async () => {
    throw new Error("Unexpected conversion effect");
  };

  await expect(owner.withEffectLease(effect)).rejects.toMatchObject({
    code: "SOURCE_RECOVERY_REQUIRED",
  });
  expect(await fs.readFile(pending, "utf8")).toBe(journal);
  await expect(fs.stat(path.join(storage, view))).rejects.toMatchObject({ code: "ENOENT" });
  await expect(fs.stat(path.join(storage, ".doctor-backups"))).rejects.toMatchObject({
    code: "ENOENT",
  });
  expect(await fs.readFile(native)).toEqual(before);
});

test("NE5: doctor --check leaves legacy native dependsOn untouched; --repair converts unclaimed, refuses claimed, backs up originals", async () => {
  const fixture = await legacyNativeFixture();
  const cli = path.resolve(import.meta.dir, "../cli.ts");
  const hashes = async () =>
    Object.fromEntries(
      await Promise.all(
        Object.entries(fixture.files).map(async ([key, file]) => [
          key,
          createHash("sha256")
            .update(await fs.readFile(file))
            .digest("hex"),
        ]),
      ),
    );
  const before = await hashes();

  const checked = await run(cli, fixture.directory, ["doctor", "--check"], 120_000);
  expect(checked.timedOut).toBe(false);
  // 2 = findings, 3 = incomplete (source-validation is "limited" while
  // pre-flip partial sources exist; existing precedence).
  expect([2, 3]).toContain(checked.code);
  const checkReport = JSON.parse(checked.stdout);
  const checkLegacy = checkReport.diagram.findings.filter(
    (f: { code: string }) => f.code === "LEGACY_NATIVE_DEPENDS_ON",
  );
  expect(checkLegacy.map((f: { elementIds: string[] }) => f.elementIds[0]).sort()).toEqual([
    "claimed-item",
    "unclaimed-item",
  ]);
  expect(checkReport.diagram.nativeConversion).toBeUndefined();
  expect(await hashes()).toEqual(before);
  await expect(fs.readdir(path.join(fixture.nativeRoot, ".doctor-backups"))).rejects.toThrow();

  const originals = Object.fromEntries(
    await Promise.all(
      Object.entries(fixture.files).map(async ([key, file]) => [
        key,
        await fs.readFile(file, "utf8"),
      ]),
    ),
  );
  const repaired = await run(cli, fixture.directory, ["doctor", "--repair"], 120_000);
  expect(repaired.timedOut).toBe(false);
  const repairReport = JSON.parse(repaired.stdout);
  const conversion = repairReport.diagram.nativeConversion;
  expect(conversion).toBeDefined();
  const byRecord = new Map(conversion.results.map((r: { recordId: string }) => [r.recordId, r]));
  expect(byRecord.get("unclaimed-item")).toMatchObject({ state: "applied" });
  expect(byRecord.get("claimed-item")).toMatchObject({ state: "failed", reason: "CLAIMED" });
  // Backups hold the exact pre-repair originals, rooted in the DIAGRAM
  // STORAGE dir (not the object source root, where backup copies would be
  // scanned as sources and pollute validation).
  expect(conversion.backups.length).toBe(2);
  const storageDir = path.join(fixture.directory, ".local", "models", "doctor-project");
  for (const backup of conversion.backups) {
    const key = backup.path.includes("unclaimed") ? "unclaimed" : "claimed";
    const backed = await fs.readFile(path.join(storageDir, backup.backupPath), "utf8");
    expect(backed).toBe(originals[key]);
  }
  await expect(fs.readdir(path.join(fixture.nativeRoot, ".doctor-backups"))).rejects.toThrow();
  const backupManifest = JSON.parse(
    await fs.readFile(path.join(storageDir, conversion.backupDirectory, "manifest.json"), "utf8"),
  );
  expect(backupManifest.schema).toBe("diagram-native-conversion-backup/v1");
  expect(backupManifest.files).toHaveLength(2);
  const unclaimedAfter = await fs.readFile(fixture.files.unclaimed!, "utf8");
  expect(unclaimedAfter).not.toContain("dependsOn:");
  expect(unclaimedAfter).toContain("dependencies:");
  expect(await fs.readFile(fixture.files.claimed!, "utf8")).toContain("dependsOn:");
  // Claimed record remains: findings (2) or incomplete (3) precedence.
  expect([2, 3]).toContain(repaired.code);

  const rechecked = await run(cli, fixture.directory, ["doctor", "--check"], 120_000);
  const recheckLegacy = JSON.parse(rechecked.stdout).diagram.findings.filter(
    (f: { code: string }) => f.code === "LEGACY_NATIVE_DEPENDS_ON",
  );
  expect(recheckLegacy.map((f: { elementIds: string[] }) => f.elementIds[0])).toEqual([
    "claimed-item",
  ]);

  // Let the claim expire; a second repair converts the last record, after
  // which source-validation must be fully clean (backup copies live in
  // the diagram storage tree, outside every object scan).
  const claimedNow = await fs.readFile(fixture.files.claimed!, "utf8");
  await fs.writeFile(
    fixture.files.claimed!,
    claimedNow.replace(/expiresAt: .*/, `expiresAt: ${new Date(Date.now() - 1000).toISOString()}`),
  );
  const secondRepair = await run(cli, fixture.directory, ["doctor", "--repair"], 120_000);
  expect(secondRepair.timedOut).toBe(false);
  const secondConversion = JSON.parse(secondRepair.stdout).diagram.nativeConversion;
  expect(secondConversion.results).toEqual([
    expect.objectContaining({ recordId: "claimed-item", state: "applied" }),
  ]);
  const finalCheck = await run(cli, fixture.directory, ["doctor", "--check"], 120_000);
  const finalReport = JSON.parse(finalCheck.stdout);
  expect(
    finalReport.diagram.findings.some(
      (f: { code: string }) => f.code === "LEGACY_NATIVE_DEPENDS_ON",
    ),
  ).toBe(false);
  const validation = finalReport.probes.find(
    (probe: { id: string }) => probe.id === "source-validation",
  );
  expect(validation.context).toMatchObject({ errors: 0, partial: 0 });
}, 300_000);

test("NE5: doctor --repair without legacy native records is a no-op for native conversion", async () => {
  const fixture = await legacyNativeFixture();
  // Convert the unclaimed record in place by hand: no legacy findings remain
  // for it, but the claimed one still exists; remove it to reach a clean fixture.
  await fs.rm(fixture.files.claimed!);
  await fs.rm(fixture.files.unclaimed!);
  const result = await run(
    path.resolve(import.meta.dir, "../cli.ts"),
    fixture.directory,
    ["doctor", "--repair"],
    120_000,
  );
  expect(result.timedOut).toBe(false);
  const report = JSON.parse(result.stdout);
  expect(report.diagram.nativeConversion).toBeUndefined();
  expect(
    report.diagram.findings.some((f: { code: string }) => f.code === "LEGACY_NATIVE_DEPENDS_ON"),
  ).toBe(false);
}, 300_000);

test("R3-E8: two storages sharing a recordId convert independently (claimed storage untouched)", async () => {
  const directory = await root();
  const storage = path.join(directory, ".local", "models", "doctor-project");
  const childStorage = path.join(directory, ".local", "models", "child-b");
  await fs.mkdir(path.join(directory, ".local"), { recursive: true });
  await fs.writeFile(
    path.join(directory, ".local", ".config.yaml"),
    "root: .local/models/doctor-project/native\nembeddings:\n  provider: disabled\n",
  );
  await fs.mkdir(path.join(storage, "views"), { recursive: true });
  await fs.writeFile(
    path.join(storage, "model.yaml"),
    JSON.stringify({
      root: "native",
      modeler: {
        id: "doctor-project",
        name: "Doctor project",
        revision: 1,
        managedBy: "glsp-modeler",
      },
    }),
  );
  await fs.mkdir(childStorage, { recursive: true });
  await fs.writeFile(
    path.join(childStorage, "model.yaml"),
    JSON.stringify({
      modeler: {
        id: "child-b",
        name: "Child B",
        revision: 1,
        sourceScope: { version: 1, kind: "isolated" },
        managedBy: "glsp-modeler",
      },
    }),
  );
  const config = defineConfig(
    { root: ".local/models/doctor-project/native", embeddings: { provider: "disabled" } },
    directory,
  );
  const registry = new ObjectRegistry(coreDefinitions);
  for (const definition of coreDefinitions) {
    await fs.mkdir(path.join(config.root, definition.directory), { recursive: true });
    await fs.mkdir(path.join(childStorage, "objects", definition.directory), {
      recursive: true,
    });
  }
  const { stringify } = await import("yaml");
  const item = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    name: id,
    title: id,
    description: id,
    createdAt: new Date("2026-10-31T12:00:00.000Z"),
    updatedAt: new Date("2026-10-31T12:00:00.000Z"),
    retiredAt: null,
    tags: {},
    metadata: {},
    outcome: id,
    acceptance: [],
    status: "planned",
    nextAction: "Begin",
    blockers: [],
    verification: { state: "pending" },
    checkpoints: [],
    relations: { parent: null, dependencies: [] },
    ...extra,
  });
  const writeItem = async (
    rootDir: string,
    id: string,
    relations: Record<string, unknown>,
    extra: Record<string, unknown> = {},
  ) => {
    const encoded = registry.encode("work_item", item(id, extra)) as Record<string, unknown>;
    encoded.relations = relations;
    const file = path.join(rootDir, registry.get("work_item").directory, `${id}.md`);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(
      file,
      `---\n${stringify(encoded, { lineWidth: 0, sortMapEntries: false })}---\n`,
    );
    return file;
  };
  const primaryClaimed = await writeItem(
    config.root,
    "shared-item",
    {
      parent: null,
      dependsOn: ["target-item"],
    },
    {
      claim: {
        owner: "someone",
        token: "tok-1",
        fence: 1,
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      },
    },
  );
  await writeItem(config.root, "target-item", { parent: null, dependencies: [] });
  const childNativeRoot = path.join(childStorage, "objects");
  const childFile = await writeItem(childNativeRoot, "shared-item", {
    parent: null,
    dependsOn: ["target-item"],
  });
  await writeItem(childNativeRoot, "target-item", { parent: null, dependencies: [] });

  const repaired = await run(
    path.resolve(import.meta.dir, "../cli.ts"),
    directory,
    ["doctor", "--repair"],
    120_000,
  );
  expect(repaired.timedOut).toBe(false);
  const report = JSON.parse(repaired.stdout);
  const conversion = report.diagram.nativeConversion;
  expect(conversion).toBeDefined();
  const byStorage = new Map(
    (
      conversion.groups as {
        storageId: string;
        results: { recordId: string; state: string; reason?: string }[];
      }[]
    ).map((g) => [g.storageId, g.results]),
  );
  expect(byStorage.get("doctor-project")).toEqual([
    expect.objectContaining({ recordId: "shared-item", state: "failed", reason: "CLAIMED" }),
  ]);
  expect(byStorage.get("child-b")).toEqual([
    expect.objectContaining({ recordId: "shared-item", state: "applied" }),
  ]);
  expect(await fs.readFile(primaryClaimed, "utf8")).toContain("dependsOn:");
  const childAfter = await fs.readFile(childFile, "utf8");
  expect(childAfter).not.toContain("dependsOn:");
  expect(childAfter).toContain("dependencies:");
  // Child backups live in the CHILD storage tree, primary's in primary's.
  const childBackup = conversion.backups.find(
    (b: { storageId: string }) => b.storageId === "child-b",
  );
  expect(childBackup).toBeDefined();
  await expect(
    fs.readFile(path.join(childStorage, childBackup.backupPath), "utf8"),
  ).resolves.toContain("dependsOn:");
}, 300_000);

for (const owner of ["primary", "isolated child"] as const) {
  test(`R5 owner lock: doctor respects the ordinary writer for the ${owner}`, async () => {
    const fixture = await legacyNativeFixture();
    const { loadDefaultConfig } = await import("../config.ts");
    const { frameworkConfig, newStorageConfig, sourceText } = await import(
      "#diagram/dot-local/config.js"
    );
    let config = await loadDefaultConfig({ projectRoot: fixture.directory });
    let file = fixture.files.unclaimed;
    if (!file) throw new Error("Missing unclaimed fixture source");
    if (owner === "primary") {
      await fs.appendFile(
        path.join(fixture.directory, ".local", ".config.yaml"),
        `sqlite:\n  lockPath: ${JSON.stringify(path.join(fixture.directory, "coordination", "primary.sqlite"))}\nsync:\n  lockTimeoutMs: 75\n`,
      );
      config = await loadDefaultConfig({ projectRoot: fixture.directory });
    } else {
      const storage = path.join(fixture.directory, ".local", "models", "child-b");
      const manifest = newStorageConfig(storage);
      Object.assign(manifest.modeler, {
        id: "child-b",
        managedBy: "glsp-modeler",
        sourceScope: { version: 1, kind: "isolated" },
      });
      await fs.mkdir(storage, { recursive: true });
      await fs.writeFile(path.join(storage, "model.yaml"), sourceText(manifest, "model.yaml"));
      config = defineConfig(frameworkConfig(manifest, storage), storage);
      await fs.cp(fixture.nativeRoot, config.root, { recursive: true });
      file = path.join(config.root, path.relative(fixture.nativeRoot, file));
    }
    const before = await fs.readFile(file);
    const writer = new FileStore(new ObjectRegistry(coreDefinitions), config);
    try {
      await writer.initialize();
      const result = await writer.withProcessLock(() =>
        run(
          path.resolve(import.meta.dir, "../cli.ts"),
          fixture.directory,
          ["doctor", "--project", fixture.directory, "--repair"],
          25_000,
        ),
      );
      expect(result.timedOut).toBe(false);
      expect(await fs.readFile(file)).toEqual(before);
      expect(JSON.parse(result.stdout).diagram.nativeConversion.results).toContainEqual(
        expect.objectContaining({
          storageId: owner === "primary" ? "doctor-project" : "child-b",
          recordId: "unclaimed-item",
          state: "failed",
          reason: "LOCK_UNAVAILABLE",
        }),
      );
    } finally {
      await writer.close();
    }
  }, 30_000);
}
