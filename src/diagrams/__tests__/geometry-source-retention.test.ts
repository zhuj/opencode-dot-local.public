import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import type { AllViewLayout, DiagramView, ModelSnapshot, Operation } from "../contracts.js";
import { newStorageConfig, parseSourceData, sourceText } from "../dot-local/config.js";
import { DotLocalRepository } from "../dot-local/repository.js";
import { hiddenSourcePreservingViewIds, sourceOnlyViewIds } from "../dynamic-views.js";
import { planFiniteLayout } from "../finite-layout.js";
import { ModelService } from "../service.js";

const bounds = { x: 24, y: 42, width: 180, height: 64 };
const hiddenNode = { id: "gone-node", entityId: "gone", ...bounds, y: 200 };
const hiddenEdge = {
  id: "gone-edge",
  relationshipId: "agone",
  sourceOccurrenceId: "a-node",
  targetOccurrenceId: "gone-node",
  routeMode: "manual",
  routingPoints: [{ x: 400, y: 501 }],
};
const hiddenHint = { pinned: true, order: 42 };
const allHiddenBounds = { ...bounds, y: 222 };
const allHiddenRoute = { routeMode: "manual", routingPoints: [{ x: 450, y: 222 }] };
const mainPath = "views/main.yaml",
  allPath = "views/%40all.yaml";
const entity = (id: string) => ({ id, type: "universal:concept", label: id, properties: {} });
const change = (snapshot: ModelSnapshot, operations: Operation[]) => ({
  expectedRevision: snapshot.document.revision,
  expectedChecksum: snapshot.checksum,
  operations,
});

async function fixture(
  run: (value: {
    service: ModelService;
    repository: DotLocalRepository;
    id: string;
    put(path: string, value: unknown): Promise<void>;
    read(path: string): Promise<string>;
  }) => Promise<void>,
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "geometry-retention-")),
    storage = join(root, ".local", "models", "geometry-retention");
  const id = "geometry-retention";
  const put = async (path: string, value: unknown) => {
    const filename = join(storage, path);
    await mkdir(dirname(filename), { recursive: true });
    await writeFile(filename, sourceText(value, path));
  };
  let repository: DotLocalRepository | undefined, service: ModelService | undefined;
  try {
    const config = newStorageConfig(storage);
    Object.assign(config.modeler, { id, name: "Geometry retention", revision: 7 });
    await put("model.yaml", config);
    for (const key of ["a", "b"]) await put(`objects/graph/shared/nodes/${key}.yaml`, entity(key));
    for (const [key, targetId] of [
      ["ab", "b"],
      ["agone", "gone"],
    ])
      await put(`objects/graph/shared/edges/${key}.yaml`, {
        id: key,
        type: "universal:relates",
        sourceId: "a",
        targetId,
        properties: {},
      });
    await put(mainPath, {
      id: "main",
      name: "Main",
      nodes: {
        "a-node": { id: "a-node", entityId: "a", ...bounds },
        "b-node": { id: "b-node", entityId: "b", ...bounds, x: 550, y: 800 },
        "gone-node": hiddenNode,
      },
      edges: {
        "ab-edge": {
          id: "ab-edge",
          relationshipId: "ab",
          sourceOccurrenceId: "a-node",
          targetOccurrenceId: "b-node",
        },
        "gone-edge": hiddenEdge,
      },
      nodeHints: { "gone-node": hiddenHint },
      sourceMembership: { nodeIds: ["gone-node"], edgeIds: ["gone-edge"] },
    });
    await put(allPath, {
      kind: "all-layout",
      nodes: { a: bounds, b: { ...bounds, x: 550, y: 810 }, gone: allHiddenBounds },
      edges: { agone: allHiddenRoute },
      nodeHints: { gone: hiddenHint },
    });
    repository = new DotLocalRepository([storage], undefined, { trustLegacyStorage: true });
    service = new ModelService(repository, repository.registry, { dynamicViews: false });
    await run({
      service,
      repository,
      id,
      put,
      read: (path) => readFile(join(storage, path), "utf8"),
    });
  } finally {
    await service?.close();
    await repository?.close();
    await rm(root, { recursive: true, force: true });
  }
}

test("retained-source geometry classification is separate from source-only no-op handling", () => {
  const operations: Operation[] = [
    { kind: "updateNodeOccurrence", viewId: "main", occurrenceId: "a-node", bounds },
    { kind: "updateEdgeOccurrence", viewId: "@all", occurrenceId: "ab", routingPoints: [] },
    { kind: "updateViewLayout", viewId: "main", settings: { connectionRouting: "direct" } },
  ];
  assert.deepEqual(hiddenSourcePreservingViewIds(operations), ["main", "@all"]);
  assert.deepEqual(sourceOnlyViewIds(operations), []);
  assert.deepEqual(hiddenSourcePreservingViewIds([]), []);
  assert.deepEqual(
    hiddenSourcePreservingViewIds([{ kind: "refreshViewSources", viewId: "main" }]),
    ["main"],
  );
  for (const operation of [
    { kind: "removeOccurrence", viewId: "main", occurrenceId: "a-node" },
    { kind: "deleteView", viewId: "main" },
    { kind: "renameView", viewId: "main", name: "Changed" },
    { kind: "restoreAllLayout", layout: null },
  ] satisfies Operation[])
    assert.deepEqual(hiddenSourcePreservingViewIds([...operations, operation]), []);
});

