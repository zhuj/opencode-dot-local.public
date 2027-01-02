import { afterEach, expect, test } from "bun:test";
import { mcpResultBytes } from "../lib/mcp-budget.ts";
import { isRecord } from "../lib/vault/read-data.ts";
import { closeFixtures, fixture } from "./tool-recommendations-fixture.ts";

afterEach(closeFixtures);

const diagram = async (): Promise<never> => {
  throw new Error("Discovery must not open the model service");
};

test("recommend finishing a queued task in guarded order with current evidence", async () => {
  const { discover } = await (await fixture())();
  const result = await discover({
    intent: "complete a task",
    subsystem: "tasks",
    detail: "recommended",
  });
  expect(result.isError).not.toBe(true);
  expect(result.structuredContent).toMatchObject({
    detail: "recommended",
    status: "routed",
    owner: "tasks",
    layer: "workflow",
    recommendedTools: ["tasks_get", "tasks_checklist", "tasks_ready", "tasks_transition"],
    steps: expect.arrayContaining([
      expect.objectContaining({ tool: "tasks_checklist", mode: "write", optional: true }),
      expect.objectContaining({ tool: "tasks_ready", mode: "inspect" }),
    ]),
    alternatives: expect.arrayContaining([
      expect.objectContaining({ tool: "progress_verification" }),
    ]),
    reference: { skill: "dot-local", path: "references/workflow-routes.md" },
    catalogGrantsPermissions: false,
  });
});

test("representative intent fixture selects the independently expected first tool or no route", async () => {
  const { client, discover } = await (await fixture({ files: true }))({ diagram });
  const listed = new Map((await client.listTools()).tools.map((tool) => [tool.name, tool]));
  const cases = [
    ["  FINISH A TASK  ", "tasks", "tasks_get"],
    ["resume a task", undefined, "tasks_get"],
    ["find queued tasks", undefined, "tasks_query"],
    ["resume standalone progress", undefined, "progress_resume"],
    ["update progress", "progress", "progress_resume"],
    ["update progress", "progress_files", "progress_files_read"],
    ["create a progress log", undefined, "progress_files_create"],
    ["recall memory", undefined, "memory_recall"],
    ["remember a lesson", undefined, "memory_recall"],
    ["revise memory", undefined, "memory_get"],
    ["read file memory", undefined, "memory_files_read"],
    ["create file memory", undefined, "memory_files_create"],
    ["read an object", undefined, "objects_get"],
    ["list objects", undefined, "objects_list"],
    ["search objects", undefined, "objects_search"],
    ["read object attribute", undefined, "objects_definitions"],
    ["read object attribute", "structree", "structree_schema"],
    ["guarded object update", undefined, "objects_definitions"],
    ["edit a diagram", undefined, "diagram_get_model"],
    ["recover diagram receipt", undefined, "diagram_get_change_receipt"],
    ["validate a schedule", undefined, "diagram_planning_validate"],
    ["read a PI board", undefined, "safe_pi_board"],
    ["query semantic statements", undefined, "semantic_catalog"],
    ["check requirement coverage", undefined, "context_bundle"],
    ["inspect change impact", undefined, "change_preview"],
    ["update progress", undefined, undefined, "ambiguous_intent"],
    ["complete a task", "progress", undefined, "subsystem_mismatch"],
    ["private-route-marker", undefined, undefined, "unknown_intent"],
    ["read an object", "private-owner-marker", undefined, "unknown_subsystem"],
  ] as const;
  for (const [intent, subsystem, first, status = "routed"] of cases) {
    const result = await discover({ intent, ...(subsystem === undefined ? {} : { subsystem }) });
    const data = result.structuredContent;
    if (!isRecord(data)) throw new Error(`Expected structured recommendation for ${intent}`);
    expect(result.isError).not.toBe(true);
    expect(data).toMatchObject({ detail: "recommended", status });
    const tools = data.recommendedTools;
    expect(Array.isArray(tools) ? tools[0] : undefined).toBe(first);
    expect(JSON.stringify(result)).not.toContain("private-route-marker");
    expect(JSON.stringify(result)).not.toContain("private-owner-marker");
    if (Array.isArray(tools)) for (const tool of tools) expect(listed.has(tool)).toBe(true);
  }

  for (const [intent, steps] of [
    [
      "review a saved view",
      [
        { tool: "diagram_resolve_view", mode: "read" },
        { tool: "diagram_review_layout", mode: "inspect" },
      ],
    ],
    [
      "export a saved view",
      [
        { tool: "diagram_get_svg_capabilities", mode: "inspect" },
        { tool: "diagram_resolve_view", mode: "read" },
        { tool: "diagram_export_svg", mode: "read" },
      ],
    ],
  ] as const) {
    const result = await discover({ intent, subsystem: "diagrams" });
    expect(result.isError).not.toBe(true);
    const data = result.structuredContent;
    if (!isRecord(data)) throw new Error(`Expected structured recommendation for ${intent}`);
    expect(data).toMatchObject({
      intent,
      owner: "diagrams",
      layer: "domain",
      status: "routed",
      recommendedTools: steps.map(({ tool }) => tool),
    });
    expect(data.steps).toEqual(steps);
    expect(data).not.toHaveProperty("alternatives");
    for (const { tool } of steps) expect(listed.get(tool)?.annotations?.readOnlyHint).toBe(true);
  }

  const browse = await discover({ detail: "recommended", subsystem: "diagrams" });
  expect(browse.structuredContent).toMatchObject({
    status: "browse",
    supportedIntents: expect.arrayContaining([
      { intent: "review a saved view", subsystem: "diagrams", layer: "domain", available: true },
      { intent: "export a saved view", subsystem: "diagrams", layer: "domain", available: true },
    ]),
  });

  const phrase = "review and export a saved view: private-saved-view-marker";
  const unknown = await discover({ intent: phrase, subsystem: "diagrams", maxBytes: 1024 });
  expect(unknown.structuredContent).toMatchObject({
    status: "unknown_intent",
    recommendedTools: [],
    explanation: expect.stringMatching(/browse/i),
  });
  expect(mcpResultBytes(unknown)).toBeLessThanOrEqual(1024);
  expect(JSON.stringify(unknown)).not.toContain("private-saved-view-marker");
});

