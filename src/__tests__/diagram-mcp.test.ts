import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { ModelCreatedProjectionError } from "#diagram/contracts.js";
import { createDocument } from "#diagram/domain.js";
import type { DotLocalRepositoryOptions } from "#diagram/dot-local/repository.js";
import { registerDiagramTools } from "#diagram/mcp.js";
import { ModelService } from "#diagram/service.js";
import { resolveViewGeneration } from "#diagram/view-evolution/state.js";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { mcpResultBytes } from "../lib/mcp-budget.ts";
import type { ObjectFacade } from "../lib/types.ts";
import { workflowToolServer } from "../subsystems/workflows/workflow-profiles.ts";

function unused(): never {
  throw new Error("Diagram tools must use the injected model service.");
}

function field(content: unknown, key: string): unknown {
  return content !== null && typeof content === "object" ? Reflect.get(content, key) : undefined;
}

function writeToken(content: unknown) {
  const revision = field(content, "revision");
  const checksum = field(content, "checksum");
  if (typeof revision !== "number" || typeof checksum !== "string")
    throw new Error("Expected the diagram revision and checksum.");
  return { revision, checksum };
}

const facade: ObjectFacade = {
  definitions: [],
  create: unused,
  get: unused,
  update: unused,
  delete: unused,
  list: unused,
  search: unused,
  relations: unused,
  resync: unused,
  status: unused,
  close: unused,
};

async function withMcp(
  diagram: () => Promise<ModelService>,
  run: (client: Client) => Promise<void>,
) {
  const client = new Client({ name: "diagram-tools-test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = serveStdio(
    () => {
      const mcp = new McpServer({ name: "diagram-test", version: "1" });
      registerDiagramTools(workflowToolServer(mcp, facade), facade, { diagram });
      return mcp;
    },
    { transport: serverTransport },
  );
  try {
    await client.connect(clientTransport);
    await run(client);
  } finally {
    await client.close();
    await server.close();
  }
}

async function withDiagramClient(
  run: (client: Client, modelId: string) => Promise<void>,
  options: Pick<DotLocalRepositoryOptions, "deferIndex"> = {},
) {
  const { DotLocalRepository } = await import("#diagram/dot-local/repository.js");
  const directory = await mkdtemp(join(tmpdir(), "dot-local-diagram-mcp-"));
  const repository = new DotLocalRepository([join(directory, "storage")], undefined, {
    indexIdleMs: 60_000,
    ...options,
  });
  const service = new ModelService(repository);
  try {
    const [model] = await service.listModels();
    if (model === undefined) throw new Error("Diagram fixture was not mounted.");
    await withMcp(
      async () => service,
      (client) => run(client, model.id),
    );
  } finally {
    await service.close();
    await repository.close();
    await rm(directory, { recursive: true, force: true });
  }
}

test("diagram tool listing does not resolve the model service", async () => {
  await withMcp(unused, async (client) => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toContain("diagram_get_model");
  });
});

test("layout reads and preview comparisons never schedule automatic view evolution", async () => {
  const service = new ModelService({
    list: unused,
    get: async () => snapshot,
    create: unused,
    transact: unused,
  });
  const profile = service.getProfile("archimate4");
  const document = createDocument({ id: "automatic", name: "Automatic" }, profile);
  const view = document.views.main;
  if (!view) throw new Error("Missing initial view");
  view.generation = { ...resolveViewGeneration(view), policy: "automatic", paused: false };
  const snapshot = { document, checksum: "b".repeat(64) };
  const observed = service["viewEvolution"]["observed"];
  try {
    await withMcp(
      async () => service,
      async (client) => {
        const preview = await client.callTool({
          name: "diagram_preview_changes",
          arguments: {
            modelId: document.id,
            expectedRevision: document.revision,
            expectedChecksum: snapshot.checksum,
            operations: [{ kind: "createView", viewId: "second", name: "Second" }],
            reviewViewId: "main",
          },
        });
        expect(preview.structuredContent).toMatchObject({ readability: { complete: true } });
        expect(observed.has(document.id)).toBe(false);
        const review = await client.callTool({
          name: "diagram_review_layout",
          arguments: { modelId: document.id, viewId: "main" },
        });
        expect(review.isError).not.toBe(true);
        expect(observed.has(document.id)).toBe(false);
      },
    );
    await service.getModel(document.id);
    expect(observed.has(document.id)).toBe(true);
  } finally {
    await service.close();
  }
});

