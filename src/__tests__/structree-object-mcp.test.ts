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
import type { StructuredIndex } from "#diagram/dot-local/structured-index.js";
import { ModelService } from "#diagram/service.js";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { lazyDiagramService, prepareDiagramHost } from "../app/diagram-host.ts";
import type { DiagramSource } from "../app/diagram-source.ts";
import { registerObjectReferenceTool } from "../app/object-reference-mcp.ts";
import { registerStructreeObjectTools } from "../app/structree-object-mcp.ts";
import { StructreeObjectService } from "../app/structree-object-service.ts";
import type { ObjectFacade, ReadObject } from "../lib/types.ts";
import type { WatchSource } from "../lib/vault/watcher.ts";
import { createMcpServer } from "../mcp.ts";
import { registerCoreObjectReads } from "../object-core-tools.ts";
import { createCoreRegistry } from "../registry.ts";
import type { FileBackend } from "../subsystems/file-tools.ts";
import { parseMemoryFilesConfig } from "../subsystems/memory/files/config.ts";
import { MemoryFilesService } from "../subsystems/memory/files/service.ts";
import { formatObjectReference, objectReference } from "../subsystems/object-references.ts";
import { parseProgressFilesConfig } from "../subsystems/progress/files/config.ts";
import { ProgressFilesService } from "../subsystems/progress/files/service.ts";
import { mutateObjectLifecycle } from "../subsystems/workflows/mutations.ts";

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
      for (const name of ["structree_get", "archimate_get", "objects_get"]) {
        const projected = await call(client, name, { ...selected, fields: ["label"] });
        const value = name === "objects_get" ? projected : projected.source;
        expect(value).toMatchObject({
          object: { label: "Payments reviewed" },
          projection: { fields: ["label"] },
        });
        expect(value).not.toHaveProperty("body");
        const result = await call(client, name, {
          ...selected,
          format: "normalized",
          fields: ["label"],
        });
        expect(result).toMatchObject({
          data: { label: "Payments reviewed" },
          meta: {
            ...selected,
            reference: objectReference(address),
            path: current.path,
            checksum: current.checksum,
            partial: false,
          },
        });
        expect(result.meta).not.toHaveProperty("body");
      }
      const body = await call(client, "structree_get", {
        ...selected,
        format: "normalized",
        includeBody: true,
      });
      expect(body).toHaveProperty("meta.body", "");
      for (const name of ["structree_list", "archimate_list", "objects_list"]) {
        const filter = { type: address.type, storageId: storage.id, fields: ["missing"] };
        const projected = await call(client, name, filter);
        expect(projected).toHaveProperty("objects.0.object", {});
        expect(projected).not.toHaveProperty("objects.0.body");
        const result = await call(client, name, { ...filter, format: "normalized" });
        expect(result).toMatchObject({
          data: [{ data: {}, meta: selected }],
          meta: { total: 1, limit: 50, offset: 0 },
          next: [],
        });
      }
      const denied = await client.callTool({
        name: "archimate_get",
        arguments: { storageId: storage.id, type: "project", id: "anything", format: "normalized" },
      });
      expect(denied.structuredContent).toMatchObject({
        error: { code: "OBJECT_SUBSYSTEM_MISMATCH" },
      });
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
    await expect(access(join(directory, ".local/objects"))).rejects.toMatchObject({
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

test("fields-only reads omit partial source body and raw unless explicitly requested", async () => {
  const address = { type: "project", id: "partial-project" };
  const privateDiagnostic = "unredacted-diagnostic-value";
  const issue = { code: "INVALID_HEADER", message: privateDiagnostic };
  const partial: ReadObject = {
    ...address,
    partial: true,
    object: { id: address.id, title: "Recovered" },
    path: "projects/partial-project.md",
    checksum: "c".repeat(64),
    body: "Recovered body",
    raw: "Unparsed source",
    issues: [issue],
    identity: { ...address, source: "filename" },
    assurance: {
      complete: false,
      identity: "unverified",
      issues: [{ ...issue, path: "other.md" }],
    },
  };
  const selectedFacade = {
    ...facade,
    async get() {
      return partial;
    },
  };
  await withClient(selectedFacade, {}, async (client) => {
    const get = (selection: Record<string, unknown>) =>
      call(client, "objects_get", { ...address, ...selection });
    expect(await get({})).toMatchObject({ partial: true, body: partial.body, raw: partial.raw });
    const compact = await get({ fields: ["title"] });
    expect(compact).toMatchObject({ object: { title: "Recovered" }, partial: true });
    expect(compact).not.toHaveProperty("body");
    expect(compact).not.toHaveProperty("raw");
    expect(await get({ fields: ["title"], includeBody: true })).toMatchObject({
      body: partial.body,
      raw: partial.raw,
    });
    const normalized = await get({ format: "normalized", fields: ["title"] });
    expect(normalized).toMatchObject({
      data: { title: "Recovered" },
      meta: {
        ...address,
        partial: true,
        identity: partial.identity,
        assurance: { complete: false, identity: "unverified" },
      },
      warnings: [{ code: "PARTIAL_SOURCE" }, { code: "UNVERIFIED_IDENTITY" }],
    });
    expect(normalized).not.toHaveProperty("meta.body");
    expect(JSON.stringify(normalized)).not.toContain(privateDiagnostic);
    const withBody = await get({ format: "normalized", includeBody: true });
    expect(withBody).toHaveProperty("meta.body", partial.body);
    expect(withBody).not.toHaveProperty("meta.raw");
  });
});

test("object list options preserve safe restart details for a lifecycle-invalidated cursor", async () => {
  const runtime = await workflowFixture();
  const first = { type: "project", id: "first" };
  const second = { type: "project", id: "second" };
  const hiddenTitle = "Unpublished project title";
  const fields = ["id"];
  try {
    await runtime.framework.create(first.type, fieldsObject(first.type, { id: first.id }));
    const stored = await runtime.framework.create(
      second.type,
      fieldsObject(second.type, { id: second.id, title: hiddenTitle }),
    );
    await withClient(runtime.framework, {}, async (client) => {
      const list = (args: Record<string, unknown>) =>
        client.callTool({
          name: "objects_list",
          arguments: { type: first.type, limit: 1, ...args },
        });
      const seen = await call(client, "objects_list", { type: first.type, limit: 1 });
      const continuation = seen.continuation;
      if (!isRecord(continuation) || typeof continuation.cursor !== "string")
        throw new Error("Expected a retained native list cursor.");
      const { cursor } = continuation;
      await mutateObjectLifecycle(runtime.framework, {
        ...second,
        expectedChecksum: stored.checksum,
        action: "archive",
      });
      for (const options of [{ fields }, { fields, format: "normalized" }]) {
        const unavailable = await list({ ...options, cursor });
        expect(unavailable.isError).toBe(true);
        expect(unavailable.structuredContent).toEqual({
          error: {
            code: "SNAPSHOT_UNAVAILABLE",
            message: "Restart the list without a cursor to obtain a fresh observation.",
            details: { retryAutomatically: false, restartRequired: true },
          },
        });
        expect(JSON.stringify(unavailable)).not.toContain(hiddenTitle);
        expect(JSON.stringify(unavailable)).not.toContain(cursor);
      }
      expect((await list({ fields, format: "normalized" })).structuredContent).toMatchObject({
        data: [{ data: { id: first.id } }],
        meta: { total: 1, continuation: null },
        next: [],
      });
    });
  } finally {
    await runtime.close();
  }
}, 60_000);

async function withMountedReads(
  runtime: Awaited<ReturnType<typeof workflowFixture>>,
  run: (objects: StructreeObjectService, repository: DotLocalRepository) => Promise<void>,
) {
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
  try {
    await run(new StructreeObjectService(async () => service), repository);
  } finally {
    await service.close();
    await repository.close();
  }
}

async function mountedReadFixture(repository: DotLocalRepository, storageId: string) {
  const internal = repository as unknown as {
    mounts: Map<
      string,
      { index: StructuredIndex; framework: DiagramSource; watcher?: WatchSource }
    >;
  };
  const mount = internal.mounts.get(storageId);
  if (!mount) throw new Error("Expected a live storage mount.");
  await mount.watcher?.close();
  return mount;
}

test("ordinary batch and opt-in scoped gets exclude archived and tombstoned native sources", async () => {
  const runtime = await workflowFixture();
  try {
    const visible = { type: "project", id: "visible" };
    const archived = { type: "project", id: "archived" };
    const deleted = { type: "project", id: "deleted" };
    const body = "Unpublished fixture body";
    for (const address of [visible, archived, deleted])
      await runtime.framework.create(
        address.type,
        fieldsObject(address.type, { id: address.id }),
        body,
      );
    const toArchive = await runtime.framework.get(archived.type, archived.id);
    const toDelete = await runtime.framework.get(deleted.type, deleted.id);
    await mutateObjectLifecycle(runtime.framework, {
      ...archived,
      expectedChecksum: toArchive.checksum,
      action: "archive",
    });
    await runtime.framework.delete(deleted.type, deleted.id, toDelete.checksum);
    await withMountedReads(runtime, async (objects) => {
      const { storageId } = await objects.get(visible);
      const before = await runtime.framework.list(visible.type, { visibility: "hidden" });
      expect(before.total).toBe(2);
      await withClient(runtime.framework, { objects }, async (client) => {
        for (const address of [archived, deleted]) {
          expect((await call(client, "objects_get", { ...address, storageId })).body).toBe(body);
          for (const selection of [address, { ...address, storageId }]) {
            for (const options of [
              {},
              { includeBody: true },
              { fields: ["id"], format: "normalized" },
            ]) {
              const result = await client.callTool({
                name: "objects_get_many",
                arguments: { items: [visible, selection], ...options },
              });
              expect(result.isError).toBe(true);
              expect(result.structuredContent).toEqual({
                error: {
                  code: "NOT_FOUND",
                  message: "The selected source does not exist or is not visible.",
                  details: { index: 1, retryAutomatically: false },
                },
              });
              expect(JSON.stringify(result)).not.toContain(body);
            }
          }
          for (const name of ["objects_get", "structree_get"]) {
            const result = await client.callTool({
              name,
              arguments: { ...address, storageId, fields: ["id"] },
            });
            expect(result.structuredContent).toMatchObject({ error: { code: "NOT_FOUND" } });
          }
        }
      });
      expect(
        (await runtime.framework.list(visible.type, { visibility: "hidden" })).objects,
      ).toEqual(before.objects);
    });
  } finally {
    await runtime.close();
  }
}, 60_000);

test("new scoped reads reject a mounted native projection retaining an unobserved row", async () => {
  const runtime = await workflowFixture();
  try {
    const address = { type: "project", id: "retained" };
    const retainedTitle = "Retained preimage";
    const stored = await runtime.framework.create(
      address.type,
      fieldsObject(address.type, { id: address.id, title: retainedTitle }),
    );
    const path = join(runtime.framework.config.root, stored.path);
    await withMountedReads(runtime, async (objects, repository) => {
      const { storageId } = await objects.get(address);
      const qualified = { type: componentType, id: "independent-component" };
      await objects.create(
        qualified.type,
        {
          id: qualified.id,
          type: "archimate4:applicationComponent",
          label: "Independent component",
          properties: {},
        },
        undefined,
      );
      const mount = await mountedReadFixture(repository, storageId);
      const intact = await readFile(path);
      await writeFile(path, Buffer.from([0xff, 0xfe]));
      expect(mount.index.nativeStatus()?.complete).toBe(true);
      expect((await runtime.framework.list(address.type)).complete).toBe(false);
      const selected = { ...address, storageId };
      const format = "normalized";
      const fields = ["title"];
      await withClient(runtime.framework, { objects }, async (client) => {
        const assertIncomplete = async () => {
          expect(await call(client, "objects_get", selected)).toMatchObject({
            checksum: stored.checksum,
            object: { title: retainedTitle },
          });
          expect(
            await call(client, "structree_list", { type: address.type, storageId }),
          ).toMatchObject({ total: 1 });
          for (const [name, args] of [
            ["objects_get", { ...selected, format }],
            ["objects_list", { type: address.type, storageId, fields }],
            ["structree_get", { ...selected, fields }],
            ["structree_get", { ...selected, includeBody: true }],
            ["structree_list", { storageId, format }],
            ["structree_list", { storageId, subsystem: "structree", fields }],
            ["objects_get_many", { items: [qualified, selected], fields }],
          ] as const) {
            const result = await client.callTool({ name, arguments: args });
            expect(result.isError).toBe(true);
            expect(result.structuredContent).toMatchObject({
              error: {
                code: "NATIVE_PROJECTION_INCOMPLETE",
                message: "Reconcile the mounted native source inventory before retrying the read.",
                details: { retryAutomatically: false },
              },
            });
            expect(JSON.stringify(result)).not.toContain(retainedTitle);
            expect(result.structuredContent).not.toHaveProperty("data");
            expect(result.structuredContent).not.toHaveProperty("objects");
          }
        };
        await assertIncomplete();
        await repository.rebuildIndex(storageId);
        expect(mount.index.nativeStatus()?.complete).toBe(false);
        await assertIncomplete();
        expect(await call(client, "archimate_get", { ...qualified, format })).toHaveProperty(
          "data.label",
          "Independent component",
        );
        expect(await call(client, "archimate_list", { storageId, format })).toMatchObject({
          data: [{ data: { label: "Independent component" } }],
        });
        await writeFile(path, intact);
        expect(
          await call(client, "objects_get_many", { items: [selected], format, fields }),
        ).toMatchObject({
          data: [{ data: { title: retainedTitle }, meta: { checksum: stored.checksum } }],
        });
      });
    });
  } finally {
    await runtime.close();
  }
}, 60_000);

test.each(["archive", "tombstone"] as const)(
  "ordinary reads observe post-mount lifecycle changes (%s) even when native publication fails",
  async (action) => {
    const runtime = await workflowFixture();
    const address = { type: "project", id: "becomes-hidden" };
    try {
      const stored = await runtime.framework.create(
        address.type,
        fieldsObject(address.type, { id: address.id, title: "Previous active title" }),
      );
      await withMountedReads(runtime, async (objects, repository) => {
        const { storageId } = await objects.get(address);
        const mount = await mountedReadFixture(repository, storageId);
        const publish = mount.index.publishNative;
        let failedPublications = 0;
        mount.index.publishNative = () => {
          failedPublications++;
          throw new Error("Fixture native publication failure");
        };
        try {
          const archived =
            action === "archive"
              ? await mutateObjectLifecycle(runtime.framework, {
                  ...address,
                  action,
                  expectedChecksum: stored.checksum,
                })
              : undefined;
          if (!archived) await runtime.framework.delete(address.type, address.id, stored.checksum);
          const scoped = { ...address, storageId };
          await withClient(runtime.framework, { objects }, async (client) => {
            const assertHidden = async () => {
              for (const [name, args] of [
                ["objects_get", { ...scoped, format: "normalized" }],
                ["objects_get_many", { items: [scoped], includeBody: true }],
              ] as const) {
                const result = await client.callTool({ name, arguments: args });
                expect(result.isError).toBe(true);
                expect(result.structuredContent).toMatchObject({ error: { code: "NOT_FOUND" } });
                expect(JSON.stringify(result)).not.toContain("Previous active title");
              }
              const typed = await call(client, "objects_list", {
                type: address.type,
                storageId,
                format: "normalized",
              });
              expect(typed).toMatchObject({ data: [], meta: { total: 0 } });
              expect(typed).not.toHaveProperty("meta.observationToken");
              const mixed = await call(client, "structree_list", {
                storageId,
                format: "normalized",
              });
              expect(JSON.stringify(mixed)).not.toContain(address.id);
              expect(mixed).not.toHaveProperty("meta.observationToken");
            };
            expect((await call(client, "objects_get", scoped)).checksum).toBe(stored.checksum);
            await assertHidden();
            await expect(repository.rebuildIndex(storageId)).rejects.toMatchObject({
              code: "PROJECTION_PENDING",
            });
            expect(failedPublications).toBeGreaterThan(0);
            expect(mount.index.nativeStatus()?.complete).toBe(true);
            expect((await call(client, "objects_get", scoped)).checksum).toBe(stored.checksum);
            await assertHidden();
            mount.index.publishNative = publish;
            if (archived) {
              const restored = await mutateObjectLifecycle(runtime.framework, {
                ...address,
                action: "unarchive",
                expectedChecksum: archived.checksum,
              });
              expect(
                await call(client, "objects_get_many", {
                  items: [scoped],
                  format: "normalized",
                  fields: ["title"],
                }),
              ).toMatchObject({
                data: [
                  {
                    data: { title: "Previous active title" },
                    meta: { checksum: restored.checksum },
                  },
                ],
              });
            } else {
              await repository.rebuildIndex(storageId);
              await assertHidden();
            }
          });
        } finally {
          mount.index.publishNative = publish;
        }
      });
    } finally {
      await runtime.close();
    }
  },
  60_000,
);

test("ordinary mounted native reads do not require the graph cache for scope resolution", async () => {
  const runtime = await workflowFixture();
  const address = { type: "project", id: "native-without-graph" };
  try {
    const stored = await runtime.framework.create(
      address.type,
      fieldsObject(address.type, { id: address.id }),
    );
    await withMountedReads(runtime, async (objects, repository) => {
      const { storageId } = await objects.get(address);
      const mount = await mountedReadFixture(repository, storageId);
      const { readSnapshot, readModel } = mount.index;
      const unavailableGraph = () => {
        throw new Error("Fixture graph cache unavailable");
      };
      mount.index.readSnapshot = unavailableGraph;
      mount.index.readModel = unavailableGraph;
      const format = "normalized";
      try {
        await withClient(runtime.framework, { objects }, async (client) => {
          expect(
            await call(client, "objects_get", { ...address, storageId, format }),
          ).toMatchObject({
            data: { id: address.id },
            meta: { checksum: stored.checksum },
          });
          expect(
            await call(client, "objects_list", { type: address.type, storageId, format }),
          ).toMatchObject({ data: [{ data: { id: address.id } }], meta: { total: 1 } });
          expect(
            await call(client, "objects_get_many", { items: [{ ...address, storageId }], format }),
          ).toMatchObject({ data: [{ data: { id: address.id } }] });
          const mixed = await client.callTool({
            name: "structree_list",
            arguments: { storageId, format },
          });
          expect(mixed.isError).toBe(true);
          expect(mixed.structuredContent).toMatchObject({
            error: { code: "NATIVE_PROJECTION_INCOMPLETE" },
          });
          expect(JSON.stringify(mixed)).not.toContain("Fixture graph cache unavailable");
        });
      } finally {
        mount.index.readSnapshot = readSnapshot;
        mount.index.readModel = readModel;
      }
    });
  } finally {
    await runtime.close();
  }
}, 60_000);

test("opt-in mounted typed pages retain the legacy native identity order", async () => {
  const runtime = await workflowFixture();
  try {
    const type = "project";
    for (const id of ["ordered_a", "ordered-a"])
      await runtime.framework.create(type, fieldsObject(type, { id }));
    await withMountedReads(runtime, async (objects) => {
      const { storageId } = await objects.get({ type, id: "ordered-a" });
      await withClient(runtime.framework, { objects }, async (client) => {
        const scope = { type, storageId, limit: 1 };
        expect(await call(client, "objects_list", scope)).toMatchObject({
          objects: [{ id: "ordered-a" }],
          total: 2,
        });
        expect(
          await call(client, "objects_list", { ...scope, format: "normalized" }),
        ).toMatchObject({
          data: [{ data: { id: "ordered-a" } }],
          meta: { total: 2 },
        });
      });
    });
  } finally {
    await runtime.close();
  }
}, 60_000);

test("ordinary mounted reads do not expose optimistic native cache attributes", async () => {
  const runtime = await workflowFixture();
  const address = { type: "project", id: "pending" };
  try {
    await runtime.framework.create(
      address.type,
      fieldsObject(address.type, { id: address.id, title: "Durable" }),
    );
    await withMountedReads(runtime, async (objects, repository) => {
      const { storageId, source } = await objects.get(address);
      const mount = await mountedReadFixture(repository, storageId);
      const { promise: held, resolve: release } = Promise.withResolvers<void>();
      const { promise: ready, resolve: published } = Promise.withResolvers<void>();
      const replace = mount.framework.replace;
      const publish = mount.index.publishNative;
      mount.framework.replace = async (...args) => {
        await held;
        return replace(...args);
      };
      mount.index.publishNative = function (snapshot, options) {
        const result = publish.call(this, snapshot, options);
        if (snapshot.objects.some(({ object }) => object.title === "Optimistic")) published();
        return result;
      };
      const pending = repository.updateSource(storageId, address.type, address.id, {
        object: { ...source.object, title: "Optimistic" },
        body: "Unconfirmed body",
        expectedChecksum: source.checksum,
      });
      try {
        await Promise.race([
          ready,
          pending.then(() => {
            throw new Error("Missing pending publication.");
          }),
        ]);
        expect(mount.index.readModel()?.pendingSourceWrite).toBe(true);
        expect((await objects.get(address)).source.object.title).toBe("Optimistic");
        const scope = { ...address, storageId };
        await withClient(runtime.framework, { objects }, async (client) => {
          const read = await call(client, "objects_get_many", {
            items: [scope, scope],
            fields: ["title"],
            format: "normalized",
            includeBody: true,
          });
          expect(read).toMatchObject({
            data: [
              { data: { title: "Durable" }, meta: { checksum: source.checksum } },
              { data: { title: "Durable" }, meta: { checksum: source.checksum } },
            ],
          });
          expect(JSON.stringify(read)).not.toContain("Unconfirmed body");
        });
      } finally {
        release();
        try {
          await pending;
        } finally {
          mount.framework.replace = replace;
          mount.index.publishNative = publish;
        }
      }
    });
  } finally {
    await runtime.close();
  }
}, 60_000);

test.each(["active", "archived"] as const)(
  "ordinary mounted native lists reject %s duplicate identities before filtering or paging",
  async (visibility) => {
    const runtime = await workflowFixture();
    const address = { type: "project", id: "conflicting" };
    try {
      const stored = await runtime.framework.create(
        address.type,
        fieldsObject(address.type, { id: address.id, title: "Duplicate fixture" }),
      );
      if (visibility === "archived") {
        await mutateObjectLifecycle(runtime.framework, {
          ...address,
          action: "archive",
          expectedChecksum: stored.checksum,
        });
      }
      await withMountedReads(runtime, async (objects, repository) => {
        const { storageId } = await objects.get(address);
        const path = join(runtime.framework.config.root, stored.path);
        await writeFile(join(path, "../copy.md"), await readFile(path));
        await repository.rebuildIndex(storageId);
        await withClient(runtime.framework, { objects }, async (client) => {
          expect(
            await call(client, "structree_list", { type: address.type, storageId }),
          ).toMatchObject({
            total: visibility === "active" ? 2 : 0,
          });
          for (const selection of [{ type: address.type }, {}, { subsystem: "structree" }]) {
            const result = await client.callTool({
              name: "structree_list",
              arguments: {
                ...selection,
                storageId,
                fields: ["id"],
                text: "no-match",
                limit: 1,
                offset: 1,
              },
            });
            expect(result.isError).toBe(true);
            expect(result.structuredContent).toEqual({
              error: {
                code: "DUPLICATE_ID",
                message:
                  "Multiple native sources claim an identity. Resolve the duplicate source files before retrying.",
                details: { retryAutomatically: false },
              },
            });
            expect(JSON.stringify(result)).not.toContain(address.id);
          }
        });
      });
    } finally {
      await runtime.close();
    }
  },
  60_000,
);

test("includeBody-only Structree and ArchiMate validation omits rejected keys", async () => {
  const disallowed = "do-not-echo-this-argument";
  const objects = new StructreeObjectService(async () => unused());
  await withClient(facade, { objects }, async (client) => {
    for (const name of ["structree_get", "archimate_get"]) {
      const result = await client.callTool({
        name,
        arguments: { type: componentType, id: "component", includeBody: false, [disallowed]: true },
      });
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result)).toContain("Invalid read arguments.");
      expect(JSON.stringify(result)).not.toContain(disallowed);
    }
  });
});

