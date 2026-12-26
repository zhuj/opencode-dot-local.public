import { expect, test } from "bun:test";
import { Schema } from "effect";
import {
  decision,
  fieldsObject,
  withObjectFieldsClient,
} from "../../../../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../../../../test/helpers/workflow-fixture.ts";
import { KnowledgeGraphSchema } from "../../../knowledge-graph-schema.ts";
import { BaseObjectSchema } from "../../../lib/base-schema.ts";
import type { ObjectFacade } from "../../../lib/types.ts";
import { createTask } from "../../progress/queue/mutations.ts";
import { completeWorkItem } from "../../progress/source.ts";
import { claimWork } from "../../workflows/claims.ts";
import { createWorkflowRuntime } from "../../workflows/workflow-profiles.ts";
import {
  addObservations,
  createEntities,
  createRelations,
  deleteEntities,
  deleteObservations,
  deleteRelations,
  openNodes,
  readGraph,
  searchNodes,
} from "../service.ts";
import { graphOwnedId, qualifiedName } from "../source.ts";

async function withFramework(
  testBody: (facade: Awaited<ReturnType<typeof workflowFixture>>["framework"]) => Promise<void>,
) {
  const fixture = await workflowFixture();
  try {
    await testBody(fixture.framework);
  } finally {
    await fixture.close();
  }
}
const project = (id: string, extra: Record<string, unknown> = {}) =>
  fieldsObject("project", { id, name: id, ...extra });
const ref = (type: string, id: string) => qualifiedName({ type, id });

test("creates novel draft memory and skips existing entities without editing their sources", async () => {
  await withFramework(async (framework) => {
    const existing = await framework.create("project", project("native"), "Original\n");
    const input = {
      name: "Graph Topic",
      entityType: "concept",
      observations: ["one", "one", "two"],
    };
    const result = await createEntities(framework, {
      entities: [
        { name: "native", entityType: "project", observations: ["must not be added"] },
        input,
        { ...input, observations: ["duplicate"] },
      ],
    });
    expect(result.data).toEqual({
      entities: [input],
      skipped: ["native", input.name],
    });
    const stored = await framework.get("memory", graphOwnedId(input.name));
    expect(stored.object).toMatchObject({ category: "domain", status: "draft", confidence: "low" });
    expect(
      (await openNodes(framework, { names: [input.name], observationLimit: 3 })).data.entities,
    ).toEqual([{ ...input, observationCount: 3 }]);
    expect((await framework.get("project", "native")).checksum).toBe(existing.checksum);
    expect((await createEntities(framework, { entities: [input] })).data).toEqual({
      entities: [],
      skipped: [input.name],
    });
    expect((await framework.get("memory", graphOwnedId(input.name))).checksum).toBe(
      stored.checksum,
    );
  });
});

test("reads registries and retains exact incident native and authored edges", async () => {
  await withFramework(async (framework) => {
    const projectId = "local+space id";
    await framework.create("project", project(projectId));
    await framework.create(
      "feature",
      fieldsObject("feature", {
        id: "feature",
        name: "Product item",
        relations: { project: projectId, commitment: { goals: [] } },
      }),
    );
    await createEntities(framework, {
      entities: [{ name: "Concept", entityType: "subject", observations: ["SEARCH Me"] }],
    });
    const native = {
      from: ref("feature", "feature"),
      to: ref("project", projectId),
      relationType: "native:project",
    };
    const authored = {
      from: ref("project", projectId),
      to: "Concept",
      relationType: "usesExample",
    };
    expect(
      (
        await createRelations(framework, {
          relations: [{ ...authored, from: projectId }, authored],
        })
      ).data,
    ).toEqual({ relations: [authored] });
    const opened = await openNodes(framework, { names: [ref("project", projectId), projectId] });
    expect(opened.data.entities.map(({ name }) => name)).toEqual([ref("project", projectId)]);
    expect(opened.data.relations).toEqual(expect.arrayContaining([native, authored]));
    const filtered = await readGraph(framework, { entityTypes: ["project"] });
    expect(filtered.data.relations).toEqual(expect.arrayContaining([native, authored]));
    const searched = await searchNodes(framework, { query: "search me", observationLimit: 0 });
    expect(searched.data).toEqual({
      entities: [{ name: "Concept", entityType: "subject", observations: [], observationCount: 1 }],
      relations: [authored],
    });
    await expect(createRelations(framework, { relations: [native] })).rejects.toMatchObject({
      code: "GRAPH_NATIVE_RELATION_READ_ONLY",
    });
    await expect(deleteRelations(framework, { relations: [native] })).rejects.toMatchObject({
      code: "GRAPH_NATIVE_RELATION_READ_ONLY",
    });
    expect((await deleteRelations(framework, { relations: [authored, authored] })).data).toEqual({
      success: true,
      message: "Deleted 1 of 2 relations. The rest matched nothing.",
    });
    expect((await readGraph(framework, {})).data.relations).toEqual([native]);
  });
});

