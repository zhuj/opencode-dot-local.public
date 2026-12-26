import "reflect-metadata";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parse as parseYaml } from "yaml";
import { planningEdgeType } from "../../subsystems/progress/planning/model.ts";
import type { ModelSnapshot } from "../contracts.js";
import { projectView } from "../projections.js";
import { startServer } from "../server/api.js";
import { planningFixture } from "./planning-fixtures.js";

function graphFixture() {
  const f = planningFixture("mindmap");
  f.scope("release");
  f.scope("external");
  f.task("task-a");
  f.task("task-b", undefined, {
    planningDependencies: [
      { targetType: "work_item", targetId: "source-task-a", type: "FS", lagDays: 0 },
    ],
  });
  f.attach("task-a", "release");
  f.attach("task-b", "external");
  f.schedule("task-a", "release", "2026-12-01", "2026-12-03");
  f.schedule("task-b", "external", "2026-12-04", "2026-12-06");
  return f;
}

async function seed(app: Awaited<ReturnType<typeof startServer>>) {
  const f = graphFixture();
  const initial = await app.service.createModel({
    id: f.document.id,
    name: f.document.name,
    profileId: "mindmap",
  });
  const snapshot = await app.service.repository.transact(
    initial.document.id,
    initial.document.revision,
    initial.checksum,
    (document) => ({ ...f.document, revision: document.revision + 1 }),
  );
  return { f, snapshot };
}

test("planning HTTP reads and scope exports preserve canonical identities, boundary links and equivalent JSON/YAML", async () => {
  const directory = await mkdtemp(join(tmpdir(), "planning-http-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  try {
    const { snapshot } = await seed(app);
    const base = `${app.url}/api/models/${snapshot.document.id}/planning`;
    const response = await fetch(`${base}?scopeId=release`);
    assert.equal(response.status, 200);
    const read = (await response.json()) as {
      revision: number;
      checksum: string;
      planning: {
        schemaVersion: string;
        valid: boolean;
        rows: { id: string; scheduleId: string | null }[];
        summary: { tasks: number };
      };
    };
    assert.equal(read.revision, snapshot.document.revision);
    assert.equal(read.checksum, snapshot.checksum);
    assert.equal(read.planning.schemaVersion, "planning.v1");
    assert.equal(read.planning.valid, true);
    assert.equal(read.planning.summary.tasks, 1);
    assert.equal(
      read.planning.rows.find((row) => row.id === "task-a")!.scheduleId,
      "schedule-release-task-a",
    );
    const json = await fetch(`${base}/export?format=json&scopeId=release`);
    const yaml = await fetch(`${base}/export?format=yaml&scopeId=release`);
    assert.equal(json.status, 200);
    assert.equal(yaml.status, 200);
    assert.match(
      json.headers.get("content-disposition")!,
      /attachment; filename="planning-test-release-planning.json"/,
    );
    assert.match(yaml.headers.get("content-type")!, /application\/yaml/);
    assert.equal(json.headers.get("x-planning-checksum"), snapshot.checksum);
    assert.equal(json.headers.get("x-planning-revision"), String(snapshot.document.revision));
    const exported = await json.json();
    assert.deepEqual(exported, parseYaml(await yaml.text()));
    assert.equal(exported.calendar, "calendar-days");
    assert.equal(exported.dateConvention, "inclusive");
    assert.ok(exported.boundaryNodes.some((node: { id: string }) => node.id === "task-b"));
    assert.ok(
      exported.edges.some(
        (edge: { id: string }) => edge.id === "native-dep:task-b:work_item:source-task-a:FS",
      ),
    );
    for (const suffix of ["?scopeId=missing", "/export?scopeId=missing", "?scopeId=task-a"])
      assert.equal((await fetch(base + suffix)).status, 404);
    for (const suffix of [
      "?unexpected=true",
      "?scopeId=..",
      "/export?format=xlsx",
      "/export?format=json&format=yaml",
      "?scopeId=release&scopeId=external",
    ])
      assert.equal((await fetch(base + suffix)).status, 400);
    const invalidMethod = await fetch(base, {
      method: "POST",
      headers: { "X-Diagram-Client": "1" },
    });
    assert.equal(invalidMethod.status, 405);
    assert.equal(invalidMethod.headers.get("allow"), "GET");
    assert.equal(
      (await fetch(base, { headers: { Origin: "https://untrusted.invalid" } })).status,
      403,
    );
    assert.deepEqual(await app.service.getModel(snapshot.document.id), snapshot);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("generic HTTP graph edits enforce planning date and cycle constraints, reject stale guards and publish one shared schedule", async () => {
  const directory = await mkdtemp(join(tmpdir(), "planning-graph-http-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  try {
    const { f, snapshot } = await seed(app);
    const submit = (operations: unknown[], guard = snapshot) =>
      fetch(`${app.url}/api/models/${snapshot.document.id}/changes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
        body: JSON.stringify({
          expectedRevision: guard.document.revision,
          expectedChecksum: guard.checksum,
          operations,
        }),
      });
    const invalidDate = await submit([
      { kind: "updateEntity", entityId: "release", label: "Do not commit" },
      {
        kind: "updateRelationship",
        relationshipId: "schedule-release-task-a",
        properties: { startDate: "2026-02-30", finishDate: "2026-03-01" },
      },
    ]);
    assert.equal(invalidDate.status, 422);
    assert.deepEqual(await app.service.getModel(snapshot.document.id), snapshot);
    const cycle = await submit([
      {
        kind: "updateEntity",
        entityId: "task-a",
        metadata: {
          planningDependencies: [
            { targetType: "work_item", targetId: "source-task-b", type: "SS", lagDays: 0 },
          ],
        },
      },
    ]);
    assert.equal(cycle.status, 422);
    assert.deepEqual(await app.service.getModel(snapshot.document.id), snapshot);
    const duplicate = await submit([
      {
        kind: "createRelationship",
        relationship: {
          id: "duplicate",
          type: planningEdgeType(f.profile, "schedules"),
          sourceId: "external",
          targetId: "task-a",
          properties: { startDate: "2026-12-08", finishDate: "2026-12-09" },
        },
      },
    ]);
    assert.equal(duplicate.status, 422);
    const update = [
      {
        kind: "updateRelationship",
        relationshipId: "schedule-release-task-a",
        properties: { startDate: "2026-12-02", finishDate: "2026-12-04" },
      },
    ];
    const saved = await submit(update);
    assert.equal(saved.status, 200);
    const next = (await saved.json()) as ModelSnapshot;
    assert.equal(
      (await submit(update)).status,
      409,
      "A repeated stale write is rejected even if values would match",
    );
    const planning = await (
      await fetch(`${app.url}/api/models/${snapshot.document.id}/planning?scopeId=release`)
    ).json();
    assert.equal(planning.revision, next.document.revision);
    assert.equal(
      planning.planning.rows.find((row: { id: string }) => row.id === "task-a").startDate,
      "2026-12-02",
    );
    assert.ok(
      planning.planning.diagnostics.some(
        (issue: { code: string }) => issue.code === "planning_date_conflict",
      ),
      "Date conflicts are reviewable warnings, not automatic shifts",
    );
    assert.deepEqual(next.document.entities["task-a"], snapshot.document.entities["task-a"]);
    const all = projectView(next.document, app.service.getModelProfile(next.document), "@all");
    assert.ok(Object.values(all.nodes).some((node) => node.entityId === "task-a"));
    assert.ok(
      Object.values(all.edges).some((edge) => edge.relationshipId === "schedule-release-task-a"),
    );
    assert.deepEqual(await app.service.getModel(snapshot.document.id), next);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
