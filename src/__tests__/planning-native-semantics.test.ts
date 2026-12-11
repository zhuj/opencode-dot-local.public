import "reflect-metadata";
import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import type { JsonValue, Operation } from "#diagram/contracts.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import {
  planningAddNodeOperations,
  planningAttachTaskOperations,
  planningCreateOperations,
  planningIncludeScopeOperations,
  planningRemoveFromScopeOperations,
  planningSetScheduleOperations,
} from "#diagram/planning-operations.js";
import { projectView } from "#diagram/projections.js";
import { ModelService } from "#diagram/service.js";
import { planningNativeFixture } from "../../test/helpers/planning-native-fixture.ts";
import { createMcpServer } from "../mcp.ts";
import {
  buildPlanningModel,
  evaluatePlanningGate,
  planningKind,
  planningTargetBinding,
} from "../subsystems/progress/planning/model.ts";
import { createTask, updateTask } from "../subsystems/progress/queue/mutations.ts";

test("real queued task projection keeps one source identity across scopes, preserves source bytes and stales evidence after a source edit", async () => {
  const f = await planningNativeFixture();
  let service = new ModelService(f.repository, undefined, { dynamicViews: false });
  let reopened: DotLocalRepository | undefined;
  try {
    const receipt = await createTask(f.framework, {
      requestId: "planning-real-task",
      name: "real-task",
      queueId: f.queueId,
      title: "One canonical task",
      description: "Produce a reviewed result",
      owner: "owner-a",
      deadline: "2026-12-20T17:00:00Z",
      scheduledAt: "2026-12-01T09:00:00Z",
      stages: [{ id: "implement", text: "Implement the result" }],
      dod: [{ id: "review", text: "Review the delivered result" }],
      body: "# Task context\n\nKeep this native content intact.\n",
    });
    assert(!("deleted" in receipt.result));
    const sourceId = String(receipt.result.object.id);
    const source = await f.framework.get("work_item", sourceId);
    const filename = join(f.framework.config.root, source.path);
    const originalBytes = await readFile(filename, "utf8");
    await f.mount.lifecycle.resync();
    let current = await service.getModel(f.modelId);
    const profile = service.getModelProfile(current.document);
    const task = Object.values(current.document.entities).find(
      (node) => node.properties.sourceType === "work_item" && node.properties.sourceId === sourceId,
    );
    assert(task, "The actual TaskContract must project into the canonical graph");
    const taskId = task.id;
    assert.equal(planningKind(task, profile), "task");
    assert.equal(task.properties.sourcePartial, false);
    assert.equal(task.properties.taskQueueId, f.queueId);
    assert.equal(task.properties.taskOwner, "owner-a");
    assert.equal(task.properties.taskDeadline, "2026-12-20T17:00:00Z");
    assert.equal(task.properties.taskScheduledAt, "2026-12-01T09:00:00Z");
    const originalEntity = structuredClone(task);
    const apply = async (operations: Operation[]) => {
      current = await service.apply(f.modelId, {
        expectedRevision: current.document.revision,
        expectedChecksum: current.checksum,
        operations,
      });
      return current;
    };
    await apply(
      planningCreateOperations(current.document, profile, {
        scopeId: "release",
        label: "Release",
        viewId: "release-gantt",
      }),
    );
    await apply(
      planningCreateOperations(current.document, profile, {
        scopeId: "portfolio",
        label: "Portfolio",
        viewId: "portfolio-gantt",
      }),
    );
    for (const parentId of ["release", "portfolio"])
      await apply(
        planningAttachTaskOperations(current.document, profile, {
          taskId,
          parentId,
          relationshipId: `contains-${parentId}`,
          viewId: `${parentId}-gantt`,
        }),
      );
    await apply(
      planningSetScheduleOperations(current.document, profile, {
        taskId,
        scopeId: "release",
        relationshipId: "canonical-schedule",
        startDate: "2026-12-02",
        finishDate: "2026-12-04",
      }),
    );
    await apply(
      planningSetScheduleOperations(current.document, profile, {
        taskId,
        scopeId: "portfolio",
        relationshipId: "must-not-create",
        startDate: "2026-12-03",
        finishDate: "2026-12-05",
      }),
    );
    for (const scopeId of ["release", "portfolio"]) {
      const model = buildPlanningModel(current.document, profile, { scopeId });
      assert.equal(model.summary.tasks, 1);
      const row = model.rows.find((node) => node.id === taskId)!;
      assert.equal(row.scheduleId, "canonical-schedule");
      assert.equal(row.scheduleScopeId, "release");
      assert.equal(row.startDate, "2026-12-03");
      assert.equal(row.finishDate, "2026-12-05");
      assert.equal(row.task!.sourceId, sourceId);
      assert.equal(row.task!.queueId, f.queueId);
    }
    assert.equal(current.document.relationships["must-not-create"], undefined);
    assert.deepEqual(current.document.entities[taskId], originalEntity);
    assert.equal(
      await readFile(filename, "utf8"),
      originalBytes,
      "Planning dates, membership and scopes cannot rewrite the task source",
    );
    assert.equal((await f.framework.get("work_item", sourceId)).checksum, source.checksum);
    await assert.rejects(
      () =>
        service.apply(f.modelId, {
          expectedRevision: current.document.revision,
          expectedChecksum: current.checksum,
          operations: [{ kind: "updateEntity", entityId: taskId, label: "Wrong write path" }],
        }),
      { code: "SOURCE_EDIT_REQUIRED" },
    );
    await apply(
      planningAddNodeOperations(current.document, profile, {
        id: "handoff",
        kind: "syncpoint",
        label: "Handoff",
        parentId: "portfolio",
        relationshipId: "portfolio-handoff",
      }),
    );
    // Native readiness lives on the syncpoint metadata now (Phase 3 rewires
    // the diagram decide operation); record the accepted, pinned input here.
    await apply([
      {
        kind: "updateEntity",
        entityId: "handoff",
        metadata: {
          readinessInputs: [
            {
              targetType: "work_item",
              targetId: sourceId,
              required: true,
              decision: "accepted",
              evidence: "Reviewed this exact source revision",
              pinnedTarget: planningTargetBinding(
                current.document.entities[taskId]!,
              ) as unknown as JsonValue,
            },
          ],
        },
      },
    ]);
    const gate = () =>
      buildPlanningModel(current.document, service.getModelProfile(current.document), {
        scopeId: "portfolio",
      }).rows.find((row) => row.id === "handoff")!.gate!;
    assert.equal(gate().state, "satisfied");
    const pinned = structuredClone(current.document.entities.handoff!.metadata),
      beforeSourceEdit = current;
    await updateTask(f.framework, {
      requestId: "planning-source-revision",
      id: sourceId,
      expectedChecksum: source.checksum,
      note: "A changed result needs a fresh planning review",
      description: "Deliver the revised result",
    });
    await f.mount.lifecycle.resync();
    current = await service.getModel(f.modelId);
    assert.equal(current.document.entities[taskId]!.properties.sourceId, sourceId);
    assert.notEqual(current.document.entities[taskId]!.properties.sourceChecksum, source.checksum);
    assert.equal(gate().state, "indeterminate");
    assert.equal(gate().clauses[0]!.state, "stale");
    assert.deepEqual(
      current.document.entities.handoff!.metadata,
      pinned,
      "Prior evidence is retained for review",
    );
    await assert.rejects(
      () =>
        service.apply(f.modelId, {
          expectedRevision: beforeSourceEdit.document.revision,
          expectedChecksum: beforeSourceEdit.checksum,
          operations: [{ kind: "updateEntity", entityId: "portfolio", label: "Stale planner" }],
        }),
      { code: "CONFLICT" },
    );
    await apply(
      planningRemoveFromScopeOperations(current.document, profile, {
        relationshipId: "contains-release",
      }),
    );
    assert.equal(current.document.relationships["canonical-schedule"]!.sourceId, "release");
    assert.equal(
      buildPlanningModel(current.document, profile, { scopeId: "portfolio" }).rows.find(
        (row) => row.id === taskId,
      )!.finishDate,
      "2026-12-05",
    );
    await apply([{ kind: "createView", viewId: "general", name: "General" }]);
    await apply(
      planningIncludeScopeOperations(current.document, profile, {
        scopeId: "portfolio",
        viewId: "general",
      }),
    );
    for (const viewId of ["general", "portfolio-gantt", "@all"])
      assert.ok(
        Object.values(projectView(current.document, profile, viewId).nodes).some(
          (node) => node.entityId === taskId,
        ),
      );
    const expected = current;
    await service.close();
    await f.repository.close();
    reopened = new DotLocalRepository(f.host.storagePaths, undefined, f.host);
    service = new ModelService(reopened, undefined, { dynamicViews: false });
    const recovered = await service.getModel(f.modelId);
    assert.deepEqual(recovered.document.entities, expected.document.entities);
    assert.deepEqual(recovered.document.relationships, expected.document.relationships);
    assert.equal(
      recovered.document.views["portfolio-gantt"]!.viewTypeId,
      expected.document.views["portfolio-gantt"]!.viewTypeId,
    );
    assert.equal(
      buildPlanningModel(recovered.document, service.getModelProfile(recovered.document), {
        scopeId: "portfolio",
      }).rows.find((row) => row.id === "handoff")!.gate!.state,
      "indeterminate",
    );
    const workItems = await f.framework.list("work_item");
    assert.notEqual(workItems.complete, false);
    assert.equal(
      workItems.objects.filter((item) => item.object.id === sourceId).length,
      1,
      "Planning never creates a second task source",
    );
  } finally {
    await service.close();
    await reopened?.close();
    await f.close();
  }
}, 20_000);

