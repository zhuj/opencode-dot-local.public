import { expect, test } from "bun:test";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import {
  nativeAttributeUpdate,
  nativeAttributeValues,
} from "#diagram/client/native-attribute-save.js";
import { objectAttributeOperations } from "#diagram/client/object-attribute-edits.js";
import { applyOperations } from "#diagram/domain.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import type { SourceObject } from "#diagram/dot-local/storage-contracts.js";
import { ModelService } from "#diagram/service.js";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";
import { registerObjectReferenceTool } from "../app/object-reference-mcp.ts";
import { registerStructreeObjectTools } from "../app/structree-object-mcp.ts";
import { StructreeObjectService } from "../app/structree-object-service.ts";
import type { ObjectFacade, ReadObject } from "../lib/types.ts";
import { registerCoreObjectReads } from "../object-core-tools.ts";
import { createCoreRegistry } from "../registry.ts";
import type { FileBackend } from "../subsystems/file-tools.ts";
import { parseMemoryFilesConfig } from "../subsystems/memory/files/config.ts";
import { MemoryFilesService } from "../subsystems/memory/files/service.ts";
import { formatObjectReference, objectReference } from "../subsystems/object-references.ts";
import { parseProgressFilesConfig } from "../subsystems/progress/files/config.ts";
import { ProgressFilesService } from "../subsystems/progress/files/service.ts";

const componentType = "node:archimate4:applicationComponent";
const edgeType = "edge:archimate4:association";

function unused(): never {
  throw new Error("This backend must not be initialized or read by the selected tool.");
}

