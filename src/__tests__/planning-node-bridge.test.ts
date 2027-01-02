import "reflect-metadata";
import { expect, test } from "bun:test";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { planningNodePreview } from "#diagram/client/planning-node-preview.js";
import { composeModelProfile } from "#diagram/composition.js";
import { applyOperations } from "#diagram/domain.js";
import { liveSourceProfiles } from "#diagram/dot-local/live-profiles.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { nativeId } from "#diagram/dot-local/source-identities.js";
import type { PlanningNodeMutationResult } from "#diagram/dot-local/storage-contracts.js";
import { registerDiagramTools } from "#diagram/mcp.js";
import { planningProfile } from "#diagram/packs/planning.js";
import { planningAttachOperations } from "#diagram/planning-operations.js";
import { startServer } from "#diagram/server/api.js";
import { ModelService } from "#diagram/service.js";
import { planningNativeFixture } from "../../test/helpers/planning-native-fixture.ts";
import { planProgress } from "../subsystems/progress/mutations.ts";
import { planningKind } from "../subsystems/progress/planning/model.ts";
import { createTask } from "../subsystems/progress/queue/mutations.ts";
import type { PlanningNodeCreateRequest } from "../subsystems/progress/requests.ts";
import { workflowToolServer } from "../subsystems/workflows/workflow-profiles.ts";

function created(result: PlanningNodeMutationResult) {
  if (!result.source) throw new Error("Expected a projected native planning node");
  return result;
}

async function liveComposedProfile(runtime: Awaited<ReturnType<typeof planningNativeFixture>>) {
  const catalog = runtime.mount.framework.catalog;
  const available = [...liveSourceProfiles(catalog.definitions), planningProfile];
  return composeModelProfile(
    { profile: { id: "planning", version: planningProfile.version } },
    available,
  );
}

const requests: PlanningNodeCreateRequest[] = [
  {
    requestId: "node-bridge-scope",
    type: "planning_scope",
    name: "release-scope",
    title: "Release scope",
    owner: "Ada",
    horizonStart: "2026-01-01",
    horizonFinish: "2026-12-31",
    statusDate: "2026-06-01",
  },
  {
    requestId: "node-bridge-phase",
    type: "planning_phase",
    name: "build-phase",
    title: "Build phase",
  },
  {
    requestId: "node-bridge-milestone",
    type: "planning_milestone",
    name: "launch-milestone",
    title: "Launch",
    date: "2026-12-03",
  },
  {
    requestId: "node-bridge-syncpoint",
    type: "planning_sync_point",
    name: "ready-point",
    title: "Ready point",
    date: "2026-12-04",
  },
];

test("native planning creation projects preview-equal ids per kind and retries durably", async () => {
  const runtime = await planningNativeFixture();
  try {
    const profile = await liveComposedProfile(runtime);
    const receipts: PlanningNodeMutationResult[] = [];
    for (const request of requests) {
      const preview = planningNodePreview(request, profile);
      expect(preview.entity.id).toBe(nativeId(request.type, request.name!));
      const first = created(await runtime.repository.createPlanningNode(runtime.modelId, request));
      receipts.push(first);
      expect(first.source.entityId).toBe(preview.entity.id);
      expect(first.mutationReceipt.requestId).toBe(request.requestId);
      expect(first.mutationReceipt.type).toBe(request.type);
      expect(first.mutationReceipt.checksum).toBe(first.source.checksum);
      const entity = first.snapshot.document.entities[first.source.entityId];
      expect(entity?.properties).toMatchObject({
        sourceType: request.type,
        sourceId: request.name,
        sourceChecksum: first.source.checksum,
        sourcePartial: false,
        status: "planned",
      });
      expect(planningKind(entity, profile)).toBe(
        request.type === "planning_scope"
          ? "scope"
          : request.type === "planning_phase"
            ? "phase"
            : request.type === "planning_milestone"
              ? "milestone"
              : "syncpoint",
      );
      const stored = await runtime.framework.get(request.type, request.name!);
      expect(stored.checksum).toBe(first.source.checksum);
      expect(stored.object).toMatchObject({
        id: request.name,
        title: request.title,
        status: "planned",
        verification: { state: "pending" },
        outcome: request.title,
      });
      const retry = created(await runtime.repository.createPlanningNode(runtime.modelId, request));
      expect(retry.mutationReceipt).toEqual(first.mutationReceipt);
      expect(retry.source).toEqual(first.source);
      expect(
        (await runtime.repository.listSources(runtime.modelId, { type: request.type })).total,
      ).toBe(1);
    }
    // Syncpoint policy default is applied server-side when omitted.
    const syncpoint = receipts[3]!;
    expect(syncpoint.source!.object.policy).toBe("all");
    // Same requestId with a different payload conflicts without a second write.
    await expect(
      runtime.repository.createPlanningNode(runtime.modelId, {
        ...requests[1]!,
        title: "Different intent",
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", status: 409 });
  } finally {
    await runtime.close();
  }
});

test("native planning creation rejects bad slugs and invalid kind fields before writing", async () => {
  const runtime = await planningNativeFixture();
  try {
    const base: PlanningNodeCreateRequest = {
      requestId: "node-bridge-invalid",
      type: "planning_scope",
      name: "valid-slug",
      title: "Scope",
    };
    await expect(
      runtime.repository.createPlanningNode(runtime.modelId, { ...base, name: "Bad Slug!" }),
    ).rejects.toThrow();
    await expect(
      runtime.repository.createPlanningNode(runtime.modelId, {
        ...base,
        requestId: "node-bridge-horizon",
        horizonStart: "2026-12-31",
        horizonFinish: "2026-01-01",
      }),
    ).rejects.toThrow();
    await expect(
      runtime.repository.createPlanningNode(runtime.modelId, {
        ...base,
        requestId: "node-bridge-date",
        type: "planning_milestone",
        date: "2026-02-29",
      }),
    ).rejects.toThrow();
    await expect(
      runtime.repository.createPlanningNode(runtime.modelId, {
        ...base,
        requestId: "node-bridge-quorum",
        type: "planning_sync_point",
        policy: "quorum",
      }),
    ).rejects.toThrow();
    await expect(
      runtime.repository.createPlanningNode(runtime.modelId, {
        ...base,
        requestId: "node-bridge-phase-field",
        type: "planning_phase",
        date: "2026-01-01",
      }),
    ).rejects.toThrow();
    expect(
      (await runtime.repository.listSources(runtime.modelId, { type: "planning_scope" })).total,
    ).toBe(0);
    expect(
      (await runtime.repository.listSources(runtime.modelId, { type: "planning_phase" })).total,
    ).toBe(0);
  } finally {
    await runtime.close();
  }
});

test("an orphaned native phase remains attachable through generalized attach operations", async () => {
  const runtime = await planningNativeFixture();
  try {
    const profile = await liveComposedProfile(runtime);
    const scope = created(
      await runtime.repository.createPlanningNode(runtime.modelId, requests[0]!),
    );
    const phase = created(
      await runtime.repository.createPlanningNode(runtime.modelId, requests[1]!),
    );
    const document = phase.snapshot.document;
    const scopeEntity = document.entities[scope.source.entityId]!;
    expect(planningKind(scopeEntity, profile)).toBe("scope");
    const orphan = document.entities[phase.source.entityId]!;
    expect(planningKind(orphan, profile)).toBe("phase");
    const operations = planningAttachOperations(document, profile, {
      entityId: phase.source.entityId,
      parentId: scope.source.entityId,
      relationshipId: "contains-scope-phase",
    });
    // The mounted fixture model pins a different primary profile than the
    // planning composition used to build the operations; align the pin.
    const pinned = { ...profile, id: document.profile.id, version: document.profile.version };
    const next = applyOperations(document, pinned, operations);
    expect(
      Object.values(next.relationships).some((edge) => edge.targetId === phase.source.entityId),
    ).toBe(true);
  } finally {
    await runtime.close();
  }
});

test("planning node HTTP uses the exact native request contract and preserves its receipt", async () => {
  const runtime = await planningNativeFixture();
  const app = await startServer({
    ...runtime.host,
    storagePaths: runtime.host.storagePaths,
    port: 0,
  });
  try {
    const endpoint = `${app.url}/api/storages/${runtime.modelId}/planning/nodes`;
    const request = {
      requestId: "node-http-phase",
      type: "planning_phase",
      name: "http-phase",
      title: "HTTP phase",
    };
    const post = (value: unknown, suffix = "") =>
      fetch(endpoint + suffix, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
        body: JSON.stringify(value),
      });
    expect((await fetch(endpoint)).status).toBe(405);
    expect((await post({ ...request, unexpected: true })).status).toBe(400);
    expect((await post({ ...request, requestId: undefined })).status).toBe(400);
    expect((await post(request, "?unexpected=true")).status).toBe(400);
    expect(
      (
        await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request),
        })
      ).status,
    ).toBe(403);
    const response = await post(request);
    expect(response.status).toBe(201);
    const first = created((await response.json()) as PlanningNodeMutationResult);
    expect(first.source.object).toMatchObject({ id: "http-phase", status: "planned" });
    expect(first.source.entityId).toBe(nativeId("planning_phase", "http-phase"));
    const repeated = await post(request);
    expect(repeated.status).toBe(201);
    expect(((await repeated.json()) as PlanningNodeMutationResult).mutationReceipt).toEqual(
      first.mutationReceipt,
    );
    expect((await post({ ...request, title: "Conflicting request" })).status).toBe(409);
  } finally {
    await app.close();
    await runtime.close();
  }
});