test("opt-in mounted read guidance names safe recovery without echoing input", async () => {
  const runtime = await workflowFixture();
  try {
    await withMountedReads(runtime, async (objects) => {
      await withClient(runtime.framework, { objects }, async (client) => {
        for (const [name, args, code, guidance] of [
          [
            "structree_get",
            { type: "unknown_fixture_type", id: "sample", includeBody: false },
            "UNKNOWN_SOURCE_TYPE",
            "Select a canonical type using structree_types if this host exposes it; otherwise consult a supporting host or catalog (for example, development or full) with the relevant sources.",
          ],
          [
            "objects_get",
            { type: "project", id: "sample", storageId: "private-fixture-storage", fields: ["id"] },
            "UNKNOWN_STORAGE",
            "Select a mounted storageId.",
          ],
          [
            "objects_list",
            { type: componentType, format: "normalized", cursor: "private-fixture-cursor" },
            "UNSUPPORTED_CAPABILITY",
            "Qualified source pages use offset and limit, not cursors.",
          ],
        ] as const) {
          const result = await client.callTool({ name, arguments: args });
          expect(result.isError).toBe(true);
          expect(result.structuredContent).toEqual({
            error: {
              code,
              message: guidance,
              details: { retryAutomatically: false },
            },
          });
          expect(JSON.stringify(result)).not.toContain("private-fixture");
          expect(JSON.stringify(result)).not.toContain("unknown_fixture_type");
        }
      });
    });
  } finally {
    await runtime.close();
  }
}, 60_000);