const facade: ObjectFacade = {
  definitions: createCoreRegistry().definitions,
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

type Readers = Parameters<typeof registerObjectReferenceTool>[2];

async function withClient(
  selectedFacade: ObjectFacade,
  readers: Readers,
  run: (client: Client) => Promise<void>,
) {
  const client = new Client({ name: "structree-object-tools-test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = serveStdio(
    () => {
      const mcp = new McpServer({ name: "structree-object-test", version: "1" });
      if (readers.objects) registerStructreeObjectTools(mcp, selectedFacade, readers.objects);
      registerCoreObjectReads(mcp, selectedFacade, {}, readers.objects);
      registerObjectReferenceTool(mcp, selectedFacade, readers);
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  );
}

async function call(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const result = await client.callTool({ name, arguments: args });
  if (result.isError || !isRecord(result.structuredContent))
    throw new Error(`${name} failed: ${JSON.stringify(result)}`);
  return result.structuredContent;
}

function fileBackend(root: string, read: (id: string) => Promise<unknown>): FileBackend {
  return { root, cachePath: join(root, "cache.sqlite"), strictReadOnly: true, statuses: [], read };
}

test("object tool discovery and strict argument rejection do not initialize any backend", async () => {
  const calls: string[] = [];
  const objects = new StructreeObjectService(async () => {
    calls.push("objects");
    return unused();
  });
  const read = async (id: string) => {
    calls.push(id);
    return unused();
  };
  await withClient(
    facade,
    {
      objects,
      memory: fileBackend("/unopened-memory", read),
      progress: fileBackend("/unopened-progress", read),
    },
    async (client) => {
      const { tools } = await client.listTools();
      for (const name of [
        "structree_types",
        "structree_schema",
        "structree_get",
        "structree_list",
        "structree_create",
        "structree_patch",
        "structree_delete",
        "structree_link",
        "structree_relations",
        "archimate_types",
        "archimate_schema",
        "archimate_get",
        "archimate_list",
        "archimate_create",
        "archimate_patch",
        "archimate_relations",
        "safe_schema",
        "safe_relations",
        "tasks_schema",
        "tasks_relations",
        "objects_get",
        "objects_list",
        "objects_resolve_reference",
      ]) {
        const tool = tools.find((entry) => entry.name === name);
        expect(tool).toBeDefined();
        expect(tool?.inputSchema.additionalProperties).toBe(false);
      }
      expect(tools.find((tool) => tool.name === "archimate_patch")?.annotations).toMatchObject({
        readOnlyHint: false,
        destructiveHint: true,
      });
      expect(
        tools.find((tool) => tool.name === "objects_resolve_reference")?.annotations,
      ).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      });
      expect(calls).toEqual([]);
      const requests = [
        {
          name: "structree_get",
          arguments: { type: componentType, id: "component", unexpected: true },
        },
        { name: "archimate_list", arguments: { subsystem: "safe" } },
        {
          name: "archimate_patch",
          arguments: {
            type: componentType,
            id: "component",
            expectedChecksum: "a".repeat(64),
            patch: {},
            body: "not accepted",
          },
        },
        {
          name: "structree_link",
          arguments: {
            id: "link",
            source: { type: componentType, id: "one", unknown: true },
            target: { type: componentType, id: "two" },
          },
        },
        {
          name: "objects_get",
          arguments: { type: componentType, id: "component", unexpected: true },
        },
        { name: "objects_list", arguments: { type: componentType, subsystem: "archimate" } },
        {
          name: "objects_resolve_reference",
          arguments: {
            reference: formatObjectReference({ kind: "memory", id: "memo" }),
            recursive: true,
          },
        },
      ];
      for (const request of requests) {
        const result = await client.callTool(request);
        expect(result.isError).toBe(true);
      }
      expect(calls).toEqual([]);
    },
  );
});

test("ArchiMate and general MCP tools share canonical sources, enforce scope and preserve each other's fields", async () => {
  const runtime = await workflowFixture();
  const host = await prepareDiagramHost({
    projectRoot: runtime.directory,
    config: runtime.framework.config,
    facade: runtime.framework,
  });
  const repository = new DotLocalRepository(host.storagePaths, undefined, {
    ...host,
    indexIdleMs: 60_000,
  });
  const service = new ModelService(repository, repository.registry);
  const objects = new StructreeObjectService(async () => service);
  try {
    const [storage] = await repository.listStorages();
    if (!storage) throw new Error("Canonical storage fixture is missing.");
    await withClient(facade, { objects }, async (client) => {
      const address = { type: componentType, id: "payments" };
      const selected = { ...address, storageId: storage.id };
      const created = await call(client, "structree_create", {
        storageId: storage.id,
        type: address.type,
        object: {
          id: address.id,
          type: "archimate4:applicationComponent",
          label: "Payments",
          properties: {},
          metadata: {
            structree: { evidence: ["retained"] },
            architecture: { owner: "team-a", version: 1 },
          },
          tags: { shared: "retained" },
          ports: [{ id: "context", label: "Context", direction: "both" }],
        },
      });
      const initial = created.source as SourceObject;
      const architecture = await call(client, "archimate_get", selected);
      expect(architecture).toMatchObject({
        storageId: storage.id,
        reference: objectReference(address),
      });
      expect(architecture.source).toEqual(initial);
      expect((await call(client, "structree_get", selected)).source).toEqual(initial);
      const types = await call(client, "archimate_types", { storageId: storage.id });
      const definitions = types.types as { name: string; group: string }[];
      expect(definitions.length).toBeGreaterThan(0);
      expect(definitions.every((definition) => definition.group === "archimate")).toBe(true);
      expect(definitions.some((definition) => definition.name === edgeType)).toBe(true);

      const schema = await call(client, "archimate_schema", {
        storageId: storage.id,
        type: address.type,
      });
      expect(schema.schema).toMatchObject({
        additionalProperties: false,
        "x-structree": { type: address.type },
      });
      const subsystemEdit = await call(client, "archimate_patch", {
        ...selected,
        expectedChecksum: initial.checksum,
        patch: { label: "Payments reviewed", metadata: { architecture: { owner: "team-b" } } },
      });
      const afterSubsystem = subsystemEdit.source as SourceObject;
      const generalEdit = await call(client, "structree_patch", {
        ...selected,
        expectedChecksum: afterSubsystem.checksum,
        patch: { metadata: { structree: { approved: true } } },
      });
      const current = generalEdit.source as SourceObject;
      expect(current.object).toMatchObject({
        label: "Payments reviewed",
        properties: {},
        tags: { shared: "retained" },
        metadata: {
          structree: { evidence: ["retained"], approved: true },
          architecture: { owner: "team-b", version: 1 },
        },
        ports: [{ id: "context", label: "Context", direction: "both" }],
      });
      expect(current.path).toBe(initial.path);
      expect((await call(client, "archimate_get", selected)).source).toEqual(current);
      expect(await call(client, "objects_get", address)).toEqual({ ...current });
      const withoutBody = await call(client, "objects_get", { ...selected, includeBody: false });
      expect(withoutBody.body).toBeUndefined();
      expect(JSON.parse(JSON.stringify(withoutBody))).not.toHaveProperty("body");
      const listed = await call(client, "objects_list", { type: address.type, includeBody: true });
      expect(listed).toMatchObject({ storageId: storage.id, total: 1, objects: [current] });
      const compact = await call(client, "objects_list", { type: address.type });
      expect((compact.objects as Record<string, unknown>[])[0]?.body).toBeUndefined();
      expect(
        (await call(client, "objects_resolve_reference", { reference: objectReference(address) }))
          .value,
      ).toEqual({
        storageId: storage.id,
        reference: objectReference(address),
        source: current,
      });

      const sourcePath = join(runtime.directory, ".local", current.path);
      const bytes = await readFile(sourcePath, "utf8");
      for (const request of [
        {
          name: "archimate_get",
          arguments: { storageId: storage.id, type: "project", id: "anything" },
        },
        { name: "archimate_schema", arguments: { storageId: storage.id, type: "project" } },
        { name: "tasks_schema", arguments: { storageId: storage.id, type: componentType } },
        { name: "archimate_list", arguments: { storageId: storage.id, type: "project" } },
        {
          name: "archimate_create",
          arguments: {
            storageId: storage.id,
            type: "project",
            object: fieldsObject("project", { id: "not-architecture" }),
          },
        },
      ]) {
        const rejected = await client.callTool(request);
        expect(rejected.isError).toBe(true);
        expect(rejected.structuredContent).toMatchObject({
          error: { code: "OBJECT_SUBSYSTEM_MISMATCH" },
        });
      }
      const invalid = await client.callTool({
        name: "archimate_patch",
        arguments: {
          ...selected,
          expectedChecksum: current.checksum,
          patch: { properties: { unregistered: true } },
        },
      });
      expect(invalid.structuredContent).toMatchObject({ error: { code: "INVALID_SOURCE" } });
      const stale = await client.callTool({
        name: "structree_patch",
        arguments: {
          ...selected,
          expectedChecksum: initial.checksum,
          patch: { label: "Stale overwrite" },
        },
      });
      expect(stale.isError).toBe(true);
      expect(stale.structuredContent).toMatchObject({
        error: { code: "CONFLICT", details: { retryAutomatically: false } },
      });
      const cursor = await client.callTool({
        name: "objects_list",
        arguments: { type: address.type, cursor: "unsupported" },
      });
      expect(cursor.structuredContent).toMatchObject({ error: { code: "UNSUPPORTED_CAPABILITY" } });
      expect(await readFile(sourcePath, "utf8")).toBe(bytes);
    });
  } finally {
    await service.close();
    await repository.close();
    await runtime.close();
  }
}, 60_000);

test("reference MCP resolves isolated records and native reads without opening the object service or a cache", async () => {
  const directory = await mkdtemp(join(tmpdir(), "isolated-reference-mcp-"));
  const memoryConfig = parseMemoryFilesConfig({ enabled: true }, directory);
  const progressConfig = parseProgressFilesConfig({ enabled: true }, directory);
  const options = {
    projectRoot: directory,
    embeddings: { provider: "disabled" as const },
    chunking: { size: 1200, overlap: 0.1 },
    search: { fulltextWeight: 1, semanticWeight: 1, rrfK: 60 },
    strictReadOnly: true,
  };
  const memory = new MemoryFilesService(memoryConfig, options);
  const progress = new ProgressFilesService(progressConfig, options);
  const memoryId = "PM-LESSONS-reference",
    progressId = "PG-20261129-reference";
  const memoryReference = formatObjectReference({ kind: "memory", id: memoryId });
  const progressReference = formatObjectReference({ kind: "progress", id: progressId });
  const edgeReference = objectReference({ type: edgeType, id: "contract" });
  const memoryPath = join(memoryConfig.root, "lessons/finding.md");
  const progressPath = join(progressConfig.root, "checkpoint.md");
  const memoryBody = `---\nid: ${memoryId}\ntitle: Finding\ncategory: lessons\nstatus: active\nrelated_to: ${JSON.stringify([progressReference, edgeReference])}\n---\nKeep memory body.\n`;
  const progressBody = `---\nid: ${progressId}\ntitle: Checkpoint\nstatus: active\nrelated: ${JSON.stringify([memoryReference])}\n---\nKeep progress body.\n`;
  const calls: string[] = [];
  const native: ReadObject = {
    type: "project",
    object: createCoreRegistry().decode(
      "project",
      fieldsObject("project", { id: "native-project" }),
    ),
    body: "Native source notes",
    path: "projects/native-project.md",
    checksum: "c".repeat(64),
  };
  const nativeFacade: ObjectFacade = {
    ...facade,
    async get(type, id) {
      calls.push(`native:${type}/${id}`);
      return native;
    },
    async list(type) {
      calls.push(`list:${type}`);
      return { objects: [native], total: 1 };
    },
  };
  try {
    await mkdir(join(memoryConfig.root, "lessons"), { recursive: true });
    await mkdir(progressConfig.root, { recursive: true });
    await writeFile(memoryPath, memoryBody);
    await writeFile(progressPath, progressBody);
    await withClient(
      nativeFacade,
      {
        objects: new StructreeObjectService(async () => {
          calls.push("objects");
          return unused();
        }),
        memory: fileBackend(memoryConfig.root, async (id) => {
          calls.push(`memory:${id}`);
          return memory.read({ id });
        }),
        progress: fileBackend(progressConfig.root, async (id) => {
          calls.push(`progress:${id}`);
          return progress.read({ id });
        }),
      },
      async (client) => {
        const remembered = await call(client, "objects_resolve_reference", {
          reference: memoryReference,
        });
        expect(remembered).toMatchObject({
          reference: memoryReference,
          target: { kind: "memory", id: memoryId },
          value: {
            id: memoryId,
            references: [
              { reference: progressReference, target: { kind: "progress", id: progressId } },
              {
                reference: edgeReference,
                target: { kind: "object", type: edgeType, id: "contract" },
              },
            ],
          },
        });
        expect(calls).toEqual([`memory:${memoryId}`]);
        const tracked = await call(client, "objects_resolve_reference", {
          reference: progressReference,
        });
        expect(tracked).toMatchObject({
          target: { kind: "progress", id: progressId },
          value: { id: progressId },
        });
        expect(calls).toEqual([`memory:${memoryId}`, `progress:${progressId}`]);
        for (const reference of [memoryReference, progressReference]) {
          const retargeted = await client.callTool({
            name: "objects_resolve_reference",
            arguments: { reference, storageId: "another-project" },
          });
          expect(retargeted.structuredContent).toMatchObject({
            error: { code: "REFERENCE_SCOPE_MISMATCH" },
          });
        }
        expect(calls).toHaveLength(2);
        const nativeReference = objectReference({ type: "project", id: "native-project" });
        expect(
          await call(client, "objects_resolve_reference", { reference: nativeReference }),
        ).toMatchObject({
          target: { kind: "object", type: "project", id: "native-project" },
          value: { type: "project", body: native.body, checksum: native.checksum },
        });
        expect(
          await call(client, "objects_get", { type: "project", id: "native-project" }),
        ).toMatchObject({ body: native.body, checksum: native.checksum });
        const listed = await call(client, "objects_list", { type: "project" });
        expect((listed.objects as Record<string, unknown>[])[0]).not.toHaveProperty("body");
        expect(calls).toEqual([
          `memory:${memoryId}`,
          `progress:${progressId}`,
          "native:project/native-project",
          "native:project/native-project",
          "list:project",
        ]);
      },
    );
    expect(await readFile(memoryPath, "utf8")).toBe(memoryBody);
    expect(await readFile(progressPath, "utf8")).toBe(progressBody);
    await expect(access(join(directory, ".local/.cache"))).rejects.toMatchObject({
      code: "ENOENT",
    });
    await expect(access(join(directory, ".local/.structree"))).rejects.toMatchObject({
      code: "ENOENT",
    });
  } finally {
    await memory.close();
    await progress.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("native attribute preview maps equal the guarded source writer's preserved result", async () => {
  const runtime = await workflowFixture();
  const host = await prepareDiagramHost({
    projectRoot: runtime.directory,
    config: runtime.framework.config,
    facade: runtime.framework,
  });
  const repository = new DotLocalRepository(host.storagePaths, undefined, {
    ...host,
    indexIdleMs: 60_000,
  });
  const service = new ModelService(repository, repository.registry);
  const objects = new StructreeObjectService(async () => service);
  try {
    const [storage] = await repository.listStorages();
    if (!storage) throw new Error("Canonical storage fixture is missing.");
    const address = { type: "project", id: "previewed-native-attributes" };
    const body = "Retain authored notes.\n";
    await objects.create(
      address.type,
      fieldsObject("project", {
        id: address.id,
        metadata: {
          subsystem: { nested: { keep: true, changed: "before" }, owner: "delivery" },
          structree: { keep: true },
        },
        tags: { owner: "team-a", retained: "yes" },
      }),
      body,
    );
    const source = (await objects.get(address)).source;
    const base = await service.getModel(storage.id);
    const profile = service.getModelProfile(base.document);
    const input = {
      metadata: { subsystem: { nested: { changed: "after" } } },
      tags: { owner: "team-b" },
    };
    const values = nativeAttributeValues({ ...base.document.entities[source.entityId] }, input);
    const preview = applyOperations(
      base.document,
      profile,
      objectAttributeOperations(
        base.document,
        profile,
        { kind: "entity", id: source.entityId },
        values,
      ),
    );
    const update = nativeAttributeUpdate(source, source.checksum, values);
    const written = await service.withMandatoryWrite(storage.id, () =>
      repository.updateSource(storage.id, address.type, address.id, update),
    );
    const saved = written.source;
    if (!saved) throw new Error("The guarded native write did not return its source.");
    expect(saved.object.metadata).toEqual(preview.entities[source.entityId]?.metadata);
    expect(saved.object.tags).toEqual(preview.entities[source.entityId]?.tags);
    expect(saved.object).toMatchObject({
      metadata: {
        subsystem: { nested: { keep: true, changed: "after" }, owner: "delivery" },
        structree: { keep: true },
      },
      tags: { owner: "team-b", retained: "yes" },
    });
    expect(saved.body).toBe(body);
    const authoritative = await runtime.framework.get(address.type, address.id);
    expect(saved.object.metadata).toEqual(authoritative.object.metadata);
    expect(saved.object.tags).toEqual(authoritative.object.tags);
    expect(authoritative.body).toBe(body);
  } finally {
    await service.close();
    await repository.close();
    await runtime.close();
  }
}, 60_000);

test("hosts without subsystem or isolated readers return capability errors without a fallback read", async () => {
  const calls: string[] = [];
  await withClient(
    {
      ...facade,
      async get() {
        calls.push("native");
        return unused();
      },
    },
    {},
    async (client) => {
      for (const reference of [
        objectReference({ type: edgeType, id: "contract" }),
        formatObjectReference({ kind: "memory", id: "memo" }),
        formatObjectReference({ kind: "progress", id: "checkpoint" }),
      ]) {
        const missing = await client.callTool({
          name: "objects_resolve_reference",
          arguments: { reference },
        });
        expect(missing.isError).toBe(true);
        expect(missing.structuredContent).toMatchObject({
          error: { code: "REFERENCE_BACKEND_UNAVAILABLE" },
        });
      }
      const scopedNative = await client.callTool({
        name: "objects_resolve_reference",
        arguments: {
          reference: objectReference({ type: "project", id: "project-a" }),
          storageId: "selected",
        },
      });
      expect(scopedNative.structuredContent).toMatchObject({
        error: { code: "REFERENCE_BACKEND_UNAVAILABLE" },
      });
      for (const name of ["objects_get", "objects_list"]) {
        const missing = await client.callTool({
          name,
          arguments: {
            type: componentType,
            ...(name === "objects_get" ? { id: "component" } : {}),
          },
        });
        expect(missing.structuredContent).toMatchObject({
          error: { code: "OBJECT_STORAGE_UNAVAILABLE" },
        });
      }
      const invalid = await client.callTool({
        name: "objects_resolve_reference",
        arguments: { reference: "https://example.test/remote" },
      });
      expect(invalid.structuredContent).toMatchObject({ error: { code: "INVALID_REFERENCE" } });
      expect(calls).toEqual([]);
    },
  );
});