test("planning relations HTTP writes native deps and pinned readiness with durable retries", async () => {
  const runtime = await planningNativeFixture();
  const app = await startServer({
    ...runtime.host,
    storagePaths: runtime.host.storagePaths,
    port: 0,
  });
  try {
    const milestone = created(
      await runtime.repository.createPlanningNode(runtime.modelId, requests[2]!),
    );
    const syncpoint = created(
      await runtime.repository.createPlanningNode(runtime.modelId, requests[3]!),
    );
    const work = await planProgress(runtime.framework, {
      name: "bridge-work",
      title: "Bridge work",
      outcome: "Bridge work",
    });
    const endpoint = `${app.url}/api/storages/${runtime.modelId}/planning/relations`;
    const post = (value: unknown, suffix = "") =>
      fetch(endpoint + suffix, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
        body: JSON.stringify(value),
      });
    expect((await fetch(endpoint)).status).toBe(405);
    const depRequest = {
      requestId: "bridge-relations-deps",
      sourceType: "planning_milestone",
      sourceId: "launch-milestone",
      expectedChecksum: milestone.source.checksum,
      dependencies: [
        { targetType: "planning_sync_point", targetId: "ready-point", type: "FS", lagDays: 0 },
      ],
    };
    expect((await post({ ...depRequest, unexpected: true })).status).toBe(400);
    expect((await post(depRequest, "?unexpected=true")).status).toBe(400);
    const depResponse = await post(depRequest);
    expect(depResponse.status).toBe(201);
    const depResult = created((await depResponse.json()) as PlanningNodeMutationResult);
    expect(depResult.source.object).toMatchObject({
      relations: {
        dependencies: [
          { targetType: "planning_sync_point", targetId: "ready-point", type: "FS", lagDays: 0 },
        ],
      },
    });
    expect(depResult.snapshot.document.entities[depResult.source.entityId]?.metadata).toMatchObject(
      {
        planningDependencies: [
          { targetType: "planning_sync_point", targetId: "ready-point", type: "FS", lagDays: 0 },
        ],
      },
    );
    const repeated = await post(depRequest);
    expect(repeated.status).toBe(201);
    expect(((await repeated.json()) as PlanningNodeMutationResult).mutationReceipt).toEqual(
      depResult.mutationReceipt,
    );
    expect(
      (
        await post({
          ...depRequest,
          requestId: "bridge-relations-stale",
          expectedChecksum: "stale-checksum",
        })
      ).status,
    ).toBe(409);

    const gateRequest = {
      requestId: "bridge-relations-gate",
      sourceType: "planning_sync_point",
      sourceId: "ready-point",
      expectedChecksum: syncpoint.source.checksum,
      readinessInputs: [
        {
          targetType: "work_item",
          targetId: work.id,
          required: true,
          decision: "accepted",
          evidence: "Reviewed bridge work",
        },
      ],
    };
    const gateResponse = await post(gateRequest);
    expect(gateResponse.status).toBe(201);
    const gateResult = created((await gateResponse.json()) as PlanningNodeMutationResult);
    expect(gateResult.source.object).toMatchObject({
      readinessInputs: [
        {
          targetType: "work_item",
          targetId: work.id,
          decision: "accepted",
          evidence: "Reviewed bridge work",
          pinnedTarget: {
            sourceType: "work_item",
            sourceId: work.id,
            sourceChecksum: work.checksum,
          },
        },
      ],
    });
  } finally {
    await app.close();
    await runtime.close();
  }
});

