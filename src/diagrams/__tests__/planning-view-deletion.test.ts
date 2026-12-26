import { describe, expect, test } from "bun:test";
import { buildPlanningModel } from "../../subsystems/progress/planning/model.ts";
import {
  planningRemoveViewObjectsOperations,
  planningRowsInView,
} from "../client/planning-view-operations.js";
import { viewRemovalMessage } from "../client/view-removal-message.js";
import type { ModelDocument } from "../contracts.js";
import { applyOperations } from "../domain.js";
import { planningIncludeScopeOperations } from "../planning-operations.js";
import { planningFixture } from "./planning-fixtures.js";

function fixture() {
  const value = planningFixture();
  value.scope("release");
  value.scope("followup");
  value.add("phase", "phase", "release");
  value.task("task");
  value.attach("task", "phase");
  value.attach("task", "followup");
  value.schedule("task", "release", "2026-12-01", "2026-12-04");
  value.apply(
    planningIncludeScopeOperations(value.document, value.profile, {
      scopeId: "release",
      viewId: "view-release",
    }),
  );
  value.apply(
    planningIncludeScopeOperations(value.document, value.profile, {
      scopeId: "followup",
      viewId: "view-followup",
    }),
  );
  return value;
}

describe("planning deletion scope", () => {
  test("removing a native task row changes only the selected view placements", () => {
    const value = fixture(),
      before = value.document;
    const operations = planningRemoveViewObjectsOperations(before, "view-release", {
      entityIds: ["task"],
    });
    expect(operations.length).toBeGreaterThan(0);
    expect(
      operations.every(
        (operation) => operation.kind === "removeOccurrence" && operation.viewId === "view-release",
      ),
    ).toBe(true);
    value.apply(operations);
    expect(value.document.entities).toEqual(before.entities);
    expect(value.document.relationships).toEqual(before.relationships);
    expect(value.document.views["view-followup"]).toEqual(before.views["view-followup"]);
    expect(
      Object.values(value.document.views["view-release"].nodes).some(
        (node) => node.entityId === "task",
      ),
    ).toBe(false);
    expect(
      buildPlanningModel(value.document, value.profile, { scopeId: "release" }).rows.some(
        (row) => row.id === "task",
      ),
    ).toBe(true);
    expect(
      buildPlanningModel(value.document, value.profile, { scopeId: "followup" }).rows.some(
        (row) => row.id === "task",
      ),
    ).toBe(true);
  });
  test("removing a collapsed phase leaves included child rows visible and canonical grouping intact", () => {
    const value = fixture(),
      before = value.document;
    value.apply(
      planningRemoveViewObjectsOperations(before, "view-release", { entityIds: ["phase"] }),
    );
    const model = buildPlanningModel(value.document, value.profile, { scopeId: "release" });
    const included = new Set(
      Object.values(value.document.views["view-release"].nodes).map((node) => node.entityId),
    );
    const rows = planningRowsInView(model.rows, included, new Set(["phase"]));
    expect(rows.some((row) => row.id === "phase")).toBe(false);
    expect(rows.some((row) => row.id === "task")).toBe(true);
    expect(value.document.relationships).toEqual(before.relationships);
    expect(value.document.entities).toEqual(before.entities);
  });
  test("edge-only removal retains the canonical relationship and its placement in another view", () => {
    const value = fixture(),
      before = value.document;
    const relationshipId = Object.values(before.relationships).find(
      (edge) => edge.targetId === "task" && edge.properties.startDate,
    )?.id;
    expect(relationshipId).toBeDefined();
    value.apply([
      { kind: "includeObjects", viewId: "view-followup", relationshipIds: [relationshipId!] },
    ]);
    const reference = value.document;
    value.apply(
      planningRemoveViewObjectsOperations(reference, "view-release", {
        relationshipIds: [relationshipId!],
      }),
    );
    expect(value.document.relationships).toEqual(reference.relationships);
    expect(
      Object.values(value.document.views["view-release"].edges).some(
        (edge) => edge.relationshipId === relationshipId,
      ),
    ).toBe(false);
    expect(value.document.views["view-followup"]).toEqual(reference.views["view-followup"]);
  });
  test("row removal covers duplicate placements without submitting duplicate incident edge removals", () => {
    const value = fixture(),
      view = value.document.views["view-release"];
    const task = Object.values(view.nodes).find((node) => node.entityId === "task")!;
    value.apply([
      {
        kind: "addNodeOccurrence",
        viewId: view.id,
        occurrence: { ...task, id: "duplicate-task" },
        includeRelations: false,
      },
    ]);
    const related = Object.values(value.document.views[view.id].edges).find(
      (edge) => edge.sourceOccurrenceId === task.id || edge.targetOccurrenceId === task.id,
    )!;
    const operations = planningRemoveViewObjectsOperations(value.document, view.id, {
      entityIds: ["task"],
      relationshipIds: [related.relationshipId],
      occurrenceIds: [task.id, related.id],
    });
    expect(operations).toHaveLength(2);
    value.apply(operations);
    expect(
      Object.values(value.document.views[view.id].nodes).some((node) => node.entityId === "task"),
    ).toBe(false);
    expect(value.document.entities.task).toBeDefined();
    expect(value.document.relationships[related.relationshipId]).toBeDefined();
  });

  test("source refresh restores matching placements, including manual ones, but not unmatched manual placements", () => {
    const value = planningFixture();
    value.scope("release");
    const viewId = "view-release";
    for (const id of ["generated", "matched", "unmatched"]) {
      value.task(id);
      value.attach(id, "release");
    }
    value.apply([
      {
        kind: "includeObjects",
        viewId,
        entityIds: ["matched", "unmatched"],
        includeRelations: false,
      },
    ]);
    const sources = [
      {
        id: "source",
        nodeFilters: [
          { field: "id" as const, operator: "matches" as const, value: "^(generated|matched)$" },
        ],
      },
    ];
    const selection = { entityIds: ["generated", "matched"], relationshipIds: [] };
    const context = { viewSourceSelections: new Map([[viewId, selection]]) };
    const before = applyOperations(
      value.document,
      value.profile,
      [{ kind: "setViewSources", viewId, sources }],
      context,
    );
    const visibleRows = (document: ModelDocument) => {
      const { rows } = buildPlanningModel(document, value.profile, { scopeId: "release" });
      const included = new Set(
        Object.values(document.views[viewId].nodes).map((node) => node.entityId),
      );
      return planningRowsInView(rows, included, new Set())
        .map((row) => row.id)
        .sort();
    };
    expect(before.views[viewId].sourceMembership?.nodeIds).toEqual(["generated"]);
    expect(visibleRows(before)).toEqual(["generated", "matched", "release", "unmatched"]);

    const removal = planningRemoveViewObjectsOperations(before, viewId, {
      entityIds: ["generated", "matched", "unmatched"],
    });
    const removed = applyOperations(before, value.profile, removal);
    expect(visibleRows(removed)).toEqual(["release"]);
    const refreshed = applyOperations(
      removed,
      value.profile,
      [{ kind: "refreshViewSources", viewId }],
      context,
    );
    expect(visibleRows(refreshed)).toEqual(["generated", "matched", "release"]);
    expect(refreshed.views[viewId].sourceMembership?.nodeIds).toEqual(["generated", "matched"]);
    expect(refreshed.entities).toEqual(before.entities);
    expect(refreshed.relationships).toEqual(before.relationships);
  });

  test("removal feedback mentions restoration only when a view has an enabled source", () => {
    const message = "Removed from this view.";
    expect(viewRemovalMessage(message, { sources: [{ id: "source", enabled: false }] })).toBe(
      message,
    );
    expect(viewRemovalMessage(message)).toBe(message);
    expect(viewRemovalMessage(message, { sources: [{ id: "source" }] })).toContain(
      "A source refresh can restore matching placements.",
    );
  });
});
