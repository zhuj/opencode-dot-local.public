import { describe, expect, test } from "bun:test";
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "../../lib/config.ts";
import { coreDefinitions } from "../../registry.ts";
import { observeDoctorNative } from "../dot-local/doctor-native.js";
import {
  nativeDependencyDiscriminator,
  nativeEdgeId,
  nativeId,
} from "../dot-local/source-identities.js";

const timestamp = "2026-11-28T09:00:00.000Z";
const projectDirectory = coreDefinitions.find(
  (definition) => definition.name === "project",
)!.directory;

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "doctor-native-"));
  const config = defineConfig({
    root: join(directory, "sources"),
    sqlite: {
      driver: "bun",
      path: join(directory, "cache.sqlite"),
      lockPath: join(directory, "lock.sqlite"),
    },
    embeddings: { provider: "disabled" },
    sync: { watch: false, rescanIntervalMs: 0 },
  });
  await Promise.all(
    coreDefinitions.map((definition) =>
      mkdir(join(config.root, definition.directory), { recursive: true }),
    ),
  );
  const project = async (
    id: string,
    parent: string | null = null,
    fields: Record<string, unknown> = {},
    filename = id,
  ) => {
    const object = {
      id,
      name: id,
      title: id,
      description: "Native doctor fixture",
      createdAt: timestamp,
      updatedAt: timestamp,
      retiredAt: null,
      tags: {},
      metadata: {},
      relations: { partOf: parent },
      ...fields,
    };
    const path = join(config.root, projectDirectory, `${filename}.md`);
    await writeFile(path, `---\n${JSON.stringify(object, null, 2)}\n---\n# Exact source body\n`);
    return path;
  };
  return {
    directory,
    config,
    project,
    close: () => rm(directory, { recursive: true, force: true }),
  };
}