test("edits exact observations while preserving native ADR fields, Markdown and metadata", async () => {
  await withFramework(async (framework) => {
    const metadata = { arbitrary: { decision: "opaque" } };
    await framework.create(
      "adr",
      fieldsObject("adr", { id: "review", decision, metadata }),
      "Original ADR\n",
    );
    const data = (
      await addObservations(framework, {
        observations: [
          { entityName: "review", contents: ["Fact", "Fact"] },
          { entityName: "review", contents: ["Fact", "fact"] },
        ],
      })
    ).data;
    expect(data.results).toEqual([
      { entityName: "review", addedObservations: ["Fact"] },
      { entityName: "review", addedObservations: ["fact"] },
    ]);
    expect(
      (
        await deleteObservations(framework, {
          deletions: [
            { entityName: "review", observations: ["Fact", "missing"] },
            { entityName: "missing-owner", observations: ["anything"] },
          ],
        })
      ).data,
    ).toEqual({
      success: true,
      message: "Deleted 1 of 3 observations. Entities not found: missing-owner",
    });
    const stored = await framework.get("adr", "review");
    expect(stored.object).toMatchObject({
      decision,
      metadata,
      knowledgeGraph: { observations: ["fact"] },
    });
    expect(stored.body).toBe("Original ADR\n");
    await expect(deleteEntities(framework, { entityNames: ["review"] })).rejects.toMatchObject({
      code: "GRAPH_CANONICAL_ENTITY",
    });
    expect((await framework.get("adr", "review")).checksum).toBe(stored.checksum);
  });
});

test("retires owned nodes without editing incoming owners or reviving past edges", async () => {
  await withFramework(async (framework) => {
    await framework.create("project", project("native"));
    const input = { name: "Concept", entityType: "subject", observations: ["first generation"] };
    await createEntities(framework, { entities: [input] });
    const link = { from: "native", to: "Concept", relationType: "relates" };
    await createRelations(framework, {
      relations: [link, { from: "Concept", to: "native", relationType: "exampleOf" }],
    });
    const native = await framework.get("project", "native");
    await expect(
      deleteEntities(framework, { entityNames: ["Concept", "native"] }),
    ).rejects.toMatchObject({
      code: "GRAPH_CANONICAL_ENTITY",
    });
    expect((await openNodes(framework, { names: ["Concept"] })).data.entities).toHaveLength(1);

    expect(
      (await deleteEntities(framework, { entityNames: ["Concept", "missing", "Concept"] })).data,
    ).toEqual({
      success: true,
      message: "Deleted 2 of 3 entities. Not found: missing",
    });
    const retired = await framework.get("memory", graphOwnedId("Concept"));
    expect(retired.object.retiredAt).toBeInstanceOf(Date);
    expect(retired.object).not.toHaveProperty("knowledgeGraph.observations");
    expect(retired.object).not.toHaveProperty("knowledgeGraph.relations");
    expect((await framework.get("project", "native")).checksum).toBe(native.checksum);
    expect((await readGraph(framework, {})).data.relations).toEqual([]);
    await createEntities(framework, {
      entities: [{ ...input, observations: ["second generation"] }],
    });
    expect((await openNodes(framework, { names: ["Concept"] })).data).toEqual({
      entities: [{ name: "Concept", entityType: "subject", observations: ["second generation"] }],
      relations: [],
    });
    expect((await createRelations(framework, { relations: [link] })).data.relations).toHaveLength(
      1,
    );
  });
});

