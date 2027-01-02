import { expect, test } from "bun:test";
import path from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, type McpServer } from "@modelcontextprotocol/server";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { createPrivateReceiptScope, withTmpDir } from "../../test/helpers/write-receipt-fixture.ts";
import { lazyDiagramService } from "../app/diagram-host.ts";
import { runEditor } from "../editor-cli.ts";
import { createFramework } from "../framework.ts";
import { createMaterializationServer } from "../materialization-server.ts";
import { coreDefinitions } from "../registry.ts";
import { runRuntimeCli } from "../runtime-cli.ts";
import {
  CORE_TOOL_NAMES,
  catalogExposes,
  catalogsForTool,
  getToolCatalog,
  parseToolCatalog,
  registerToolCatalog,
} from "../subsystems/workflows/tool-catalog.ts";
import {
  createWorkflowRuntime,
  workflowToolServer,
} from "../subsystems/workflows/workflow-profiles.ts";

async function withClient<T>(server: McpServer, run: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ name: "tool-catalog-test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    return await run(client);
  } finally {
    await client.close();
    await server.close();
  }
}

async function toolNames(client: Client): Promise<string[]> {
  return (await client.listTools()).tools.map((tool) => tool.name).sort();
}

test("catalog selections are canonical, deduplicated unions", () => {
  expect(parseToolCatalog(" modeling,knowledge,development,modeling ")).toBe(
    "knowledge,development,modeling",
  );
  expect(parseToolCatalog("minimal,minimal")).toBe("minimal");
  expect(parseToolCatalog("full,full")).toBe("full");
  expect(parseToolCatalog("core,knowledge")).toBe("core,knowledge");
});

test("catalog lookup reports exact compact membership without implying availability", () => {
  expect(catalogsForTool("dot_local_capabilities")).toHaveLength(7);
  expect(catalogsForTool("diagram_get_change_receipt")).toEqual(["core", "modeling"]);
  expect(catalogsForTool("diagram_get_change_receipt_extra")).toEqual([]);
});

test("catalog parsing rejects malformed, unrecognized and excessive inputs with CONFIG", () => {
  for (const value of [
    undefined,
    ["core"],
    "",
    " ",
    "Core",
    "toString",
    "minimal,",
    ",minimal",
    "minimal,,core",
    "core,unknown",
    "full,minimal",
    "core,full",
    Array<string>(17).fill("core").join(","),
    `core${" ".repeat(256)}`,
  ]) {
    expect(() => parseToolCatalog(value)).toThrow(expect.objectContaining({ code: "CONFIG" }));
  }
});

test("serve and editor MCP reject malformed catalog input before starting their hosts", async () => {
  await expect(runRuntimeCli(["serve", "--tool-catalog", ""])).rejects.toMatchObject({
    code: "CONFIG",
  });
  await expect(runEditor(["--mcp", "--tool-catalog", "core,"])).rejects.toMatchObject({
    code: "CONFIG",
  });
});

const selections = [
  ["minimal", 13, ["context_bundle", "objects_get_many", "semantic_catalog"]],
  ["knowledge", 30, ["memory_recall", "memory_files_search", "read_graph", "semantic_query"]],
  ["development", 45, ["structree_schema", "intent_apply", "tasks_update", "change_inspect"]],
  [
    "modeling",
    50,
    [
      "archimate_get",
      "archimate_patch",
      "diagram_get_model",
      "diagram_preview_changes",
      "diagram_apply_changes",
      "diagram_get_prepared_change",
      "diagram_get_change_receipt",
    ],
  ],
  [
    "management",
    39,
    [
      "safe_record_observation",
      "diagram_estimation_calculate",
      "diagram_planning_decide",
      "tasks_ready",
    ],
  ],
  ["maintenance", 23, ["objects_doctor", "objects_history", "objects_repair_rollback"]],
] as const;

