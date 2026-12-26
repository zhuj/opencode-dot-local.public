import { expect, test } from "bun:test";
import { McpServer } from "@modelcontextprotocol/server";
import {
  fieldsObject,
  withObjectFieldsClient,
} from "../../../../../test/helpers/object-fields-fixture.ts";
import { BaseObjectSchema } from "../../../../base-schema.ts";
import type { ObjectFacade } from "../../../../lib/types.ts";
import { claimWork } from "../../../workflows/claims.ts";
import { describeWorkflowCapabilities } from "../../../workflows/workflow-capabilities.ts";
import { registerWorkflowHostContext } from "../../../workflows/workflow-profiles.ts";
import { createTasksRegistry } from "../../registry.ts";
import { registerTasksTools } from "../mcp.ts";
import { seedQueue, taskResult, withTasksClient } from "./fixture.ts";

const taskToolNames = [
  "tasks_checklist",
  "tasks_create",
  "tasks_get",
  "tasks_query",
  "tasks_queue_create",
  "tasks_queue_update",
  "tasks_ready",
  "tasks_relation",
  "tasks_transition",
  "tasks_tree",
  "tasks_update",
];
const readTools = ["tasks_get", "tasks_query", "tasks_ready", "tasks_tree"];

function tasksServer(facade: ObjectFacade) {
  const server = new McpServer({ name: "tasks-test", version: "1" });
  registerTasksTools(server, facade);
  return server;
}

test("the default app exposes eleven task tools with explicit mutation guards and precise read annotations", async () => {
  await withTasksClient(async ({ client }) => {
    const tools = (await client.listTools()).tools.filter((tool) => tool.name.startsWith("tasks_"));
    expect(tools.map((tool) => tool.name).sort()).toEqual(taskToolNames);
    for (const tool of tools) {
      expect(tool.annotations).toMatchObject({
        readOnlyHint: readTools.includes(tool.name),
        idempotentHint: true,
        openWorldHint: false,
      });
      if (!readTools.includes(tool.name)) expect(tool.inputSchema.required).toContain("requestId");
      if (
        [
          "tasks_update",
          "tasks_transition",
          "tasks_checklist",
          "tasks_relation",
          "tasks_queue_update",
        ].includes(tool.name)
      )
        expect(tool.inputSchema.required).toEqual(
          expect.arrayContaining(["id", "expectedChecksum", "note"]),
        );
    }
    expect(
      tools.find((tool) => tool.name === "tasks_update")?.inputSchema.properties,
    ).not.toHaveProperty("queueId");
    expect(
      tools.find((tool) => tool.name === "tasks_ready")?.inputSchema.properties,
    ).not.toHaveProperty("projectRoot");
  });
});