test("minimal catalog mounted unknown-type guidance does not require structree_types", async () => {
  const runtime = await workflowFixture();
  const { framework, directory } = runtime;
  const diagram = lazyDiagramService({
    projectRoot: directory,
    config: framework.config,
    facade: framework,
  });
  try {
    const known = { type: "project", id: "known-project" };
    await framework.create(known.type, fieldsObject(known.type, { id: known.id }));
    const unknown = { type: "node:private-fixture:missing", id: "private-fixture-mounted-id" };
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = serveStdio(
      () =>
        createMcpServer(framework, framework.config.server, {
          projectRoot: directory,
          diagram: diagram.get,
          toolCatalog: "minimal",
        }),
      { transport: serverTransport },
    );
    const client = new Client({ name: "minimal-object-read-test", version: "1" });
    try {
      await client.connect(clientTransport);
      const names = (await client.listTools()).tools.map(({ name }) => name);
      expect(names).toContain("objects_get_many");
      expect(names).not.toContain("structree_types");
      const result = await client.callTool({
        name: "objects_get_many",
        arguments: { items: [known, unknown], fields: ["id"] },
      });
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result)).not.toContain(unknown.type);
      expect(JSON.stringify(result)).not.toContain(unknown.id);
      expect(result.structuredContent).toEqual({
        error: {
          code: "UNKNOWN_SOURCE_TYPE",
          message:
            "Select a canonical type using structree_types if this host exposes it; otherwise consult a supporting host or catalog (for example, development or full) with the relevant sources.",
          details: { index: 1, retryAutomatically: false },
        },
      });
    } finally {
      await client.close();
      await server.close();
    }
  } finally {
    await diagram.close();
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
