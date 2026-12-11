import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Operation, PlatformService } from "#diagram/contracts.js";
import { prepareDiagramHost } from "../src/app/diagram-host.ts";
import type { StorageBackend } from "../src/diagrams/dot-local/storage-contracts.ts";
import { createFramework } from "../src/framework.ts";
import { coreDefinitions } from "../src/registry.ts";
import {
  planningEdgeType,
  planningNodeType,
} from "../src/subsystems/progress/planning/vocabulary.ts";
import { createTask, createTaskQueue } from "../src/subsystems/progress/queue/mutations.ts";
import { completeWorkItem } from "../src/subsystems/progress/source.ts";

/** Real native queued-task sources, shared with Studio through the supported primary adapter. */
export async function planningBrowserSources(directory: string, taskCount = 42) {
  const modelId = "planning-browser";
  const diagramDirectory = path.join(directory, ".local", ".diagram");
  await mkdir(diagramDirectory, { recursive: true });
  await writeFile(
    path.join(diagramDirectory, ".local.yaml"),
    JSON.stringify({
      modeler: {
        id: modelId,
        name: "Release planning",
        profile: { id: "planning", version: "1.0.0" },
      },
    }),
  );
  const framework = await createFramework({
    baseDirectory: directory,
    // NE1: production host composition (coreDefinitions incl. all Progress
    // definitions). The tasks-only registry made the retained facade blind
    // to planning_milestone/scope/phase/syncpoint, so seeding threw
    // UNKNOWN_TYPE at createPlanningNode.
    definitions: coreDefinitions,
    config: {
      root: "vault",
      sqlite: { driver: "bun", path: "cache/tasks.sqlite" },
      embeddings: { provider: "disabled" },
    },
  });
  try {
    await framework.create("project", {
      id: "planning-project",
      name: "planning-project",
      title: "Planning verification",
      description: "Synthetic browser fixture",
      createdAt: new Date("2026-11-01T00:00:00Z"),
      updatedAt: new Date("2026-11-01T00:00:00Z"),
      retiredAt: null,
      tags: {},
      metadata: {},
      relations: { partOf: null },
    });
    const queue = await createTaskQueue(framework, {
      requestId: "planning-fixture-queue",
      name: "planning-queue",
      projectId: "planning-project",
      title: "Release work",
    });
    assert(!("deleted" in queue.result));
    const sourceIds: string[] = [],
      paths = new Map<string, string>(),
      bytes = new Map<string, string>();
    for (let i = 0; i < taskCount; i++) {
      const id = `planning-task-${String(i).padStart(3, "0")}`;
      const created = await createTask(framework, {
        requestId: `fixture-${id}`,
        name: id,
        queueId: "planning-queue",
        title:
          [
            "API contract tests",
            "Schema migration",
            "Partner validation",
            "Client integration",
            "Release readiness",
          ][i] ?? `Delivery task ${String(i + 1).padStart(2, "0")}`,
        description: `Deliver and verify fixture outcome ${i + 1}`,
        owner: i % 2 ? "morgan" : "alex",
        deadline: "2026-12-18T17:00:00Z",
        stages: [{ id: "implement", text: "Implement the outcome" }],
        dod: [{ id: "verified", text: "Acceptance checks pass" }],
        body: `# ${id}\n\nNative task source owned by the task subsystem.\n`,
      });
      assert(!("deleted" in created.result));
      const task = completeWorkItem(created.result);
      assert(task.object.task);
      sourceIds.push(task.object.id);
      const sourcePath = path.join(framework.config.root, task.path);
      paths.set(task.object.id, sourcePath);
      bytes.set(task.object.id, await readFile(sourcePath, "utf8"));
    }
    const host = await prepareDiagramHost({
      projectRoot: directory,
      config: framework.config,
      facade: framework,
    });
    return { modelId, framework, sourceIds, paths, bytes, host };
  } catch (error) {
    await framework.close();
    throw error;
  }
}