test("MCP task creation and reads share encoded sources, checksum, bounded hierarchy and explicit evidence gaps", async () => {
  await withTasksClient(async ({ framework, client }) => {
    await framework.create(
      "project",
      fieldsObject("project", { id: "mcp-project", name: "mcp-project" }),
    );
    const createdQueue = await client.callTool({
      name: "tasks_queue_create",
      arguments: {
        requestId: "mcp-queue",
        name: "mcp-queue",
        projectId: "mcp-project",
        title: "MCP queue",
      },
    });
    expect(createdQueue.isError).not.toBe(true);
    expect(createdQueue.structuredContent).toMatchObject({
      receipt: { requestId: "mcp-queue", type: "task_queue", id: "mcp-queue" },
      result: {
        type: "task_queue",
        object: { status: "active", createdAt: expect.any(String) },
        checksum: expect.any(String),
      },
    });
    const args = {
      requestId: "mcp-task",
      name: "mcp-task",
      queueId: "mcp-queue",
      title: "LLM task workflow",
      description: "Use compact purpose-specific tools",
      kind: "feature",
      body: "# Detailed plan\n",
      dod: [{ id: "condition-a", text: "The behavior is verified" }],
    };
    const created = await client.callTool({ name: "tasks_create", arguments: args });
    expect(created.isError).not.toBe(true);
    const source = await framework.get("work_item", "mcp-task");
    expect(created.structuredContent).toMatchObject({
      result: { checksum: source.checksum, object: { task: { kind: "feature" } } },
    });
    expect(
      (await client.callTool({ name: "tasks_create", arguments: args })).structuredContent,
    ).toEqual(created.structuredContent);
    const get = await client.callTool({ name: "tasks_get", arguments: { id: "mcp-task" } });
    expect(get.structuredContent).toMatchObject({
      id: "mcp-task",
      checksum: source.checksum,
      status: "planned",
      context: { queue: { id: "mcp-queue" }, project: { id: "mcp-project" } },
      checklists: { dod: [{ id: "condition-a" }] },
      complete: true,
    });
    expect(get.structuredContent).not.toHaveProperty("body");
    const body = await client.callTool({
      name: "tasks_get",
      arguments: { id: "mcp-task", includeBody: true },
    });
    expect(body.structuredContent).toHaveProperty("body.text", "# Detailed plan\n");
    const query = await client.callTool({
      name: "tasks_query",
      arguments: { projectId: "mcp-project", kind: "feature", parentId: null },
    });
    expect(query.structuredContent).toMatchObject({
      total: 1,
      tasks: [{ id: "mcp-task" }],
      page: { offset: 0, limit: 50, hasMore: false },
      complete: true,
    });
    const tree = await client.callTool({
      name: "tasks_tree",
      arguments: { projectId: "mcp-project" },
    });
    expect(tree.isError).not.toBe(true);
    expect(tree.structuredContent).toHaveProperty("nodes.length", 3);
    const ready = await client.callTool({ name: "tasks_ready", arguments: { id: "mcp-task" } });
    expect(ready.structuredContent).toMatchObject({
      id: "mcp-task",
      start: { state: "ready" },
      finish: { state: "indeterminate" },
    });
    const manualDoD = await client.callTool({
      name: "tasks_checklist",
      arguments: {
        requestId: "mcp-manual-dod",
        id: "mcp-task",
        expectedChecksum: source.checksum,
        note: "Manual checkboxes do not provide evidence",
        list: "dod",
        action: "set-status",
        entryId: "condition-a",
        status: "done",
        evidence: "manual assertion",
      },
    });
    expect(manualDoD.structuredContent).toMatchObject({
      error: {
        code: "VALIDATION_ERROR",
        message: expect.stringContaining("progress_record_verification"),
      },
    });
    expect((await framework.get("work_item", "mcp-task")).checksum).toBe(source.checksum);
  });
});