test("report catalog exclusions separately from unmounted tools on the same facade", async () => {
  const connect = await fixture();
  const full = await connect();
  const core = await connect({ toolCatalog: "core", diagram });
  expect((await full.discover({ intent: "complete a task" })).structuredContent).toMatchObject({
    status: "routed",
  });
  const excluded = await core.discover({ intent: "complete a task" });
  expect(excluded.structuredContent).toMatchObject({
    status: "blocked",
    recommendedTools: [],
    blockedBy: expect.arrayContaining([
      expect.objectContaining({
        tool: "tasks_transition",
        kind: "catalog",
        reason: expect.stringMatching(/development, full/),
      }),
    ]),
    explanation: expect.any(String),
  });
  const development = await connect({ toolCatalog: "development" });
  expect(
    (await development.discover({ intent: "complete a task" })).structuredContent,
  ).toMatchObject({
    status: "routed",
    recommendedTools: ["tasks_get", "tasks_checklist", "tasks_ready", "tasks_transition"],
  });
  expect(
    (await full.discover({ intent: "read object attribute", subsystem: "structree" }))
      .structuredContent,
  ).toMatchObject({
    status: "blocked",
    recommendedTools: [],
    blockedBy: expect.arrayContaining([
      expect.objectContaining({ tool: "structree_schema", kind: "not_mounted" }),
    ]),
  });
  expect(
    (await core.discover({ intent: "read object attribute", subsystem: "structree" }))
      .structuredContent,
  ).toMatchObject({
    status: "routed",
    recommendedTools: ["structree_schema", "structree_get"],
  });
  expect((await full.discover({ detail: "full" })).structuredContent).toMatchObject({
    operations: expect.any(Array),
  });
  expect((await core.discover()).structuredContent).toMatchObject({ detail: "summary" });
  expect((await core.discover({ detail: "full" })).structuredContent).toMatchObject({
    operations: expect.any(Array),
  });
  const listedCore = (await core.client.listTools()).tools.map(({ name }) => name);
  expect(listedCore).toContain("diagram_resolve_view");
  expect(listedCore).not.toContain("diagram_export_svg");
  expect((await core.discover({ intent: "export a saved view" })).structuredContent).toMatchObject({
    status: "blocked",
    recommendedTools: ["diagram_resolve_view"],
    blockedBy: expect.arrayContaining([
      expect.objectContaining({ tool: "diagram_get_svg_capabilities", kind: "catalog" }),
      expect.objectContaining({ tool: "diagram_export_svg", kind: "catalog" }),
    ]),
  });
  expect((await core.discover({ subsystem: "diagrams" })).structuredContent).toMatchObject({
    status: "browse",
    supportedIntents: expect.arrayContaining([
      expect.objectContaining({ intent: "export a saved view", available: false }),
    ]),
  });
  const combined = await connect({ toolCatalog: "management,minimal" });
  expect((await combined.discover()).structuredContent).toMatchObject({
    detail: "summary",
    toolCatalog: "minimal,management",
  });
  expect((await combined.discover({ intent: "complete a task" })).structuredContent).toMatchObject({
    status: "blocked",
    recommendedTools: ["tasks_get", "tasks_ready"],
    blockedBy: expect.arrayContaining([
      expect.objectContaining({ tool: "tasks_transition", kind: "catalog" }),
    ]),
  });
});

test("recommend batch object reads in full and minimal but not core", async () => {
  const connect = await fixture();
  for (const toolCatalog of ["full", "minimal", "core"] as const) {
    const { discover } = await connect({ toolCatalog });
    const available = toolCatalog !== "core";
    const batch = await discover({
      intent: toolCatalog === "minimal" ? "batch get objects" : "read multiple objects",
    });
    expect(batch.structuredContent).toMatchObject({
      intent: "read multiple objects",
      status: available ? "routed" : "blocked",
      recommendedTools: available ? ["objects_get_many"] : [],
    });
    expect((await discover({ detail: "summary" })).structuredContent).toMatchObject({
      entryPoints: {
        [available ? "available" : "unavailable"]: expect.arrayContaining(["objects_get_many"]),
      },
    });
  }
  const connectQualified = await fixture({ schemas: false });
  const qualifiedOnly = await connectQualified({ toolCatalog: "minimal", diagram });
  const qualified = await qualifiedOnly.discover({ intent: "read objects by id" });
  expect(qualified.structuredContent).toMatchObject({
    status: "routed",
    recommendedTools: ["objects_get_many"],
  });
});