test("diagram creation returns a committed model ID when only its projection failed", async () => {
  const service = new ModelService({
    list: unused,
    get: unused,
    transact: unused,
    async create(document) {
      throw new ModelCreatedProjectionError(document.id, "PROJECTION_CAPACITY");
    },
  });
  try {
    await withMcp(
      async () => service,
      async (client) => {
        const outcome = await client.callTool({
          name: "diagram_create_model",
          arguments: { id: "accepted-model", name: "Accepted model" },
        });
        expect(outcome.isError).not.toBe(true);
        expect(outcome.structuredContent).toMatchObject({
          committed: true,
          receipt: { modelId: "accepted-model" },
          projection: { status: "blocked", code: "PROJECTION_CAPACITY" },
        });
        expect(outcome.structuredContent).not.toHaveProperty("snapshot");
      },
    );
  } finally {
    await service.close();
  }
});

test("diagram source authoring is scoped to the chosen storage and rejects stale checksums", async () => {
  await withDiagramClient(async (client, primary) => {
    const storage = "secondary";
    const object = fieldsObject("project", { id: "same-id" });
    const model = await client.callTool({
      name: "diagram_create_model",
      arguments: { id: storage, name: "Secondary" },
    });
    if (model.isError) throw new Error(JSON.stringify(model.structuredContent));
    expect(model.structuredContent).toMatchObject({
      snapshot: { projectionEpoch: expect.any(String), projectionGeneration: expect.any(Number) },
    });
    const selected = { storageId: storage, type: "project", id: object.id };
    const created = await client.callTool({
      name: "diagram_create_source",
      arguments: { storageId: storage, type: "project", object },
    });
    expect(created.structuredContent).toMatchObject({ source: { id: object.id } });
    const primaryRead = await client.callTool({
      name: "diagram_get_source",
      arguments: { ...selected, storageId: primary },
    });
    expect(primaryRead.structuredContent).toMatchObject({ error: { code: "NOT_FOUND" } });
    // Managed creation timestamps belong to the saved owner, not the pre-create draft.
    const savedObject = field(field(created.structuredContent, "source"), "object");
    if (!savedObject || typeof savedObject !== "object")
      throw new Error("Expected the saved source object.");
    const update = {
      ...selected,
      object: { ...savedObject, title: "Secondary updated" },
      body: "updated",
      expectedChecksum: field(field(created.structuredContent, "source"), "checksum"),
    };
    const replaced = await client.callTool({ name: "diagram_update_source", arguments: update });
    expect(replaced.structuredContent).toMatchObject({
      source: { object: { title: "Secondary updated" }, body: "updated" },
    });
    const stale = await client.callTool({ name: "diagram_update_source", arguments: update });
    expect(stale.structuredContent).toMatchObject({ error: { code: "CHECKSUM_CONFLICT" } });
  });
});

test("diagram_get_model summary omits the graph and retains the full read's write token", async () => {
  await withDiagramClient(async (client, modelId) => {
    const name = "diagram_get_model";
    const full = (await client.callTool({ name, arguments: { modelId } })).structuredContent;
    const snapshot = field(full, "snapshot");
    const document = field(snapshot, "document");
    const result = await client.callTool({ name, arguments: { modelId, detail: "summary" } });
    expect(result.structuredContent).toEqual({
      summary: {
        modelId,
        name: field(document, "name"),
        revision: field(document, "revision"),
        checksum: field(snapshot, "checksum"),
        entityCount: 0,
        relationshipCount: 0,
        storedViewCount: Object.keys(field(document, "views") ?? {}).length,
      },
    });
    const withViews = await client.callTool({
      name,
      arguments: { modelId, detail: "summary", includeViews: true },
    });
    expect(withViews.structuredContent).toMatchObject({
      summary: field(result.structuredContent, "summary"),
      views: expect.any(Array),
    });
    expect(field(withViews.structuredContent, "snapshot")).toBeUndefined();
  });
});