test("standard strict-read-only MCP host exposes no planning or other diagram tools and never opens the diagram service", async () => {
  const f = await planningNativeFixture();
  let opens = 0;
  const client = new Client({ name: "planning-strict-host", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = serveStdio(
    () =>
      createMcpServer(
        f.framework,
        { name: "planning-strict-host", version: "1" },
        {
          projectRoot: f.directory,
          strictReadOnly: true,
          diagram: async () => {
            opens++;
            throw new Error("Strict-read-only discovery must not open diagrams");
          },
        },
      ),
    { transport: serverTransport },
  );
  try {
    await client.connect(clientTransport);
    const { tools } = await client.listTools();
    assert.equal(
      tools.some((tool) => tool.name.startsWith("diagram_")),
      false,
    );
    assert.equal(opens, 0);
  } finally {
    await client.close();
    await server.close();
    await f.close();
  }
}, 20_000);

test("SUB-08: invalid persisted gate decision degrades the clause to unknown", () => {
  const target = {
    id: "task-1",
    type: "task",
    label: "Task",
    properties: { sourceType: "work_item", sourceId: "task-1" },
  };
  const node = {
    id: "handoff",
    type: "syncpoint",
    label: "Handoff",
    properties: { policy: "all" },
  };
  const document = {
    id: "doc",
    name: "Doc",
    revision: 1,
    entities: { handoff: node, "task-1": target },
    relationships: {},
  };
  const gate = evaluatePlanningGate(
    node,
    [
      {
        targetType: "work_item",
        targetId: "task-1",
        required: true,
        decision: "maybe",
        evidence: "ev",
        pinnedTarget: planningTargetBinding(target),
      },
    ],
    (targetType, targetId) =>
      Object.values(document.entities).find(
        (entity) =>
          (entity.properties as { sourceType?: unknown }).sourceType === targetType &&
          (entity.properties as { sourceId?: unknown }).sourceId === targetId,
      ),
  );
  assert.equal(gate.clauses[0]!.state, "unknown");
  assert.equal(gate.state, "indeterminate");
});