export async function seedPlanningBrowserModel(
  service: PlatformService,
  modelId: string,
  sourceIds: readonly string[],
) {
  const base = await service.getModel(modelId),
    profile = service.getModelProfile(base.document);
  const taskIds = sourceIds.map((sourceId) => {
    const entity = Object.values(base.document.entities).find(
      (entity) =>
        entity.properties.sourceType === "work_item" && entity.properties.sourceId === sourceId,
    );
    assert(entity, `The native task ${sourceId} must be projected`);
    return entity.id;
  });
  const nodeType = (kind: Parameters<typeof planningNodeType>[1]) => {
    const type = planningNodeType(profile, kind);
    assert(type);
    return type;
  };
  const edgeType = (kind: Parameters<typeof planningEdgeType>[1]) => {
    const type = planningEdgeType(profile, kind);
    assert(type);
    return type;
  };
  // Native milestone/gate sources (Phase 5): the diagram entities below
  // attach these projections; precedes/readiness live on the native records.
  const backend = (service as unknown as { repository: StorageBackend }).repository;
  const firstSourceId = sourceIds[0],
    secondSourceId = sourceIds[1];
  assert(firstSourceId && secondSourceId && taskIds[1]);
  assert(backend.createPlanningNode && backend.updatePlanningRelations && backend.updateSource);
  const milestoneCreated = await backend.createPlanningNode(modelId, {
    requestId: "fixture-milestone",
    type: "planning_milestone",
    name: "release-milestone",
    title: "Consumer acceptance",
    date: "2026-12-18",
    evidence: "Contract acceptance record",
  });
  assert(milestoneCreated.source);
  const milestoneCompleted = await backend.updateSource(
    modelId,
    "planning_milestone",
    "release-milestone",
    {
      object: { ...milestoneCreated.source.object, status: "completed" },
      body: milestoneCreated.source.body,
      expectedChecksum: milestoneCreated.source.checksum,
    },
  );
  assert(milestoneCompleted.source);
  const gateCreated = await backend.createPlanningNode(modelId, {
    requestId: "fixture-gate",
    type: "planning_sync_point",
    name: "readiness-gate",
    title: "Deployment readiness",
    date: "2026-12-17",
    policy: "all",
    readinessInputs: [
      { targetType: "work_item", targetId: firstSourceId, required: true, decision: "pending" },
      {
        targetType: "planning_milestone",
        targetId: "release-milestone",
        required: true,
        decision: "pending",
      },
    ],
  });
  assert(gateCreated.source);
  const task1Entity = base.document.entities[taskIds[1]];
  assert(task1Entity);
  await backend.updatePlanningRelations(modelId, {
    requestId: "fixture-precedes",
    sourceType: "work_item",
    sourceId: secondSourceId,
    expectedChecksum: String(task1Entity.properties.sourceChecksum),
    dependencies: [{ targetType: "work_item", targetId: firstSourceId, type: "FS", lagDays: 0 }],
  });
  const refreshed = await service.getModel(modelId);
  const gantt = profile.viewTypes?.find(
    (type) =>
      (type.systemId ?? profile.id) === "planning" && (type.localTypeId ?? type.id) === "gantt",
  );
  assert(gantt);
  const operations: Operation[] = [
    ...(base.document.views.main
      ? [
          { kind: "setViewType" as const, viewId: "main", viewTypeId: gantt.id },
          { kind: "renameView" as const, viewId: "main", name: "Planning Gantt" },
        ]
      : [
          {
            kind: "createView" as const,
            viewId: "main",
            name: "Planning Gantt",
            viewTypeId: gantt.id,
          },
        ]),
    { kind: "createView", viewId: "graph", name: "Planning graph", viewTypeId: "general" },
    {
      kind: "createEntity",
      entity: {
        id: "scope-release",
        type: nodeType("scope"),
        label: "Release 7",
        properties: { horizonStart: "2026-11-30", horizonFinish: "2026-12-20" },
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "scope-followup",
        type: nodeType("scope"),
        label: "Follow-up scope",
        properties: {},
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "phase-discovery",
        type: nodeType("phase"),
        label: "Discovery and contracts",
        properties: { owner: "alex" },
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: "phase-delivery",
        type: nodeType("phase"),
        label: "Delivery and verification",
        properties: { owner: "morgan" },
      },
    },
  ];
  const relationships: string[] = [];
  const edge = (
    id: string,
    kind: Parameters<typeof planningEdgeType>[1],
    sourceId: string,
    targetId: string,
    properties: Record<string, string | number | boolean> = {},
  ) => {
    relationships.push(id);
    operations.push({
      kind: "createRelationship",
      relationship: { id, type: edgeType(kind), sourceId, targetId, properties },
    });
  };
  edge("contains-discovery", "contains", "scope-release", "phase-discovery", { order: 0 });
  edge("contains-delivery", "contains", "scope-release", "phase-delivery", { order: 1 });
  edge("contains-milestone", "contains", "scope-release", milestoneCreated.source.entityId, {
    order: 2,
  });
  edge("contains-gate", "contains", "scope-release", gateCreated.source.entityId, { order: 3 });
  const attached = taskIds.slice(0, -1);
  for (const [index, taskId] of attached.entries()) {
    edge(
      `contains-task-${index}`,
      "contains",
      index < 3 ? "phase-discovery" : "phase-delivery",
      taskId,
      { order: index },
    );
    if (index < 8) {
      const day = 1 + index * 2;
      edge(`schedule-task-${index}`, "schedules", "scope-release", taskId, {
        startDate: `2026-12-${String(day).padStart(2, "0")}`,
        finishDate: `2026-12-${String(day + 1).padStart(2, "0")}`,
      });
    }
  }
  assert(taskIds[0] && taskIds[1]);
  edge("followup-shared-task", "contains", "scope-followup", taskIds[0], { order: 0 });
  const entityIds = [
    "scope-release",
    "scope-followup",
    "phase-discovery",
    "phase-delivery",
    milestoneCreated.source.entityId,
    gateCreated.source.entityId,
    ...attached,
  ];
  for (const viewId of ["main", "graph"])
    operations.push({
      kind: "includeObjects",
      viewId,
      entityIds,
      relationshipIds: relationships,
      includeRelations: true,
    });
  const snapshot = await service.apply(modelId, {
    expectedRevision: refreshed.document.revision,
    expectedChecksum: refreshed.checksum,
    operations,
  });
  return {
    snapshot,
    taskIds,
    gateEntityId: gateCreated.source.entityId,
    milestoneEntityId: milestoneCreated.source.entityId,
  };
}