test("diagram MCP does not expose unexpected provider errors", async () => {
  const privateMessage = "Could not read /private/diagram-source";
  await withMcp(
    async () => {
      throw new Error(privateMessage);
    },
    async (client) => {
      const result = await client.callTool({
        name: "diagram_get_model",
        arguments: { modelId: "demo" },
      });
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toEqual({
        error: { code: "INTERNAL", message: "Tool execution failed.", details: {} },
      });
      expect(JSON.stringify(result)).not.toContain(privateMessage);
    },
  );
});

test("diagram index exposes allowlisted fields, applies structured filters, and reports freshness", async () => {
  await withDiagramClient(async (client, storageId) => {
    const { tools } = await client.listTools();
    expect(tools.find((tool) => tool.name === "diagram_query_index")?.annotations).toMatchObject({
      readOnlyHint: true,
    });
    expect(
      tools.find((tool) => tool.name === "diagram_plan_layout_fixes")?.annotations,
    ).toMatchObject({
      readOnlyHint: true,
    });
    expect(tools.find((tool) => tool.name === "diagram_rebuild_index")?.annotations).toMatchObject({
      readOnlyHint: false,
    });
    const describe = await client.callTool({
      name: "diagram_describe_index",
      arguments: { storageId },
    });
    expect(describe.structuredContent).toMatchObject({
      storageId,
      limit: 50,
      offset: 0,
      tables: expect.arrayContaining([
        expect.objectContaining({
          name: "studio_views",
          primaryKey: ["id"],
          columns: expect.arrayContaining([{ name: "id", kind: "text", required: true }]),
        }),
      ]),
    });

    const query = await client.callTool({
      name: "diagram_query_index",
      arguments: {
        storageId,
        table: "studio_views",
        columns: ["id"],
        where: [{ field: "is_all", op: "eq", value: true }],
        limit: "1",
      },
    });
    expect(query.structuredContent).toMatchObject({
      table: "studio_views",
      columns: ["id"],
      rows: [{ id: "@all" }],
      offset: 0,
      limit: 1,
      freshness: { fresh: true },
    });
    expect(query._meta).toHaveProperty("object-mcp/input-repair.repairs");

    const invalid = await client.callTool({
      name: "diagram_query_index",
      arguments: { storageId, table: "studio_views", columns: ["password"] },
    });
    expect(invalid.isError).toBe(true);
    expect(invalid.structuredContent).toMatchObject({
      error: { code: "invalid_structured_index_query" },
    });

    for (const name of ["diagram_get_storage_status", "diagram_rebuild_index"]) {
      const result = await client.callTool({ name, arguments: { storageId } });
      expect(result.structuredContent).toMatchObject({
        status: { id: storageId, sourceOfTruth: "filesystem", index: { fresh: true } },
      });
    }
  });
});

