import { expect, test } from "bun:test";
import {
  access,
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fixture } from "../../../../test/helpers/materialization-fixture.ts";
import { expectedOutput } from "../emit.ts";
import { materializeObjects, validateObjects } from "../index.ts";
import { outputPlan } from "../output.ts";
import { publish } from "../publish.ts";
import { validationSnapshot } from "../validate.ts";

test("validates and materializes through whole .local relocation, including another filesystem", async () => {
  const f = await fixture();
  const relocated = await mkdtemp(path.join(homedir(), ".dot-local-materialization-"));
  try {
    await f.write("a");
    await cp(f.vaultRoot, path.join(relocated, ".structree"), { recursive: true });
    await symlink(relocated, path.join(f.projectRoot, ".local"));
    const options = {
      ...f,
      vaultRoot: path.join(f.projectRoot, ".local/.structree"),
      outputDirectory: path.join(f.projectRoot, ".local/.materialized"),
      allowedSymlinkRoots: [f.projectRoot, homedir()],
    };
    const validation = await validateObjects(options);
    expect(validation.valid).toBe(true);
    expect(validation.objects.map((object) => object.source.path)).toEqual(["notes/a.md"]);
    expect((await materializeObjects({ ...options, check: true })).clean).toBe(false);
    await expect(access(path.join(relocated, ".materialized"))).rejects.toThrow();
    const generated = await materializeObjects(options);
    expect(generated.diagnostics).toEqual([]);
    expect(generated.published).toBe(true);
    expect((await materializeObjects({ ...options, check: true })).clean).toBe(true);
    const source = path.join(relocated, ".structree/notes/a.md");
    await writeFile(
      source,
      (await readFile(source, "utf8")).replace("title: Note", "title: Changed"),
    );
    expect((await materializeObjects(options)).published).toBe(true);
    expect((await lstat(path.join(f.projectRoot, ".local"))).isSymbolicLink()).toBe(true);
  } finally {
    await f.close();
    await rm(relocated, { recursive: true, force: true });
  }
});

test("linked source directories and record files keep logical provenance and detect loops", async () => {
  const f = await fixture();
  const relocated = await mkdtemp(path.join(homedir(), ".dot-local-materialization-"));
  try {
    await f.write("a");
    const raw = await readFile(path.join(f.vaultRoot, "notes/a.md"), "utf8");
    await mkdir(path.join(relocated, "notes"));
    await writeFile(path.join(relocated, "record.md"), raw);
    await symlink("../record.md", path.join(relocated, "notes/a.md"));
    await rm(path.join(f.vaultRoot, "notes"), { recursive: true });
    await symlink(path.join(relocated, "notes"), path.join(f.vaultRoot, "notes"));
    const options = { ...f, allowedSymlinkRoots: [f.projectRoot, homedir()] };
    const validation = await validateObjects(options);
    expect(validation.valid).toBe(true);
    expect(validation.objects[0]?.source.path).toBe("notes/a.md");
    expect((await materializeObjects(options)).published).toBe(true);
    await symlink(".", path.join(relocated, "notes/loop"));
    const cyclic = await validateObjects(options);
    expect(cyclic.valid).toBe(false);
    expect(cyclic.counts.scanned).toBe(1);
    expect(cyclic.diagnostics).toContainEqual(
      expect.objectContaining({ code: "SOURCE_PATH", path: "notes/loop" }),
    );
  } finally {
    await f.close();
    await rm(relocated, { recursive: true, force: true });
  }
});

test("physical aliases cannot put generated output inside a relocated source directory", async () => {
  const f = await fixture();
  const relocated = await mkdtemp(path.join(homedir(), ".dot-local-materialization-"));
  try {
    await f.write("a");
    await cp(path.join(f.vaultRoot, "notes"), relocated, { recursive: true });
    await rm(path.join(f.vaultRoot, "notes"), { recursive: true });
    await symlink(relocated, path.join(f.vaultRoot, "notes"));
    await symlink(relocated, f.outputDirectory);
    const result = await materializeObjects({
      ...f,
      allowedSymlinkRoots: [f.projectRoot, homedir()],
    });
    expect(result.published).toBe(false);
    expect(result.diagnostics).toContainEqual(expect.objectContaining({ code: "OUTPUT_CONFLICT" }));
    await expect(access(path.join(relocated, "manifest.json"))).rejects.toThrow();
  } finally {
    await f.close();
    await rm(relocated, { recursive: true, force: true });
  }
});

test("retargeting an authorized output link after planning blocks publication", async () => {
  const f = await fixture();
  const relocated = await mkdtemp(path.join(homedir(), ".dot-local-materialization-"));
  try {
    await f.write("a");
    await mkdir(path.join(relocated, "first"));
    await mkdir(path.join(relocated, "second"));
    await symlink(path.join(relocated, "first"), f.outputDirectory);
    const options = { ...f, allowedSymlinkRoots: [f.projectRoot, homedir()] };
    const snapshot = await validationSnapshot(options);
    if (!snapshot.registry) throw new Error("Expected a valid registry.");
    const expected = expectedOutput(snapshot.result, snapshot.registry, "@local/object-mcp/model");
    const plan = await outputPlan(snapshot, expected, options);
    await unlink(f.outputDirectory);
    await symlink(path.join(relocated, "second"), f.outputDirectory);
    await expect(publish(snapshot, expected, plan, options)).rejects.toThrow("OUTPUT_CHANGED");
    await expect(access(path.join(relocated, "first/manifest.json"))).rejects.toThrow();
    await expect(access(path.join(relocated, "second/manifest.json"))).rejects.toThrow();
  } finally {
    await f.close();
    await rm(relocated, { recursive: true, force: true });
  }
});

for (const kind of ["directory", "file"] as const) {
  test(`retargeting a source ${kind} with identical bytes invalidates materialization planning`, async () => {
    const f = await fixture();
    const relocated = await mkdtemp(path.join(homedir(), ".dot-local-materialization-"));
    try {
      await f.write("a");
      const options = { ...f, allowedSymlinkRoots: [f.projectRoot, homedir()] };
      const snapshot = await validationSnapshot(options);
      if (!snapshot.registry) throw new Error("Expected a valid registry.");
      const expected = expectedOutput(
        snapshot.result,
        snapshot.registry,
        "@local/object-mcp/model",
      );
      const plan = await outputPlan(snapshot, expected, options);
      const source = path.join(f.vaultRoot, kind === "directory" ? "notes" : "notes/a.md");
      const destination = path.join(relocated, kind === "directory" ? "notes" : "a.md");
      await cp(source, destination, { recursive: true });
      await rm(source, { recursive: true });
      await symlink(destination, source);
      await expect(publish(snapshot, expected, plan, options)).rejects.toThrow("SOURCE_CHANGED");
      await expect(access(f.outputDirectory)).rejects.toThrow();
    } finally {
      await f.close();
      await rm(relocated, { recursive: true, force: true });
    }
  });
}

test("generated output cannot cover the physical target of an individual source-file link", async () => {
  const f = await fixture();
  try {
    await f.write("a");
    await mkdir(f.outputDirectory);
    const source = path.join(f.vaultRoot, "notes/a.md");
    const target = path.join(f.outputDirectory, "source-record.md");
    await cp(source, target);
    await unlink(source);
    await symlink(target, source);
    const result = await materializeObjects({
      ...f,
      allowedSymlinkRoots: [f.projectRoot, homedir()],
    });
    expect(result.published).toBe(false);
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        code: "OUTPUT_CONFLICT",
        message:
          "Resolved output must be disjoint from every authoritative source directory and file.",
      }),
    );
  } finally {
    await f.close();
  }
});
