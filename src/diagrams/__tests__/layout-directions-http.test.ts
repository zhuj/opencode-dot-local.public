import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  type ChangeSet,
  LAYOUT_DIRECTIONS,
  type ModelSnapshot,
  type Operation,
} from "../contracts.js";
import type { LayoutPlan } from "../layout.js";
import { horizontalLayout, layoutPrimary } from "../layout-direction.js";
import type { SchematicLayoutPlan } from "../schematic-layout.js";
import { startServer } from "../server/api.js";

test("HTTP and its actual server worker plan all four directions read-only, then persist only guarded layout changes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "layout-directions-http-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  const request = (suffix: string, body: unknown) =>
    fetch(`${app.url}/api/models/directions/${suffix}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
      body: JSON.stringify(body),
    });
  try {
    const empty = await app.service.createModel({
      id: "directions",
      name: "Directions",
      profileId: "mindmap",
    });
    const operations: Operation[] = ["a", "b", "c"].flatMap((id, index) => [
      { kind: "createEntity", entity: { id, type: "topic", label: id, properties: {} } },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: {
          id,
          entityId: id,
          x: index * 400,
          y: index * 300,
          width: 160 + index * 40,
          height: 80 + index * 20,
        },
      },
    ]);
    for (const id of ["ab", "bc"])
      operations.push(
        {
          kind: "createRelationship",
          relationship: { id, type: "parent", sourceId: id[0], targetId: id[1], properties: {} },
        },
        {
          kind: "addEdgeOccurrence",
          viewId: "main",
          occurrence: {
            id,
            relationshipId: id,
            sourceOccurrenceId: id[0],
            targetOccurrenceId: id[1],
          },
        },
      );
    let snapshot = await app.service.apply("directions", {
      expectedRevision: empty.document.revision,
      expectedChecksum: empty.checksum,
      operations,
    });
    const semantics = structuredClone({
      entities: snapshot.document.entities,
      relationships: snapshot.document.relationships,
    });
    for (const direction of LAYOUT_DIRECTIONS) {
      const bytes = await readFile(join(directory, "directions.json"));
      const response = await request("layout-plan", {
        viewId: "main",
        options: {
          relationDirection: "forward",
          connectionRouting: "perpendicular",
          direction,
          arrangement: "banded",
          caption: "hidden",
          preserveManualRoutes: false,
        },
      });
      assert.equal(response.status, 200, await response.clone().text());
      const preview = (await response.json()) as {
        readOnly: boolean;
        checksum: string;
        revision: number;
        plan: SchematicLayoutPlan;
        changeSet: ChangeSet;
      };
      assert.equal(preview.readOnly, true);
      assert.equal(preview.checksum, snapshot.checksum);
      assert.equal(preview.revision, snapshot.document.revision);
      assert.equal(preview.plan.stats.failedEdges, 0, preview.plan.warnings.join("\n"));
      assert.deepEqual(await app.service.getModel("directions"), snapshot);
      assert.deepEqual(await readFile(join(directory, "directions.json")), bytes);
      const saved = await request("changes", preview.changeSet);
      assert.equal(saved.status, 200, await saved.clone().text());
      snapshot = (await saved.json()) as ModelSnapshot;
      assert.equal(snapshot.document.views.main.layout?.direction, direction);
      for (const id of ["ab", "bc"]) {
        const a = snapshot.document.views.main.nodes[id[0]],
          b = snapshot.document.views.main.nodes[id[1]];
        assert(
          layoutPrimary(a, direction) + (horizontalLayout(direction) ? a.width : a.height) <
            layoutPrimary(b, direction),
        );
      }
      assert.deepEqual(
        { entities: snapshot.document.entities, relationships: snapshot.document.relationships },
        semantics,
      );
      assert.deepEqual(await app.service.getModel("directions"), snapshot);
      const repeated = await request("layout-plan", {
        viewId: "main",
        options: {
          relationDirection: "forward",
          connectionRouting: "perpendicular",
          direction,
          arrangement: "banded",
          caption: "hidden",
          preserveManualRoutes: false,
        },
      });
      assert.equal(repeated.status, 200);
      assert.deepEqual(
        ((await repeated.json()) as { plan: SchematicLayoutPlan }).plan.operations,
        [],
      );
    }
    const invalid = await request("layout-plan", {
      viewId: "main",
      options: { direction: "north" },
    });
    assert.equal(invalid.status, 400);
    assert.equal(
      ((await invalid.json()) as { error: { code: string } }).error.code,
      "INVALID_LAYOUT_OPTIONS",
    );
    assert.deepEqual(await app.service.getModel("directions"), snapshot);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("layout HTTP planning distinguishes both Layered modes and persists the enhanced preset only on guarded apply", async () => {
  const directory = await mkdtemp(join(tmpdir(), "layout-modes-http-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  const request = (suffix: string, body: unknown) =>
    fetch(`${app.url}/api/models/modes/${suffix}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
      body: JSON.stringify(body),
    });
  try {
    const empty = await app.service.createModel({
      id: "modes",
      name: "Modes",
      profileId: "mindmap",
    });
    const children = ["a", "b", "c", "d", "e"];
    const operations: Operation[] = ["root", ...children].flatMap((id, index) => [
      { kind: "createEntity", entity: { id, type: "topic", label: id, properties: {} } },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id, entityId: id, x: index * 200, y: 0, width: 120, height: 60 },
      },
    ]);
    for (const id of children)
      operations.push(
        {
          kind: "createRelationship",
          relationship: {
            id: `edge-${id}`,
            type: "parent",
            sourceId: "root",
            targetId: id,
            properties: {},
          },
        },
        {
          kind: "addEdgeOccurrence",
          viewId: "main",
          occurrence: {
            id: `edge-${id}`,
            relationshipId: `edge-${id}`,
            sourceOccurrenceId: "root",
            targetOccurrenceId: id,
          },
        },
      );
    const base = await app.service.apply("modes", {
      expectedRevision: empty.document.revision,
      expectedChecksum: empty.checksum,
      operations,
    });
    const plan = async (options: unknown) => {
      const response = await request("layout-plan", { viewId: "main", options });
      assert.equal(response.status, 200, await response.clone().text());
      return (await response.json()) as {
        readOnly: boolean;
        plan: LayoutPlan;
        changeSet: ChangeSet;
      };
    };
    const enhanced = await plan({
      algorithm: "layered-enhanced",
      relationDirection: "forward",
      direction: "down",
      maxLayerSpan: 320,
    });
    assert.equal(enhanced.readOnly, true);
    assert.equal(enhanced.plan.layeredRefinement?.wrappedLayers, 1);
    assert.deepEqual(await app.service.getModel("modes"), base);
    const applied = await request("changes", enhanced.changeSet);
    assert.equal(applied.status, 200, await applied.clone().text());
    const wrapped = (await applied.json()) as ModelSnapshot;
    assert.equal(wrapped.document.views.main.layout?.preset, "layered-enhanced");
    assert(new Set(children.map((id) => wrapped.document.views.main.nodes[id].y)).size > 1);

    const classic = await plan({
      algorithm: "layered",
      relationDirection: "forward",
      direction: "down",
    });
    assert.equal(classic.plan.layeredRefinement, undefined);
    assert.equal((await request("changes", enhanced.changeSet)).status, 409);
    const restoredResponse = await request("changes", classic.changeSet);
    assert.equal(restoredResponse.status, 200, await restoredResponse.clone().text());
    const restored = (await restoredResponse.json()) as ModelSnapshot;
    assert.equal(restored.document.views.main.layout?.preset, undefined);
    assert.equal(restored.document.views.main.layout?.maxLayerSpan, 320);
    assert.equal(new Set(children.map((id) => restored.document.views.main.nodes[id].y)).size, 1);
    assert.deepEqual(restored.document.relationships, base.document.relationships);
    for (const algorithm of ["radial", "grid", "circle"])
      assert((await plan({ algorithm })).plan.nodeCount > 0);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
