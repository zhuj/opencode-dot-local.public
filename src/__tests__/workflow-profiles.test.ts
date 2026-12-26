import { afterEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { createMcpHandler, InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { withChildTimeout } from "../../test/helpers/timing.ts";
import { lazyDiagramService } from "../app/diagram-host.ts";
import { defineConfig } from "../lib/config.ts";
import { FileStore } from "../lib/filesystem.ts";
import { effectMcpSchema } from "../lib/mcp-input.ts";
import { createSourceAccess, type SourceAccess } from "../lib/source-access/index.ts";
import type { ObjectFacade } from "../lib/types.ts";
import { isRecord } from "../lib/vault/read-data.ts";
import { createMaterializationServer } from "../materialization-server.ts";
import { createMcpServer } from "../mcp.ts";
import { coreDefinitions, createCoreRegistry } from "../registry.ts";
import {
  describeWorkflowCapabilities,
  describeWorkflowCapabilitySummary,
  registerWorkflowHostFeatures,
} from "../subsystems/workflows/workflow-capabilities.ts";
import {
  createWorkflowRuntime,
  getWorkflowOperations,
  inheritWorkflowProfile,
  parseWorkflowProfile,
  registerWorkflowHostContext,
  resolveWorkflowConfig,
  type WorkflowProfile,
  workflowToolServer,
} from "../subsystems/workflows/workflow-profiles.ts";

const directories: string[] = [];
const runtimes: SourceAccess[] = [];
const cli = path.resolve(import.meta.dir, "../cli.ts");

afterEach(async () => {
  await Promise.all(runtimes.splice(0).map((runtime) => runtime.close()));
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true })));
});

function project(id = "profile-example") {
  return {
    id,
    name: id,
    title: "Profile example",
    description: "Source-only workflow inspection",
    createdAt: new Date("2026-11-06T12:00:00.000Z"),
    updatedAt: new Date("2026-11-06T12:00:00.000Z"),
    retiredAt: null,
    tags: {},
    metadata: {},
    relations: { partOf: null },
  };
}

async function fixture() {
  const directory = await mkdtemp(path.join(tmpdir(), "structree-profiles-"));
  directories.push(directory);
  const config = defineConfig(
    {
      root: "objects",
      sqlite: { driver: "bun", path: "existing-cache/index.sqlite" },
      embeddings: { provider: "onnx", cacheDir: "existing-model-cache", localFilesOnly: false },
      sync: { watch: false, rescanIntervalMs: 0 },
      writes: { checksumGuard: false },
    },
    directory,
  );
  for (const definition of coreDefinitions)
    await mkdir(path.join(config.root, definition.directory), { recursive: true });
  const store = new FileStore(createCoreRegistry(), config, { access: "read-only" });
  const source = store.serialize("project", project(), "Retain this source path and body.\n");
  await writeFile(path.join(config.root, "projects/noncanonical-name.md"), source.raw);
  for (const subdirectory of ["existing-cache", "existing-model-cache", "generated"])
    await mkdir(path.join(directory, subdirectory));
  await writeFile(path.join(directory, "existing-cache/index.sqlite"), "Existing cache sentinel\n");
  await writeFile(
    path.join(directory, "existing-model-cache/model.bin"),
    new Uint8Array([0, 255, 1]),
  );
  await writeFile(path.join(directory, "generated/snapshot.json"), '{"preserve":true}\n');
  const configFile = path.join(directory, "config.json");
  await writeFile(configFile, `${JSON.stringify(config, null, 2)}\n`);
  return { directory, config, configFile };
}

async function fingerprint(directory: string): Promise<Readonly<Record<string, string>>> {
  const entries: Record<string, string> = {};
  const visit = async (current: string) => {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const filename = path.join(current, entry.name);
      const relative = path.relative(directory, filename);
      if (entry.isDirectory()) {
        entries[relative] = "directory";
        await visit(filename);
      } else {
        entries[relative] = createHash("sha256")
          .update(await readFile(filename))
          .digest("hex");
      }
    }
  };
  await visit(directory);
  return entries;
}