test("MCP planning conversion preview/apply converts legacy diagram tasks and dependsOn edges natively", async () => {
  const runtime = await planningNativeFixture();
  const service = new ModelService(runtime.repository, undefined, { dynamicViews: false });
  const client = new Client({ name: "planning-convert-test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = serveStdio(
    () => {
      const mcp = new McpServer({ name: "planning-convert-test", version: "1" });
      registerDiagramTools(workflowToolServer(mcp, runtime.framework), runtime.framework, {
        diagram: async () => service,
      });
      return mcp;
    },
    { transport: serverTransport },
  );
  try {
    await client.connect(clientTransport);
    // Seed legacy diagram artifacts as raw storage files (the retired
    // dependencies profile can no longer be authored through operations).
    const { mkdir, writeFile } = await import("node:fs/promises");
    const { dirname, join } = await import("node:path");
    const { sourceText } = await import("#diagram/dot-local/config.js");
    const put = async (path: string, value: unknown) => {
      const root = path.startsWith("views/") ? runtime.storage : runtime.host.objectRoot;
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), sourceText(value, path));
    };
    await put("objects/graph/dependencies/nodes/legacy-alpha.yaml", {
      id: "legacy-alpha",
      type: "dependencies:task",
      label: "Alpha task",
      properties: { status: "doing" },
    });
    await put("objects/graph/dependencies/nodes/legacy-beta.yaml", {
      id: "legacy-beta",
      type: "dependencies:task",
      label: "Beta task",
      properties: { status: "todo" },
    });
    await put("objects/graph/dependencies/edges/legacy-dep.yaml", {
      id: "legacy-dep",
      type: "dependencies:dependsOn",
      sourceId: "legacy-alpha",
      targetId: "legacy-beta",
      properties: {},
    });
    await runtime.mount.lifecycle.resync();
    const preview = await client.callTool({
      name: "diagram_planning_convert_preview",
      arguments: { modelId: runtime.modelId },
    });
    expect(preview.isError).toBeFalsy();
    const plan = (
      preview.structuredContent as {
        plan: { candidates: { id: string; kind: string }[]; invalid: unknown[] };
        revision: number;
        checksum: string;
      }
    ).plan;
    expect(plan.invalid).toEqual([]);
    expect(plan.candidates.map((candidate) => candidate.kind)).toEqual([
      "diagram-node",
      "diagram-node",
      "diagram-edge",
    ]);
    const listSources = runtime.repository.listSources.bind(runtime.repository);
    try {
      for (const tokens of [
        [undefined, "stable"],
        ["stable", undefined],
        ["stable", "changed"],
      ]) {
        runtime.repository.listSources = async (modelId, options) => {
          if (options?.type !== "work_item") return listSources(modelId, options);
          const offset = options.offset ?? 0;
          const token = tokens[offset === 0 ? 0 : 1];
          const objects = Array.from({ length: offset === 0 ? 50 : 1 }, (_, index) => {
            const id = `native-${offset + index}`;
            return {
              type: "work_item",
              id,
              entityId: id,
              object: { id },
              body: "",
              path: `${id}.md`,
              checksum: "a".repeat(64),
              partial: false,
            };
          });
          return {
            objects,
            total: 51,
            limit: 50,
            offset,
            ...(token === undefined ? {} : { observationToken: token }),
          };
        };
        const refused = await client.callTool({
          name: "diagram_planning_convert_apply",
          arguments: {
            modelId: runtime.modelId,
            expectedRevision: (preview.structuredContent as { revision: number }).revision,
            expectedChecksum: (preview.structuredContent as { checksum: string }).checksum,
            select: plan.candidates.map((candidate) => candidate.id),
          },
        });
        expect(refused.structuredContent).toMatchObject({
          error: { code: "PLANNING_CONVERSION_INVENTORY_INCOMPLETE" },
        });
      }
    } finally {
      runtime.repository.listSources = listSources;
    }
    await expect(runtime.framework.get("work_item", "alpha-task")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const applied = await client.callTool({
      name: "diagram_planning_convert_apply",
      arguments: {
        modelId: runtime.modelId,
        expectedRevision: (preview.structuredContent as { revision: number }).revision,
        expectedChecksum: (preview.structuredContent as { checksum: string }).checksum,
        select: plan.candidates.map((candidate) => candidate.id),
      },
    });
    expect(applied.isError).toBeFalsy();
    const conversion = (
      applied.structuredContent as {
        conversion: { createdSourceIds: string[]; removedEntityIds: string[] };
      }
    ).conversion;
    expect(conversion.createdSourceIds.sort()).toEqual([
      "work_item:alpha-task",
      "work_item:beta-task",
    ]);
    const alpha = await runtime.framework.get("work_item", "alpha-task");
    expect(
      (alpha.object as unknown as { relations: { dependencies: unknown } }).relations.dependencies,
    ).toEqual([{ targetType: "work_item", targetId: "beta-task", type: "FS", lagDays: 0 }]);
    const settled = await service.getModel(runtime.modelId);
    expect(settled.document.entities["legacy-alpha"]).toBeUndefined();
    expect(settled.document.relationships["legacy-dep"]).toBeUndefined();
    const second = await client.callTool({
      name: "diagram_planning_convert_preview",
      arguments: { modelId: runtime.modelId },
    });
    const secondPlan = (second.structuredContent as { plan: { candidates: unknown[] } }).plan;
    expect(secondPlan.candidates).toEqual([]);
  } finally {
    await client.close();
    await server.close();
    await service.close();
    await runtime.close();
  }
});