for (const mode of ["default deferred", "immediate compatibility"] as const)
  test(`${mode}: diagram changes preview without writing, advance once, and reject stale tokens`, async () => {
    await withDiagramClient(
      async (client, modelId) => {
        const { tools } = await client.listTools();
        expect(
          tools.find((tool) => tool.name === "diagram_apply_changes")?.annotations,
        ).toMatchObject({
          readOnlyHint: false,
          destructiveHint: true,
        });
        const discovery = await client.callTool({
          name: "diagram_get_operation_schema",
          arguments: {},
        });
        const operationSchema = field(discovery.structuredContent, "operationSchema");
        expect(operationSchema).toBeObject();
        expect(JSON.stringify(operationSchema)).toContain("updateViewLayout");

        const profile = await client.callTool({
          name: "diagram_get_model_profile",
          arguments: { modelId },
        });
        const { revision, checksum } = writeToken(profile.structuredContent);
        expect(revision).toBe(0);
        expect(checksum).toMatch(/^[a-f0-9]{64}$/);
        const review = await client.callTool({
          name: "diagram_review_layout",
          arguments: { modelId, viewId: "@all" },
        });
        expect(review.structuredContent).toMatchObject({
          modelId,
          viewId: "@all",
          revision,
          checksum,
          readOnly: true,
          report: { complete: true, metrics: { nodeOverlaps: 0 } },
        });
        const layout = await client.callTool({
          name: "diagram_plan_layout",
          arguments: { modelId, viewId: "@all" },
        });
        expect(layout.structuredContent).toMatchObject({
          modelId,
          revision,
          checksum,
          readOnly: true,
          changeSet: {
            expectedRevision: revision,
            expectedChecksum: checksum,
            operations: expect.any(Array),
          },
        });
        for (const preset of ["hierarchy", "flow", "route"]) {
          const action = await client.callTool({
            name: "diagram_plan_layout",
            arguments: {
              modelId,
              viewId: "@all",
              options: { preset, direction: "left", spacing: 84 },
            },
          });
          expect(action.isError, JSON.stringify(action.structuredContent)).not.toBe(true);
          expect(action.structuredContent).toMatchObject({
            modelId,
            revision,
            checksum,
            readOnly: true,
            changeSet: {
              expectedRevision: revision,
              expectedChecksum: checksum,
              operations: expect.any(Array),
            },
          });
        }
        const request = {
          modelId,
          expectedRevision: revision,
          expectedChecksum: checksum,
          operations: [{ kind: "createView", viewId: "review", name: "Review" }],
        };

        const preview = await client.callTool({
          name: "diagram_preview_changes",
          arguments: { ...request, reviewViewId: "@all" },
        });
        expect(preview.structuredContent).toMatchObject({
          preview: { valid: true, baseRevision: 0 },
          readability: { complete: true, before: { nodes: 0 }, after: { nodes: 0 } },
        });
        const creation = await client.callTool({
          name: "diagram_preview_changes",
          arguments: { ...request, reviewViewId: "review" },
        });
        expect(creation.structuredContent).toMatchObject({ preview: { valid: true } });
        expect(creation.structuredContent).not.toHaveProperty("readability");
        const before = await client.callTool({
          name: "diagram_list_views",
          arguments: { modelId },
        });
        expect(before.structuredContent).toMatchObject({ revision: 0, checksum });
        expect(JSON.stringify(field(before.structuredContent, "views"))).not.toContain("review");

        const wrongChecksum = await client.callTool({
          name: "diagram_apply_changes",
          arguments: { ...request, expectedChecksum: "0".repeat(64) },
        });
        expect(wrongChecksum.structuredContent).toMatchObject({ error: { code: "CONFLICT" } });
        const applied = await client.callTool({
          name: "diagram_apply_changes",
          arguments: request,
        });
        expect(applied.structuredContent).toMatchObject({
          snapshot: {
            persistence: {
              source: "committed",
              index: mode === "default deferred" ? "pending" : "fresh",
            },
            document: { revision: 1, views: { review: { id: "review" } } },
          },
        });
        const receipt = field(applied.structuredContent, "snapshot");
        const savedChecksum = field(receipt, "checksum");
        expect(savedChecksum).not.toBe(checksum);
        if (mode === "default deferred") {
          expect(receipt).not.toHaveProperty("projectionEpoch");
          expect(receipt).not.toHaveProperty("projectionGeneration");
        } else
          expect(receipt).toMatchObject({
            projectionEpoch: expect.any(String),
            projectionGeneration: expect.any(Number),
          });
        const immediate = await client.callTool({
          name: "diagram_get_model",
          arguments: { modelId },
        });
        expect(immediate.structuredContent).toMatchObject({
          snapshot: {
            checksum: savedChecksum,
            document: { revision: 1, views: { review: { id: "review" } } },
          },
        });
        const deletion = await client.callTool({
          name: "diagram_preview_changes",
          arguments: {
            modelId,
            expectedRevision: 1,
            expectedChecksum: savedChecksum,
            operations: [{ kind: "deleteView", viewId: "review" }],
            reviewViewId: "review",
          },
        });
        expect(deletion.structuredContent).toMatchObject({ preview: { valid: true } });
        expect(deletion.structuredContent).not.toHaveProperty("readability");
        const replacement = await client.callTool({
          name: "diagram_preview_changes",
          arguments: {
            modelId,
            expectedRevision: 1,
            expectedChecksum: savedChecksum,
            operations: [
              { kind: "deleteView", viewId: "review" },
              { kind: "createView", viewId: "review", name: "Different view" },
            ],
            reviewViewId: "review",
          },
        });
        expect(replacement.structuredContent).toMatchObject({ preview: { valid: true } });
        expect(replacement.structuredContent).not.toHaveProperty("readability");
        // Explicit queries are freshness barriers; the durable receipt itself must
        // not invent a SQL generation while publication is intentionally deferred.
        const indexed = await client.callTool({
          name: "diagram_query_index",
          arguments: {
            storageId: modelId,
            table: "studio_views",
            columns: ["id"],
            where: [{ field: "id", op: "eq", value: "review" }],
          },
        });
        expect(indexed.structuredContent).toMatchObject({
          rows: [{ id: "review" }],
          freshness: { sourceFingerprint: savedChecksum, revision: 1 },
        });
        const published = await client.callTool({
          name: "diagram_get_model",
          arguments: { modelId },
        });
        expect(published.structuredContent).toMatchObject({
          snapshot: {
            checksum: savedChecksum,
            projectionEpoch: expect.any(String),
            projectionGeneration: expect.any(Number),
            document: { revision: 1 },
          },
        });
        const stale = await client.callTool({ name: "diagram_apply_changes", arguments: request });
        expect(stale.isError).toBe(true);
        expect(stale.structuredContent).toMatchObject({ error: { code: "CONFLICT" } });
        const after = await client.callTool({ name: "diagram_list_views", arguments: { modelId } });
        expect(field(after.structuredContent, "revision")).toBe(1);
      },
      mode === "immediate compatibility" ? { deferIndex: false } : {},
    );
  });