async function strictRuntime(config: ReturnType<typeof defineConfig>) {
  const runtime = await createWorkflowRuntime({
    config,
    definitions: coreDefinitions,
    profile: "strict-read-only",
  });
  runtimes.push(runtime);
  return runtime;
}

describe("workflow profile contracts", () => {
  test("strict startup and reads preserve sources, index, artifacts, model cache and configuration", async () => {
    const { directory, config } = await fixture();
    const before = await fingerprint(directory);
    const runtime = await strictRuntime(config);

    expect(runtime.readiness()).toEqual({ state: "idle" });
    expect((await runtime.get("project", "profile-example")).path).toBe(
      "projects/noncanonical-name.md",
    );
    expect((await runtime.list("project")).objects).toHaveLength(1);
    const result = await runtime.search({ query: "inspection", types: ["project"] });
    expect(result).toMatchObject({ mode: "source", requestedMode: "fulltext" });
    expect(result.hits).toHaveLength(1);
    const capability = describeWorkflowCapabilities(runtime);
    expect(capability).toMatchObject({
      version: 1,
      profile: "strict-read-only",
      sideEffects: {
        sourceMutation: false,
        startupSourceReconciliation: "no-source-renames",
        derivedStateWrites: false,
        modelDownloads: false,
        inference: false,
      },
      sourceLocations: { root: config.root, index: config.sqlite.path },
      concurrency: { expectedChecksums: "enforced", sourceWritesAvailable: false },
    });
    expect(JSON.stringify(capability)).toContain("sha256:");
    await runtime.close();
    expect(await fingerprint(directory)).toEqual(before);
  });

  test("strict operations reject writes and unsupported retrieval without downgrading", async () => {
    const { directory, config } = await fixture();
    const runtime = await strictRuntime(config);
    const before = await fingerprint(directory);
    const stored = await runtime.get("project", "profile-example");
    await expect(runtime.create("project", project("new"))).rejects.toMatchObject({
      code: "READ_ONLY",
    });
    await expect(
      runtime.update("project", "profile-example", project(), "changed", stored.checksum),
    ).rejects.toMatchObject({ code: "READ_ONLY" });
    await expect(
      runtime.delete("project", "profile-example", stored.checksum),
    ).rejects.toMatchObject({
      code: "READ_ONLY",
    });
    await expect(runtime.resync()).rejects.toMatchObject({ code: "READ_ONLY" });
    for (const mode of ["semantic", "hybrid"] as const)
      await expect(runtime.search({ query: "inspection", mode })).rejects.toMatchObject({
        code: "PROFILE_OPERATION_UNAVAILABLE",
      });
    await expect(
      runtime.relations({ type: "project", id: "profile-example" }),
    ).rejects.toMatchObject({
      code: "CAPABILITY_UNAVAILABLE",
    });
    expect(await fingerprint(directory)).toEqual(before);
  });

  test("capture and planning enforce guards in memory without rewriting the selected config", async () => {
    const { directory, config } = await fixture();
    const before = await fingerprint(directory);
    for (const profile of ["ordinary-capture", "planning"] as const) {
      const selected = resolveWorkflowConfig(config, profile);
      expect(selected.writes.checksumGuard).toBe(true);
      expect(selected.embeddings).toEqual(config.embeddings);
      expect(Object.isFrozen(selected)).toBe(true);
    }
    expect(config.writes.checksumGuard).toBe(false);
    expect(await fingerprint(directory)).toEqual(before);
  });

  test("an unknown profile fails before opening or creating a source root", async () => {
    const { directory, config } = await fixture();
    const before = await fingerprint(directory);
    expect(() => parseWorkflowProfile("silent-fallback")).toThrow("Unsupported workflow profile");
    await expect(
      createWorkflowRuntime({
        profile: "silent-fallback" as WorkflowProfile,
        config: { ...config, root: path.join(directory, "missing-root") },
        definitions: coreDefinitions,
      }),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_PROFILE" });
    expect(await fingerprint(directory)).toEqual(before);
  });

  test("a minimal host reports unknown policy and unavailable profile negotiation explicitly", async () => {
    const { config } = await fixture();
    const source = await createSourceAccess({ config, definitions: coreDefinitions });
    runtimes.push(source);
    const { config: _configuration, ...minimal } = source;
    const report = describeWorkflowCapabilities(minimal);
    expect(report).toMatchObject({
      profile: "unknown",
      profiles: { supported: [] },
      concurrency: { expectedChecksums: "unknown" },
      sideEffects: { derivedStateWrites: "unknown", modelDownloads: "unknown" },
    });
    expect(report.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "HOST_PROFILE_UNKNOWN" }),
        expect.objectContaining({ code: "CONCURRENCY_POLICY_UNKNOWN" }),
      ]),
    );
  });

  test("guard proxies retain host policy, later operation inventory and optional host features", async () => {
    const { config } = await fixture();
    const source = await strictRuntime(config);
    const guarded = new Proxy(source, {}) as ObjectFacade;
    inheritWorkflowProfile(source, guarded);
    registerWorkflowHostFeatures(guarded, { validation: true, sourceRepair: false });
    const server = new McpServer({ name: "profile-proxy", version: "1" });
    const policy = workflowToolServer(server, guarded);
    let ran = false;
    const registered = policy.registerTool(
      "host_mutation_without_annotation",
      { inputSchema: effectMcpSchema(Schema.Record(Schema.String, Schema.Never)) },
      async () => {
        ran = true;
        return { content: [] };
      },
    );
    expect(registered.enabled).toBe(false);
    expect(ran).toBe(false);
    expect(getWorkflowOperations(source)).toContainEqual(
      expect.objectContaining({ name: "host_mutation_without_annotation", available: false }),
    );
    expect(describeWorkflowCapabilities(source)).toMatchObject({
      profile: "strict-read-only",
      optionalHostFeatures: { validation: true, sourceRepair: false },
    });
    await server.close();
  });
});

