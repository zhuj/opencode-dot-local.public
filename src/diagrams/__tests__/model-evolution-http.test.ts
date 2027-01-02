import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { ModelSnapshot, Operation } from "../contracts.js";
import type {
  EvolutionApplyResult,
  EvolutionDiff,
  EvolutionScenario,
  EvolutionSnapshot,
  ModelChangePreview,
  ScenarioMergePreview,
} from "../model-evolution/contracts.js";
import { startServer } from "../server/api.js";

test("HTTP historical states stay isolated and three-way apply rejects stale previews before merging explicit resolutions", async () => {
  const directory = await mkdtemp(join(tmpdir(), "model-evolution-http-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  const headers = { "Content-Type": "application/json", "X-Diagram-Client": "1" };
  const request = async <T>(path: string, body?: unknown, status = 200): Promise<T> => {
    const response = await fetch(app.url + path, {
      headers,
      method: body === undefined ? "GET" : "POST",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const value = await response.json();
    assert.equal(response.status, status, JSON.stringify(value));
    return value as T;
  };
  const guard = (snapshot: ModelSnapshot) => ({
    expectedRevision: snapshot.document.revision,
    expectedChecksum: snapshot.checksum,
  });
  try {
    let live = await app.service.createModel({
      id: "evolution-http",
      name: "Orders",
      profileId: "archimate4",
    });
    const baseOperations: Operation[] = [
      {
        kind: "createEntity",
        entity: { id: "start", type: "event", label: "Order received", properties: {} },
      },
      {
        kind: "createEntity",
        entity: { id: "review", type: "process", label: "Review order", properties: {} },
      },
      {
        kind: "createEntity",
        entity: { id: "ship", type: "process", label: "Ship order", properties: {} },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: "start-review",
          type: "triggering",
          sourceId: "start",
          targetId: "review",
          properties: {},
        },
      },
      {
        kind: "includeObjects",
        viewId: "main",
        entityIds: ["start", "review", "ship"],
        relationshipIds: ["start-review"],
      },
      {
        kind: "restoreAllLayout",
        layout: { nodes: { start: { x: 77, y: 88, width: 180, height: 70 } }, edges: {} },
      },
    ];
    live = await app.service.apply(live.document.id, {
      ...guard(live),
      operations: baseOperations,
    });
    const prefix = "/api/models/evolution-http/evolution";
    const catalog = await request<{ recipes: { id: string }[] }>(`${prefix}/catalog`);
    assert(catalog.recipes.some((recipe) => recipe.id === "archimate.process-branch"));
    const captured = await request<EvolutionSnapshot>(
      `${prefix}/snapshots`,
      { ...guard(live), name: "Accepted baseline", scope: { kind: "model" } },
      201,
    );
    assert.equal(captured.document.entities.review.label, "Review order");
    assert.equal(captured.coverage.modelComplete, true);
    const scenario = await request<EvolutionScenario>(
      `/api/evolution/snapshots/${captured.id}/scenarios`,
      { name: "Target order process" },
      201,
    );
    const scenarioPrefix = `/api/evolution/scenarios/${scenario.id}`;
    const preview = await request<ModelChangePreview>(`${scenarioPrefix}/operations/preview`, {
      expectedRevision: scenario.revision,
      expectedChecksum: scenario.checksum,
      operations: [{ kind: "updateEntity", entityId: "review", label: "Review automatically" }],
    });
    assert.equal(preview.valid, true);
    assert(preview.previewId);
    const saved = await request<EvolutionApplyResult>(`${scenarioPrefix}/apply`, {
      expectedRevision: preview.baseRevision,
      expectedChecksum: preview.baseChecksum,
      previewId: preview.previewId,
    });
    assert(saved.scenario);
    assert.equal(saved.scenario.document.entities.review.label, "Review automatically");
    assert.equal(
      (await app.service.getModel("evolution-http")).document.entities.review.label,
      "Review order",
      "Scenario editing cannot mutate live data.",
    );
    assert.equal(
      (await request<EvolutionSnapshot>(`/api/evolution/snapshots/${captured.id}`)).checksum,
      captured.checksum,
    );

    live = await app.service.apply("evolution-http", {
      ...guard(live),
      operations: [
        { kind: "updateEntity", entityId: "review", label: "Review with operations" },
        { kind: "updateEntity", entityId: "ship", label: "Ship with tracking" },
      ],
    });
    let merged = await request<ScenarioMergePreview>(`${scenarioPrefix}/merge/preview`, {
      ...guard(live),
      expectedScenarioRevision: saved.scenario.revision,
      expectedScenarioChecksum: saved.scenario.checksum,
    });
    assert(merged.conflicts.length >= 1);
    assert.equal(merged.valid, false);
    assert(merged.unresolvedConflictIds.length);
    const resolution = Object.fromEntries(
      merged.conflicts.map((conflict) => [conflict.id, { choice: "scenario" }]),
    );
    merged = await request<ScenarioMergePreview>(`${scenarioPrefix}/merge/preview`, {
      ...guard(live),
      resolutions: resolution,
      expectedScenarioRevision: saved.scenario.revision,
      expectedScenarioChecksum: saved.scenario.checksum,
    });
    assert.equal(merged.valid, true, JSON.stringify(merged.diagnostics));
    assert(merged.previewId);
    live = await app.service.apply("evolution-http", {
      ...guard(live),
      operations: [{ kind: "updateEntity", entityId: "start", label: "Confirmed order received" }],
    });
    await request(
      `${scenarioPrefix}/merge/apply`,
      {
        previewId: merged.previewId,
        expectedRevision: merged.baseRevision,
        expectedChecksum: merged.baseChecksum,
        expectedScenarioRevision: merged.scenarioRevision,
        expectedScenarioChecksum: merged.scenarioChecksum,
      },
      409,
    );
    assert.equal(
      (await app.service.getModel("evolution-http")).checksum,
      live.checksum,
      "A stale review cannot write any partial result.",
    );
    merged = await request<ScenarioMergePreview>(`${scenarioPrefix}/merge/preview`, {
      ...guard(live),
      resolutions: resolution,
      expectedScenarioRevision: saved.scenario.revision,
      expectedScenarioChecksum: saved.scenario.checksum,
    });
    assert(merged.previewId);
    assert.equal(merged.valid, true);
    const applied = await request<EvolutionApplyResult>(`${scenarioPrefix}/merge/apply`, {
      previewId: merged.previewId,
      expectedRevision: merged.baseRevision,
      expectedChecksum: merged.baseChecksum,
      expectedScenarioRevision: merged.scenarioRevision,
      expectedScenarioChecksum: merged.scenarioChecksum,
    });
    assert(applied.snapshot);
    assert(applied.before);
    assert.equal(applied.before.checksum, live.checksum);
    assert.equal(applied.snapshot.document.entities.review.label, "Review automatically");
    assert.equal(
      applied.snapshot.document.entities.ship.label,
      "Ship with tracking",
      "Independent live changes survive the merge.",
    );
    assert.equal(applied.snapshot.document.entities.start.label, "Confirmed order received");
    const historical = await request<EvolutionSnapshot>(`/api/evolution/snapshots/${captured.id}`);
    assert.deepEqual(historical, captured, "Snapshots remain immutable after target application.");
    const list = await request<{ id: string }[]>(`${prefix}/snapshots`);
    assert.deepEqual(
      list.map((item) => item.id),
      [captured.id],
    );
    await request(
      `${prefix}/snapshots`,
      {
        ...guard(applied.snapshot),
        name: "A".repeat(201),
        scope: { kind: "view", viewId: "@all" },
      },
      400,
    );
    const allCapture = await request<EvolutionSnapshot>(
      `${prefix}/snapshots`,
      {
        ...guard(applied.snapshot),
        name: "A".repeat(200),
        scope: { kind: "view", viewId: "@all" },
      },
      201,
    );
    assert.equal(
      allCapture.name.length,
      200,
      "Artifact names have the same 200-character limit as the generated form.",
    );
    assert.deepEqual(
      allCapture.document.views,
      {},
      "All-model capture does not include unrelated ordinary views.",
    );
    assert.deepEqual(allCapture.document.allLayout, applied.snapshot.document.allLayout);
    assert.equal(allCapture.document.entities.review.label, "Review automatically");
    assert.deepEqual(
      await request<EvolutionSnapshot>(`/api/evolution/snapshots/${allCapture.id}`),
      allCapture,
    );
    await app.service.apply("evolution-http", {
      ...guard(applied.snapshot),
      operations: [
        {
          kind: "restoreAllLayout",
          layout: { nodes: { start: { x: 1077, y: 88, width: 180, height: 70 } }, edges: {} },
        },
      ],
    });
    const allDifference = await request<EvolutionDiff>("/api/evolution/compare", {
      before: { kind: "snapshot", snapshotId: allCapture.id },
      after: { kind: "live", modelId: "evolution-http" },
    });
    assert.equal(allDifference.comparisonScope, "captured-identities");
    assert(
      allDifference.changes.some(
        (change) =>
          change.layer === "geometry" &&
          change.objectId === "@all" &&
          change.path.includes("start"),
      ),
      "An explicitly captured All-model layout participates in a scope-aware comparison.",
    );
    assert(
      !allDifference.changes.some((change) => change.objectId === "main"),
      "Uncaptured ordinary views do not appear as additions.",
    );
    await request(
      `${prefix}/snapshots`,
      {
        ...guard(applied.snapshot),
        name: "Bad scope",
        scope: { kind: "view", viewId: "constructor" },
      },
      400,
    );
    const denied = await fetch(`${app.url}${prefix}/snapshots`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(denied.status, 403);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
