import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { parse as parseYaml } from "yaml";
import { defaultConfig } from "../../lib/config.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { planningTargetBinding } from "../../subsystems/progress/planning/model.ts";
import {
  registerWorkflowHostContext,
  workflowToolServer,
} from "../../subsystems/workflows/workflow-profiles.ts";
import type { JsonValue } from "../contracts.js";
import { applyOperations } from "../domain.js";
import { registerDiagramTools } from "../mcp.js";
import { ModelService } from "../service.js";
import { FileModelRepository } from "../storage.js";
import { planningTaskEntity } from "./planning-fixtures.js";

const unavailable = (): never => {
  throw new Error("Planning tools must use the injected diagram service");
};
function facade(): ObjectFacade {
  return {
    definitions: [],
    create: unavailable,
    get: unavailable,
    update: unavailable,
    delete: unavailable,
    list: unavailable,
    search: unavailable,
    relations: unavailable,
    resync: unavailable,
    status: unavailable,
    close: unavailable,
  };
}
async function withClient(
  run: (client: Client, service: ModelService) => Promise<void>,
  readOnly = false,
) {
  const directory = await mkdtemp(join(tmpdir(), "planning-mcp-"));
  const service = new ModelService(new FileModelRepository(directory), undefined, {
    dynamicViews: false,
  });
  const objects = facade();
  if (readOnly)
    registerWorkflowHostContext(objects, {
      profile: "strict-read-only",
      config: defaultConfig,
      reconciliation: "none",
    });
  const client = new Client({ name: "planning-test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = serveStdio(
    () => {
      const mcp = new McpServer({ name: "planning-test", version: "1" });
      registerDiagramTools(workflowToolServer(mcp, objects), objects, {
        diagram: async () => service,
      });
      return mcp;
    },
    { transport: serverTransport },
  );
  try {
    await client.connect(clientTransport);
    await run(client, service);
  } finally {
    await client.close();
    await server.close();
    await service.close();
    await rm(directory, { recursive: true, force: true });
  }
}

test("planning MCP reattaches an existing grouping into a view without changing the shared graph", async () => {
  await withClient(async (client, service) => {
    const initial = await service.createModel({
      id: "reattach",
      name: "Reattach",
      profileId: "mindmap",
    });
    const profile = service.getModelProfile(initial.document);
    let current = await service.repository.transact(
      initial.document.id,
      initial.document.revision,
      initial.checksum,
      (document) =>
        applyOperations(document, profile, [
          { kind: "createEntity", entity: planningTaskEntity(profile, "task") },
        ]),
    );
    const write = async (name: string, fields: Record<string, unknown>) => {
      const result = await client.callTool({
        name: `diagram_planning_${name}`,
        arguments: {
          modelId: current.document.id,
          expectedRevision: current.document.revision,
          expectedChecksum: current.checksum,
          ...fields,
        },
      });
      expect(result.isError).not.toBe(true);
      current = await service.getModel(current.document.id);
    };
    await write("create", { scopeId: "scope", label: "Scope", viewId: "scope-view" });
    await write("attach_task", { taskId: "task", parentId: "scope", relationshipId: "scope-task" });
    current = await service.apply(current.document.id, {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      operations: [
        {
          kind: "includeObjects",
          viewId: "main",
          entityIds: ["scope", "task"],
          includeRelations: false,
        },
      ],
    });
    const before = current.document;
    expect(
      Object.values(before.views["scope-view"].nodes).some((node) => node.entityId === "task"),
    ).toBe(false);
    expect(
      Object.values(before.views.main.nodes)
        .map((node) => node.entityId)
        .sort(),
    ).toEqual(["scope", "task"]);
    for (const viewId of ["scope-view", "main"]) {
      const fields = { taskId: "task", parentId: "scope", relationshipId: "unused", viewId };
      expect(Object.keys(current.document.views[viewId].edges)).toEqual([]);
      await write("attach_task", fields);
      const view = current.document.views[viewId];
      expect(
        Object.values(view.nodes)
          .map((node) => node.entityId)
          .sort(),
      ).toEqual(["scope", "task"]);
      expect(Object.values(view.edges).map((edge) => edge.relationshipId)).toEqual(["scope-task"]);
      if (viewId === "main") expect(view.nodes).toEqual(before.views.main.nodes);
      expect(current.document.entities).toEqual(before.entities);
      expect(current.document.relationships).toEqual(before.relationships);
      const satisfied = current;
      await write("attach_task", fields);
      expect(current).toEqual(satisfied);
    }
  });
});

test("planning MCP authors shared scopes, keeps one task schedule, guards no-ops and exports complete equivalent data", async () => {
  await withClient(async (client, service) => {
    let current = await service.createModel({
      id: "planning-mcp",
      name: "Planning MCP",
      profileId: "mindmap",
    });
    const profile = service.getModelProfile(current.document);
    // Pure graph fixture for this transport test; native TaskContract projection
    // is covered separately against mounted filesystem sources.
    current = await service.repository.transact(
      current.document.id,
      current.document.revision,
      current.checksum,
      (document) =>
        applyOperations(document, profile, [
          { kind: "createEntity", entity: planningTaskEntity(profile, "task") },
        ]),
    );
    const token = (snapshot = current) => ({
      modelId: snapshot.document.id,
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
    });
    const write = async (name: string, fields: Record<string, unknown>) => {
      const result = await client.callTool({
        name: `diagram_planning_${name}`,
        arguments: { ...token(), ...fields },
      });
      expect(result.isError).not.toBe(true);
      current = await service.getModel(current.document.id);
      return result;
    };
    const { tools } = await client.listTools();
    const create = tools.find((tool) => tool.name === "diagram_planning_create")!;
    expect(create.inputSchema.required).toEqual(
      expect.arrayContaining(["modelId", "expectedRevision", "expectedChecksum"]),
    );
    await write("create", { scopeId: "one", label: "One", viewId: "one-view" });
    await write("create", { scopeId: "two", label: "Two", viewId: "two-view" });
    await write("add_node", {
      id: "phase",
      kind: "phase",
      label: "Phase",
      parentId: "one",
      relationshipId: "one-phase",
      viewId: "one-view",
    });
    await write("attach_task", {
      taskId: "task",
      parentId: "phase",
      relationshipId: "phase-task",
      viewId: "one-view",
    });
    await write("attach_task", {
      taskId: "task",
      parentId: "two",
      relationshipId: "two-task",
      viewId: "two-view",
    });
    await write("set_schedule", {
      taskId: "task",
      scopeId: "one",
      relationshipId: "schedule",
      startDate: "2026-12-01",
      finishDate: "2026-12-03",
    });
    const firstSchedule = current;
    await write("set_schedule", {
      taskId: "task",
      scopeId: "two",
      relationshipId: "unused",
      startDate: "2026-12-04",
      finishDate: "2026-12-06",
    });
    expect(current.document.relationships.schedule).toMatchObject({
      sourceId: "one",
      targetId: "task",
      properties: { startDate: "2026-12-04", finishDate: "2026-12-06" },
    });
    expect(current.document.relationships.unused).toBeUndefined();
    const noOp = current;
    await write("set_schedule", {
      taskId: "task",
      startDate: "2026-12-04",
      finishDate: "2026-12-06",
    });
    expect(current).toEqual(noOp);
    await write("attach_task", { taskId: "task", parentId: "two", relationshipId: "ignored" });
    expect(current).toEqual(noOp);
    const stale = await client.callTool({
      name: "diagram_planning_set_schedule",
      arguments: {
        ...token(firstSchedule),
        taskId: "task",
        startDate: "2026-12-04",
        finishDate: "2026-12-06",
      },
    });
    expect(stale.isError).toBe(true);
    expect(stale.structuredContent).toMatchObject({ error: { code: "CONFLICT" } });
    expect(await service.getModel(current.document.id)).toEqual(noOp);
    for (const fields of [
      { startDate: "2026-02-30", finishDate: "2026-03-01" },
      { startDate: "2026-12-05", finishDate: null },
      { startDate: "2026-12-08", finishDate: "2026-12-07" },
    ]) {
      const invalid = await client.callTool({
        name: "diagram_planning_set_schedule",
        arguments: { ...token(), taskId: "task", ...fields },
      });
      expect(invalid.isError).toBe(true);
      expect(await service.getModel(current.document.id)).toEqual(noOp);
    }
    const invalidTaskEdit = await client.callTool({
      name: "diagram_planning_update_node",
      arguments: { ...token(), nodeId: "task", label: "Bypass tasks" },
    });
    expect(invalidTaskEdit.isError).toBe(true);
    await write("add_node", {
      id: "gate",
      kind: "syncpoint",
      label: "Gate",
      parentId: "two",
      relationshipId: "two-gate",
    });
    // Native readiness now lives on the syncpoint entity metadata (the MCP
    // decide/link write path is rewired in Phase 3); record the accepted,
    // pinned input through the guarded document transact instead.
    current = await service.repository.transact(
      current.document.id,
      current.document.revision,
      current.checksum,
      (document) =>
        applyOperations(document, profile, [
          {
            kind: "updateEntity",
            entityId: "gate",
            metadata: {
              readinessInputs: [
                {
                  targetType: "work_item",
                  targetId: String(document.entities.task!.properties.sourceId),
                  required: true,
                  decision: "accepted",
                  evidence: "Current source was reviewed",
                  pinnedTarget: planningTargetBinding(
                    document.entities.task!,
                  ) as unknown as JsonValue,
                },
              ],
            },
          },
        ]),
    );
    const accepted = await client.callTool({
      name: "diagram_planning_get",
      arguments: { modelId: current.document.id, scopeId: "two" },
    });
    expect(accepted.structuredContent).toMatchObject({
      planning: {
        rows: expect.arrayContaining([
          expect.objectContaining({
            id: "gate",
            gate: expect.objectContaining({ state: "satisfied" }),
          }),
        ]),
      },
    });
    current = await service.repository.transact(
      current.document.id,
      current.document.revision,
      current.checksum,
      (document) =>
        applyOperations(document, profile, [
          {
            kind: "updateEntity",
            entityId: "task",
            properties: { sourceChecksum: "b".repeat(64) },
          },
        ]),
    );
    const staleGate = await client.callTool({
      name: "diagram_planning_calculate",
      arguments: { modelId: current.document.id, scopeId: "two" },
    });
    expect(staleGate.structuredContent).toMatchObject({
      valid: true,
      diagnostics: expect.arrayContaining([
        expect.objectContaining({ code: "planning_stale_decision" }),
      ]),
    });
    await write("remove_from_scope", { relationshipId: "phase-task" });
    expect(current.document.entities.task).toBeDefined();
    expect(current.document.relationships.schedule?.sourceId).toBe("one");
    expect(current.document.relationships["two-task"]).toBeDefined();
    await write("include_scope", { scopeId: "two", viewId: "two-view" });
    const json = await client.callTool({
      name: "diagram_planning_export",
      arguments: { modelId: current.document.id, scopeId: "two", format: "json" },
    });
    const yaml = await client.callTool({
      name: "diagram_planning_export",
      arguments: { modelId: current.document.id, scopeId: "two", format: "yaml" },
    });
    expect(json.isError).not.toBe(true);
    expect(yaml.isError).not.toBe(true);
    const exported = JSON.parse(String(Reflect.get(json.structuredContent!, "content")));
    expect(exported).toEqual(parseYaml(String(Reflect.get(yaml.structuredContent!, "content"))));
    expect(exported.model.checksum).toBe(current.checksum);
    expect(exported.boundaryNodes).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "one" })]),
    );
    const oversized = await client.callTool({
      name: "diagram_planning_export",
      arguments: { modelId: current.document.id, format: "json", maxBytes: 1024 },
    });
    expect(oversized.isError).toBe(true);
    expect(oversized.structuredContent).toMatchObject({
      error: { code: "PLANNING_EXPORT_TOO_LARGE" },
    });
    for (const name of ["get", "calculate", "validate", "export"]) {
      const result = await client.callTool({
        name: `diagram_planning_${name}`,
        arguments: {
          modelId: current.document.id,
          scopeId: "missing",
          ...(name === "export" ? { format: "json" } : {}),
        },
      });
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toMatchObject({
        error: { code: "PLANNING_SCOPE_NOT_FOUND" },
      });
    }
    // Reads, rejected writes and exports must leave the model unchanged.
    expect(await service.getModel(current.document.id)).toEqual(current);
  });
});

test("defensive read-only planning adapter exposes only nonmutating reads; standard host separately omits diagram tools", async () => {
  // This directly composes an adapter for defense in depth. The production
  // strict-read-only host does not register any diagram tools at all.
  await withClient(async (client, service) => {
    const model = await service.createModel({
      id: "read-planning",
      name: "Read planning",
      profileId: "planning",
    });
    const { tools } = await client.listTools();
    const planning = tools.filter((tool) => tool.name.startsWith("diagram_planning_"));
    expect(planning.map((tool) => tool.name).sort()).toEqual([
      "diagram_planning_calculate",
      "diagram_planning_convert_preview",
      "diagram_planning_export",
      "diagram_planning_get",
      "diagram_planning_validate",
    ]);
    expect(planning.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true);
    for (const name of ["get", "calculate", "validate", "export", "convert_preview"]) {
      const result = await client.callTool({
        name: `diagram_planning_${name}`,
        arguments: { modelId: model.document.id, ...(name === "export" ? { format: "json" } : {}) },
      });
      expect(result.isError).not.toBe(true);
    }
    expect(await service.getModel(model.document.id)).toEqual(model);
  }, true);
});
