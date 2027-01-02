import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  link,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { defineConfig } from "../../lib/config.ts";
import { FileStore } from "../../lib/filesystem.ts";
import { ObjectRegistry } from "../../lib/registry.ts";
import type { FrameworkConfig } from "../../lib/types.ts";
import { ConfinedDirectory } from "../../lib/vault/confined-directory.ts";
import { coreDefinitions } from "../../registry.ts";
import type { AllViewLayout, DiagramView } from "../contracts.js";
import {
  newStorageConfig,
  parseSourceData,
  parseStorageConfig,
  sourceText,
} from "../dot-local/config.js";
import { assertDoctorModelAdmission, runDiagramDoctor } from "../dot-local/doctor.js";
import { DotLocalRepository } from "../dot-local/repository.js";
import { hashSource, SourceFiles } from "../dot-local/source-files.js";
import { ModelService } from "../service.js";

const bounds = { x: 24, y: 42, width: 180, height: 64 };
const mainPath = "views/main.yaml";
const allPath = "views/%40all.yaml";
const entity = (id: string) => ({ id, type: "universal:concept", label: id, properties: {} });
const relationship = (id: string, sourceId = "a", targetId = "b") => ({
  id,
  type: "universal:relates",
  sourceId,
  targetId,
  properties: {},
});
const nativeId = (type: string, id: string) =>
  `source-${hashSource(JSON.stringify([type, id])).slice(0, 40)}`;

async function exists(filename: string): Promise<boolean> {
  try {
    await lstat(filename);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

interface Fixture {
  projectRoot: string;
  storage: string;
  view: DiagramView;
  all: AllViewLayout;
  put(path: string, value: unknown): Promise<void>;
  read<T = Record<string, unknown>>(path: string): Promise<T>;
  doctor(repair: boolean, config?: FrameworkConfig): ReturnType<typeof runDiagramDoctor>;
}

async function fixture(run: (value: Fixture) => Promise<void>, project = false): Promise<void> {
  // Repair and inventory report physical paths even when TMPDIR is a symlink.
  const projectRoot = await mkdtemp(join(await realpath(tmpdir()), "diagram-doctor-"));
  const storage = project
    ? join(projectRoot, ".local", "models", "doctor-fixture")
    : join(projectRoot, "standalone");
  const view: DiagramView = {
    id: "main",
    name: "Main — retain Unicode",
    nodes: {
      "a-node": { id: "a-node", entityId: "a", ...bounds },
      "b-node": { id: "b-node", entityId: "b", ...bounds, x: 300 },
    },
    edges: {
      "ab-edge": {
        id: "ab-edge",
        relationshipId: "ab",
        sourceOccurrenceId: "a-node",
        targetOccurrenceId: "b-node",
        routeMode: "manual",
        routingPoints: [{ x: 200, y: 80 }],
      },
    },
    nodeHints: { "a-node": { pinned: true } },
    layout: { direction: "right" },
  };
  const all: AllViewLayout = {
    nodes: { a: { ...bounds }, b: { ...bounds, x: 300 } },
    edges: { ab: { routeMode: "manual", routingPoints: [{ x: 240, y: 60 }] } },
    nodeHints: { a: { pinned: true } },
  };
  const put = async (path: string, value: unknown) => {
    const root = project && path.startsWith("objects/") ? join(projectRoot, ".local") : storage;
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), `# Exact original bytes — Ω\n${sourceText(value, path)}`);
  };
  const read = async <T = Record<string, unknown>>(path: string): Promise<T> =>
    parseSourceData(await readFile(join(storage, path), "utf8"), path) as T;
  try {
    const config = newStorageConfig(storage);
    if (!project) config.root = "native";
    config.modeler.id = "doctor-fixture";
    config.modeler.name = "Doctor fixture";
    config.modeler.revision = 7;
    await put("model.yaml", config);
    await put("objects/graph/shared/nodes/a.yaml", entity("a"));
    await put("objects/graph/shared/nodes/b.yaml", entity("b"));
    await put("objects/graph/shared/edges/ab.yaml", relationship("ab"));
    await put(mainPath, view);
    await put(allPath, { kind: "all-layout", ...all });
    await run({
      projectRoot,
      storage,
      view,
      all,
      put,
      read,
      doctor: (repair, nativeConfig) =>
        runDiagramDoctor({
          projectRoot,
          repair,
          ...(nativeConfig ? { config: nativeConfig } : { storagePaths: [storage] }),
        }),
    });
  } finally {
    await rm(projectRoot, { recursive: true, force: true });
  }
}

async function orphanPlacements(value: Fixture): Promise<void> {
  value.view.nodes["gone-node"] = { id: "gone-node", entityId: "gone", ...bounds, y: 200 };
  value.view.edges["gone-edge"] = {
    id: "gone-edge",
    relationshipId: "agone",
    sourceOccurrenceId: "a-node",
    targetOccurrenceId: "gone-node",
  };
  value.view.nodeHints!["gone-node"] = { pinned: true, order: 42 };
  value.all.nodes.gone = { ...bounds, y: 200 };
  value.all.edges.agone = { routeMode: "manual", routingPoints: [{ x: 450, y: 222 }] };
  value.all.nodeHints!.gone = { pinned: true, order: 42 };
  await value.put("objects/graph/shared/edges/agone.yaml", relationship("agone", "a", "gone"));
  await value.put(mainPath, value.view);
  await value.put(allPath, { kind: "all-layout", ...value.all });
}

