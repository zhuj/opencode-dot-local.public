import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import * as application from "@local/object-mcp";
import * as publicSchemas from "@local/object-mcp/schemas";
import { expectSemanticReadTools } from "../../test/helpers/mcp-inventory.ts";
import { withObjectFieldsClient } from "../../test/helpers/object-fields-fixture.ts";
import { coreDefinitions, createCoreRegistry } from "../registry.ts";

const sourceRoot = path.resolve(import.meta.dir, "..");
const concreteSchemas = [
  "adr",
  "contract",
  "entity",
  "experiment",
  "feature",
  "interface",
  "project",
  "prr",
  "scenario",
  "test-objects",
];

async function sources(directory: string): Promise<readonly string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  return (
    await Promise.all(
      entries.map((entry) => {
        const filename = path.join(directory, entry.name);
        return entry.isDirectory()
          ? entry.name === "__tests__"
            ? []
            : sources(filename)
          : filename.endsWith(".ts")
            ? [filename]
            : [];
      }),
    )
  ).flat();
}

test("root modules compose domains rather than owning Structree definitions or tool policy", async () => {
  const registry = await readFile(path.join(sourceRoot, "registry.ts"), "utf8");
  expect(registry).toContain('"./subsystems/index.ts"');
  expect(registry).not.toMatch(/\b(?:RELATIONS|ProjectSchema|ADRSchema|Schema\.Struct)\b/u);
  const mcp = await readFile(path.join(sourceRoot, "mcp.ts"), "utf8");
  expect(mcp).toContain('"./subsystems/index.ts"');
  expect(mcp).toContain('"./session-context.ts"');
  expect(mcp).not.toContain('"./object-fields/mcp.ts"');
  const subsystems = await readFile(path.join(sourceRoot, "subsystems", "index.ts"), "utf8");
  expect(subsystems).toContain('"./structree/index.ts"');
  expect(subsystems).toContain('"./memory/index.ts"');
  expect(subsystems).toContain('"./progress/index.ts"');
  expect(subsystems).toContain('"./safe/index.ts"');
  expect(subsystems).toContain('"./knowledge-graph/index.ts"');
  expect(subsystems).toContain('"./workflows/workflow-capabilities.ts"');
  expect(subsystems).not.toContain("MemorySchema");
  expect(await readdir(path.join(sourceRoot, "subsystems"))).toEqual(
    expect.arrayContaining([
      "index.ts",
      "types.ts",
      "structree",
      "memory",
      "progress",
      "workflows",
      "safe",
      "knowledge-graph",
    ]),
  );
  expect(await readdir(path.join(sourceRoot, "schemas"))).toEqual(["index.ts"]);
  expect(
    (await readdir(path.join(sourceRoot, "subsystems", "structree", "schemas"))).sort(),
  ).toEqual([...concreteSchemas, "decision", "index"].map((name) => `${name}.ts`).sort());
});