test("do not recommend native tools without the required schemas", async () => {
  const { discover } = await (await fixture({ schemas: false }))();
  expect((await discover({ intent: "finish a task" })).structuredContent).toMatchObject({
    status: "blocked",
    recommendedTools: [],
    blockedBy: expect.arrayContaining([
      expect.objectContaining({ tool: "tasks_get", kind: "not_mounted" }),
    ]),
  });
  expect((await discover({ intent: "read an object" })).structuredContent).toMatchObject({
    status: "blocked",
    recommendedTools: [],
    blockedBy: [expect.objectContaining({ tool: "objects_get", kind: "not_mounted" })],
  });
  expect((await discover({ intent: "read multiple objects" })).structuredContent).toMatchObject({
    status: "blocked",
    recommendedTools: [],
    blockedBy: [expect.objectContaining({ tool: "objects_get_many", kind: "not_mounted" })],
  });
});

test.each([
  [true, false, "profile"],
  [false, true, "runtime"],
] as const)(
  "separates profile and runtime blockers from independent files (strict=%s, starting=%s)",
  async (strict, starting, kind) => {
    const connect = await fixture({ strict, starting, files: true });
    const { discover } = await connect();
    const blockedBy = expect.arrayContaining([
      expect.objectContaining({
        tool: "tasks_transition",
        kind,
        reason: expect.not.stringMatching(/(?:catalog|development|full)/),
      }),
    ]);
    const native = (await discover({ intent: "complete a task" })).structuredContent;
    expect(native).toMatchObject({
      status: "blocked",
      recommendedTools: ["tasks_get", "tasks_ready"],
      blockedBy,
    });
    const core = await connect({ toolCatalog: "core" });
    expect((await core.discover({ intent: "complete a task" })).structuredContent).toMatchObject({
      status: "blocked",
      blockedBy,
    });
    for (const [intent, tool] of [
      ["create file memory", "memory_files_create"],
      ["create a progress log", "progress_files_create"],
    ]) {
      const file = (await discover({ intent })).structuredContent;
      if (strict) {
        expect(file).toMatchObject({
          status: "blocked",
          recommendedTools: [],
          blockedBy: [expect.objectContaining({ tool, kind: "profile" })],
        });
      } else {
        expect(file).toMatchObject({ status: "routed", recommendedTools: [tool] });
      }
    }
  },
);

test("browse and deprecated alias retain explicit bounds and replacement metadata", async () => {
  const { discover } = await (await fixture())();
  const options = { detail: "recommended" };
  const alias = (await discover(options, "structree_capabilities")).structuredContent;
  expect(alias).toMatchObject({
    status: "browse",
    supportedIntents: expect.arrayContaining([
      expect.objectContaining({ intent: "complete a task", subsystem: "tasks" }),
    ]),
    deprecatedAlias: { name: "structree_capabilities", replacement: "dot_local_capabilities" },
  });
  expect(alias).not.toHaveProperty("operations");
  expect(
    (await discover({ detail: "summary" }, "structree_capabilities")).structuredContent,
  ).toMatchObject({ detail: "summary" });
  expect(
    (await discover({ intent: "complete a task" }, "structree_capabilities")).structuredContent,
  ).toMatchObject({
    recommendedTools: ["tasks_get", "tasks_checklist", "tasks_ready", "tasks_transition"],
    constraints: expect.arrayContaining([expect.stringMatching(/evidence/i)]),
    deprecatedAlias: { replacement: "dot_local_capabilities" },
  });
  const browse = await discover({ ...options, maxBytes: 1024 });
  expect(mcpResultBytes(browse)).toBeLessThanOrEqual(1024);
  expect(browse.structuredContent).toMatchObject({
    budget: { complete: false, omitted: { supportedIntents: expect.any(Number) } },
  });
  const route = await discover({ intent: "complete a task", maxBytes: 1024 });
  expect(mcpResultBytes(route)).toBeLessThanOrEqual(1024);
  expect(route.structuredContent).toMatchObject({
    error: { code: "RESPONSE_BUDGET_TOO_SMALL", details: { truncated: true } },
  });
});

test("reject malformed requests and non-recommended detail with routing input", async () => {
  const { discover } = await (await fixture())();
  for (const args of [
    { intent: 42 },
    { intent: "x".repeat(161) },
    { subsystem: [] },
    { intent: "   " },
    { maxBytes: 1023 },
  ]) {
    expect((await discover(args)).isError).toBe(true);
  }
  expect(
    (await discover({ intent: "complete a task", detail: "full" })).structuredContent,
  ).toMatchObject({ error: { code: "INVALID_INPUT" } });
});