test("requires explicit disambiguation and preserves source incompleteness without exposing header or parser values", async () => {
  await withFramework(async (framework) => {
    await framework.create("project", project("shared"));
    await framework.create("project", project("clear"));
    await framework.create(
      "feature",
      fieldsObject("feature", {
        id: "shared",
        name: "Shared",
        relations: { project: "clear", commitment: { goals: [] } },
      }),
    );
    await expect(openNodes(framework, { names: ["shared"] })).rejects.toMatchObject({
      code: "GRAPH_AMBIGUOUS",
    });
    const snapshot = await framework.sourceGraph();
    const duplicate = snapshot.nodes.find((node) => node.type === "feature");
    if (!duplicate) throw new Error("Missing test source.");
    const facade = Object.create(framework) as ObjectFacade;
    Object.defineProperty(facade, "sourceGraph", {
      value: async () => ({
        ...snapshot,
        complete: false,
        issues: [{ code: "VALIDATION", message: "secret parser value" }],
        nodes: [
          ...snapshot.nodes.map((node) =>
            node.type === "project" && node.id === "shared" ? { ...node, partial: true } : node,
          ),
          duplicate,
        ],
      }),
    });
    const observed = await openNodes(facade, { names: [ref("project", "clear")] });
    expect(observed.coverage).toMatchObject({ complete: false, sourceComplete: false });
    expect(JSON.stringify(observed)).not.toContain("secret parser value");
    expect(observed.data.entities).toHaveLength(1);
    await expect(openNodes(facade, { names: [ref("feature", "shared")] })).rejects.toMatchObject({
      code: "GRAPH_AMBIGUOUS",
    });
    await expect(openNodes(facade, { names: [ref("project", "shared")] })).rejects.toMatchObject({
      code: "GRAPH_SOURCE_PARTIAL",
    });
    expect((await openNodes(framework, { names: ["missing"] })).coverage.issues).toEqual([
      { code: "GRAPH_NAME_MISSING", name: "missing" },
    ]);
    await expect(openNodes(facade, { names: ["clear"] })).rejects.toMatchObject({
      code: "GRAPH_SOURCE_INCOMPLETE",
    });
    await expect(
      addObservations(facade, { observations: [{ entityName: "clear", contents: ["unused"] }] }),
    ).rejects.toMatchObject({ code: "GRAPH_SOURCE_INCOMPLETE" });
    expect((await readGraph(framework, { maxScan: 1 })).coverage).toMatchObject({
      sourceComplete: false,
      scan: { inspected: 1, observed: 3 },
    });
  });
});