test("T1: real-writer conversion preserves placements/kept edges, guard refusals, NC1+C2 aborts, clean retry", async () => {
  const runtime = await planningNativeFixture();
  const service = new ModelService(runtime.repository, undefined, { dynamicViews: false });
  const client = new Client({ name: "planning-convert-t1", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = serveStdio(
    () => {
      const mcp = new McpServer({ name: "planning-convert-t1", version: "1" });
      registerDiagramTools(workflowToolServer(mcp, runtime.framework), runtime.framework, {
        diagram: async () => service,
      });
      return mcp;
    },
    { transport: serverTransport },
  );
  type Candidate = {
    id: string;
    kind: string;
    entityId?: string;
    relationshipId?: string;
    preimage: string;
  };
  type Plan = {
    candidates: Candidate[];
    invalid: { elementId: string; reason: string }[];
    placementPreimages: Record<string, string>;
  };
  try {
    await client.connect(clientTransport);
    const { mkdir, readFile, writeFile } = await import("node:fs/promises");
    const { dirname, join } = await import("node:path");
    const { sourceText } = await import("#diagram/dot-local/config.js");
    const put = async (path: string, value: unknown) => {
      const root = path.startsWith("views/") ? runtime.storage : runtime.host.objectRoot;
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), sourceText(value, path));
    };
    await put("objects/graph/dependencies/nodes/task-a.yaml", {
      id: "task-a",
      type: "dependencies:task",
      label: "Task A",
      properties: { status: "doing" },
    });
    await put("objects/graph/dependencies/nodes/task-b.yaml", {
      id: "task-b",
      type: "dependencies:task",
      label: "Task B",
      properties: { status: "todo" },
    });
    await put("objects/graph/planning/nodes/gate.yaml", {
      id: "gate",
      type: "planning:syncpoint",
      label: "Gate",
      properties: {},
    });
    await put("objects/graph/planning/nodes/mile.yaml", {
      id: "mile",
      type: "planning:milestone",
      label: "Mile",
      properties: {},
    });
    await put("objects/graph/planning/edges/e-lag.yaml", {
      id: "e-lag",
      type: "planning:precedes",
      sourceId: "task-b",
      targetId: "task-a",
      properties: { dependency: "SS", lagDays: 3 },
    });
    await put("objects/graph/dependencies/edges/e-extra.yaml", {
      id: "e-extra",
      type: "dependencies:dependsOn",
      sourceId: "task-a",
      targetId: "task-b",
      properties: {},
    });
    await put("objects/graph/planning/edges/e-stale.yaml", {
      id: "e-stale",
      type: "planning:requires",
      sourceId: "gate",
      targetId: "mile",
      properties: {
        decision: "accepted",
        evidence: "Old review",
      },
      metadata: {
        planningDecision: {
          target: {
            sourceType: "planning_milestone",
            sourceId: "mile",
            sourceChecksum: "stale-cs",
          },
        },
      },
    });
    await put("objects/graph/planning/nodes/scope.yaml", {
      id: "scope",
      type: "planning:scope",
      label: "Release Scope",
      properties: { horizonStart: "2026-11-01", horizonFinish: "2026-12-31" },
    });
    const queued = await createTask(runtime.framework, {
      requestId: "t1-queued-task",
      name: "queued-task",
      queueId: "planning-queue",
      title: "Queued task",
      description: "Unchanged native queued task",
      stages: [{ id: "implement", text: "Implement" }],
      dod: [{ id: "verified", text: "Verified" }],
    });
    if ("deleted" in queued.result) throw new Error("queued task creation failed");
    const queuedId = queued.result.object.id;
    await runtime.mount.lifecycle.resync();
    const queuedProjection = (await service.getModel(runtime.modelId)).document.entities;
    const queuedEntity = Object.values(queuedProjection).find(
      (e) => e.properties.sourceId === queuedId,
    );
    if (!queuedEntity) throw new Error("Expected a projected queued task");
    const qtaskEntityId = queuedEntity.id;
    await put("objects/graph/planning/edges/sched1.yaml", {
      id: "sched1",
      type: "planning:schedules",
      sourceId: "scope",
      targetId: qtaskEntityId,
      properties: { startDate: "2026-11-05", finishDate: "2026-11-20" },
    });
    await put("objects/graph/planning/edges/k1.yaml", {
      id: "k1",
      type: "planning:relates",
      sourceId: "task-a",
      targetId: "mile",
      properties: {},
    });
    const bounds = { x: 24, y: 42, width: 180, height: 64 };
    const movedTaskAX = 240;
    const viewFile = (taskAX: number) => ({
      id: "main",
      name: "Main",
      nodes: {
        "task-a-node": { id: "task-a-node", entityId: "task-a", ...bounds, x: taskAX },
        "task-b-node": { id: "task-b-node", entityId: "task-b", ...bounds, x: 480 },
        "gate-node": { id: "gate-node", entityId: "gate", ...bounds, x: 720 },
        "mile-node": { id: "mile-node", entityId: "mile", ...bounds, x: 960 },
        "scope-node": { id: "scope-node", entityId: "scope", ...bounds, x: 1200 },
        "qtask-node": { id: "qtask-node", entityId: qtaskEntityId, ...bounds, x: 1440 },
      },
      edges: {
        "e-lag-occ": {
          id: "e-lag-occ",
          relationshipId: "e-lag",
          sourceOccurrenceId: "task-b-node",
          targetOccurrenceId: "task-a-node",
          routeMode: "manual",
          routingPoints: [
            { x: 300, y: 80 },
            { x: 360, y: 140 },
          ],
        },
        "sched-occ": {
          id: "sched-occ",
          relationshipId: "sched1",
          sourceOccurrenceId: "scope-node",
          targetOccurrenceId: "qtask-node",
          routeMode: "manual",
          routingPoints: [{ x: 1300, y: 50 }],
        },
        "k1-occ": {
          id: "k1-occ",
          relationshipId: "k1",
          sourceOccurrenceId: "task-a-node",
          targetOccurrenceId: "mile-node",
          routeMode: "manual",
          routingPoints: [{ x: 500, y: 120 }],
        },
      },
      nodeHints: { "gate-node": { pinned: true } },
      layout: { direction: "right" },
    });
    await put("views/main.yaml", viewFile(bounds.x));
    await put("views/%40all.yaml", {
      kind: "all-layout",
      nodes: {
        "task-a": { x: 111, y: 222, width: 180, height: 64 },
        gate: { ...bounds, x: 720 },
      },
      edges: {
        "e-lag": { routeMode: "manual", routingPoints: [{ x: 321, y: 99 }] },
        "e-extra": { routeMode: "manual", routingPoints: [{ x: 640, y: 200 }] },
      },
      nodeHints: { gate: { pinned: true } },
    });
    await runtime.mount.lifecycle.resync();

    const previewNow = async () => {
      const preview = await client.callTool({
        name: "diagram_planning_convert_preview",
        arguments: { modelId: runtime.modelId },
      });
      expect(preview.isError).toBeFalsy();
      const content = preview.structuredContent as {
        revision: number;
        checksum: string;
        plan: Plan;
      };
      return { ...content, plan: content.plan };
    };
    const applyNow = async (
      token: { revision: number; checksum: string },
      select: string[],
      opts: {
        preimages?: Record<string, string>;
        placementPreimages?: Record<string, string>;
      } = {},
    ) => {
      return client.callTool({
        name: "diagram_planning_convert_apply",
        arguments: {
          modelId: runtime.modelId,
          expectedRevision: token.revision,
          expectedChecksum: token.checksum,
          select,
          ...(opts.preimages === undefined ? {} : { preimages: opts.preimages }),
          ...(opts.placementPreimages === undefined
            ? {}
            : { placementPreimages: opts.placementPreimages }),
        },
      });
    };
    const conversion = (applied: Awaited<ReturnType<typeof applyNow>>) => {
      expect(applied.isError).toBeFalsy();
      return (
        applied.structuredContent as {
          conversion: { results: { id: string; state: string; reason?: string }[] };
        }
      ).conversion;
    };
    const allIds = (plan: Plan) => plan.candidates.map((c) => c.id);
    const allPreimages = (plan: Plan) =>
      Object.fromEntries(plan.candidates.map((c) => [c.id, c.preimage]));

    const first = await previewNow();
    expect(first.plan.invalid).toEqual([]);
    expect(Object.keys(first.plan.placementPreimages).length).toBeGreaterThan(0);
    const byEntity = new Map(
      first.plan.candidates.filter((c) => c.kind === "diagram-node").map((c) => [c.entityId!, c]),
    );
    const byRelationship = new Map(
      first.plan.candidates
        .filter((c) => c.kind === "diagram-edge")
        .map((c) => [c.relationshipId!, c]),
    );
    for (const key of ["task-a", "task-b", "gate", "mile"]) expect(byEntity.has(key)).toBe(true);
    for (const key of ["e-lag", "e-extra", "e-stale"]) expect(byRelationship.has(key)).toBe(true);

    // (0) Diverged candidate preimages abort every candidate before writes.
    const aborted = await applyNow(first, allIds(first.plan), {
      preimages: Object.fromEntries(first.plan.candidates.map((c) => [c.id, "bogus"])),
      placementPreimages: first.plan.placementPreimages,
    });
    expect(conversion(aborted).results.every((r) => r.reason === "PREIMAGE_CHANGED")).toBe(true);
    let settled = await service.getModel(runtime.modelId);
    expect(settled.document.entities["task-a"]).toBeDefined();
    await expect(runtime.framework.get("work_item", "task-a")).rejects.toThrow();

    // (1) Excluding e-extra protects its endpoints: the real service
    // rejects the changeset; native gate/mile sources now exist (stamped)
    // but diagram artifacts remain — an interrupted apply.
    const second = await previewNow();
    const secondExtra = second.plan.candidates.find(
      (c) => c.kind === "diagram-edge" && c.relationshipId === "e-extra",
    )!;
    const protectedAttempt = await applyNow(
      second,
      allIds(second.plan).filter((id) => id !== secondExtra.id),
      {
        preimages: allPreimages(second.plan),
        placementPreimages: second.plan.placementPreimages,
      },
    );
    expect(protectedAttempt.isError).toBeTruthy();
    settled = await service.getModel(runtime.modelId);
    expect(settled.document.entities["task-a"]).toBeDefined();
    expect(settled.document.entities.gate).toBeDefined();
    expect(settled.document.relationships["e-extra"]).toBeDefined();
    // Native interruption point reached: stamped gate source exists.
    await runtime.framework.get("planning_sync_point", "gate");

    // (2) NC1: edit the legacy gate entity after interruption. Recovery
    // preview must refuse with STAMP_PREIMAGE_CONFLICT and queue no deletion.
    await put("objects/graph/planning/nodes/gate.yaml", {
      id: "gate",
      type: "planning:syncpoint",
      label: "Gate Edited",
      properties: {},
    });
    await runtime.mount.lifecycle.resync();
    const conflicted = await previewNow();
    expect(conflicted.plan.invalid).toContainEqual({
      elementId: "gate",
      reason: "STAMP_PREIMAGE_CONFLICT",
    });
    expect(
      conflicted.plan.candidates.some((c) => c.kind === "diagram-node" && c.entityId === "gate"),
    ).toBe(false);
    // Restore the converted content exactly; recovery may proceed.
    await put("objects/graph/planning/nodes/gate.yaml", {
      id: "gate",
      type: "planning:syncpoint",
      label: "Gate",
      properties: {},
    });
    await runtime.mount.lifecycle.resync();

    // (3) C2: move a placement between preview and apply. Fresh token +
    // fresh candidate preimages, but stale placement preimages from the
    // earlier preview must abort deletion without removing artifacts.
    const beforeMove = await previewNow();
    const stalePlacements = beforeMove.plan.placementPreimages;
    await put("views/main.yaml", viewFile(movedTaskAX));
    await runtime.mount.lifecycle.resync();
    const afterMove = await previewNow();
    expect(afterMove.plan.placementPreimages).not.toEqual(stalePlacements);
    const placementAbort = await applyNow(afterMove, allIds(afterMove.plan), {
      preimages: allPreimages(afterMove.plan),
      placementPreimages: stalePlacements,
    });
    expect(placementAbort.isError).toBeTruthy();
    settled = await service.getModel(runtime.modelId);
    expect(settled.document.entities["task-a"]).toBeDefined();
    expect(settled.document.entities.gate).toBeDefined();
    expect(settled.document.relationships["e-lag"]).toBeDefined();

    // (4) Clean retry: everything applies, lag preserved, stale decision
    // demoted, placements preserved under replacement entities, kept
    // edge recreated with its saved occurrence geometry.
    const third = await previewNow();
    const finished = await applyNow(third, allIds(third.plan), {
      preimages: allPreimages(third.plan),
      placementPreimages: third.plan.placementPreimages,
    });
    expect(conversion(finished).results.every((r) => r.state !== "failed")).toBe(true);
    const taskA = await runtime.framework.get("work_item", "task-a");
    expect(
      (taskA.object as unknown as { relations: { dependencies: unknown } }).relations.dependencies,
    ).toEqual(
      expect.arrayContaining([
        { targetType: "work_item", targetId: "task-b", type: "SS", lagDays: 3 },
        { targetType: "work_item", targetId: "task-b", type: "FS", lagDays: 0 },
      ]),
    );
    const gate = await runtime.framework.get("planning_sync_point", "gate");
    const gateInputs = (
      gate.object as unknown as {
        readinessInputs: { targetId: string; decision: string; evidence?: string }[];
      }
    ).readinessInputs;
    expect(gateInputs).toEqual([
      expect.objectContaining({ targetId: "mile", decision: "pending", evidence: "Old review" }),
    ]);
    settled = await service.getModel(runtime.modelId);
    expect(settled.document.entities["task-a"]).toBeUndefined();
    expect(settled.document.entities["task-b"]).toBeUndefined();
    expect(settled.document.relationships["e-lag"]).toBeUndefined();
    expect(settled.document.relationships["e-extra"]).toBeUndefined();
    expect(settled.document.relationships.k1).toBeUndefined();
    const taskAEntityId = nativeId("work_item", "task-a");
    const mileEntityId = nativeId("planning_milestone", "mile");
    const keptRel = Object.values(settled.document.relationships).find(
      (r) => r.sourceId === taskAEntityId && r.targetId === mileEntityId,
    );
    expect(keptRel).toBeDefined();
    const view = settled.document.views.main!;
    const taskANode = view.nodes["task-a-node"]!;
    expect(taskANode.entityId).toBe(taskAEntityId);
    expect(taskANode.x).toBe(movedTaskAX);
    expect(view.nodes["gate-node"]!.entityId).toBe(nativeId("planning_sync_point", "gate"));
    expect(view.nodeHints?.["gate-node"]).toEqual({ pinned: true });
    // R3-C3: converted edge occurrence is preserved with its manual
    // route, repointed at the synthesized native dependency relationship.
    expect(view.edges["e-lag-occ"]).toBeDefined();
    // R4-E5: precedes direction inverted — endpoints swapped and the
    // bend sequence reversed with them.
    expect(view.edges["e-lag-occ"]!.routingPoints).toEqual([
      { x: 360, y: 140 },
      { x: 300, y: 80 },
    ]);
    expect(view.edges["e-lag-occ"]!.sourceOccurrenceId).toBe("task-a-node");
    expect(view.edges["e-lag-occ"]!.targetOccurrenceId).toBe("task-b-node");
    const synthesizedDep = settled.document.relationships[view.edges["e-lag-occ"]!.relationshipId];
    expect(synthesizedDep).toMatchObject({
      sourceId: taskAEntityId,
      targetId: nativeId("work_item", "task-b"),
    });
    expect(view.edges["e-lag-occ"]!.relationshipId).toBe(synthesizedDep!.id);
    // R3-C1: schedules relationship kept in place between replacement
    // scope/task entities with its dates intact (no saved occurrence).
    const scheduleRel = Object.values(settled.document.relationships).find(
      (r) =>
        r.sourceId === nativeId("planning_scope", "release-scope") && r.targetId === qtaskEntityId,
    );
    expect(scheduleRel).toBeDefined();
    expect(scheduleRel!.properties).toMatchObject({
      startDate: "2026-11-05",
      finishDate: "2026-11-20",
    });
    // R4-C4(a): placed schedule occurrence survives scope conversion.
    expect(view.edges["sched-occ"]).toBeDefined();
    expect(view.edges["sched-occ"]!.relationshipId).toBe("sched1");
    expect(view.edges["sched-occ"]!.routingPoints).toEqual([{ x: 1300, y: 50 }]);
    expect(view.edges["sched-occ"]!.sourceOccurrenceId).toBe("scope-node");
    // R4-C4(b): All-view-only dependency route restored under the
    // synthesized FS relationship id (no view occurrence existed).
    const fsDep = Object.values(settled.document.relationships).find(
      (r) =>
        r.sourceId === taskAEntityId &&
        r.targetId === nativeId("work_item", "task-b") &&
        r.id !== synthesizedDep!.id,
    );
    expect(fsDep).toBeDefined();
    expect(settled.document.allLayout!.edges[fsDep!.id]!.routingPoints).toEqual([
      { x: 640, y: 200 },
    ]);
    // R3-C2b: All-view layout entries survive under replacement ids.
    expect(settled.document.allLayout?.nodes[taskAEntityId]).toEqual({
      x: 111,
      y: 222,
      width: 180,
      height: 64,
    });
    expect(
      settled.document.allLayout?.nodeHints?.[nativeId("planning_sync_point", "gate")],
    ).toEqual({ pinned: true });
    expect(settled.document.allLayout?.edges[synthesizedDep!.id]).toMatchObject({
      routingPoints: [{ x: 321, y: 99 }],
    });
    expect(view.edges["k1-occ"]).toBeDefined();
    expect(view.edges["k1-occ"]!.relationshipId).toBe(keptRel!.id);
    expect(view.edges["k1-occ"]!.routingPoints).toEqual([{ x: 500, y: 120 }]);
    const viewText = await readFile(join(runtime.storage, "views/main.yaml"), "utf8");
    expect(viewText).not.toContain("entityId: task-a");
    const finalPreview = await previewNow();
    expect(finalPreview.plan.candidates).toEqual([]);
    expect(finalPreview.plan.invalid).toEqual([]);
  } finally {
    await client.close();
    await server.close();
    await service.close();
    await runtime.close();
  }
});

