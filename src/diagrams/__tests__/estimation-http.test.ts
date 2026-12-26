import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Validator } from "@cfworker/json-schema";
import { parse as parseYaml } from "yaml";
import { calculateEstimation } from "../../subsystems/estimation/model.js";
import type { ModelSnapshot } from "../contracts.js";
import { DotLocalRepository } from "../dot-local/repository.js";
import { estimationExampleOperations } from "../packs/estimation-example.js";
import { projectView } from "../projections.js";
import { startServer } from "../server/api.js";
import { ModelService } from "../service.js";

test("estimation HTTP exports the authoritative graph as equivalent JSON/YAML with source guards", async () => {
  const directory = await mkdtemp(join(tmpdir(), "estimation-http-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  try {
    let snapshot = await app.service.createModel({
      id: "estimate-http",
      name: "Three-point SP",
      profileId: "estimation",
    });
    snapshot = await app.service.apply(snapshot.document.id, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: estimationExampleOperations(app.service.getModelProfile(snapshot.document)),
    });
    assert.ok(
      Object.values(snapshot.document.entities).every(
        (node) => !Object.hasOwn(node.properties, "side"),
      ),
      "the example authors semantic objects without view-only branch preferences",
    );
    assert.equal(snapshot.document.views.main.nodeHints?.share?.branchSide, "left");
    assert.equal(
      snapshot.document.views.graph.nodeHints,
      undefined,
      "another view keeps its independent presentation",
    );
    const base = `${app.url}/api/models/${snapshot.document.id}/estimation`;
    const read = (await (await fetch(base)).json()) as {
      revision: number;
      checksum: string;
      tree: { nodes: unknown[] };
      calculation: {
        summary: {
          complete: boolean;
          unestimatedCount: number;
          knownSubtotal: {
            optimistic: number;
            mostLikely: number;
            pessimistic: number;
            weighted: number;
          };
          total: unknown;
        };
      };
    };
    assert.equal(read.revision, snapshot.document.revision);
    assert.equal(read.checksum, snapshot.checksum);
    assert.equal(read.tree.nodes.length, Object.keys(snapshot.document.entities).length);
    assert.equal(read.calculation.summary.complete, false);
    assert.equal(read.calculation.summary.unestimatedCount, 1);
    assert.equal(read.calculation.summary.total, null);
    assert.deepEqual(read.calculation.summary.knownSubtotal, {
      optimistic: 11,
      mostLikely: 20,
      pessimistic: 35,
      weighted: 21,
    });
    const json = await fetch(`${base}/export?format=json&rootId=release`);
    const yaml = await fetch(`${base}/export?format=yaml&rootId=release`);
    assert.equal(json.status, 200);
    assert.equal(yaml.status, 200);
    assert.match(
      json.headers.get("content-disposition")!,
      /attachment; filename="estimate-http-release-estimation.json"/,
    );
    assert.match(yaml.headers.get("content-type")!, /application\/yaml/);
    assert.equal(json.headers.get("x-estimation-checksum"), snapshot.checksum);
    const exported = await json.json();
    assert.deepEqual(exported, parseYaml(await yaml.text()));
    const schema = JSON.parse(
      await readFile(
        new URL("../../../docs/estimation-diagrams/estimation-export.schema.json", import.meta.url),
        "utf8",
      ),
    );
    const validation = new Validator(schema).validate(exported);
    assert.equal(validation.valid, true, JSON.stringify(validation.errors));
    const subtree = await (
      await fetch(`${base}/export?format=json&rootId=scope-analysis-role`)
    ).json();
    assert.deepEqual(subtree.boundaryEdgeIds, ["parent-scope-analysis-role"]);
    assert.ok(
      subtree.edges.some((edge: { id: string }) => edge.id === "parent-scope-analysis-role"),
    );
    assert.ok(subtree.externalNodes.some((node: { id: string }) => node.id === "requirements"));
    assert.equal(new Validator(schema).validate(subtree).valid, true);
    assert.deepEqual(
      await app.service.getModel(snapshot.document.id),
      snapshot,
      "reads and exports must not change data or geometry",
    );
    for (const suffix of ["?rootId=missing", "/export?rootId=missing"])
      assert.equal((await fetch(base + suffix)).status, 404);
    for (const suffix of [
      "/export?format=xlsx",
      "/export?format=json&format=yaml",
      "?rootId=..",
      "?unexpected=true",
    ])
      assert.equal((await fetch(base + suffix)).status, 400);
    assert.equal(
      (await fetch(base, { method: "POST", headers: { "X-Diagram-Client": "1" } })).status,
      405,
    );
    assert.equal(
      (await fetch(base, { headers: { Origin: "https://attacker.invalid" } })).status,
      403,
    );
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("ordinary graph writes validate SP triples and publish the same values in estimation reads", async () => {
  const directory = await mkdtemp(join(tmpdir(), "estimation-graph-http-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  try {
    let snapshot = await app.service.createModel({
      id: "shared-estimate",
      name: "Shared graph",
      profileId: "mindmap",
    });
    snapshot = await app.service.apply(snapshot.document.id, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: estimationExampleOperations(app.service.getModelProfile(snapshot.document)),
    });
    const submit = (properties: Record<string, number>, base = snapshot) =>
      fetch(`${app.url}/api/models/shared-estimate/changes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
        body: JSON.stringify({
          expectedRevision: base.document.revision,
          expectedChecksum: base.checksum,
          operations: [
            { kind: "updateEntity", entityId: "follow-up-analysis-estimate", properties },
          ],
        }),
      });
    const invalid = await submit({ optimistic: 8, mostLikely: 3, pessimistic: 5 });
    assert.equal(invalid.status, 422);
    assert.deepEqual(await app.service.getModel("shared-estimate"), snapshot);
    const accepted = await submit({ optimistic: 2, mostLikely: 3, pessimistic: 5 });
    assert.equal(accepted.status, 200);
    const next = (await accepted.json()) as ModelSnapshot;
    assert.equal((await submit({ optimistic: 0, mostLikely: 0, pessimistic: 0 })).status, 409);
    const profile = app.service.getModelProfile(next.document);
    const calculation = calculateEstimation(next.document, profile, { rootId: "release" });
    assert.equal(calculation.summary.complete, true);
    assert.ok(calculation.summary.total);
    const { weighted, ...points } = calculation.summary.total;
    assert.deepEqual(points, { optimistic: 13, mostLikely: 23, pessimistic: 40 });
    assert.ok(Math.abs(weighted - 145 / 6) < 1e-12);
    for (const viewId of ["main", "graph", "@all"]) {
      const view = projectView(next.document, profile, viewId);
      assert.deepEqual(
        new Set(Object.values(view.nodes).map((node) => node.entityId)),
        new Set(Object.keys(next.document.entities)),
      );
      assert.deepEqual(
        new Set(Object.values(view.edges).map((edge) => edge.relationshipId)),
        new Set(Object.keys(next.document.relationships)),
      );
    }
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("estimation entities, relationships and tree view survive dot-local storage reopen", async () => {
  const directory = await mkdtemp(join(tmpdir(), "estimation-storage-"));
  const storage = join(directory, "storage");
  let repository = new DotLocalRepository([storage]);
  let service = new ModelService(repository);
  try {
    const [model] = await service.listModels();
    assert.ok(model);
    let snapshot = await service.getModel(model.id);
    snapshot = await service.apply(model.id, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations: [
        ...(!snapshot.document.views.main
          ? [{ kind: "createView" as const, viewId: "main", name: "Estimation tree" }]
          : []),
        ...estimationExampleOperations(service.getModelProfile(snapshot.document)),
      ],
    });
    const before = calculateEstimation(
      snapshot.document,
      service.getModelProfile(snapshot.document),
    );
    await service.close();
    await repository.close();
    repository = new DotLocalRepository([storage]);
    service = new ModelService(repository);
    const reopened = await service.getModel(model.id);
    assert.deepEqual(reopened.document.entities, snapshot.document.entities);
    assert.deepEqual(reopened.document.relationships, snapshot.document.relationships);
    assert.equal(reopened.document.views.main.viewTypeId, snapshot.document.views.main.viewTypeId);
    assert.deepEqual(
      calculateEstimation(reopened.document, service.getModelProfile(reopened.document)),
      before,
    );
  } finally {
    await service.close();
    await repository.close();
    await rm(directory, { recursive: true, force: true });
  }
});