test("diagram preview budgets bound the full reply without cutting snapshots or committing", async () => {
  await withDiagramClient(async (client, modelId) => {
    const initial = await client.callTool({ name: "diagram_list_views", arguments: { modelId } });
    const { revision, checksum } = writeToken(initial.structuredContent);
    const maxBytes = 4096;
    const operations = Array.from({ length: 24 }, (_, index) => ({
      kind: "createView",
      viewId: `review-${index}`,
      name: `Review ${index} ${"é".repeat(40)}`,
    }));
    const preview = (options: { prepare?: boolean; maxBytes?: number }, many = false) =>
      client.callTool({
        name: "diagram_preview_changes",
        arguments: {
          modelId,
          expectedRevision: revision,
          expectedChecksum: checksum,
          operations: many ? operations : operations.slice(0, 1),
          ...options,
        },
      });

    const legacy = await preview({}, true);
    expect(legacy.structuredContent).toMatchObject({ preview: { valid: true } });
    expect(legacy.structuredContent).not.toHaveProperty("budget");
    expect(legacy.structuredContent).toHaveProperty("preview.snapshot.document.views.review-23");
    expect(mcpResultBytes(legacy)).toBeGreaterThan(maxBytes);

    const oversized = await preview({ prepare: false, maxBytes }, true);
    expect(oversized.isError).toBe(true);
    expect(oversized.structuredContent).toMatchObject({
      error: {
        code: "RESPONSE_BUDGET_TOO_SMALL",
        details: { maxBytes, nextAction: "prepare:true" },
      },
    });
    expect(oversized.structuredContent).not.toHaveProperty("preview");

    const smallLegacy = await preview({});
    const small = await preview({ maxBytes });
    expect(small.structuredContent).toMatchObject({
      preview: field(smallLegacy.structuredContent, "preview"),
      budget: { complete: true, maxBytes, usedBytes: mcpResultBytes(small) },
    });
    expect(small.structuredContent).toHaveProperty("preview.snapshot.document.views.review-0");

    const prepared = await preview({ prepare: true, maxBytes }, true);
    const preparedSmall = await preview({ prepare: true, maxBytes });
    const preparedDefault = await preview({ prepare: true });
    for (const result of [prepared, preparedSmall, preparedDefault]) {
      expect(result.structuredContent).toMatchObject({
        preview: { valid: true, changeSet: { id: expect.any(String) } },
      });
      expect(result.structuredContent).not.toHaveProperty("preview.snapshot");
    }
    expect(preparedDefault.structuredContent).toHaveProperty("budget.maxBytes", 32768);
    for (const result of [oversized, small, prepared, preparedSmall, preparedDefault]) {
      expect(mcpResultBytes(result)).toBeLessThanOrEqual(
        result === preparedDefault ? 32768 : maxBytes,
      );
      expect(result.content).toEqual([
        { type: "text", text: JSON.stringify(result.structuredContent) },
      ]);
    }
    const after = await client.callTool({ name: "diagram_list_views", arguments: { modelId } });
    expect(writeToken(after.structuredContent)).toEqual({ revision, checksum });
  });
});