test("doctor reports legacy planning artifacts as findings without writing", async () => {
  await fixture(async (value) => {
    await value.put("objects/graph/shared/nodes/t1.yaml", {
      id: "t1",
      type: "dependencies:task",
      label: "Legacy task",
      properties: { status: "todo" },
    });
    await value.put("objects/graph/shared/nodes/t2.yaml", {
      id: "t2",
      type: "dependencies:task",
      label: "Prerequisite task",
      properties: { status: "todo" },
    });
    await value.put("objects/graph/shared/nodes/m1.yaml", {
      id: "m1",
      type: "planning:milestone",
      label: "Done milestone",
      properties: { state: "reached" },
    });
    await value.put("objects/graph/shared/nodes/w1.yaml", {
      id: "w1",
      type: "wbs:phase",
      label: "WBS phase",
      properties: {},
    });
    await value.put("objects/graph/shared/edges/dep1.yaml", {
      id: "dep1",
      type: "dependencies:dependsOn",
      sourceId: "t1",
      targetId: "t2",
      properties: {},
    });
    const before = await readFile(
      join(value.storage, "objects/graph/shared/nodes/t1.yaml"),
      "utf8",
    );
    const report = await value.doctor(false);
    const codes = report.findings.map((finding) => finding.code);
    assert.ok(codes.includes("LEGACY_PLANNING_CONVERTIBLE"), codes.join(","));
    assert.ok(codes.includes("LEGACY_PLANNING_UNCONVERTIBLE"), codes.join(","));
    assert.equal(report.repairs.length, 0);
    assert.equal(
      await readFile(join(value.storage, "objects/graph/shared/nodes/t1.yaml"), "utf8"),
      before,
    );
    assert.equal(
      report.findings.some((finding) => finding.elementIds?.includes("w1")),
      false,
      "a WBS phase from another notation must not be flagged as legacy planning",
    );
  });
});

test("doctor without existing storage does not initialize a project or caches", async () => {
  const projectRoot = await mkdtemp(join(tmpdir(), "diagram-doctor-empty-"));
  try {
    const report = await runDiagramDoctor({ projectRoot, repair: true });
    assert.equal(report.status, "not-applicable");
    assert.equal(report.storageCount, 0);
    assert.deepEqual(report.repairs, []);
    assert.deepEqual(await readdir(projectRoot), []);
  } finally {
    await rm(projectRoot, { recursive: true, force: true });
  }
});

test("diagnosis identifies retained placements without rewriting source bytes or opening SQLite", async () => {
  await fixture(async (value) => {
    await orphanPlacements(value);
    const paths = ["model.yaml", mainPath, allPath, "objects/graph/shared/edges/agone.yaml"];
    const before = await Promise.all(paths.map((path) => readFile(join(value.storage, path))));
    const report = await value.doctor(false);
    assert.ok(report.findings.length > 0);
    assert.deepEqual(report.repairs, []);
    for (const [index, path] of paths.entries())
      assert.deepEqual(await readFile(join(value.storage, path)), before[index]);
    assert.equal(await exists(join(value.storage, ".doctor-backups")), false);
    assert.equal(await exists(join(value.storage, ".cache")), false);
    assert.equal(await exists(join(value.storage, "native")), false);
  });
});