for (const viewId of ["main", "@all"])
  test(`finite layout and geometry saves retain unavailable placements in ${viewId}`, async () => {
    await fixture(async ({ service, repository, id, put, read }) => {
      let current = await service.getModel(id);
      assert(!current.document.views.main!.nodes["gone-node"]);
      assert(!current.document.allLayout!.nodes.gone);
      const rawBefore = [await read(mainPath), await read(allPath)];
      const plan = await planFiniteLayout(
        current.document,
        service.getModelProfile(current.document),
        viewId,
        { algorithm: "grid", direction: "down", spacing: 72, preserveGroups: false },
      );
      assert(
        plan.operations.some((operation) => operation.kind === "updateNodeOccurrence"),
        "Exercise the original conventional-layout failure, not only aggregate layout operations.",
      );
      const preview = await service.preview(id, change(current, plan.operations));
      assert.equal(preview.valid, true, JSON.stringify(preview.diagnostics));
      const prepared = await service.prepareChanges(id, change(current, plan.operations));
      assert.equal(prepared.valid, true, JSON.stringify(prepared.diagnostics));
      assert(prepared.changeSet);
      assert.deepEqual(
        [await read(mainPath), await read(allPath)],
        rawBefore,
        "Preview and preparation stay read-only.",
      );
      const applied = await service.applyPreparedChanges(id, {
        changeSetId: prepared.changeSet.id,
        requestId: `layout-${viewId === "@all" ? "all" : viewId}`,
      });
      assert.equal(applied.receipt.source, "committed");
      current = await service.getModel(id);
      assert.equal(current.document.revision, preview.snapshot!.document.revision);
      assert.deepEqual(current.document, preview.snapshot!.document);

      const nodeId = viewId === "main" ? "a-node" : "a",
        edgeId = viewId === "main" ? "ab-edge" : "ab";
      const moved = { ...bounds, x: 333, y: 444 };
      const route = {
        routingPoints: [
          { x: 600, y: 476 },
          { x: 600, y: 810 },
        ],
        routeMode: "manual" as const,
      };
      current = await service.apply(
        id,
        change(current, [
          { kind: "updateNodeOccurrence", viewId, occurrenceId: nodeId, bounds: moved },
          { kind: "updateEdgeOccurrence", viewId, occurrenceId: edgeId, ...route },
          { kind: "updateViewLayout", viewId, nodeHints: { [nodeId]: { pinned: true } } },
        ]),
      );
      const saved = viewId === "main" ? current.document.views.main! : current.document.allLayout!;
      assert.equal(saved.nodes[nodeId].x, 333);
      assert.deepEqual(saved.edges[edgeId].routingPoints, route.routingPoints);
      assert.equal(saved.nodeHints![nodeId].pinned, true);
      const main = parseSourceData(await read(mainPath), mainPath) as DiagramView;
      const all = parseSourceData(await read(allPath), allPath) as AllViewLayout;
      assert.deepEqual(main.nodes["gone-node"], hiddenNode);
      assert.deepEqual(main.edges["gone-edge"], hiddenEdge);
      assert.deepEqual(main.nodeHints!["gone-node"], hiddenHint);
      assert.deepEqual(main.sourceMembership, { nodeIds: ["gone-node"], edgeIds: ["gone-edge"] });
      assert.deepEqual(all.nodes.gone, allHiddenBounds);
      assert.deepEqual(all.edges.agone, allHiddenRoute);
      assert.deepEqual(all.nodeHints!.gone, hiddenHint);

      const beforeUnsafe = [await read(mainPath), await read(allPath)];
      await assert.rejects(
        service.apply(
          id,
          change(current, [
            { kind: "updateNodeOccurrence", viewId, occurrenceId: nodeId, bounds },
            { kind: "removeOccurrence", viewId: "main", occurrenceId: "a-node" },
          ]),
        ),
        { code: "VIEW_HAS_HIDDEN_SOURCES" },
      );
      assert.deepEqual([await read(mainPath), await read(allPath)], beforeUnsafe);
      await put("objects/graph/shared/nodes/gone.yaml", entity("gone"));
      await repository.reconcile(id);
      const restored = await service.getModel(id);
      assert.deepEqual(restored.document.views.main!.nodes["gone-node"], hiddenNode);
      assert.deepEqual(restored.document.views.main!.edges["gone-edge"], hiddenEdge);
      assert.deepEqual(restored.document.allLayout!.nodes.gone, allHiddenBounds);
      assert.deepEqual(restored.document.allLayout!.edges.agone, allHiddenRoute);
    });
  });
