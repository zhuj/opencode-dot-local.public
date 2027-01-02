import { afterEach, expect, test } from "bun:test";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { resolveDoctorTarget } from "../app/doctor-target.ts";

const roots: string[] = [];
async function project(): Promise<string> {
  const directory = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), "doctor-target-")));
  roots.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((directory) => fs.rm(directory, { recursive: true, force: true })),
  );
});

test("doctor discovers the project from a nested directory and applies local source configuration", async () => {
  const directory = await project();
  const nested = path.join(directory, "work", "nested");
  await fs.mkdir(nested, { recursive: true });
  await fs.mkdir(path.join(directory, ".local"));
  await fs.writeFile(
    path.join(directory, ".local", ".config.yaml"),
    "root: data/sources\nembeddings:\n  provider: disabled\n",
  );
  const found = await resolveDoctorTarget({ cwd: nested, application: true });
  expect(found).toMatchObject({
    status: "ready",
    target: {
      projectRoot: directory,
      sourceRoot: path.join(directory, "data", "sources"),
      config: { root: path.join(directory, "data", "sources") },
    },
  });
  expect(await fs.readdir(path.join(directory, ".local"))).toEqual([".config.yaml"]);
  expect(await fs.readdir(directory)).not.toContain("data");
});

test("doctor finds a diagram-only project with no normal configuration file", async () => {
  const directory = await project();
  await fs.mkdir(path.join(directory, ".local", "models"), { recursive: true });
  const found = await resolveDoctorTarget({
    cwd: path.join(directory, ".local", "models"),
    application: true,
  });
  expect(found).toMatchObject({
    status: "ready",
    target: { projectRoot: directory, sourceRoot: path.join(directory, ".local", "objects") },
  });
  expect(await fs.readdir(path.join(directory, ".local"))).toEqual(["models"]);
});

test("doctor does not climb out of a nested repository to repair its parent's storage", async () => {
  const directory = await project();
  const nested = path.join(directory, "nested-project");
  await fs.mkdir(path.join(directory, ".local", "models"), { recursive: true });
  await fs.mkdir(path.join(nested, ".git"), { recursive: true });
  await fs.mkdir(path.join(nested, "src"));
  const found = await resolveDoctorTarget({ cwd: path.join(nested, "src"), application: true });
  expect(found).toMatchObject({
    status: "ready",
    target: { projectRoot: nested, sourceRoot: path.join(nested, ".local", "objects") },
  });
  expect((await fs.readdir(nested)).toSorted()).toEqual([".git", "src"]);
});

test("doctor resolves an explicit project's JSON config and local override like the editor", async () => {
  const directory = await project();
  const cwd = await project();
  await fs.mkdir(path.join(directory, ".local"));
  await fs.writeFile(
    path.join(directory, "config.json"),
    JSON.stringify({ root: "first", embeddings: { provider: "disabled" } }),
  );
  await fs.writeFile(path.join(directory, ".local", ".config.yaml"), "root: second\n");
  const found = await resolveDoctorTarget({
    cwd,
    project: directory,
    configFile: "config.json",
    application: true,
  });
  expect(found).toMatchObject({
    status: "ready",
    target: {
      projectRoot: directory,
      sourceRoot: path.join(directory, "second"),
      configFile: path.join(directory, "config.json"),
    },
  });
});

test("doctor reports malformed project config without guessing or initializing a default root", async () => {
  const directory = await project();
  await fs.mkdir(path.join(directory, ".local"));
  await fs.writeFile(path.join(directory, ".local", ".config.yaml"), "private-marker: [\n");
  const found = await resolveDoctorTarget({ cwd: directory, application: true });
  expect(found).toMatchObject({ status: "blocked", code: "DOCTOR_CONFIG_INVALID" });
  expect(JSON.stringify(found)).not.toContain("private-marker");
  expect(JSON.stringify(found)).not.toContain(directory);
  expect(await fs.readdir(path.join(directory, ".local"))).toEqual([".config.yaml"]);
});

test("doctor preserves explicit source-only access when project configuration is broken", async () => {
  const directory = await project();
  await fs.mkdir(path.join(directory, ".local"));
  await fs.writeFile(path.join(directory, ".local", ".config.yaml"), "broken: [\n");
  const found = await resolveDoctorTarget({ cwd: directory, root: "sources", application: false });
  expect(found).toEqual({
    status: "ready",
    target: {
      projectRoot: directory,
      sourceRoot: path.join(directory, "sources"),
      storagePaths: [],
    },
  });
});

test("doctor does not initialize any missing project or source directory", async () => {
  const directory = await project();
  const found = await resolveDoctorTarget({ cwd: directory, application: true });
  expect(found).toMatchObject({
    status: "ready",
    target: { projectRoot: directory, sourceRoot: path.join(directory, ".local", "objects") },
  });
  expect(await fs.readdir(directory)).toEqual([]);
  const missing = await resolveDoctorTarget({
    cwd: directory,
    project: "missing",
    application: true,
  });
  expect(missing).toMatchObject({ status: "blocked", code: "DOCTOR_PROJECT_MISSING" });
  expect(await fs.readdir(directory)).toEqual([]);
});

test("doctor discovers a legacy storage and honors its confined source root without runtime startup", async () => {
  const directory = await project();
  const storage = path.join(directory, ".local");
  await fs.mkdir(storage);
  await fs.writeFile(
    path.join(storage, "model.yaml"),
    "root: native\nmodeler:\n  id: legacy-model\n  name: Legacy\n",
  );
  const found = await resolveDoctorTarget({ cwd: directory, application: true });
  expect(found).toEqual({
    status: "ready",
    target: {
      projectRoot: directory,
      sourceRoot: path.join(storage, "native"),
      storagePaths: [storage],
    },
  });
  expect(await fs.readdir(storage)).toEqual(["model.yaml"]);
});