test("repair removes orphan placements from saved and All views, backs up exact originals and is idempotent", async () => {
  await fixture(async (value) => {
    await orphanPlacements(value);
    const original = new Map(
      await Promise.all(
        [mainPath, allPath, "model.yaml"].map(
          async (path) => [path, await readFile(join(value.storage, path))] as const,
        ),
      ),
    );
    const retainedRelationship = await readFile(
      join(value.storage, "objects/graph/shared/edges/agone.yaml"),
    );
    const report = await value.doctor(true);
    const view = await value.read<DiagramView>(mainPath);
    const all = await value.read<AllViewLayout>(allPath);
    assert.equal(Object.hasOwn(view.nodes, "gone-node"), false);
    assert.equal(Object.hasOwn(view.edges, "gone-edge"), false);
    assert.equal(Object.hasOwn(view.nodeHints ?? {}, "gone-node"), false);
    assert.equal(Object.hasOwn(all.nodes, "gone"), false);
    assert.equal(Object.hasOwn(all.edges, "agone"), false);
    assert.equal(Object.hasOwn(all.nodeHints ?? {}, "gone"), false);
    assert.deepEqual(view.nodes["a-node"], value.view.nodes["a-node"]);
    assert.deepEqual(view.edges["ab-edge"], value.view.edges["ab-edge"]);
    assert.deepEqual(all.edges.ab, value.all.edges.ab);
    assert.equal(view.name, value.view.name);
    assert.deepEqual(view.layout, value.view.layout);
    for (const path of [mainPath, allPath]) {
      const repair = report.repairs.find((item) => item.path === path);
      assert.ok(repair, `Missing repair receipt for ${path}`);
      assert.match(repair.backupPath, /^\.doctor-backups\//);
      assert.deepEqual(await readFile(join(value.storage, repair.backupPath)), original.get(path));
    }
    assert.deepEqual(
      await readFile(join(value.storage, "objects/graph/shared/edges/agone.yaml")),
      retainedRelationship,
      "Repair does not destroy the canonical relationship source.",
    );
    const manifestAfter = await readFile(join(value.storage, "model.yaml"));
    const viewAfter = await readFile(join(value.storage, mainPath));
    const backupDirectories = await readdir(join(value.storage, ".doctor-backups"));
    const repeated = await value.doctor(true);
    assert.deepEqual(repeated.repairs, []);
    assert.deepEqual(await readFile(join(value.storage, "model.yaml")), manifestAfter);
    assert.deepEqual(await readFile(join(value.storage, mainPath)), viewAfter);
    assert.deepEqual(await readdir(join(value.storage, ".doctor-backups")), backupDirectories);
    assert.equal(await exists(join(value.storage, ".cache")), false);
  });
});

test("repair cleans dangling edge endpoints, layout hints and generated memberships while preserving valid members", async () => {
  await fixture(async (value) => {
    value.view.edges.dangling = {
      id: "dangling",
      relationshipId: "ab",
      sourceOccurrenceId: "a-node",
      targetOccurrenceId: "missing-occurrence",
    };
    value.view.edges["missing-relation"] = {
      id: "missing-relation",
      relationshipId: "missing",
      sourceOccurrenceId: "a-node",
      targetOccurrenceId: "b-node",
    };
    value.view.nodeHints!.stray = { pinned: true };
    value.view.sourceMembership = {
      nodeIds: ["a-node", "stray"],
      edgeIds: ["ab-edge", "dangling", "missing-member"],
    };
    value.all.nodeHints!.stray = { pinned: true };
    await value.put(mainPath, value.view);
    await value.put(allPath, { kind: "all-layout", ...value.all });
    await value.doctor(true);
    const view = await value.read<DiagramView>(mainPath);
    const all = await value.read<AllViewLayout>(allPath);
    assert.deepEqual(Object.keys(view.edges), ["ab-edge"]);
    assert.deepEqual(view.nodeHints, { "a-node": { pinned: true } });
    assert.deepEqual(view.sourceMembership, { nodeIds: ["a-node"], edgeIds: ["ab-edge"] });
    assert.deepEqual(all.nodeHints, { a: { pinned: true } });
  });
});

test("a model that rejected ordinary edits reopens after doctor and accepts node creation plus All-view geometry changes", async () => {
  await fixture(async (value) => {
    await orphanPlacements(value);
    let repository = new DotLocalRepository([value.storage], undefined, {
      trustLegacyStorage: true,
    });
    let service = new ModelService(repository, repository.registry, { dynamicViews: false });
    try {
      const blocked = await service.getModel("doctor-fixture");
      await assert.rejects(
        () =>
          service.apply("doctor-fixture", {
            expectedRevision: blocked.document.revision,
            expectedChecksum: blocked.checksum,
            operations: [{ kind: "renameView", viewId: "main", name: "Blocked rename" }],
          }),
        { code: "VIEW_HAS_HIDDEN_SOURCES" },
      );
      await service.close();
      await repository.close();
      const repair = await value.doctor(true);
      assert.equal(repair.repairs.length, 2);
      repository = new DotLocalRepository([value.storage], undefined, { trustLegacyStorage: true });
      service = new ModelService(repository, repository.registry, { dynamicViews: false });
      const reopened = await service.getModel("doctor-fixture");
      const saved = await service.apply("doctor-fixture", {
        expectedRevision: reopened.document.revision,
        expectedChecksum: reopened.checksum,
        operations: [
          { kind: "createEntity", entity: { ...entity("created-after-doctor"), type: "concept" } },
          {
            kind: "addNodeOccurrence",
            viewId: "main",
            occurrence: { id: "created-node", entityId: "created-after-doctor", ...bounds, x: 500 },
          },
          {
            kind: "updateNodeOccurrence",
            viewId: "@all",
            occurrenceId: "a",
            bounds: { ...bounds, x: 999 },
          },
        ],
      });
      assert.equal(
        saved.document.views.main.nodes["created-node"].entityId,
        "created-after-doctor",
      );
      assert.equal(saved.document.allLayout!.nodes.a.x, 999);
      assert.equal(saved.document.revision, reopened.document.revision + 1);
      assert.equal(saved.persistence?.source, "committed");
      assert.equal(
        (await value.read<DiagramView>(mainPath)).nodes["created-node"].entityId,
        "created-after-doctor",
      );
      assert.equal((await value.read<AllViewLayout>(allPath)).nodes.a.x, 999);
    } finally {
      await service.close();
      await repository.close();
    }
  });
});

test("named and All sources commit, reopen, and clear edge-label appearance without a migration", async () => {
  await fixture(async (value) => {
    const open = () =>
      new DotLocalRepository([value.storage], undefined, { trustLegacyStorage: true });
    const write = open();
    const service = new ModelService(write, write.registry, { dynamicViews: false });
    const appearance = { alignment: "tangent", background: "box" } as const;
    const placement = { segment: 1, ratio: 0.25, offset: 12, basis: "curve" } as const;
    try {
      const before = await service.getModel("doctor-fixture");
      assert(!Object.hasOwn(before.document.views.main.edges["ab-edge"], "labelAppearance"));
      const saved = await service.apply("doctor-fixture", {
        expectedRevision: before.document.revision,
        expectedChecksum: before.checksum,
        operations: [
          {
            kind: "updateEdgeOccurrence",
            viewId: "main",
            occurrenceId: "ab-edge",
            labelAppearance: appearance,
            labelPlacement: placement,
          },
          {
            kind: "updateViewLayout",
            viewId: "@all",
            edges: { ab: { labelAppearance: appearance, labelPlacement: placement } },
          },
        ],
      });
      assert.equal(saved.persistence?.source, "committed");
      assert.deepEqual(
        (await value.read<DiagramView>(mainPath)).edges["ab-edge"].labelAppearance,
        appearance,
      );
      assert.deepEqual(
        (await value.read<AllViewLayout>(allPath)).edges.ab.labelPlacement,
        placement,
      );
    } finally {
      await service.close();
      await write.close();
    }
    const read = open();
    const reopened = new ModelService(read, read.registry, { dynamicViews: false });
    try {
      const saved = await reopened.getModel("doctor-fixture");
      assert.deepEqual(saved.document.views.main.edges["ab-edge"], {
        ...value.view.edges["ab-edge"],
        labelAppearance: appearance,
        labelPlacement: placement,
      });
      assert.deepEqual(saved.document.allLayout?.edges.ab, {
        ...value.all.edges.ab,
        labelAppearance: appearance,
        labelPlacement: placement,
      });
      const cleared = await reopened.apply("doctor-fixture", {
        expectedRevision: saved.document.revision,
        expectedChecksum: saved.checksum,
        operations: [
          {
            kind: "updateEdgeOccurrence",
            viewId: "main",
            occurrenceId: "ab-edge",
            labelAppearance: null,
          },
          {
            kind: "updateEdgeOccurrence",
            viewId: "@all",
            occurrenceId: "ab",
            labelAppearance: null,
          },
        ],
      });
      assert.equal(cleared.persistence?.source, "committed");
      assert.deepEqual((await value.read<DiagramView>(mainPath)).edges["ab-edge"], {
        ...value.view.edges["ab-edge"],
        labelPlacement: placement,
      });
      assert.deepEqual((await value.read<AllViewLayout>(allPath)).edges.ab, {
        ...value.all.edges.ab,
        labelPlacement: placement,
      });
    } finally {
      await reopened.close();
      await read.close();
    }
  });
});

test("broken derived SQLite bytes do not prevent source-only placement repair", async () => {
  await fixture(async (value) => {
    await orphanPlacements(value);
    const cache = join(value.storage, ".cache", "studio.sqlite");
    await mkdir(dirname(cache), { recursive: true });
    const corrupt = Buffer.from("not a SQLite database\0retained diagnostic bytes");
    await writeFile(cache, corrupt);
    const report = await value.doctor(true);
    assert.ok(report.repairs.some((item) => item.path === mainPath));
    assert.equal(
      Object.hasOwn((await value.read<DiagramView>(mainPath)).nodes, "gone-node"),
      false,
    );
    assert.deepEqual(
      await readFile(cache),
      corrupt,
      "Source repair must not open, delete, or rewrite a derived database.",
    );
  });
});

test("repair keeps a legacy manifest without an authored modeler section readable", async () => {
  await fixture(async (value) => {
    await orphanPlacements(value);
    // The ordinary storage parser accepts this and derives the default model identity.
    await writeFile(
      join(value.storage, "model.yaml"),
      "# Legacy configuration\nroot: objects\nembeddings: { provider: disabled }\n",
    );
    const repaired = await value.doctor(true);
    assert.ok(repaired.repairs.length > 0, JSON.stringify(repaired));
    assert.equal(
      repaired.findings.some((finding) => finding.code === "INVALID_STORAGE_CONFIG"),
      false,
    );
    const checked = await value.doctor(false);
    assert.equal(
      checked.findings.some((finding) => finding.code === "INVALID_STORAGE_CONFIG"),
      false,
    );
    assert.equal(checked.status, "ok");
  });
});

for (const invalid of ["malformed", "duplicate"] as const) {
  test(`a ${invalid} diagram source blocks pruning instead of being treated as missing`, async () => {
    await fixture(async (value) => {
      await orphanPlacements(value);
      if (invalid === "malformed")
        await writeFile(
          join(value.storage, "objects/graph/shared/nodes/broken.yaml"),
          "id: gone\nproperties: [\n",
        );
      else await value.put("objects/graph/shared/nodes/duplicate-a.yaml", entity("a"));
      const before = await readFile(join(value.storage, mainPath));
      const report = await value.doctor(true);
      assert.ok(report.findings.some((finding) => finding.severity === "error"));
      assert.deepEqual(report.repairs, []);
      assert.deepEqual(await readFile(join(value.storage, mainPath)), before);
      assert.equal(await exists(join(value.storage, ".doctor-backups")), false);
    });
  });
}

test("archived native sources and their view geometry remain retained for restoration", async () => {
  await fixture(async (value) => {
    const config = defineConfig(
      {
        root: "objects",
        sqlite: { path: "cache/index.sqlite", driver: "bun" },
        embeddings: { provider: "disabled" },
      },
      value.projectRoot,
    );
    const registry = new ObjectRegistry(coreDefinitions);
    for (const definition of coreDefinitions)
      await mkdir(join(config.root, definition.directory), { recursive: true });
    const reader = new FileStore(registry, config, { access: "read-only" });
    const id = "archived-project";
    try {
      await reader.initialize();
      const archived = reader.serialize(
        "project",
        {
          id,
          name: "Archived project",
          title: "Archived project",
          description: "",
          createdAt: "2026-10-31T12:00:00.000Z",
          updatedAt: "2026-10-31T12:00:00.000Z",
          retiredAt: null,
          archivedAt: "2026-11-01T12:00:00.000Z",
          tags: {},
          metadata: {},
          relations: { partOf: null },
        },
        "Keep the original source and reversible archive.",
      );
      await writeFile(
        join(config.root, registry.get("project").directory, `${id}.md`),
        archived.raw,
      );
    } finally {
      await reader.close();
    }
    const objectId = nativeId("project", id);
    value.view.nodes.archived = { id: "archived", entityId: objectId, ...bounds };
    value.view.nodeHints!.archived = { pinned: true };
    value.all.nodes[objectId] = { ...bounds };
    value.all.nodeHints![objectId] = { pinned: true };
    await value.put(mainPath, value.view);
    await value.put(allPath, { kind: "all-layout", ...value.all });
    const before = await Promise.all(
      [mainPath, allPath].map((path) => readFile(join(value.storage, path))),
    );
    const report = await value.doctor(true, config);
    assert.ok(
      report.findings.length > 0,
      "Intentional hidden-source retention should be explained.",
    );
    assert.deepEqual(report.repairs, []);
    for (const [index, path] of [mainPath, allPath].entries())
      assert.deepEqual(await readFile(join(value.storage, path)), before[index]);
    assert.equal(await exists(join(value.projectRoot, "cache")), false);
    assert.equal(await exists(join(value.storage, ".cache")), false);
  }, true);
});

test("an unobserved native source root cannot authorize deletion of native placements", async () => {
  await fixture(async (value) => {
    const objectId = nativeId("project", "possibly-missing");
    value.view.nodes.retained = { id: "retained", entityId: objectId, ...bounds };
    await value.put(mainPath, value.view);
    const before = await readFile(join(value.storage, mainPath));
    const report = await value.doctor(true);
    assert.ok(report.findings.length > 0);
    assert.deepEqual(report.repairs, []);
    assert.deepEqual(await readFile(join(value.storage, mainPath)), before);
    assert.equal(await exists(join(value.storage, "native")), false);
  });
});

for (const nativeDependent of [true, false]) {
  test(`Doctor takes the native writer fence only for dependent repair (${nativeDependent})`, async () => {
    await fixture(async (value) => {
      const config = defineConfig(
        {
          root: "objects",
          sqlite: { path: "cache/index.sqlite", driver: "bun" },
          embeddings: { provider: "disabled" },
          sync: { lockTimeoutMs: 25 },
        },
        value.projectRoot,
      );
      const writer = new FileStore(new ObjectRegistry(coreDefinitions), config);
      try {
        await writer.initialize();
        const id = nativeDependent ? nativeId("project", "not-found") : "missing-diagram-node";
        value.view.nodes.gone = { id: "gone", entityId: id, ...bounds };
        await value.put(mainPath, value.view);
        const viewPath = join(value.storage, mainPath);
        const before = await readFile(viewPath);

        const doctor = () =>
          runDiagramDoctor({
            projectRoot: value.projectRoot,
            config,
            repair: true,
            recoverInterrupted: false,
          });
        const result = await writer.withProcessLock(doctor);

        if (nativeDependent) {
          assert.deepEqual(result.repairs, []);
          assert.ok(result.findings.some(({ code }) => code === "NATIVE_REPAIR_LOCK_UNAVAILABLE"));
          assert.deepEqual(await readFile(viewPath), before);
          assert.equal(await exists(join(value.storage, ".doctor-backups")), false);
          const available = await doctor();
          assert.equal(available.status, "repaired");
        } else {
          assert.equal(result.status, "repaired");
        }
        const { nodes } = await value.read(mainPath);
        assert.ok(nodes && typeof nodes === "object");
        assert.equal(Object.hasOwn(nodes, "gone"), false);
      } finally {
        await writer.close();
      }
    }, true);
  });
}

test("an incomplete native scan cannot classify an All-view native relation to an unobserved target as missing", async () => {
  await fixture(async (value) => {
    const config = defineConfig(
      {
        root: "objects",
        sqlite: { path: "cache/index.sqlite", driver: "bun" },
        embeddings: { provider: "disabled" },
      },
      value.projectRoot,
    );
    const registry = new ObjectRegistry(coreDefinitions);
    // Missing registered directories deliberately make discovery incomplete.
    await mkdir(join(config.root, registry.get("project").directory), { recursive: true });
    const reader = new FileStore(registry, config, { access: "read-only" });
    try {
      await reader.initialize();
      const child = reader.serialize(
        "project",
        {
          id: "observed-child",
          name: "Child",
          title: "Child",
          description: "",
          createdAt: "2026-10-31T12:00:00.000Z",
          updatedAt: "2026-10-31T12:00:00.000Z",
          retiredAt: null,
          tags: {},
          metadata: {},
          relations: { partOf: "unobserved-parent" },
        },
        "The owning relation is observed; its target is not.",
      );
      await writeFile(
        join(config.root, registry.get("project").directory, "observed-child.md"),
        child.raw,
      );
    } finally {
      await reader.close();
    }
    const edgeId = `relation-${hashSource(JSON.stringify(["project", "observed-child", "partOf", "project", "unobserved-parent"])).slice(0, 40)}`;
    // All-view routes do not require explicit node geometry for either endpoint.
    value.all.edges[edgeId] = { routeMode: "manual", routingPoints: [{ x: 450, y: 222 }] };
    await value.put(allPath, { kind: "all-layout", ...value.all });
    const before = await readFile(join(value.storage, allPath));
    const report = await value.doctor(true, config);
    assert.deepEqual(report.repairs, []);
    assert.ok(report.findings.some((finding) => finding.severity === "error"));
    assert.deepEqual(await readFile(join(value.storage, allPath)), before);
  }, true);
});

test("a redirected source directory blocks repair and leaves both source sets untouched", async () => {
  await fixture(async (value) => {
    await orphanPlacements(value);
    const directory = join(value.storage, "objects/graph/shared/nodes");
    const outside = join(value.projectRoot, "outside");
    await mkdir(outside);
    const outsideBytes = sourceText(entity("a"), "a.yaml");
    await writeFile(join(outside, "a.yaml"), outsideBytes);
    await rm(directory, { recursive: true });
    await symlink(outside, directory, "dir");
    const before = await readFile(join(value.storage, mainPath));
    const report = await value.doctor(true);
    assert.deepEqual(report.repairs, []);
    assert.ok(report.findings.some((finding) => finding.severity === "error"));
    assert.deepEqual(await readFile(join(value.storage, mainPath)), before);
    assert.equal(await readFile(join(outside, "a.yaml"), "utf8"), outsideBytes);
    assert.deepEqual(await readdir(outside), ["a.yaml"]);
  });
});

test("a child redirected after inventory cannot make doctor repair a different directory", async () => {
  await fixture(async (value) => {
    const child = join(dirname(value.storage), "child");
    const outside = join(value.projectRoot, "outside-child");
    const childConfig = newStorageConfig(child);
    childConfig.modeler.id = "child";
    childConfig.modeler.managedBy = "glsp-modeler";
    childConfig.modeler.sourceScope = { version: 1, kind: "isolated" };
    const brokenView = sourceText(
      {
        id: "main",
        name: "Child",
        nodes: { gone: { id: "gone", entityId: "missing", ...bounds } },
        edges: {},
      },
      mainPath,
    );
    for (const root of [child, outside]) {
      await mkdir(join(root, "views"), { recursive: true });
      await writeFile(join(root, "model.yaml"), sourceText(childConfig, "model.yaml"));
      await writeFile(join(root, mainPath), brokenView);
    }
    const config = defineConfig(
      { root: "objects", embeddings: { provider: "disabled" } },
      value.projectRoot,
    );
    const read = SourceFiles.prototype.read,
      close = ConfinedDirectory.prototype.close;
    let inventoried = false,
      redirected = false;
    SourceFiles.prototype.read = async function (path) {
      const result = await read.call(this, path);
      if (this.root === child && path === "model.yaml") inventoried = true;
      return result;
    };
    ConfinedDirectory.prototype.close = async function () {
      const redirect = this.absolute === child && inventoried && !redirected;
      await close.call(this);
      if (redirect) {
        redirected = true;
        await rename(child, `${child}-original`);
        await symlink(outside, child, "dir");
      }
    };
    try {
      const report = await runDiagramDoctor({
        projectRoot: value.projectRoot,
        config,
        repair: true,
      });
      assert.equal(
        redirected,
        true,
        "The injected route change must happen after inventory reads the child manifest.",
      );
      assert.deepEqual(report.repairs, []);
      assert.ok(report.findings.some((finding) => finding.severity === "error"));
      assert.equal(await readFile(join(outside, mainPath), "utf8"), brokenView);
      assert.equal(await exists(join(outside, ".doctor-backups")), false);
    } finally {
      SourceFiles.prototype.read = read;
      ConfinedDirectory.prototype.close = close;
    }
  }, true);
});

test("repair never changes an outside hardlink alias of a stored view", async () => {
  await fixture(async (value) => {
    await orphanPlacements(value);
    const outside = join(value.projectRoot, "outside-view.yaml");
    await link(join(value.storage, mainPath), outside);
    const before = await readFile(outside);
    await value.doctor(true);
    assert.deepEqual(
      await readFile(outside),
      before,
      "A repair must either reject the alias or atomically replace the storage entry.",
    );
  });
});

test("a view changed after diagnosis is not overwritten and no other repair source is committed", async () => {
  await fixture(async (value) => {
    await orphanPlacements(value);
    const originalMain = await readFile(join(value.storage, mainPath), "utf8");
    const originalAll = await readFile(join(value.storage, allPath));
    const originalManifest = await readFile(join(value.storage, "model.yaml"));
    const externalEdit = `${originalMain}# Concurrent editor change must survive\n`;
    const commit = SourceFiles.prototype.commit;
    let changed = false;
    SourceFiles.prototype.commit = async function (changes, receipt) {
      if (this.root === value.storage && changes.some((change) => change.path === mainPath)) {
        changed = true;
        await writeFile(join(value.storage, mainPath), externalEdit);
      }
      return commit.call(this, changes, receipt);
    };
    try {
      const report = await value.doctor(true);
      assert.equal(changed, true, "The injected race must exercise the final guarded commit.");
      assert.deepEqual(report.repairs, []);
      assert.ok(report.findings.some((finding) => finding.severity === "error"));
      assert.equal(await readFile(join(value.storage, mainPath), "utf8"), externalEdit);
      assert.deepEqual(await readFile(join(value.storage, allPath)), originalAll);
      assert.deepEqual(await readFile(join(value.storage, "model.yaml")), originalManifest);
    } finally {
      SourceFiles.prototype.commit = commit;
    }
  });
});

test("an interrupted journal is retained until explicitly repaired", async () => {
  await fixture(async (value) => {
    await orphanPlacements(value);
    const path = "objects/graph/shared/nodes/gone.yaml";
    const contents = sourceText(entity("gone"), path);
    const pending = join(value.storage, ".transactions", "prepared.json");
    await mkdir(dirname(pending), { recursive: true });
    const journal = JSON.stringify({
      version: 1,
      id: randomUUID(),
      changes: [{ path, before: null, after: { contents, checksum: hashSource(contents) } }],
    });
    await writeFile(pending, journal);
    const beforeView = await readFile(join(value.storage, mainPath));
    const diagnosis = await value.doctor(false);
    assert.deepEqual(diagnosis.repairs, []);
    assert.equal(await readFile(pending, "utf8"), journal);
    assert.equal(await exists(join(value.storage, path)), false);
    const startupOptions = {
      projectRoot: value.projectRoot,
      storagePaths: [value.storage],
      repair: true,
      recoverInterrupted: false,
    };
    const startup = await runDiagramDoctor(startupOptions);
    assert.ok(startup.findings.some(({ code }) => code === "SOURCE_RECOVERY_REQUIRED"));
    assert.deepEqual(startup.repairs, []);
    assert.equal(startup.recoveredTransactions, 0);
    assert.equal(await readFile(pending, "utf8"), journal);
    assert.equal(await exists(join(value.storage, path)), false);
    await value.doctor(true);
    assert.equal(await readFile(join(value.storage, path), "utf8"), contents);
    assert.equal(await exists(pending), false);
    assert.deepEqual(
      await readFile(join(value.storage, mainPath)),
      beforeView,
      "Recovered canonical objects keep their existing placements.",
    );
  });
});

test("Doctor leaves a pending shared graph journal for exact-storage recovery", async () => {
  await fixture(async (value) => {
    await orphanPlacements(value);
    const state = join(value.projectRoot, ".local");
    const pending = join(state, ".transactions", "prepared.json");
    await mkdir(dirname(pending), { recursive: true });
    // Journal presence alone must defer Doctor; its contents belong to the recovery command.
    const journal = "{}\n";
    await writeFile(pending, journal);
    const view = join(value.storage, mainPath);
    const before = await readFile(view);

    const report = await value.doctor(true);

    assert.equal(report.status, "blocked");
    assert.ok(report.findings.some(({ code }) => code === "SHARED_GRAPH_RECOVERY_REQUIRED"));
    assert.equal(report.recoveredTransactions, 0);
    assert.deepEqual(report.repairs, []);
    assert.equal(await readFile(pending, "utf8"), journal);
    assert.deepEqual(await readFile(view), before);
    assert.equal(await exists(join(value.storage, ".doctor-backups")), false);
    assert.equal(await exists(join(value.storage, ".transactions")), false);
  }, true);
});

test("manual Doctor still recovers a selected model journal under a clean shared graph", async () => {
  await fixture(async (value) => {
    const pending = join(value.storage, ".transactions", "prepared.json");
    await mkdir(dirname(pending), { recursive: true });
    const path = "views/additional.yaml";
    const contents = sourceText(
      { id: "additional", name: "Additional", nodes: {}, edges: {} },
      path,
    );
    await writeFile(
      pending,
      JSON.stringify({
        version: 1,
        id: randomUUID(),
        changes: [{ path, before: null, after: { contents, checksum: hashSource(contents) } }],
      }),
    );

    const report = await value.doctor(true);

    assert.equal(report.recoveredTransactions, 1);
    assert.deepEqual(report.repairs, []);
    assert.equal(await exists(pending), false);
    assert.equal(await readFile(join(value.storage, path), "utf8"), contents);
  }, true);
});

test("doctor flags and unpins an unused retired system pin with backups", async () => {
  await fixture(async (value) => {
    const config = newStorageConfig(value.storage);
    config.modeler.systems = [
      { id: "universal", version: "1.0.0" },
      { id: "dependencies", version: "1.0.0" },
      { id: "tasks", version: "1.0.0" },
    ];
    await value.put("model.yaml", config);
    const before = await readFile(join(value.storage, "model.yaml"), "utf8");

    const checked = await value.doctor(false);
    const finding = checked.findings.find(
      (entry) => entry.code === "RETIRED_SYSTEM_PIN" && entry.systemId === "dependencies",
    );
    assert.ok(finding, JSON.stringify(checked.findings));
    assert.equal(finding.severity, "warning");
    assert.equal(finding.repairable, true);
    assert.equal(await readFile(join(value.storage, "model.yaml"), "utf8"), before);

    const repaired = await value.doctor(true);
    assert.equal(
      repaired.findings.some((entry) => entry.code === "RETIRED_SYSTEM_PIN"),
      false,
      JSON.stringify(repaired.findings),
    );
    const manifestRepair = repaired.repairs.find((repair) => repair.path === "model.yaml");
    assert.ok(manifestRepair, JSON.stringify(repaired.repairs));
    const backedUp = await readFile(join(value.storage, manifestRepair.backupPath), "utf8");
    assert.equal(backedUp, before);
    const after = parseStorageConfig(
      await readFile(join(value.storage, "model.yaml"), "utf8"),
      value.storage,
    );
    assert.deepEqual(
      (after.modeler.systems ?? []).map((pin) => pin.id),
      ["universal", "tasks"],
    );
    const { composeModelProfile } = await import("../composition.js");
    const { builtInProfiles } = await import("../profiles.js");
    composeModelProfile(
      {
        profile: after.modeler.profile,
        systems: after.modeler.systems,
        entities: {},
        relationships: {},
        views: {},
      } as never,
      builtInProfiles,
    );
    const again = await value.doctor(false);
    assert.equal(
      again.findings.some((entry) => entry.code === "RETIRED_SYSTEM_PIN"),
      false,
    );
  });
});

test("doctor never unpins a retired system still in use", async () => {
  await fixture(async (value) => {
    const config = newStorageConfig(value.storage);
    config.modeler.systems = [{ id: "dependencies", version: "1.0.0" }];
    await value.put("model.yaml", config);
    await value.put("objects/graph/shared/nodes/legacy.yaml", {
      id: "legacy",
      type: "dependencies:task",
      label: "Legacy",
      properties: { status: "todo" },
    });
    const before = await readFile(join(value.storage, "model.yaml"), "utf8");

    const repaired = await value.doctor(true);
    const finding = repaired.findings.find(
      (entry) => entry.code === "RETIRED_SYSTEM_PIN" && entry.systemId === "dependencies",
    );
    assert.ok(finding, JSON.stringify(repaired.findings));
    assert.equal(finding.severity, "error");
    assert.equal(finding.repairable, false);
    assert.equal(await readFile(join(value.storage, "model.yaml"), "utf8"), before);
    assert.equal(
      repaired.repairs.some((repair) => repair.path === "model.yaml"),
      false,
    );
  });
});

test("doctor never unpins a retired system used only by a port allowlist", async () => {
  await fixture(async (value) => {
    const config = newStorageConfig(value.storage);
    config.modeler.systems = [{ id: "dependencies", version: "1.0.0" }];
    await value.put("model.yaml", config);
    await value.put("objects/graph/shared/nodes/a.yaml", {
      ...entity("a"),
      ports: [
        {
          id: "out",
          label: "Outgoing",
          direction: "out",
          side: "right",
          edgeTypes: ["dependencies:dependsOn"],
        },
      ],
    });
    const before = await readFile(join(value.storage, "model.yaml"), "utf8");

    const repaired = await value.doctor(true);
    const finding = repaired.findings.find(
      (entry) => entry.code === "RETIRED_SYSTEM_PIN" && entry.systemId === "dependencies",
    );
    assert.ok(finding, JSON.stringify(repaired.findings));
    assert.equal(finding.repairable, false);
    assert.deepEqual(finding.elementIds, ["a"]);
    assert.equal(await readFile(join(value.storage, "model.yaml"), "utf8"), before);
  });
});

test("R4-E4: unknown custom pin used only by a saved view is never auto-unpinned", async () => {
  await fixture(async (value) => {
    const config = newStorageConfig(value.storage);
    config.modeler.systems = [{ id: "customx", version: "1.0.0" }];
    await value.put("model.yaml", config);
    value.view.viewTypeId = "customx:board";
    await value.put(mainPath, value.view);
    const before = await readFile(join(value.storage, "model.yaml"), "utf8");

    const repaired = await value.doctor(true);
    const finding = repaired.findings.find(
      (entry) => entry.code === "RETIRED_SYSTEM_PIN" && entry.systemId === "customx",
    );
    assert.ok(finding, JSON.stringify(repaired.findings));
    assert.equal(finding.repairable, false);
    assert.equal(await readFile(join(value.storage, "model.yaml"), "utf8"), before);
  });
});

test("the admitted model route permits a revision update but not a different identity or binding", () => {
  const admitted = newStorageConfig("model");
  admitted.modeler.sourceScope = { version: 1, kind: "project", primaryModelId: "main" };
  const revised = structuredClone(admitted);
  revised.modeler.revision++;
  assert.doesNotThrow(() => assertDoctorModelAdmission(admitted, revised));

  const differentModel = structuredClone(admitted);
  differentModel.modeler.id = "other-model";
  assert.throws(() => assertDoctorModelAdmission(admitted, differentModel), {
    code: "STORAGE_ADMISSION_CHANGED",
  });
  const differentBinding = structuredClone(admitted);
  differentBinding.modeler.sourceScope = {
    version: 1,
    kind: "project",
    primaryModelId: "other-primary",
  };
  assert.throws(() => assertDoctorModelAdmission(admitted, differentBinding), {
    code: "STORAGE_ADMISSION_CHANGED",
  });
});

test("direct Doctor selection admits a bound child without opening unrelated writers", async () => {
  await fixture(async (value) => {
    const child = join(dirname(value.storage), "child");
    const manifest = newStorageConfig(child);
    manifest.modeler.id = "child";
    manifest.modeler.managedBy = "glsp-modeler";
    manifest.modeler.sourceScope = {
      version: 1,
      kind: "project",
      primaryModelId: "doctor-fixture",
    };
    await mkdir(child);
    await writeFile(join(child, "model.yaml"), sourceText(manifest, "model.yaml"));
    const config = defineConfig(
      { root: ".local/objects", embeddings: { provider: "disabled" } },
      value.projectRoot,
    );

    const report = await runDiagramDoctor({
      projectRoot: value.projectRoot,
      storagePaths: [child],
      config,
      repair: false,
    });

    assert.equal(report.status, "ok");
    assert.deepEqual(
      report.storages?.map(({ id }) => id),
      ["child"],
    );
    assert.deepEqual(await readdir(child), ["model.yaml"]);
    assert.equal(await exists(join(value.storage, ".transactions")), false);
  }, true);
});