describe("doctor native source evidence", () => {
  test("missing config and root remain stable incomplete observations without initialization", async () => {
    const directory = await mkdtemp(join(tmpdir(), "doctor-native-missing-"));
    try {
      const config = defineConfig({
        root: join(directory, "absent"),
        embeddings: { provider: "disabled" },
      });
      const empty = await observeDoctorNative(undefined);
      expect(empty.complete).toBe(false);
      expect(empty.nodes.size).toBe(0);
      expect((await observeDoctorNative(undefined)).fingerprint).toBe(empty.fingerprint);
      const missing = await observeDoctorNative(config);
      expect(missing.complete).toBe(false);
      expect(missing.issues).toEqual([{ code: "NATIVE_SOURCE_ROOT_MISSING" }]);
      expect((await observeDoctorNative(config)).fingerprint).toBe(missing.fingerprint);
      expect(await readdir(directory)).toEqual([]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  test("active, archived and deleted identities retain both directions of hidden native relations", async () => {
    const context = await fixture();
    try {
      await context.project("active");
      const archive = await context.project("archived", "active", { archivedAt: timestamp });
      await context.project("to-archive", "archived");
      await context.project("deleted", "active", { deletedAt: timestamp });
      await context.project("to-deleted", "deleted");
      await context.project("child", "active");
      await context.project("orphan", "absent");
      const before = await readFile(archive, "utf8");
      const observed = await observeDoctorNative(context.config);
      expect(observed.complete).toBe(true);
      expect(observed.issues).toEqual([]);
      expect(observed.nodes.get(nativeId("project", "active"))).toBe("present");
      expect(observed.nodes.get(nativeId("project", "archived"))).toBe("hidden");
      expect(observed.nodes.get(nativeId("project", "deleted"))).toBe("hidden");
      for (const [source, target] of [
        ["archived", "active"],
        ["to-archive", "archived"],
        ["deleted", "active"],
        ["to-deleted", "deleted"],
      ]) {
        expect(
          observed.edges.get(nativeEdgeId("project", source, "partOf", "project", target)),
        ).toBe("hidden");
      }
      expect(
        observed.edges.get(nativeEdgeId("project", "child", "partOf", "project", "active")),
      ).toBe("present");
      expect(
        observed.edges.get(nativeEdgeId("project", "orphan", "partOf", "project", "absent")),
      ).toBe("missing");
      expect((await observeDoctorNative(context.config)).fingerprint).toBe(observed.fingerprint);
      expect(await readFile(archive, "utf8")).toBe(before);
      expect((await readdir(context.directory)).sort()).toEqual(["sources"]);
    } finally {
      await context.close();
    }
  });

  test("fresh byte changes affect fingerprints even when source identities and visibility do not", async () => {
    const context = await fixture();
    try {
      const path = await context.project("active");
      const before = await observeDoctorNative(context.config);
      await writeFile(
        path,
        (await readFile(path, "utf8")).replace("Exact source body", "Other source body"),
      );
      const after = await observeDoctorNative(context.config);
      expect(after.complete).toBe(true);
      expect([...after.nodes]).toEqual([...before.nodes]);
      expect(after.fingerprint).not.toBe(before.fingerprint);
    } finally {
      await context.close();
    }
  });

  test("missing registered directories block absence claims without recreating them", async () => {
    const context = await fixture();
    try {
      await context.project("active");
      const definition = coreDefinitions.find(
        (candidate) => candidate.directory !== projectDirectory,
      )!;
      const absent = join(context.config.root, definition.directory);
      await rm(absent, { recursive: true });
      const observed = await observeDoctorNative(context.config);
      expect(observed.complete).toBe(false);
      expect(observed.nodes.get(nativeId("project", "active"))).toBe("present");
      expect(observed.issues).toContainEqual({ code: "DIRECTORY", path: definition.directory });
      await expect(lstat(absent)).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await context.close();
    }
  });

  test("partial source identities remain known while mutation evidence is incomplete", async () => {
    const context = await fixture();
    try {
      const relative = `${projectDirectory}/partial.md`;
      await writeFile(
        join(context.config.root, relative),
        "---\nid: partial\nname: Partial\n---\nUnfinished draft\n",
      );
      const observed = await observeDoctorNative(context.config);
      expect(observed.complete).toBe(false);
      expect(observed.nodes.get(nativeId("project", "partial"))).toBe("present");
      expect(observed.issues).toContainEqual({ code: "NATIVE_SOURCE_PARTIAL", path: relative });
      expect(JSON.stringify(observed.issues)).not.toContain("Unfinished draft");
    } finally {
      await context.close();
    }
  });

  test("duplicate identities are retained and an archived conflicting copy remains protected", async () => {
    const context = await fixture();
    try {
      await context.project("duplicate");
      await context.project("duplicate", null, { archivedAt: timestamp }, "second-copy");
      const observed = await observeDoctorNative(context.config);
      expect(observed.complete).toBe(false);
      expect(observed.nodes.get(nativeId("project", "duplicate"))).toBe("hidden");
      expect(observed.issues.some((issue) => issue.code === "DUPLICATE_ID")).toBe(true);
    } finally {
      await context.close();
    }
  });

  test("cancellation is propagated instead of becoming missing-source evidence", async () => {
    const controller = new AbortController();
    const reason = new Error("Doctor cancelled");
    controller.abort(reason);
    await expect(observeDoctorNative(undefined, controller.signal)).rejects.toBe(reason);
  });
});

test("typed dependency edge ids discriminate by dependency type without changing legacy ids", () => {
  const header = {
    relations: {
      dependencies: [
        { targetType: "work_item", targetId: "target-1", type: "FS", lagDays: 0 },
        { targetType: "planning_milestone", targetId: "target-1", type: "SS", lagDays: 2 },
      ],
    },
  };
  const fsDisc = nativeDependencyDiscriminator(header, "work_item", "target-1");
  const ssDisc = nativeDependencyDiscriminator(header, "planning_milestone", "target-1");
  expect(fsDisc).toBeDefined();
  expect(ssDisc).toBeDefined();
  expect(fsDisc).not.toBe(ssDisc);
  expect(nativeDependencyDiscriminator(header, "work_item", "absent")).toBeUndefined();
  // NE4: removing the FS sibling must not rename the SS survivor.
  const withoutFs = { relations: { dependencies: [header.relations.dependencies[1]] } };
  expect(nativeDependencyDiscriminator(withoutFs, "planning_milestone", "target-1")).toBe(ssDisc);
  // Same-target distinct types/lags stay distinct via logical identity.
  const sameTarget = {
    relations: {
      dependencies: [
        { targetType: "work_item", targetId: "target-1", type: "FS", lagDays: 0 },
        { targetType: "work_item", targetId: "target-1", type: "SS", lagDays: 3 },
        { targetType: "work_item", targetId: "target-1", type: "SS", lagDays: 3 },
      ],
    },
  };
  const d0 = nativeDependencyDiscriminator(sameTarget, "work_item", "target-1", 0);
  const d1 = nativeDependencyDiscriminator(sameTarget, "work_item", "target-1", 1);
  const d2 = nativeDependencyDiscriminator(sameTarget, "work_item", "target-1", 2);
  expect(d0).not.toBe(d1);
  expect(d2).toContain("#1");
  const fs = nativeEdgeId("work_item", "owner", "dependencies", "work_item", "target-1", fsDisc);
  const ss = nativeEdgeId("work_item", "owner", "dependencies", "work_item", "target-1", ssDisc);
  expect(fs).not.toBe(ss);
  // Undiscriminated legacy ids are byte-identical to the pre-typed form.
  expect(nativeEdgeId("project", "child", "partOf", "project", "active")).toBe(
    nativeEdgeId("project", "child", "partOf", "project", "active", undefined),
  );
});
