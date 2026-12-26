import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { ChangeSet, ModelSnapshot, Operation } from "../contracts.js";
import { projectView } from "../projections.js";
import type { SchematicLayoutPlan } from "../schematic-layout.js";
import { startServer } from "../server/api.js";
import { renderViewSvg } from "../svg-preview.js";
import { guardedRoutingFixture } from "./fixtures/balanced-routing.js";

test("balanced HTTP worker preview, guarded apply, reload and SVG preserve the requested geometry boundary", async () => {
  const directory = await mkdtemp(join(tmpdir(), "balanced-routing-http-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  const { document, profile } = guardedRoutingFixture();
  app.service.registry.register(profile);
  const request = (suffix: string, body: unknown) =>
    fetch(`${app.url}/api/models/${document.id}/${suffix}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
      body: JSON.stringify(body),
    });
  try {
    const empty = await app.service.createModel({
      id: document.id,
      name: document.name,
      profileId: profile.id,
    });
    const operations: Operation[] = [
      ...Object.values(document.entities).map((entity) => ({
        kind: "createEntity" as const,
        entity,
      })),
      ...Object.values(document.relationships).map((relationship) => ({
        kind: "createRelationship" as const,
        relationship,
      })),
    ];
    for (const view of Object.values(document.views)) {
      if (view.id !== "main")
        operations.push({ kind: "createView", viewId: view.id, name: view.name });
      for (const occurrence of Object.values(view.nodes))
        operations.push({ kind: "addNodeOccurrence", viewId: view.id, occurrence });
      for (const occurrence of Object.values(view.edges))
        operations.push({ kind: "addEdgeOccurrence", viewId: view.id, occurrence });
      operations.push({ kind: "updateViewLayout", viewId: view.id, settings: view.layout });
    }
    const initial = await app.service.apply(document.id, {
      expectedRevision: empty.document.revision,
      expectedChecksum: empty.checksum,
      operations,
    });
    const bytes = await readFile(join(directory, `${document.id}.json`));
    const response = await request("layout-plan", {
      viewId: "main",
      options: {
        preset: "route",
        crossingPolicy: "balanced",
        connectionRouting: "perpendicular",
        edgeOverlap: "none",
        nodeIds: ["memory-00"],
      },
    });
    assert.equal(response.status, 200, await response.clone().text());
    const preview = (await response.json()) as {
      readOnly: boolean;
      plan: SchematicLayoutPlan;
      changeSet: ChangeSet;
    };
    assert.equal(preview.readOnly, true);
    assert.equal(preview.plan.stats.failedEdges, 0, preview.plan.warnings.join("\n"));
    assert.equal(preview.changeSet.expectedRevision, initial.document.revision);
    assert.equal(preview.changeSet.expectedChecksum, initial.checksum);
    assert.deepEqual(await app.service.getModel(document.id), initial);
    assert.deepEqual(await readFile(join(directory, `${document.id}.json`)), bytes);

    const validated = await request("preview", preview.changeSet);
    assert.equal(validated.status, 200, await validated.clone().text());
    assert.equal(((await validated.json()) as { valid: boolean }).valid, true);
    assert.deepEqual(await readFile(join(directory, `${document.id}.json`)), bytes);
    const applied = await request("changes", preview.changeSet);
    assert.equal(applied.status, 200, await applied.clone().text());
    const saved: ModelSnapshot = await app.service.getModel(document.id);
    assert(saved.document.revision > initial.document.revision);
    assert.deepEqual(saved.document.views.main.nodes, initial.document.views.main.nodes);
    assert.deepEqual(saved.document.views.main.layout, initial.document.views.main.layout);
    assert.deepEqual(
      saved.document.views.main.edges["source-link-02"],
      initial.document.views.main.edges["source-link-02"],
    );
    assert.deepEqual(
      saved.document.views.main.edges["source-link-01"],
      initial.document.views.main.edges["source-link-01"],
    );
    assert.deepEqual(saved.document.views.reference, initial.document.views.reference);
    assert.deepEqual(saved.document.entities, initial.document.entities);
    assert.deepEqual(saved.document.relationships, initial.document.relationships);
    const svg = renderViewSvg(saved, profile, projectView(saved.document, profile, "main"));
    assert.equal(svg.nodes, 6);
    assert.equal(svg.edges, 5);
    assert(svg.svg.includes("recalls"));
    assert(svg.svg.includes("source"));
    const disk = JSON.parse(await readFile(join(directory, `${document.id}.json`), "utf8"));
    assert.deepEqual(disk.views.main.edges, saved.document.views.main.edges);
    assert.equal(
      (await request("changes", preview.changeSet)).status,
      409,
      "The same stale guarded write must be rejected.",
    );
    assert.deepEqual(await app.service.getModel(document.id), saved);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