test("task MCP requests reject invalid dates, omitted write guards and attempted server-owned fields before writing", async () => {
  await withTasksClient(async ({ framework, client }) => {
    const queue = await seedQueue(framework);
    const create = {
      requestId: "invalid-task",
      name: "invalid-task",
      queueId: queue.object.id,
      title: "Validate caller input",
      description: "Malformed requests must not become writes",
    };
    for (const addition of [
      { deadline: "2026-02-30T12:00:00Z" },
      { scheduledAt: "2026-12-01" },
      { startedAt: "2026-12-01T12:00:00Z" },
      { status: "completed" },
      {
        stages: [
          { id: "same", text: "A" },
          { id: "same", text: "B" },
        ],
      },
    ])
      expect(
        (await client.callTool({ name: "tasks_create", arguments: { ...create, ...addition } }))
          .isError,
      ).toBe(true);
    await expect(framework.get("work_item", "invalid-task")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const valid = await client.callTool({
      name: "tasks_create",
      arguments: { ...create, requestId: "valid-task" },
    });
    expect(valid.isError).not.toBe(true);
    const source = await framework.get("work_item", "invalid-task");
    const update = {
      requestId: "bad-update",
      id: source.object.id,
      expectedChecksum: source.checksum,
      note: "Must preserve guard fields",
      title: "New title",
    };
    for (const missing of ["requestId", "expectedChecksum", "note"] as const) {
      const { [missing]: _missing, ...argumentsWithoutGuard } = update;
      expect(
        (await client.callTool({ name: "tasks_update", arguments: argumentsWithoutGuard })).isError,
      ).toBe(true);
    }
    expect(
      (
        await client.callTool({
          name: "tasks_update",
          arguments: { ...update, queueId: "another-queue" },
        })
      ).isError,
    ).toBe(true);
    const blocked = await client.callTool({
      name: "tasks_transition",
      arguments: {
        requestId: "invalid-blocked",
        id: source.object.id,
        expectedChecksum: source.checksum,
        note: "A reason is not itself a declared blocker",
        status: "blocked",
      },
    });
    expect(blocked.structuredContent).toMatchObject({
      error: { code: "VALIDATION_ERROR", message: expect.stringContaining("explicit blocker") },
    });
    expect((await framework.get("work_item", source.object.id)).checksum).toBe(source.checksum);
  });
});

test("dot_local_capabilities advertise task mutations only where the mutator is registered", async () => {
  await withObjectFieldsClient(
    async ({ framework }) => {
      const server = tasksServer(framework);
      const capability = describeWorkflowCapabilities(framework, server);
      expect(capability).toMatchObject({
        tasks: {
          enabled: true,
          mutations: {
            requestIdRequired: true,
            existingTaskChecksumRequired: true,
            available: true,
            tool: "tasks_update",
          },
        },
      });
    },
    createTasksRegistry().definitions,
    undefined,
    { checksumGuard: false },
  );
  await withObjectFieldsClient(
    async ({ framework }) => {
      const server = new McpServer({ name: "tasks-strict-capabilities", version: "1" });
      registerWorkflowHostContext(framework, {
        profile: "strict-read-only",
        config: framework.config,
        reconciliation: "none",
      });
      registerTasksTools(server, framework);
      const capability = describeWorkflowCapabilities(framework, server) as {
        tasks: { enabled: boolean; mutations: Record<string, unknown> };
      };
      expect(capability.tasks.enabled).toBe(true);
      expect(capability.tasks.mutations).toMatchObject({
        requestIdRequired: true,
        existingTaskChecksumRequired: true,
        available: false,
      });
      expect(capability.tasks.mutations).not.toHaveProperty("tool");
    },
    createTasksRegistry().definitions,
    undefined,
    { checksumGuard: false },
  );
  await withObjectFieldsClient(
    async ({ framework }) => {
      const capability = describeWorkflowCapabilities(framework) as {
        tasks: { enabled: boolean; mutations: Record<string, unknown> };
      };
      expect(capability.tasks.enabled).toBe(false);
      expect(capability.tasks.mutations).not.toHaveProperty("tool");
    },
    createTasksRegistry().definitions.map((definition) =>
      definition.name === "task_queue"
        ? { ...definition, schema: BaseObjectSchema, relations: [] }
        : definition,
    ),
    undefined,
    { checksumGuard: false },
  );
});

test("task adapters enforce strict-read-only tool registration even when registered independently", async () => {
  await withObjectFieldsClient(
    async ({ client }) => {
      expect((await client.listTools()).tools.map((tool) => tool.name).sort()).toEqual(readTools);
      expect((await client.callTool({ name: "tasks_query", arguments: {} })).isError).not.toBe(
        true,
      );
      await expect(client.callTool({ name: "tasks_create", arguments: {} })).rejects.toThrow(
        "disabled",
      );
    },
    createTasksRegistry().definitions,
    (facade) => {
      registerWorkflowHostContext(facade, {
        profile: "strict-read-only",
        config: facade.config,
        reconciliation: "none",
      });
      return tasksServer(facade);
    },
  );
});

test("a coincidentally named queue schema does not gain canonical task tools", async () => {
  const definitions = createTasksRegistry().definitions.map((definition) =>
    definition.name === "task_queue"
      ? { ...definition, schema: BaseObjectSchema, relations: [] }
      : definition,
  );
  await withObjectFieldsClient(
    async ({ client }) => {
      expect((await client.listTools()).tools).toEqual([]);
    },
    definitions,
    tasksServer,
  );
});

test("task mutation responses redact the claim bearer token", async () => {
  await withTasksClient(async ({ framework, client }) => {
    const queue = await seedQueue(framework);
    const created = await client.callTool({
      name: "tasks_create",
      arguments: {
        requestId: "redact-create",
        name: "redact-task",
        queueId: queue.object.id,
        title: "Redacted claim",
        description: "Mutation responses must not echo claim bearer tokens",
      },
    });
    expect(created.isError).not.toBe(true);
    const createdResult = created.structuredContent as {
      result: { object: { claim?: unknown } };
    };
    expect(createdResult.result.object).not.toHaveProperty("claim");
    const claimed = taskResult(
      await claimWork(framework, {
        requestId: "redact-claim",
        id: "redact-task",
        owner: "worker",
      }),
    );
    const token = claimed.object.claim?.token;
    expect(token).toEqual(expect.any(String));
    const updated = await client.callTool({
      name: "tasks_update",
      arguments: {
        requestId: "redact-update",
        id: "redact-task",
        expectedChecksum: claimed.checksum,
        note: "Exercise the mutation response",
        nextAction: "Keep working",
        claimToken: token,
      },
    });
    expect(updated.isError).not.toBe(true);
    const updatedResult = updated.structuredContent as {
      result: { object: { claim?: Record<string, unknown> } };
    };
    expect(updatedResult.result.object.claim).toEqual({
      owner: "worker",
      expiresAt: expect.any(String),
      fence: expect.any(Number),
    });
    expect(updatedResult.result.object.claim).not.toHaveProperty("token");
  });
});