test("R3-E3: cold retired-primary repository previews and applies via the raw source-only path", async () => {
  const runtime = await planningNativeFixture();
  let coldRepository: InstanceType<typeof DotLocalRepository> | undefined;
  let service: ModelService | undefined;
  let client: Client | undefined;
  let server: Awaited<ReturnType<typeof serveStdio>> | undefined;
  try {
    const { mkdir, readFile, writeFile } = await import("node:fs/promises");
    const { dirname, join } = await import("node:path");
    const { parseSourceData, sourceText } = await import("#diagram/dot-local/config.js");
    const put = async (path: string, value: unknown) => {
      const root = path.startsWith("views/") ? runtime.storage : runtime.host.objectRoot;
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), sourceText(value, path));
    };
    await put("objects/graph/dependencies/nodes/cold-task.yaml", {
      id: "cold-task",
      type: "task",
      label: "Cold Task",
      properties: { status: "todo" },
    });
    await put("objects/graph/dependencies/nodes/cold-mile.yaml", {
      id: "cold-mile",
      type: "milestone",
      label: "Cold Mile",
      properties: {},
    });
    await put("objects/graph/dependencies/edges/cold-dep.yaml", {
      id: "cold-dep",
      type: "dependsOn",
      sourceId: "cold-task",
      targetId: "cold-mile",
      properties: { lagDays: 2 },
    });
    // Pin the storage manifest to the retired dependencies profile, then
    // start a COLD repository over it: no prior projection exists, so
    // mounted reads fail profile composition outright.
    const manifestPath = join(runtime.storage, "model.yaml");
    const manifest = parseSourceData(await readFile(manifestPath, "utf8"), manifestPath) as {
      modeler: Record<string, unknown>;
    };
    manifest.modeler.profile = { id: "dependencies", version: "1.0.0" };
    manifest.modeler.systems = [{ id: "dependencies", version: "1.0.0" }];
    await writeFile(manifestPath, sourceText(manifest, manifestPath));
    await runtime.repository.close();
    const { rm } = await import("node:fs/promises");
    await rm(join(runtime.storage, ".cache"), { recursive: true, force: true });
    await rm(join(runtime.directory, ".local", ".cache"), { recursive: true, force: true });
    const { config: primaryConfig, projectRoot } = runtime.host.primarySource;
    const ownerConfig = {
      ...primaryConfig,
      sqlite: {
        ...primaryConfig.sqlite,
        lockPath: join(runtime.directory, "coordination", "owner.sqlite"),
      },
      sync: { ...primaryConfig.sync, lockTimeoutMs: 75 },
    };
    coldRepository = new DotLocalRepository(runtime.host.storagePaths, undefined, {
      ...runtime.host,
      primarySource: { projectRoot, config: ownerConfig },
    });
    service = new ModelService(coldRepository, coldRepository.registry, {
      dynamicViews: false,
    });
    await expect(service.getModel(runtime.modelId)).rejects.toThrow(/profile|dependencies/iu);
    const mountPaths = await coldRepository.listStoragePaths();
    expect(mountPaths.map((m) => m.id)).toContain(runtime.modelId);

    client = new Client({ name: "planning-convert-cold", version: "1" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    server = serveStdio(
      () => {
        const mcp = new McpServer({ name: "planning-convert-cold", version: "1" });
        registerDiagramTools(workflowToolServer(mcp, runtime.framework), runtime.framework, {
          diagram: async () => service!,
        });
        return mcp;
      },
      { transport: serverTransport },
    );
    await client.connect(clientTransport);
    const preview = await client.callTool({
      name: "diagram_planning_convert_preview",
      arguments: { modelId: runtime.modelId },
    });
    expect(preview.isError, JSON.stringify(preview.content)).toBeFalsy();
    const plan = (
      preview.structuredContent as {
        plan: {
          candidates: { id: string; kind: string; preimage: string }[];
          invalid: unknown[];
          placementPreimages: Record<string, string>;
        };
        revision: number;
        checksum: string;
      }
    ).plan;
    expect(plan.invalid).toEqual([]);
    expect(plan.candidates.map((c) => c.kind)).toEqual(
      expect.arrayContaining(["diagram-node", "diagram-node", "diagram-edge"]),
    );
    const connectedClient = client;
    const apply = () =>
      connectedClient.callTool({
        name: "diagram_planning_convert_apply",
        arguments: {
          modelId: runtime.modelId,
          expectedRevision: (preview.structuredContent as { revision: number }).revision,
          expectedChecksum: (preview.structuredContent as { checksum: string }).checksum,
          select: plan.candidates.map((c) => c.id),
          preimages: Object.fromEntries(plan.candidates.map((c) => [c.id, c.preimage])),
          placementPreimages: plan.placementPreimages,
        },
      });
    const { FileStore } = await import("../lib/filesystem.ts");
    const { ObjectRegistry } = await import("../lib/registry.ts");
    const writer = new FileStore(new ObjectRegistry(runtime.framework.definitions), ownerConfig);
    try {
      await writer.initialize();
      const relation = join(
        runtime.host.objectRoot,
        "objects/graph/dependencies/edges/cold-dep.yaml",
      );
      const before = await readFile(relation, "utf8");
      const blocked = await writer.withProcessLock(apply);
      expect(await readFile(relation, "utf8").catch(() => null)).toBe(before);
      await expect(writer.get("work_item", "cold-task")).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect(blocked.structuredContent).toMatchObject({
        error: { code: "LOCK_UNAVAILABLE" },
      });
    } finally {
      await writer.close();
    }
    const applied = await apply();
    expect(applied.isError, JSON.stringify(applied.content)).toBeFalsy();
    const task = await runtime.framework.get("work_item", "cold-task");
    expect(
      (task.object as unknown as { relations: { dependencies: unknown } }).relations.dependencies,
    ).toEqual([
      expect.objectContaining({ targetType: "planning_milestone", targetId: "cold-mile" }),
    ]);
    await runtime.framework.get("planning_milestone", "cold-mile");
    const second = await client.callTool({
      name: "diagram_planning_convert_preview",
      arguments: { modelId: runtime.modelId },
    });
    expect(
      (second.structuredContent as { plan: { candidates: unknown[] } }).plan.candidates,
    ).toEqual([]);

    // R4-C2: raw relations writes run the claim fence + cycle guard.
    const { stringify: yamlStringify2 } = await import("yaml");
    const { createProgressRegistry: createRawRegistry } = await import(
      "../subsystems/progress/registry.ts"
    );
    const rawRegistry = createRawRegistry();
    const vaultRoot = runtime.framework.config.root;
    const writeVaultItem = async (
      id: string,
      relations: Record<string, unknown>,
      extra: Record<string, unknown> = {},
    ) => {
      const encoded = rawRegistry.encode("work_item", {
        id,
        name: id,
        title: id,
        description: id,
        createdAt: new Date("2026-10-31T12:00:00.000Z"),
        updatedAt: new Date("2026-10-31T12:00:00.000Z"),
        retiredAt: null,
        tags: {},
        metadata: {},
        outcome: id,
        acceptance: [],
        status: "planned",
        nextAction: "Begin",
        blockers: [],
        verification: { state: "pending" },
        checkpoints: [],
        relations,
        ...extra,
      } as never) as Record<string, unknown>;
      const file = join(vaultRoot, "work-items", `${id}.md`);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(
        file,
        `---\n${yamlStringify2(encoded, { lineWidth: 0, sortMapEntries: false })}---\n`,
      );
      return file;
    };
    const previewApply = async () => {
      const pvw = await connectedClient.callTool({
        name: "diagram_planning_convert_preview",
        arguments: { modelId: runtime.modelId },
      });
      expect(pvw.isError).toBeFalsy();
      const plan2 = (
        pvw.structuredContent as {
          plan: {
            candidates: { id: string; preimage: string }[];
            placementPreimages: Record<string, string>;
          };
          revision: number;
          checksum: string;
        }
      ).plan;
      const applied2 = await connectedClient.callTool({
        name: "diagram_planning_convert_apply",
        arguments: {
          modelId: runtime.modelId,
          expectedRevision: (pvw.structuredContent as { revision: number }).revision,
          expectedChecksum: (pvw.structuredContent as { checksum: string }).checksum,
          select: plan2.candidates.map((c) => c.id),
          preimages: Object.fromEntries(plan2.candidates.map((c) => [c.id, c.preimage])),
          placementPreimages: plan2.placementPreimages,
        },
      });
      expect(applied2.isError).toBeFalsy();
      return (
        applied2.structuredContent as {
          conversion: { results: { state: string; reason?: string }[] };
        }
      ).conversion;
    };
    // Claimed: raw relations write refused, legacy edge + file intact.
    const claimedFile = await writeVaultItem(
      "claimed-src",
      { parent: null, dependencies: [] },
      {
        claim: {
          owner: "rival",
          token: "tok-rival",
          fence: 1,
          expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        },
      },
    );
    const claimedBefore = await readFile(claimedFile, "utf8");
    await put("objects/graph/dependencies/nodes/c-task.yaml", {
      id: "c-task",
      type: "task",
      label: "Claimed task",
      properties: { sourceType: "work_item", sourceId: "claimed-src" },
    });
    await put("objects/graph/dependencies/nodes/n-task.yaml", {
      id: "n-task",
      type: "task",
      label: "Cold again",
      properties: { sourceType: "work_item", sourceId: "cold-task" },
    });
    await put("objects/graph/dependencies/edges/e-claim.yaml", {
      id: "e-claim",
      type: "dependsOn",
      sourceId: "c-task",
      targetId: "n-task",
      properties: {},
    });
    const claimConversion = await previewApply();
    expect(claimConversion.results).toEqual([
      expect.objectContaining({
        state: "failed",
        reason: expect.stringContaining("active claim"),
      }),
    ]);
    expect(await readFile(claimedFile, "utf8")).toBe(claimedBefore);

    // Cyclic: raw relations write refused by the shared cycle guard.
    const cycAFile = await writeVaultItem("cyc-a", {
      parent: null,
      dependencies: [{ targetType: "work_item", targetId: "cyc-b", type: "FS", lagDays: 0 }],
    });
    const cycBFile = await writeVaultItem("cyc-b", { parent: null, dependencies: [] });
    const cycBBefore = await readFile(cycBFile, "utf8");
    await put("objects/graph/dependencies/nodes/ca.yaml", {
      id: "ca",
      type: "task",
      label: "CA",
      properties: { sourceType: "work_item", sourceId: "cyc-a" },
    });
    await put("objects/graph/dependencies/nodes/cb.yaml", {
      id: "cb",
      type: "task",
      label: "CB",
      properties: { sourceType: "work_item", sourceId: "cyc-b" },
    });
    await put("objects/graph/dependencies/edges/e-cyc.yaml", {
      id: "e-cyc",
      type: "dependsOn",
      sourceId: "cb",
      targetId: "ca",
      properties: {},
    });
    // R4-C3: when BOTH the admitted mount root and the manifest/project
    // fallback root exist and differ, conversion stops with a conflict
    // before any write/delete.
    await mkdir(join(runtime.storage, "objects"), { recursive: true });
    const conflictPreview = await client.callTool({
      name: "diagram_planning_convert_preview",
      arguments: { modelId: runtime.modelId },
    });
    expect(conflictPreview.isError).toBeTruthy();
    expect(JSON.stringify(conflictPreview.content)).toContain("PLANNING_CONVERSION_CONFLICT");
    await rm(join(runtime.storage, "objects"), {
      recursive: true,
      force: true,
    });
    const cycConversion = await previewApply();
    expect(cycConversion.results.some((r) => r.state === "failed")).toBe(true);
    expect(await readFile(cycBFile, "utf8")).toBe(cycBBefore);
    expect(await readFile(cycAFile, "utf8")).toContain("cyc-b");
  } finally {
    await client?.close();
    await server?.close();
    await service?.close();
    await coldRepository?.close();
    await runtime.close();
  }
});