describe("workflow profile MCP and CLI boundaries", () => {
  test.each(["starting", "failed", "unknown"])(
    "file writes stay callable when the native runtime is %s",
    async (state) => {
      const { directory, config } = await fixture();
      const startup = Promise.withResolvers<ObjectFacade>();
      const runtime = await createSourceAccess({
        config: {
          ...config,
          memoryFiles: { enabled: true },
          progressFiles: { enabled: true },
        } as typeof config,
        definitions: coreDefinitions,
        factory: () => startup.promise,
        passthroughSections: ["memoryFiles", "progressFiles"],
      });
      runtimes.push(runtime);
      registerWorkflowHostContext(runtime, { config, reconciliation: "projection" });
      if (state !== "starting") {
        startup.reject(new Error("Unavailable native fixture"));
        await expect(runtime.whenReady()).rejects.toMatchObject({
          code: "CAPABILITY_START_FAILED",
        });
      }
      if (state === "unknown") {
        runtime.status = () => {
          throw new Error("Unavailable native status");
        };
      }
      const handler = createMcpHandler(() =>
        createMcpServer(runtime, undefined, { projectRoot: directory }),
      );
      const client = new Client({ name: "file-writers", version: "1" });
      try {
        await client.connect(
          new StreamableHTTPClientTransport(new URL("http://profiles.test/mcp"), {
            fetch: (url, init) => handler.fetch(new Request(url, init)),
          }),
        );
        const operations = [
          { name: "memory_files_create", available: true },
          { name: "progress_files_create", available: true },
          { name: "objects_write", available: false, reason: expect.stringContaining(state) },
          { name: "objects_relations", available: false, reason: expect.stringContaining(state) },
        ].map((operation) => expect.objectContaining(operation));
        const full = await client.callTool({ name: "dot_local_capabilities", arguments: {} });
        expect(full.structuredContent).toMatchObject({
          optionalRuntime: state,
          concurrency: { sourceWritesAvailable: false },
          operations: expect.arrayContaining(operations),
        });
        const summary = await client.callTool({
          name: "dot_local_capabilities",
          arguments: { detail: "summary" },
        });
        expect(summary.structuredContent).toMatchObject({
          optionalRuntime: state,
          entryPoints: expect.arrayContaining(operations),
        });
        const memory = await client.callTool({
          name: "memory_files_create",
          arguments: {
            path: "lessons/independent",
            title: "Memory",
            summary: "Independent writer.",
          },
        });
        expect(memory.structuredContent).toMatchObject({ path: "lessons/independent.md" });
        const progress = await client.callTool({
          name: "progress_files_create",
          arguments: { path: "work/independent", title: "Progress" },
        });
        expect(progress.structuredContent).toMatchObject({ created: true });
        for (const [name, args] of [
          ["objects_relations", { type: "project", id: "profile-example" }],
          ["project_delete", { id: "profile-example", expectedChecksum: "0".repeat(64) }],
        ] as const) {
          const result = await client.callTool({ name, arguments: args });
          expect(result.structuredContent).toMatchObject({
            error: { code: "CAPABILITY_UNAVAILABLE" },
          });
        }
      } finally {
        if (state === "starting") startup.reject(new Error("Release pending fixture"));
        await client.close();
        await handler.close();
      }
    },
  );

  test.each(["starting", "failed"] as const)(
    "independent backend discovery agrees with callable host tools when native is %s",
    async (state) => {
      const { directory: projectRoot, config: fixtureConfig } = await fixture();
      const config = { ...fixtureConfig, embeddings: { provider: "disabled" } as const };
      const startup = Promise.withResolvers<ObjectFacade>();
      const runtime = await createSourceAccess({
        config,
        definitions: coreDefinitions,
        factory: () => startup.promise,
      });
      runtimes.push(runtime);
      registerWorkflowHostContext(runtime, { config, projectRoot, reconciliation: "projection" });
      if (state === "failed") {
        startup.reject(new Error("Unavailable native fixture"));
        await expect(runtime.whenReady()).rejects.toMatchObject({
          code: "CAPABILITY_START_FAILED",
        });
      }
      const diagram = lazyDiagramService({ config, projectRoot, facade: runtime });
      let openings = 0;
      const openDiagram = () => {
        openings++;
        return diagram.get();
      };
      const server = createMaterializationServer(runtime, config, undefined, openDiagram, {
        projectRoot,
      });
      server.registerTool("diagram_extension_write", {}, () => ({ content: [] }));
      const client = new Client({ name: "independent-backend-discovery", version: "1" });
      const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
      try {
        await server.connect(serverSide);
        await client.connect(clientSide);
        const capabilities = (args: Record<string, unknown>) =>
          client.callTool({ name: "dot_local_capabilities", arguments: args });
        const before = await fingerprint(projectRoot);
        const recommended = await capabilities({ intent: "edit a diagram" });
        const authoredRoute = await capabilities({ intent: "patch a qualified object" });
        const summary = await capabilities({ detail: "summary" });
        const full = await capabilities({ detail: "full" });
        expect(openings).toBe(0);
        const checked = await client.callTool({
          name: "objects_materialize",
          arguments: { check: true },
        });
        expect(checked.structuredContent).toMatchObject({
          valid: true,
          clean: false,
          published: false,
        });
        expect(await fingerprint(projectRoot)).toEqual(before);

        const sourceBefore = await fingerprint(config.root);
        const service = await diagram.get();
        const [model] = await service.listModels();
        if (!model) throw new Error("Expected a mounted model");
        const snapshot = await service.getModel(model.id);
        const prepared = await client.callTool({
          name: "diagram_preview_changes",
          arguments: {
            modelId: model.id,
            expectedRevision: snapshot.document.revision,
            expectedChecksum: snapshot.checksum,
            operations: [{ kind: "createView", viewId: "profile-review", name: "Profile review" }],
            prepare: true,
          },
        });
        expect(prepared.isError).not.toBe(true);
        const data = prepared.structuredContent;
        const preview = isRecord(data) ? data.preview : undefined;
        const changeSet =
          isRecord(preview) && preview.valid === true ? preview.changeSet : undefined;
        if (!isRecord(changeSet) || typeof changeSet.id !== "string")
          throw new Error("Expected a valid prepared view change");
        const applied = await client.callTool({
          name: "diagram_apply_changes",
          arguments: { modelId: model.id, changeSetId: changeSet.id, requestId: "profile-view" },
        });
        expect(applied.isError).not.toBe(true);
        expect(applied.structuredContent).toMatchObject({ receipt: { requestId: "profile-view" } });
        expect((await service.getModel(model.id)).document.views).toHaveProperty("profile-review");

        const native = await client.callTool({
          name: "objects_write",
          arguments: {
            type: "project",
            id: "profile-example",
            requestId: "profile-native",
            operation: "delete",
            expectedChecksum: "0".repeat(64),
          },
        });
        expect(native.structuredContent).toMatchObject({
          error: { code: "CAPABILITY_UNAVAILABLE" },
        });
        expect(await fingerprint(config.root)).toEqual(sourceBefore);

        const selected = {
          storageId: model.id,
          type: "node:archimate4:applicationComponent",
          id: "profile-component",
        };
        const created = await client.callTool({
          name: "archimate_create",
          arguments: {
            storageId: selected.storageId,
            type: selected.type,
            object: {
              id: selected.id,
              type: "archimate4:applicationComponent",
              label: "Profile component",
              properties: {},
              metadata: { team: "blue" },
            },
          },
        });
        expect(created.structuredContent).toMatchObject({ source: { id: selected.id } });
        const authored = isRecord(created.structuredContent) && created.structuredContent.source;
        if (!isRecord(authored) || typeof authored.checksum !== "string")
          throw new Error("Expected a checksum for the new authored source");
        const patched = await client.callTool({
          name: "archimate_patch",
          arguments: {
            ...selected,
            expectedChecksum: authored.checksum,
            patch: { label: "Updated component" },
          },
        });
        expect(patched.structuredContent).toMatchObject({
          source: { object: { label: "Updated component" } },
        });
        const current = isRecord(patched.structuredContent) && patched.structuredContent.source;
        if (!isRecord(current) || typeof current.checksum !== "string")
          throw new Error("Expected the current authored checksum");
        const generic = await client.callTool({
          name: "structree_patch",
          arguments: {
            ...selected,
            expectedChecksum: current.checksum,
            patch: { label: "Patched through Structree" },
          },
        });
        expect(generic.structuredContent).toMatchObject({
          source: { object: { label: "Patched through Structree" } },
        });
        const nativeSource = await runtime.get("project", "profile-example");
        const nativePatch = await client.callTool({
          name: "structree_patch",
          arguments: {
            storageId: model.id,
            type: "project",
            id: "profile-example",
            expectedChecksum: nativeSource.checksum,
            patch: { title: "Not published" },
          },
        });
        expect(nativePatch.structuredContent).toMatchObject({
          error: { code: "CAPABILITY_UNAVAILABLE" },
        });
        expect(await runtime.get("project", "profile-example")).toMatchObject({
          checksum: nativeSource.checksum,
        });

        const modelAfterPatch = await service.getModel(model.id);
        const view = { modelId: model.id, viewId: "profile-review" };
        const setSources = await client.callTool({
          name: "diagram_set_view_sources",
          arguments: {
            ...view,
            expectedRevision: modelAfterPatch.document.revision,
            expectedChecksum: modelAfterPatch.checksum,
            sources: [
              {
                id: "blue",
                nodeFilters: [
                  { field: "metadata", path: ["team"], operator: "equals", value: "blue" },
                ],
              },
            ],
          },
        });
        expect(setSources.isError).not.toBe(true);
        expect(setSources.structuredContent).toMatchObject({ counts: { sources: 1, nodes: 1 } });
        const refreshed = await client.callTool({
          name: "diagram_refresh_view_sources",
          arguments: view,
        });
        expect(refreshed.isError).not.toBe(true);
        expect(refreshed.structuredContent).toMatchObject({
          views: [{ viewId: view.viewId, sourceCount: 1, nodeCount: 1 }],
        });

        const fullData = full.structuredContent;
        const operations = isRecord(fullData) && fullData.operations;
        if (!Array.isArray(operations)) throw new Error("Expected full operation inventory");
        const classified = [
          "diagram_set_view_sources",
          "diagram_refresh_view_sources",
          "archimate_create",
          "archimate_patch",
          "structree_create",
          "structree_patch",
          "structree_delete",
          "structree_link",
          "diagram_create_source",
          "diagram_update_source",
          "diagram_delete_source",
          "diagram_planning_link",
        ];
        const advertised = new Map(
          operations.filter(isRecord).map(({ name, available }) => [name, available]),
        );
        expect(classified.filter((name) => advertised.get(name) !== true)).toEqual([]);
        expect(authoredRoute.structuredContent).toMatchObject({
          status: "routed",
          recommendedTools: ["structree_schema", "structree_get", "structree_patch"],
          constraints: expect.arrayContaining([expect.stringMatching(/native writer/)]),
        });
        const independent = [
          "diagram_preview_changes",
          "diagram_apply_changes",
          "diagram_set_view_sources",
          "diagram_refresh_view_sources",
          "objects_validate",
          "objects_materialize",
          "objects_doctor",
          "objects_repair_plan",
          "objects_repair_apply",
          "objects_repair_rollback",
        ];
        const available = independent.map((name) =>
          expect.objectContaining({ name, available: true }),
        );
        expect(full.structuredContent).toMatchObject({
          optionalRuntime: state,
          concurrency: { sourceWritesAvailable: false },
          operations: expect.arrayContaining([
            ...available,
            expect.objectContaining({ name: "diagram_create_model", available: true }),
            expect.objectContaining({ name: "diagram_flush_layout", available: true }),
            expect.objectContaining({ name: "objects_write", available: false }),
            expect.objectContaining({ name: "diagram_extension_write", available: false }),
            expect.objectContaining({ name: "diagram_planning_decide", available: false }),
            expect.objectContaining({ name: "diagram_planning_convert_apply", available: false }),
            expect.objectContaining({ name: "diagram_rebuild_index", available: false }),
          ]),
        });
        expect(summary.structuredContent).toMatchObject({
          optionalRuntime: state,
          entryPoints: expect.arrayContaining(available),
        });
        expect(recommended.structuredContent).toMatchObject({
          optionalRuntime: state,
          status: "routed",
          recommendedTools: [
            "diagram_get_model",
            "diagram_get_operation_schema",
            "diagram_preview_changes",
            "diagram_apply_changes",
          ],
          constraints: expect.arrayContaining([expect.stringMatching(/native source/)]),
        });

        const compact = createMaterializationServer(runtime, config, undefined, openDiagram, {
          projectRoot,
          toolCatalog: "minimal",
        });
        try {
          expect(describeWorkflowCapabilitySummary(runtime, compact)).toMatchObject({
            entryPoints: expect.arrayContaining(
              [
                "diagram_preview_changes",
                "diagram_apply_changes",
                "diagram_set_view_sources",
                "diagram_refresh_view_sources",
                "objects_materialize",
              ].map((name) =>
                expect.objectContaining({
                  name,
                  available: false,
                  reason: expect.stringContaining("catalog"),
                }),
              ),
            ),
          });
          expect(describeWorkflowCapabilities(runtime, compact)).toMatchObject({
            operations: expect.arrayContaining([
              expect.objectContaining({
                name: "archimate_create",
                available: false,
                reason: expect.stringContaining("catalog"),
              }),
            ]),
          });
        } finally {
          await compact.close();
        }
      } finally {
        if (state === "starting") startup.reject(new Error("Release pending fixture"));
        await client.close();
        await server.close();
        await diagram.close();
      }
    },
  );

  test("an explicit false file option cannot weaken the strict host profile", async () => {
    const { directory, config } = await fixture();
    const runtime = await createWorkflowRuntime({
      profile: "strict-read-only",
      config: {
        ...config,
        memoryFiles: { enabled: true },
        progressFiles: { enabled: true },
      } as typeof config,
      definitions: coreDefinitions,
      passthroughSections: ["memoryFiles", "progressFiles"],
    });
    runtimes.push(runtime);
    const before = await fingerprint(directory);
    const server = createMcpServer(
      runtime,
      { name: "strict-overrides", version: "1" },
      {
        projectRoot: directory,
        strictReadOnly: false,
      },
    );
    try {
      const operations = getWorkflowOperations(runtime, server);
      for (const name of ["memory_files_search", "memory_files_create", "progress_files_refresh"])
        expect(operations.find((operation) => operation.name === name)?.available).toBe(false);
      expect(describeWorkflowCapabilities(runtime, server)).toMatchObject({
        fileBackends: {
          memory: { sourceMutation: false, indexedSearch: false },
          progress: { readsMayCreateCache: false },
        },
      });
      expect(describeWorkflowCapabilitySummary(runtime, server)).toMatchObject({
        entryPoints: expect.arrayContaining(
          ["memory_files_create", "progress_files_create", "objects_relations"].map((name) =>
            expect.objectContaining({ name, available: false }),
          ),
        ),
      });
    } finally {
      await server.close();
    }
    expect(await fingerprint(directory)).toEqual(before);
  });

  test("strict MCP exposes the descriptor and read tools while disabling every mutating tool", async () => {
    const { directory, config } = await fixture();
    const runtime = await strictRuntime(config);
    const before = await fingerprint(directory);
    const handler = createMcpHandler(() =>
      createMaterializationServer(runtime, config, undefined, async () => {
        throw new Error("Strict discovery must not open a model");
      }),
    );
    const client = new Client({ name: "profile-client", version: "1" });
    try {
      await client.connect(
        new StreamableHTTPClientTransport(new URL("http://profiles.test/mcp"), {
          fetch: (url, init) => handler.fetch(new Request(url, init)),
        }),
      );
      const tools = (await client.listTools()).tools;
      expect(tools.some((tool) => tool.name === "structree_capabilities")).toBe(true);
      expect(tools.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true);
      for (const name of [
        "project_create",
        "progress_update",
        "objects_materialize",
        "objects_relations",
        "diagram_preview_changes",
        "diagram_apply_changes",
        "diagram_set_view_sources",
        "diagram_refresh_view_sources",
        "archimate_create",
        "archimate_patch",
        "structree_patch",
      ])
        expect(tools.map((tool) => tool.name)).not.toContain(name);
      expect(tools.some((tool) => tool.name.includes("repair"))).toBe(false);
      const descriptor = await client.callTool({ name: "structree_capabilities", arguments: {} });
      expect(descriptor.structuredContent).toMatchObject({
        profile: "strict-read-only",
        optionalHostFeatures: { validation: true, materialization: false, sourceRepair: false },
        retrieval: {
          sourceTrace: { available: true },
          indexedRelations: { available: false },
          listPagination: { mode: "snapshot-cursor" },
        },
        concurrency: {
          perOperation: {
            ordinaryTypeUpdateDelete: { expectedChecksums: "enforced" },
            objects_write: { available: false, replaceDeleteExpectedChecksums: "always-enforced" },
          },
        },
      });
      expect(descriptor.structuredContent).toMatchObject({
        operations: expect.arrayContaining([
          expect.objectContaining({
            name: "objects_materialize",
            available: false,
            reason: expect.stringContaining("strict-read-only"),
          }),
          expect.objectContaining({ name: "structree_capabilities", available: true }),
        ]),
      });
      expect(
        (await client.callTool({ name: "project_get", arguments: { id: "profile-example" } }))
          .isError,
      ).not.toBe(true);
      expect((await client.callTool({ name: "objects_validate", arguments: {} })).isError).not.toBe(
        true,
      );
      expect((await client.callTool({ name: "objects_doctor", arguments: {} })).isError).not.toBe(
        true,
      );
      await expect(
        client.callTool({
          name: "project_delete",
          arguments: { id: "profile-example", expectedChecksum: "invalid" },
        }),
      ).rejects.toThrow();
    } finally {
      await client.close();
      await handler.close();
    }
    expect(await fingerprint(directory)).toEqual(before);
  });

  test("strict CLI serve never creates local state, lock sidecars, indexes or models", async () => {
    const { directory, configFile } = await fixture();
    const before = await fingerprint(directory);
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--config", configFile, "--profile", "strict-read-only"],
      cwd: directory,
      stderr: "pipe",
    });
    const client = new Client({ name: "strict-cli", version: "1" });
    try {
      await client.connect(transport);
      expect(
        (await client.callTool({ name: "project_get", arguments: { id: "profile-example" } }))
          .isError,
      ).not.toBe(true);
      expect(
        (await client.callTool({ name: "structree_capabilities", arguments: {} }))
          .structuredContent,
      ).toHaveProperty("profile", "strict-read-only");
    } finally {
      await client.close();
      await transport.close();
    }
    expect(await fingerprint(directory)).toEqual(before);
  }, 15_000);

  test("invalid and incompatible CLI profiles fail before config or source side effects", async () => {
    const { directory, configFile } = await fixture();
    const before = await fingerprint(directory);
    for (const args of [
      ["serve", "--profile", "unknown", "--config", configFile],
      ["sync", "--profile", "strict-read-only", "--config", configFile],
    ]) {
      const child = Bun.spawn([process.execPath, cli, ...args], {
        cwd: directory,
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      });
      const timeout = withChildTimeout(child, 8_000);
      try {
        const [code, stdout, stderr] = await Promise.all([
          child.exited,
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
        ]);
        expect(code).toBe(1);
        expect(stdout).toBe("");
        expect(stderr).toContain("profile");
      } finally {
        timeout.clear();
        child.kill("SIGKILL");
        await child.exited;
      }
    }
    expect(await fingerprint(directory)).toEqual(before);
  });
});