test("diagram preview returns domain diagnostics without committing an invalid final state", async () => {
  await withDiagramClient(async (client, modelId) => {
    const initial = await client.callTool({ name: "diagram_list_views", arguments: { modelId } });
    const { revision, checksum } = writeToken(initial.structuredContent);
    const request = {
      modelId,
      expectedRevision: revision,
      expectedChecksum: checksum,
      operations: [{ kind: "deleteView", viewId: "missing" }],
    };
    const invalid = await client.callTool({ name: "diagram_preview_changes", arguments: request });
    expect(invalid.structuredContent).toMatchObject({
      preview: {
        valid: false,
        baseRevision: revision,
        diagnostics: [expect.objectContaining({ severity: "error" })],
      },
    });
    const invalidShape = await client.callTool({
      name: "diagram_apply_changes",
      arguments: { ...request, operations: [{ kind: "unknown" }] },
    });
    expect(invalidShape.isError).toBe(true);
    expect(invalidShape.structuredContent).toMatchObject({ error: { code: "invalid_change_set" } });
    const after = await client.callTool({ name: "diagram_list_views", arguments: { modelId } });
    expect(after.structuredContent).toMatchObject({ revision, checksum });
  });
});

test("focused operation schemas return exact requested variants within a complete wire budget", async () => {
  await withMcp(unused, async (client) => {
    const result = await client.callTool({
      name: "diagram_get_operation_schema",
      arguments: { kinds: ["renameView"], maxBytes: 4096 },
    });
    expect(result.isError).not.toBe(true);
    const schema = JSON.stringify(field(result.structuredContent, "operationSchema"));
    expect(schema).toContain("renameView");
    expect(schema).not.toContain("createEntity");
    expect(field(result.structuredContent, "layoutOptionsSchema")).toBeUndefined();
    expect(field(result.structuredContent, "schemaDigest")).toMatch(/^[a-f0-9]{64}$/);
    expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThanOrEqual(4096);
    expect(field(field(result.structuredContent, "budget"), "usedBytes")).toBe(
      Buffer.byteLength(JSON.stringify(result)),
    );
  });
});