async function exerciseCatalogs(directory: string) {
  await createPrivateReceiptScope(path.join(directory, "objects"));
  const fileAdapters = {
    memoryFiles: { enabled: true, embeddings: false },
    progressFiles: { enabled: true, embeddings: false },
  };
  const framework = await createFramework({
    baseDirectory: directory,
    config: {
      root: "objects",
      sqlite: { path: "cache/index.sqlite", driver: "bun" },
      embeddings: { provider: "disabled" },
      sync: { watch: false, rescanIntervalMs: 0 },
      writes: { checksumGuard: true },
      ...fileAdapters,
    },
  });
  const diagram = lazyDiagramService({
    projectRoot: directory,
    config: framework.config,
    facade: framework,
  });
  const compose = (catalog?: string) =>
    createMaterializationServer(framework, framework.config, undefined, diagram.get, {
      projectRoot: directory,
      ...(catalog === undefined ? {} : { toolCatalog: parseToolCatalog(catalog) }),
    });
  try {
    const full = compose();
    expect(getToolCatalog(full)).toBe("full");
    const fullNames = await withClient(full, async (client) => {
      await expect(
        client.callTool({ name: "safe_observation_update", arguments: {} }),
      ).rejects.toThrow(/disabled|not found/);
      return toolNames(client);
    });
    expect(fullNames).toContain("project_create");
    expect(fullNames).toContain("objects_get_write_receipt");
    expect(fullNames).not.toContain("safe_observation_update");
    expect(await withClient(compose("full"), toolNames)).toEqual(fullNames);
    const core = await withClient(compose("core"), toolNames);
    expect(CORE_TOOL_NAMES.size).toBe(61);
    expect(core).toEqual([...CORE_TOOL_NAMES].sort());
    expect(core).toContain("objects_get_write_receipt");
    expect(core).not.toContain("objects_get_many");

    const actual = new Map<string, string[]>();
    for (const [selection, count, examples] of selections) {
      const server = compose(selection);
      const names = await withClient(server, async (client) => {
        const { tools } = await client.listTools();
        if (selection === "minimal") {
          expect(tools.filter((tool) => tool.annotations?.readOnlyHint !== true)).toEqual([]);
        }
        return tools.map((tool) => tool.name).sort();
      });
      actual.set(selection, names);
      expect(names, selection).toEqual(fullNames.filter((name) => catalogExposes(server, name)));
      expect(names, selection).toHaveLength(count);
      expect(names, selection).toContain("dot_local_capabilities");
      expect(names, selection).not.toContain("project_create");
      for (const name of examples) expect(names, selection).toContain(name);
    }

    const union = new Set([...core, ...(actual.get("maintenance") ?? [])]);
    expect(await withClient(compose("maintenance,core,maintenance"), toolNames)).toEqual(
      [...union].sort(),
    );
  } finally {
    await diagram.close();
    await framework.close();
  }
}

test("real MCP host registers curated tools, preserves core and defaults to full", async () => {
  await withTmpDir("tool-catalog-", exerciseCatalogs);
}, 20_000);

test("a catalog is fixed per real server and excludes unlisted host extensions", async () => {
  const { framework, directory, close } = await workflowFixture();
  try {
    const minimal = parseToolCatalog("minimal");
    const selection = parseToolCatalog("knowledge,minimal");
    const server = createMaterializationServer(framework, framework.config, undefined, undefined, {
      projectRoot: directory,
      toolCatalog: selection,
    });
    const other = createMaterializationServer(framework, framework.config, undefined, undefined, {
      projectRoot: directory,
      toolCatalog: minimal,
    });
    registerToolCatalog(server, parseToolCatalog("minimal,knowledge,knowledge"));
    expect(() => registerToolCatalog(server, minimal)).toThrow(
      expect.objectContaining({ code: "CONFIG" }),
    );
    const extension = "memory_host_extension";
    workflowToolServer(server, framework).registerTool(
      extension,
      { annotations: { readOnlyHint: true } },
      () => ({ content: [] }),
    );
    await withClient(server, async (client) => {
      expect(await toolNames(client)).toContain("memory_recall");
      await expect(client.callTool({ name: extension, arguments: {} })).rejects.toThrow(
        /disabled|not found/,
      );
    });
    await withClient(other, async (client) => {
      expect(await toolNames(client)).not.toContain("memory_recall");
      await expect(client.callTool({ name: "memory_recall", arguments: {} })).rejects.toThrow(
        /disabled|not found/,
      );
    });
  } finally {
    await close();
  }
});

test("strict-read-only remains independent of catalog exposure", async () => {
  const { framework, directory, close } = await workflowFixture();
  try {
    const runtime = await createWorkflowRuntime({
      config: framework.config,
      definitions: coreDefinitions,
      profile: "strict-read-only",
    });
    try {
      const server = createMaterializationServer(runtime, framework.config, undefined, undefined, {
        projectRoot: directory,
        toolCatalog: parseToolCatalog("management,development,maintenance"),
      });
      expect(catalogExposes(server, "tasks_update")).toBe(true);
      await withClient(server, async (client) => {
        const { tools } = await client.listTools();
        expect(tools.map((tool) => tool.name)).toContain("safe_context");
        expect(tools.filter((tool) => tool.annotations?.readOnlyHint !== true)).toEqual([]);
        await expect(client.callTool({ name: "tasks_update", arguments: {} })).rejects.toThrow(
          /disabled|not found/,
        );
      });
    } finally {
      await runtime.close();
    }
  } finally {
    await close();
  }
});