test("core catalog is fixed, compact and independent from read-only permissions", async () => {
  const { directory, config } = await fixture();
  const runtime = await strictRuntime(config);
  const before = await fingerprint(directory);
  const handler = createMcpHandler(() =>
    createMaterializationServer(runtime, config, undefined, undefined, {
      projectRoot: directory,
      toolCatalog: "core",
    }),
  );
  const client = new Client({ name: "core-client", version: "1" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL("http://profiles.test/mcp"), {
        fetch: (url, init) => handler.fetch(new Request(url, init)),
      }),
    );
    const names = (await client.listTools()).tools.map((tool) => tool.name);
    expect(names.length).toBeLessThan(40);
    expect(names).toContain("objects_get");
    expect(names).toContain("objects_list");
    expect(names).not.toContain("structree_capabilities");
    expect(names).not.toContain("objects_write");
    expect(names).toContain("intent_preview");
    expect(names).not.toContain("intent_apply");
    expect(names).not.toContain("project_create");
    const summary = await client.callTool({
      name: "dot_local_capabilities",
      arguments: { maxBytes: 8192 },
    });
    expect(summary.isError).not.toBe(true);
    expect(summary.structuredContent).toMatchObject({
      version: 2,
      detail: "summary",
      profile: "strict-read-only",
      toolCatalog: "core",
      permissions: { catalogGrantsPermissions: false },
      tools: { advertised: names.length, modelExposure: "host-controlled" },
    });
    expect(Buffer.byteLength(JSON.stringify(summary))).toBeLessThanOrEqual(8192);
    const read = await client.callTool({
      name: "objects_get",
      arguments: { type: "project", id: "profile-example", includeBody: false },
    });
    expect(read.structuredContent).toMatchObject({
      object: { id: "profile-example" },
      checksum: expect.any(String),
    });
    expect(read.structuredContent).not.toHaveProperty("body");
    const listed = await client.callTool({
      name: "objects_list",
      arguments: { type: "project", limit: 1 },
    });
    expect(listed.structuredContent).toMatchObject({
      objects: [
        expect.objectContaining({ object: expect.objectContaining({ id: "profile-example" }) }),
      ],
    });
    expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual(names);
  } finally {
    await client.close();
  }
  expect(await fingerprint(directory)).toEqual(before);
});