test("layout discovery exposes typed algorithms and schemas within its default wire budget", async () => {
  await withMcp(unused, async (client) => {
    const result = await client.callTool({
      name: "diagram_get_operation_schema",
      arguments: { sections: ["layout"] },
    });
    expect(result.isError, JSON.stringify(result.structuredContent)).not.toBe(true);
    expect(field(result.structuredContent, "operationSchema")).toBeUndefined();
    expect(field(result.structuredContent, "layoutOptionsSchema")).toBeDefined();
    expect(JSON.stringify(field(result.structuredContent, "layoutActionOptionsSchema"))).toContain(
      '"hierarchy"',
    );
    expect(JSON.stringify(field(result.structuredContent, "layoutActionOptionsSchema"))).toContain(
      '"route"',
    );
    expect(JSON.stringify(field(result.structuredContent, "layoutOptionsSchema"))).toContain(
      '"rootIds"',
    );
    const classic = field(
      field(result.structuredContent, "layeredLayoutOptionsSchema"),
      "properties",
    );
    const enhanced = field(
      field(result.structuredContent, "enhancedLayeredLayoutOptionsSchema"),
      "properties",
    );
    const position = field(
      field(result.structuredContent, "positionLayoutOptionsSchema"),
      "properties",
    );
    expect(field(classic, "algorithm")).toMatchObject({ const: "layered" });
    expect(field(classic, "maxLayerSpan")).toBeUndefined();
    expect(field(enhanced, "algorithm")).toMatchObject({ const: "layered-enhanced" });
    expect(field(enhanced, "maxLayerSpan")).toBeDefined();
    expect(field(position, "algorithm")).toMatchObject({ enum: ["radial", "grid", "circle"] });
    expect(JSON.stringify(field(result.structuredContent, "typedLayoutOptionsSchema"))).toContain(
      "layoutId",
    );
    expect(field(result.structuredContent, "typedLayouts")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "safe.pi-board",
          systemId: "safe",
          defaultDirection: "right",
        }),
        expect.objectContaining({
          id: "archimate.process-spine",
          systemId: "archimate4",
          defaultDirection: "right",
        }),
      ]),
    );
    expect(field(result.structuredContent, "schemaDigest")).toMatch(/^[a-f0-9]{64}$/);
    expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThanOrEqual(65536);
    expect(field(field(result.structuredContent, "budget"), "usedBytes")).toBe(
      Buffer.byteLength(JSON.stringify(result)),
    );
  });
});

test("profile summaries provide usable registered and model-specific drilldowns", async () => {
  await withDiagramClient(async (client, modelId) => {
    const registered = await client.callTool({
      name: "diagram_get_profile",
      arguments: { profileId: "archimate4", detail: "summary", maxBytes: 65536 },
    });
    expect(registered.structuredContent).not.toHaveProperty("error");
    expect(registered.isError, JSON.stringify(registered)).not.toBe(true);
    const profile = field(registered.structuredContent, "profile");
    const registeredLookup = field(field(profile, "lookup"), "types") as {
      tool: string;
      arguments: { profileId: string; version: string; detail: string };
    };
    expect(registeredLookup).toMatchObject({
      tool: "diagram_get_profile",
      arguments: { profileId: "archimate4", version: field(profile, "version"), detail: "full" },
    });
    const expanded = await client.callTool({
      name: registeredLookup.tool,
      arguments: registeredLookup.arguments,
    });
    expect(expanded.isError).not.toBe(true);
    const composed = await client.callTool({
      name: "diagram_get_model_profile",
      arguments: { modelId, detail: "summary", maxBytes: 65536 },
    });
    expect(composed.isError).not.toBe(true);
    expect(field(field(composed.structuredContent, "profile"), "lookup")).toMatchObject({
      types: { tool: "diagram_get_model_profile", arguments: { modelId, detail: "full" } },
      endpoints: { arguments: { modelId } },
    });
  });
});