test("validates a full batch before writes and reports successful source receipts if a late race occurs", async () => {
  await withFramework(async (framework) => {
    const first = await framework.create("project", project("first"));
    const second = await framework.create("project", project("second"));
    const change = { entityName: "first", contents: ["first fact"] };
    await expect(
      addObservations(framework, {
        observations: [change, { entityName: "nonexistent", contents: ["unused"] }],
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await framework.get("project", "first")).checksum).toBe(first.checksum);

    const facade = Object.create(framework) as ObjectFacade;
    Object.defineProperties(facade, {
      get: { value: framework.get.bind(framework), writable: true },
      sourceGraph: { value: framework.sourceGraph.bind(framework) },
      mutate: {
        value: async (...args: Parameters<typeof framework.mutate>) => {
          if (args[0].id === "second")
            await framework.update(
              "project",
              "second",
              { ...second.object, title: "Concurrent edit" },
              second.body,
              second.checksum,
            );
          return framework.mutate(...args);
        },
      },
    });
    await expect(
      addObservations(facade, {
        observations: [change, { entityName: "second", contents: ["second fact"] }],
      }),
    ).rejects.toMatchObject({
      code: "CHECKSUM_CONFLICT",
      details: { applied: [expect.objectContaining({ type: "project", id: "first" })] },
    });
    expect((await framework.get("project", "first")).object).toHaveProperty(
      "knowledgeGraph.observations",
      ["first fact"],
    );
    expect((await framework.get("project", "second")).object).toMatchObject({
      title: "Concurrent edit",
    });
    expect((await framework.get("project", "second")).object).not.toHaveProperty("knowledgeGraph");
  });
});

test("enforces managed-task claims and keeps graph reads available in strict source-only profiles", async () => {
  await withFramework(async (framework) => {
    await framework.create("project", project("owner"));
    await framework.create(
      "task_queue",
      fieldsObject("task_queue", {
        id: "queue",
        status: "active",
        relations: { project: "owner" },
      }),
    );
    await createTask(framework, {
      requestId: "graph-task",
      name: "task",
      queueId: "queue",
      title: "Managed task",
      description: "Native progress",
    });
    await addObservations(framework, {
      observations: [{ entityName: "task", contents: ["permitted"] }],
    });
    await claimWork(framework, { requestId: "graph-task-claim", id: "task", owner: "Owner" });
    const before = completeWorkItem(await framework.get("work_item", "task"));
    const token = before.object.claim?.token;
    if (!token) throw new Error("Test requires a claim.");
    await expect(
      addObservations(framework, {
        observations: [
          { entityName: "owner", contents: ["must not apply"] },
          { entityName: "task", contents: ["claimed"] },
        ],
      }),
    ).rejects.toMatchObject({ code: "STALE_CLAIM" });
    expect((await framework.get("project", "owner")).object).not.toHaveProperty("knowledgeGraph");
    expect((await framework.get("work_item", "task")).checksum).toBe(before.checksum);
    const runtime = await createWorkflowRuntime({
      config: framework.config,
      definitions: framework.definitions,
      profile: "strict-read-only",
    });
    try {
      const graph = await readGraph(runtime, {});
      expect(JSON.stringify(graph)).not.toContain(token);
      expect(graph.data.entities).toEqual(
        expect.arrayContaining([
          { name: ref("work_item", "task"), entityType: "work_item", observations: ["permitted"] },
        ]),
      );
      await expect(deleteEntities(runtime, { entityNames: ["anything"] })).rejects.toMatchObject({
        code: "READ_ONLY",
      });
    } finally {
      await runtime.close();
    }
  });
});

test("bounds serialized output, rejects oversized mutation responses before writes, and honors cancellation", async () => {
  await withFramework(async (framework) => {
    const observations = Array.from({ length: 200 }, (_, index) => `${index} ${"x".repeat(3995)}`);
    await framework.create("project", project("large", { knowledgeGraph: { observations } }));
    const read = await readGraph(framework, { observationLimit: 200 });
    expect(Buffer.byteLength(JSON.stringify(read.data), "utf8")).toBeLessThanOrEqual(512 * 1024);
    expect(read.coverage.output.truncated).toBe(true);
    expect(read.data.entities[0]).toMatchObject({ observationCount: 200 });
    await expect(
      createEntities(framework, {
        entities: [0, 1, 2].map((index) => ({
          name: `oversized-${index}`,
          entityType: "subject",
          observations: observations.slice(0, 50),
        })),
      }),
    ).rejects.toMatchObject({ code: "GRAPH_OUTPUT_LIMIT" });
    expect((await readGraph(framework, { entityTypes: ["subject"] })).data.entities).toEqual([]);
    const signal = AbortSignal.abort(new DOMException("Cancelled", "AbortError"));
    await expect(readGraph(framework, {}, signal)).rejects.toMatchObject({ name: "AbortError" });
    await expect(createEntities(framework, { entities: [] }, signal)).rejects.toMatchObject({
      name: "AbortError",
    });
  });
});

test("projects custom types and writes only to sources with explicit graph schema support", async () => {
  const schema = Schema.Struct({
    ...BaseObjectSchema.fields,
    knowledgeGraph: Schema.optionalKey(KnowledgeGraphSchema),
  });
  const homonym = Schema.Struct({
    ...BaseObjectSchema.fields,
    knowledgeGraph: Schema.optionalKey(Schema.Unknown),
  });
  await withObjectFieldsClient(
    async ({ framework }) => {
      const { relations: _relations, ...generic } = project("note");
      await framework.create("plugin_note", generic);
      const unrelated = { observations: ["Unrelated plugin state"] };
      const existing = await framework.create("plugin_homonym", {
        ...generic,
        id: "homonym",
        name: "homonym",
        knowledgeGraph: unrelated,
      });
      await framework.create("plugin_annotated", {
        ...generic,
        id: "annotated",
        name: "annotated",
      });
      expect((await readGraph(framework, {})).data.entities).toEqual([
        {
          name: ref("plugin_annotated", "annotated"),
          entityType: "plugin_annotated",
          observations: [],
        },
        { name: ref("plugin_homonym", "homonym"), entityType: "plugin_homonym", observations: [] },
        { name: ref("plugin_note", "note"), entityType: "plugin_note", observations: [] },
      ]);
      for (const entityName of ["note", "homonym"]) {
        await expect(
          addObservations(framework, { observations: [{ entityName, contents: ["unsupported"] }] }),
        ).rejects.toMatchObject({ code: "GRAPH_SOURCE_SCHEMA" });
      }
      expect((await framework.get("plugin_homonym", "homonym")).checksum).toBe(existing.checksum);
      await addObservations(framework, {
        observations: [{ entityName: "annotated", contents: ["supported"] }],
      });
      expect((await openNodes(framework, { names: ["annotated"] })).data.entities[0]).toMatchObject(
        {
          observations: ["supported"],
        },
      );
    },
    [
      {
        name: "plugin_note",
        directory: "plugin-notes",
        schema: BaseObjectSchema,
        description: "Generic custom object.",
      },
      {
        name: "plugin_homonym",
        directory: "plugin-homonyms",
        schema: homonym,
        description: "An unrelated field.",
      },
      {
        name: "plugin_annotated",
        directory: "plugin-annotations",
        schema,
        description: "Explicit graph support.",
      },
    ],
  );
});