test("doctor refuses ambiguous project and legacy storages until a target is explicit", async () => {
  const directory = await project();
  await fs.mkdir(path.join(directory, ".local", "models"), { recursive: true });
  await fs.writeFile(
    path.join(directory, ".local", "model.yaml"),
    "modeler:\n  id: legacy-model\n  name: Legacy\n",
  );
  const found = await resolveDoctorTarget({ cwd: directory, application: true });
  expect(found).toMatchObject({ status: "blocked", code: "DOCTOR_AMBIGUOUS_STORAGE" });
});

test("doctor blocks an unsafe legacy root and leaves its exact manifest unchanged", async () => {
  const directory = await project();
  const storage = path.join(directory, ".local");
  await fs.mkdir(storage);
  const contents = "root: ../../external\nmodeler:\n  id: legacy-model\n  name: Legacy\n";
  await fs.writeFile(path.join(storage, "model.yaml"), contents);
  const found = await resolveDoctorTarget({ cwd: directory, application: true });
  expect(found).toMatchObject({ status: "blocked", code: "DOCTOR_STORAGE_CONFIG_INVALID" });
  expect(await fs.readFile(path.join(storage, "model.yaml"), "utf8")).toBe(contents);
});

test.each([false, true])("Doctor checks explicit project model IDs (%s)", async (matching) => {
  const directory = await project();
  const storage = path.join(directory, ".local", "models", "primary");
  await fs.mkdir(storage, { recursive: true });
  const contents = `modeler: { id: ${matching ? "primary" : "other"}, name: Model }\n`;
  await fs.writeFile(path.join(storage, "model.yaml"), contents);

  const found = await resolveDoctorTarget({ cwd: directory, root: storage, application: true });

  if (matching) {
    expect(found).toMatchObject({ status: "ready", target: { storagePaths: [storage] } });
  } else {
    expect(found).toMatchObject({ status: "blocked" });
  }
  expect(await fs.readdir(storage)).toEqual(["model.yaml"]);
  expect(await fs.readFile(path.join(storage, "model.yaml"), "utf8")).toBe(contents);
});

test.each(["project-state", ".local"])(
  "a physical model without a proven project owner is not admitted (%s)",
  async (stateName) => {
    const directory = await project();
    const cwd = await project();
    const state = path.join(directory, "relocated", stateName);
    const storage = path.join(state, "models", "primary");
    await fs.mkdir(storage, { recursive: true });
    await fs.mkdir(path.join(state, "objects"));
    await fs.symlink(state, path.join(directory, ".local"), "dir");
    await fs.writeFile(path.join(storage, "model.yaml"), "modeler: { id: primary, name: Model }\n");

    const selected = await resolveDoctorTarget({ cwd, root: storage, application: true });

    expect(selected).toMatchObject({
      status: "blocked",
      code: "DOCTOR_PROJECT_MODEL_PATH_REQUIRED",
    });
    expect(await fs.readdir(storage)).toEqual(["model.yaml"]);
  },
);

test("the selected child admission guard checks the primary without pinning its revision", async () => {
  const directory = await project();
  const models = path.join(directory, ".local", "models");
  const primary = path.join(models, "primary");
  const child = path.join(models, "child");
  const primaryManifest = path.join(primary, "model.yaml");
  await fs.mkdir(primary, { recursive: true });
  await fs.mkdir(child);
  await fs.writeFile(primaryManifest, "modeler: { id: primary, name: Primary }\n");
  await fs.writeFile(
    path.join(child, "model.yaml"),
    "modeler: { id: child, name: Child, managedBy: glsp-modeler, sourceScope: { version: 1, kind: project, primaryModelId: primary } }\n",
  );
  const selected = await resolveDoctorTarget({ cwd: directory, root: child, application: true });
  if (selected.status !== "ready" || !selected.target.projectModel)
    throw new Error("The child must be admitted by its original primary");

  await selected.target.projectModel.withAdmission(async ({ verifyAdmission }) => {
    // Model fixtures change between awaited guard calls; no writer is running.
    await fs.writeFile(primaryManifest, "modeler: { id: primary, name: Primary, revision: 2 }\n");
    await verifyAdmission();
    await fs.rename(primary, path.join(directory, "archived-primary"));
    const replacement = path.join(models, "replacement");
    await fs.mkdir(replacement);
    await fs.writeFile(
      path.join(replacement, "model.yaml"),
      "modeler: { id: replacement, name: Replacement }\n",
    );
    await expect(verifyAdmission()).rejects.toMatchObject({ code: "STORAGE_ADMISSION_CHANGED" });
  });
});

test("independent source checks can inspect an unresolved physical model path", async () => {
  const directory = await project();
  const storage = path.join(directory, "project-state", "models", "primary");
  await fs.mkdir(storage, { recursive: true });
  await fs.writeFile(path.join(storage, "model.yaml"), "modeler: { id: primary, name: Model }\n");

  const selected = await resolveDoctorTarget({ cwd: directory, root: storage, application: false });

  expect(selected).toMatchObject({
    status: "ready",
    target: { sourceRoot: storage, storagePaths: [] },
  });
  expect(await fs.readdir(storage)).toEqual(["model.yaml"]);
});
