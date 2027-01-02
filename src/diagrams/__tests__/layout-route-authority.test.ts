import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import {
  LAYOUT_DIRECTIONS,
  type LayoutDirection,
  type ModelDocument,
  type Operation,
  type Profile,
} from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { ProfileRegistry } from "../profiles.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";
import { planSchematicLayout } from "../schematic-layout.js";
import { planTypedViewLayout } from "../typed-layout/engine.js";

const registry = new ProfileRegistry();

function fixture(typed: boolean): { document: ModelDocument; profile: Profile } {
  const profile = registry.get(typed ? "archimate4" : "mindmap");
  const operations: Operation[] = typed
    ? [{ kind: "setViewType", viewId: "main", viewTypeId: "process" }]
    : [];
  for (const [index, id] of ["a", "b", "c"].entries())
    operations.push(
      {
        kind: "createEntity",
        entity: {
          id,
          type: typed ? (index === 1 ? "process" : "event") : "topic",
          label: id,
          properties: {},
        },
      },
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
    );
  for (const id of ["ab", "bc"])
    operations.push(
      {
        kind: "createRelationship",
        relationship: {
          id,
          type: typed ? "triggering" : "parent",
          sourceId: id[0],
          targetId: id[1],
          properties: {},
        },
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
  const document = applyOperations(
    createDocument(
      { id: "route-authority", name: "Route authority", profileId: profile.id },
      profile,
    ),
    profile,
    operations,
  );
  document.views.main.layout = { caption: "hidden" };
  return { document, profile };
}

for (const viewId of ["main", ALL_VIEW_ID])
  test(`Schematic direction changes retain planned straight routes when saved in ${viewId}`, async () => {
    const initial = fixture(false),
      { profile } = initial;
    let document = initial.document;
    for (const direction of LAYOUT_DIRECTIONS) {
      const options = {
        operation: "arrange-route" as const,
        arrangement: "banded" as const,
        direction,
        spacing: 72,
        caption: "hidden" as const,
        preserveManualRoutes: false,
        connectionRouting: "perpendicular" as const,
        relationDirection: "forward" as const,
      };
      const plan = await planSchematicLayout(document, profile, viewId, options);
      assert.equal(plan.stats.failedEdges, 0);
      assert(plan.nodeCount > 0, `${direction} changes the node arrangement`);
      const saved = applyOperations(document, profile, plan.operations);
      for (const edge of Object.values(projectView(saved, profile, viewId).edges)) {
        assert.deepEqual(
          edge.routingPoints,
          [],
          `${direction}: the straight route remains bend-free after applying node moves`,
        );
        assert.equal(edge.routing, undefined, "routing keeps view inheritance");
        assert.equal(edge.routeMode, "auto");
      }
      assert.deepEqual(saved.entities, initial.document.entities);
      assert.deepEqual(saved.relationships, initial.document.relationships);
      assert.deepEqual(
        (await planSchematicLayout(saved, profile, viewId, options)).operations,
        [],
        `${direction}: repeated planning is a no-op`,
      );
      document = saved;
    }
  });

for (const routeEdges of [true, false])
  test(`typed direction changes preserve explicit route ownership with Route connections ${routeEdges ? "on" : "off"}`, async () => {
    const initial = fixture(true),
      { profile } = initial;
    let document = initial.document;
    const options = (direction: LayoutDirection, routes = routeEdges) => ({
      algorithm: "typed" as const,
      layoutId: "archimate.process-spine",
      direction,
      spacing: 64,
      routeEdges: routes,
      connectionRouting: "perpendicular" as const,
      relationDirection: "forward" as const,
    });
    // Start from routed geometry so positions-only changes also exercise the
    // orthogonal bounds-edit normalizer used by a later manual node move.
    document = applyOperations(
      document,
      profile,
      (await planTypedViewLayout(document, profile, "main", options("right", true))).operations,
    );
    for (const direction of ["left", "down", "up", "right"] as const) {
      const plan = await planTypedViewLayout(document, profile, "main", options(direction));
      assert(plan.nodeCount > 0, `${direction} changes the node arrangement`);
      const saved = applyOperations(document, profile, plan.operations);
      for (const edge of Object.values(saved.views.main.edges)) {
        assert.deepEqual(
          edge.routingPoints,
          [],
          `${direction}: saving does not insert old-axis terminal controls`,
        );
        assert.equal(edge.routeMode, "auto");
      }
      assert.deepEqual(saved.entities, initial.document.entities);
      assert.deepEqual(saved.relationships, initial.document.relationships);
      assert.deepEqual(
        (await planTypedViewLayout(saved, profile, "main", options(direction))).operations,
        [],
        `${direction}: repeated planning is a no-op`,
      );
      document = saved;
    }
  });