test("memory, progress, Structree and common fields have independent canonical dependency owners", async () => {
  const commonFiles = [
    ...(await sources(path.join(sourceRoot, "object-fields"))),
    ...(await sources(path.join(sourceRoot, "subsystems", "base"))),
    path.join(sourceRoot, "base-schema.ts"),
  ];
  const domains = [
    {
      directory: "memory",
      forbidden: [
        "structree",
        "progress",
        "workflows",
        "schemas",
        "registry",
        "mcp",
        "index",
        "session-context",
      ],
    },
    {
      directory: "structree",
      forbidden: [
        "memory",
        "progress",
        "workflows",
        "schemas",
        "registry",
        "mcp",
        "index",
        "session-context",
      ],
    },
    {
      // Progress legitimately depends on workflows contracts (as before the move)
      // and on the structree project identity its queue definitions reference.
      directory: "progress",
      forbidden: ["memory", "schemas", "registry", "mcp", "index", "session-context"],
    },
    {
      // The progress-files adapter owns no schema definitions and never imports domains.
      directory: "progress/files",
      forbidden: [
        "memory",
        "structree",
        "progress",
        "workflows",
        "schemas",
        "registry",
        "mcp",
        "index",
        "session-context",
      ],
    },
  ];
  for (const { directory, forbidden } of domains) {
    for (const filename of await sources(path.join(sourceRoot, "subsystems", directory))) {
      const text = await readFile(filename, "utf8");
      for (const match of text.matchAll(
        /\b(?:from\s*|(?:import|require)\s*\(\s*|import\s*)["']([^"']+)["']/gu,
      )) {
        const specifier = match[1]!;
        expect(specifier).not.toBe("@local/object-mcp");
        expect(specifier).not.toBe("@local/object-mcp/schemas");
        if (!specifier.startsWith(".")) continue;
        const relative = path
          .relative(sourceRoot, path.resolve(path.dirname(filename), specifier))
          .replace(/\.ts$/u, "")
          .replace(/^subsystems\//u, "");
        if (relative.startsWith(`${directory}/`)) continue;
        expect(
          forbidden.some((owner) => relative === owner || relative.startsWith(`${owner}/`)),
          `${path.relative(sourceRoot, filename)} imports ${relative}`,
        ).toBe(false);
      }
    }
  }
  for (const filename of commonFiles) {
    const text = await readFile(filename, "utf8");
    expect(text).not.toMatch(
      /\b(?:ADRObjectFields|ADRObjectFieldsSchema|ObjectDecision|ObjectDecisionSchema|DecisionStatus|DecisionStatusSchema)\b/u,
    );
    expect(text).not.toMatch(/["'][^"']*(?:structree|memory|progress|schemas\/index)[^"']*["']/u);
  }
});

test("domain registries publish the PRR schema fingerprint and aggregate public exports", async () => {
  const structree = await import("../subsystems/structree/index.ts");
  const memory = await import("../subsystems/memory/index.ts");
  const progress = await import("../subsystems/progress/index.ts");
  const tasks = await import("../subsystems/progress/queue/index.ts");
  const safe = await import("../subsystems/safe/index.ts");
  const graph = await import("../subsystems/knowledge-graph/index.ts");
  const common = await import("../base-schema.ts");
  expect(structree.structreeDefinitions).toHaveLength(15);
  expect(coreDefinitions).toEqual([
    ...structree.structreeDefinitions,
    ...memory.memoryDefinitions,
    ...progress.progressDefinitions,
    ...safe.safeDefinitions,
  ]);
  expect(structree.createStructreeRegistry().definitions.map((d) => d.name)).toEqual(
    coreDefinitions.slice(0, 15).map((d) => d.name),
  );
  expect(application.createStructreeRegistry).toBe(structree.createStructreeRegistry);
  expect(application.registerStructreeTools).toBe(structree.registerStructreeTools);
  expect(publicSchemas.BaseObjectSchema).toBe(common.BaseObjectSchema);
  expect(publicSchemas.ProjectSchema).toBe(structree.ProjectSchema);
  expect(publicSchemas.PRRSchema).toBe(structree.PRRSchema);
  expect(publicSchemas.PRRIDSchema).toBe(structree.PRRIDSchema);
  expect(application.PRRSchema).toBe(structree.PRRSchema);
  expect(publicSchemas.ExperimentSchema).toBe(structree.ExperimentSchema);
  expect(publicSchemas.ExperimentRunSchema).toBe(structree.ExperimentRunSchema);
  expect(application.ExperimentRunSchema).toBe(structree.ExperimentRunSchema);
  expect(publicSchemas.ObjectDecisionSchema).toBe(structree.ObjectDecisionSchema);
  expect(publicSchemas.MemorySchema).toBe(memory.MemorySchema);
  expect(publicSchemas.WorkItemSchema).toBe(progress.WorkItemSchema);
  expect(application.progressDefinitions).toBe(progress.progressDefinitions);
  expect(application.registerProgressTools).toBe(progress.registerProgressTools);
  expect(application.resumeProgress).toBe(progress.resumeProgress);
  expect(publicSchemas.TaskQueueSchema).toBe(progress.TaskQueueSchema);
  expect(application.createTask).toBe(tasks.createTask);
  expect(application.taskQueueDefinition).toBe(progress.taskQueueDefinition);
  expect(safe.safeDefinitions).toHaveLength(11);
  expect(publicSchemas.SafePiSchema).toBe(safe.SafePiSchema);
  expect(publicSchemas.SafeObservationSchema).toBe(safe.SafeObservationSchema);
  expect(application.safeDefinitions).toBe(safe.safeDefinitions);
  expect(application.registerSafeTools).toBe(safe.registerSafeTools);
  expect(application.createSafeRegistry).toBe(safe.createSafeRegistry);
  expect(application.recordSafeObservation).toBe(safe.recordSafeObservation);
  expect(application.readSafeOutcomeHistory).toBe(safe.readSafeOutcomeHistory);
  expect(application.registerKnowledgeGraphTools).toBe(graph.registerKnowledgeGraphTools);
  const registry = createCoreRegistry();
  const encoded = coreDefinitions.map((definition) => ({
    ...definition,
    schema: registry.jsonSchema(definition.name),
  }));
  const intentFingerprint = createHash("sha256")
    .update(
      JSON.stringify(
        encoded.filter(
          (definition) =>
            ![
              "work_item",
              "task_queue",
              ...safe.safeDefinitions.map((entry) => entry.name),
            ].includes(definition.name),
        ),
      ),
    )
    .digest("hex");
  // Modeled work intent and typed view bindings deliberately change the aggregate schema.
  // Structree intent schemas and existing native source ownership remain unchanged.
  expect(intentFingerprint).toBe(
    "3022514deecd26f5e03638e2219276f740a403878e0ebeb163efa96cda9081e2",
  );
  const fingerprint = createHash("sha256").update(JSON.stringify(encoded)).digest("hex");
  expect(fingerprint).toBe("edf5ba95367372c9e6efca6cd8d019a116660915e98d07b92dc2cefc0919dfe1");
});

test("composed and domain-only application hosts preserve their tool inventories", async () => {
  const { structreeDefinitions } = await import("../subsystems/structree/index.ts");
  const { memoryDefinitions } = await import("../subsystems/memory/index.ts");
  const { progressDefinitions } = await import("../subsystems/progress/index.ts");
  for (const [definitions, count, hasMemory, hasProgress, hasSession, hasTrace] of [
    [coreDefinitions, 264, true, true, true, true],
    [structreeDefinitions, 113, false, false, false, true],
    [memoryDefinitions, 47, true, false, false, false],
    [progressDefinitions.filter((d) => d.name !== "task_queue"), 96, false, true, false, false],
    [
      [...memoryDefinitions, ...progressDefinitions.filter((d) => d.name !== "task_queue")],
      110,
      true,
      true,
      true,
      false,
    ],
  ] as const)
    await withObjectFieldsClient(async ({ client }) => {
      const names = (await client.listTools()).tools.map((tool) => tool.name);
      expect(names).toHaveLength(count);
      const hasProject = definitions.some((definition) => definition.name === "project");
      expect(names.includes("intent_preview")).toBe(hasProject);
      expect(names.includes("intent_apply")).toBe(hasProject);
      expect(names.includes("context_bundle")).toBe(hasProject || hasProgress);
      expect(names.includes("progress_projection")).toBe(hasProgress);
      expect(names.includes("progress_convert_preview")).toBe(hasProgress);
      expect(names.includes("progress_convert_apply")).toBe(hasProgress);
      expectSemanticReadTools(names);
      expect(names.filter((name) => name === "objects_get")).toHaveLength(1);
      expect(names.filter((name) => name === "objects_get_many")).toHaveLength(1);
      expect(names.filter((name) => name === "objects_list")).toHaveLength(1);
      expect(names.filter((name) => name === "objects_resolve_reference")).toHaveLength(1);
      expect(names.filter((name) => name === "objects_fields_get")).toHaveLength(1);
      expect(names.filter((name) => name === "objects_fields_update")).toHaveLength(1);
      expect(names.includes("memory_context")).toBe(hasMemory);
      expect(names.includes("memory_recall")).toBe(hasMemory);
      expect(names.includes("progress_resume")).toBe(hasProgress);
      expect(names.includes("session_context")).toBe(hasSession);
      expect(names.includes("objects_trace")).toBe(hasTrace);
      expect(names).toEqual(expect.arrayContaining(["read_graph", "open_nodes", "search_nodes"]));
    }, definitions);
});