test("layout fixes return guarded occurrence operations and do not write the view", async () => {
  await withDiagramClient(async (client) => {
    const modelId = "layout-fix";
    const created = await client.callTool({
      name: "diagram_create_model",
      arguments: { id: modelId, name: "Layout", profileId: "archimate4", sourceScope: "isolated" },
    });
    expect(created.isError).not.toBe(true);
    const current = await client.callTool({
      name: "diagram_get_model_profile",
      arguments: { modelId },
    });
    const { revision, checksum } = writeToken(current.structuredContent);
    const profile = field(current.structuredContent, "profile") as {
      nodeTypes: { id: string; localTypeId?: string }[];
    };
    const type = profile.nodeTypes.find((n) => (n.localTypeId ?? n.id) === "process")!.id;
    const operations = ["receive", "handle"].flatMap((id, i) => [
      { kind: "createEntity", entity: { id, type, label: id, properties: {} } },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id, entityId: id, x: i * 300, y: 0, width: 120 + 40 * i, height: 60 },
      },
    ]);
    const seeded = await client.callTool({
      name: "diagram_apply_changes",
      arguments: { modelId, expectedRevision: revision, expectedChecksum: checksum, operations },
    });
    expect(seeded.isError, JSON.stringify(seeded.structuredContent)).not.toBe(true);
    const expectedChecksum = field(field(seeded.structuredContent, "snapshot"), "checksum");
    const result = await client.callTool({
      name: "diagram_plan_layout_fixes",
      arguments: { modelId, viewId: "main", action: "size-peers", nodeIds: ["receive", "handle"] },
    });
    expect(result.structuredContent).toMatchObject({
      readOnly: true,
      readability: { complete: true, after: { nodeOverlaps: 0 } },
      changeSet: {
        expectedRevision: revision + 1,
        expectedChecksum,
        operations: [{ kind: "updateViewLayout", nodes: { receive: { width: 160 } } }],
      },
    });
    const view = await client.callTool({ name: "diagram_list_views", arguments: { modelId } });
    expect(view.structuredContent).toMatchObject({
      revision: revision + 1,
      checksum: expectedChecksum,
    });
  });
});

test("proposed type lookup explains direct ArchiMate Flow rules without fetching a matrix", async () => {
  await withDiagramClient(async (client) => {
    const created = await client.callTool({
      name: "diagram_create_model",
      arguments: {
        id: "type-query",
        name: "Types",
        profileId: "archimate4",
        sourceScope: "isolated",
      },
    });
    expect(created.isError).not.toBe(true);
    const result = await client.callTool({
      name: "diagram_get_model_profile",
      arguments: { modelId: "type-query" },
    });
    const profile = field(result.structuredContent, "profile") as {
      nodeTypes: { id: string; localTypeId?: string }[];
      edgeTypes: { id: string; localTypeId?: string }[];
    };
    const component = profile.nodeTypes.find(
      (type) => (type.localTypeId ?? type.id) === "applicationComponent",
    )!;
    const flow = profile.edgeTypes.find((type) => (type.localTypeId ?? type.id) === "flow")!;
    const lookup = await client.callTool({
      name: "diagram_get_relationship_options",
      arguments: {
        modelId: "type-query",
        sourceTypeId: component.id,
        targetTypeId: component.id,
        edgeType: flow.id,
        maxBytes: 8192,
      },
    });
    expect(lookup.isError).not.toBe(true);
    expect(lookup.structuredContent).toMatchObject({
      stage: "type-compatibility",
      options: [],
      checks: [
        expect.objectContaining({ allowed: false, ruleId: "direct-endpoint-types" }),
        expect.objectContaining({ allowed: false }),
      ],
    });
    expect(Buffer.byteLength(JSON.stringify(lookup))).toBeLessThanOrEqual(8192);
  });
});

test("text and SVG handoffs resolve the same stable view", async () => {
  await withDiagramClient(async (client, modelId) => {
    const text = await client.callTool({
      name: "diagram_resolve_view",
      arguments: { modelId, viewId: "@all" },
    });
    expect(text.isError).not.toBe(true);
    const rendered = await client.callTool({
      name: "diagram_resolve_view",
      arguments: { modelId, viewId: "@all", format: "svg", maxBytes: 8192 },
    });
    expect(rendered.isError).not.toBe(true);
    expect(field(rendered.structuredContent, "reference")).toEqual(
      field(text.structuredContent, "reference"),
    );
    expect(rendered.structuredContent).toMatchObject({
      preview: { status: "rendered", modelValidation: "not-checked", renderer: "dot-local-svg/1" },
    });
    expect(rendered.content).toContainEqual(
      expect.objectContaining({
        type: "resource",
        resource: expect.objectContaining({
          mimeType: "image/svg+xml",
          text: expect.stringContaining("<svg"),
        }),
      }),
    );
    expect(Buffer.byteLength(JSON.stringify(rendered))).toBeLessThanOrEqual(8192);
  });
});
