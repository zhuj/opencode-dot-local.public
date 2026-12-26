import { describe, expect, test } from "bun:test";
import { parse as parseYaml } from "yaml";
import { serializeEstimationExport } from "../../subsystems/estimation/export.ts";
import { buildEstimationExport } from "../../subsystems/estimation/model.ts";
import { serializePlanningExport } from "../../subsystems/progress/planning/export.ts";
import { buildPlanningExport } from "../../subsystems/progress/planning/model.ts";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { estimationProfile } from "../packs/estimation.js";
import { planningProfile } from "../packs/planning.js";
import { OptimisticEdits } from "./optimistic-edits.js";
import { withExportSync } from "./working-export.js";

function snapshot(profile: Profile): ModelSnapshot {
  return {
    checksum: "confirmed-source-checksum",
    document: {
      schemaVersion: 1,
      id: "model",
      name: "Model",
      revision: 7,
      profile: { id: profile.id, version: profile.version },
      entities: {},
      relationships: {},
      views: {},
    },
  };
}

describe("exports of the local working snapshot", () => {
  test("exports a new estimation root and its latest children before its first write is acknowledged", () => {
    const base = snapshot(estimationProfile),
      edits = new OptimisticEdits({ snapshot: base, profile: estimationProfile });
    edits.enqueue("root", [
      {
        kind: "createEntity",
        entity: { id: "root", type: "root", label: "Local root", properties: {} },
      },
    ]);
    edits.sending("root");
    edits.enqueue("child", [
      {
        kind: "createEntity",
        entity: {
          id: "estimate",
          type: "estimate",
          label: "Pending estimate",
          properties: { optimistic: 1, mostLikely: 2, pessimistic: 5 },
        },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: "parent",
          type: "parent-of",
          sourceId: "root",
          targetId: "estimate",
          properties: {},
        },
      },
    ]);
    edits.enqueue("rename", [
      { kind: "updateEntity", entityId: "root", label: "Latest local title" },
    ]);
    const exported = withExportSync(
      buildEstimationExport(edits.state.snapshot, estimationProfile, { rootId: "root" }),
      edits.state,
    );
    expect(base.document.entities.root).toBeUndefined();
    expect(exported.nodes.map((node) => node.label)).toEqual(
      expect.arrayContaining(["Latest local title", "Pending estimate"]),
    );
    expect(exported.edges.map((edge) => edge.id)).toContain("parent");
    expect(exported.rows.find((row) => row.id === "estimate")?.mostLikely).toBe(2);
    expect(exported.model).toMatchObject({ revision: 7, checksum: base.checksum });
    expect(exported.sync).toEqual({
      status: "pending",
      content: "working-snapshot",
      scope: "model",
      pendingChangeCount: 3,
      failedChangeCount: 0,
      states: { sending: 1, queued: 2 },
      modelVersion: "last-confirmed",
      checksumScope: "last-confirmed-model",
      confirmed: { revision: 7, checksum: base.checksum },
    });
    expect(parseYaml(serializeEstimationExport(exported, "yaml"))).toEqual(
      JSON.parse(serializeEstimationExport(exported, "json")),
    );
  });

  test("exports a newly pending planning scope without requiring a backend scope", () => {
    const base = snapshot(planningProfile),
      edits = new OptimisticEdits({ snapshot: base, profile: planningProfile });
    edits.enqueue("scope", [
      {
        kind: "createEntity",
        entity: { id: "scope", type: "scope", label: "Local scope", properties: {} },
      },
    ]);
    edits.sending("scope");
    edits.enqueue("phase", [
      {
        kind: "createEntity",
        entity: { id: "phase", type: "phase", label: "Local phase", properties: {} },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: "contains",
          type: "contains",
          sourceId: "scope",
          targetId: "phase",
          properties: {},
        },
      },
    ]);
    const exported = withExportSync(
      buildPlanningExport(edits.state.snapshot, planningProfile, { scopeId: "scope" }),
      edits.state,
    );
    expect(exported.scopeId).toBe("scope");
    expect(exported.nodes.map((node) => node.id)).toEqual(
      expect.arrayContaining(["scope", "phase"]),
    );
    expect(exported.sync).toMatchObject({
      pendingChangeCount: 2,
      states: { sending: 1, queued: 1 },
      confirmed: { revision: base.document.revision, checksum: base.checksum },
    });
    expect(parseYaml(serializePlanningExport(exported, "yaml"))).toEqual(
      JSON.parse(serializePlanningExport(exported, "json")),
    );
  });

  test("settled exports keep the existing versioned schema without optional sync metadata", () => {
    const base = snapshot(planningProfile),
      edits = new OptimisticEdits({ snapshot: base, profile: planningProfile });
    edits.enqueue("scope", [
      {
        kind: "createEntity",
        entity: { id: "scope", type: "scope", label: "Scope", properties: {} },
      },
    ]);
    edits.sending("scope");
    const receipt = {
      ...edits.state.snapshot,
      checksum: "new-confirmed-checksum",
      document: { ...edits.state.snapshot.document, revision: 8 },
    };
    edits.confirm("scope", receipt);
    const ordinary = buildPlanningExport(receipt, planningProfile, { scopeId: "scope" });
    const exported = withExportSync(ordinary, edits.state);
    expect(exported).toBe(ordinary);
    expect(exported.sync).toBeUndefined();
    expect(exported.model).toMatchObject({ revision: 8, checksum: "new-confirmed-checksum" });
  });

  test("unknown outcomes and rejected edits are distinguished from content awaiting confirmation", () => {
    const base = snapshot(estimationProfile),
      edits = new OptimisticEdits({ snapshot: base, profile: estimationProfile });
    edits.enqueue("root", [
      {
        kind: "createEntity",
        entity: { id: "root", type: "root", label: "Unconfirmed root", properties: {} },
      },
    ]);
    edits.sending("root");
    edits.uncertain("root", "Acknowledgement lost");
    const uncertain = withExportSync(
      buildEstimationExport(edits.state.snapshot, estimationProfile),
      edits.state,
    );
    expect(uncertain.sync).toMatchObject({
      status: "needs-attention",
      pendingChangeCount: 1,
      failedChangeCount: 0,
      states: { uncertain: 1 },
    });
    expect(uncertain.nodes.map((node) => node.id)).toContain("root");
    edits.reject("root", "The server rejected creation");
    const failed = withExportSync(
      buildEstimationExport(edits.state.snapshot, estimationProfile),
      edits.state,
    );
    expect(failed.nodes).toEqual([]);
    expect(failed.sync).toMatchObject({
      status: "needs-attention",
      pendingChangeCount: 0,
      failedChangeCount: 1,
      states: { failed: 1 },
    });
  });
});
