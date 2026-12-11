import "reflect-metadata";
import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareDiagramHost } from "../../app/diagram-host.ts";
import { createFramework } from "../../framework.ts";
import { coreDefinitions } from "../../registry.ts";
import { runDiagramRecovery } from "../dot-local/recover-cli.js";
import { DotLocalRepository } from "../dot-local/repository.js";
import { SourceFiles } from "../dot-local/source-files.js";
import { nativeId } from "../dot-local/source-identities.js";
import { ownsProjectModelSource } from "../dot-local/source-ownership.js";
import { resolveEntityAlias } from "../object-merge/aliases.js";
import type { ObjectMergeRequest, ObjectMergeResolutions } from "../object-merge/contracts.js";
import { equivalenceClasses } from "../object-merge/equivalence.js";
import { nativeMergeOwnership } from "../object-merge/native-ownership.js";
import { relationObjectId } from "../relation-object-identity.js";
import { ModelService } from "../service.js";

const stamp = "2026-01-01T00:00:00.000Z";
const base = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: "Shared name",
  title: "Shared title",
  description: "",
  createdAt: stamp,
  updatedAt: stamp,
  retiredAt: null,
  tags: {},
  metadata: {},
  ...extra,
});
async function fixture(
  run: (context: {
    repository: DotLocalRepository;
    service: ModelService;
    storage: string;
    id: string;
  }) => Promise<void>,
) {
  const directory = await mkdtemp(join(tmpdir(), "object-merge-native-")),
    storage = join(directory, "storage");
  const repository = new DotLocalRepository([storage], undefined, { indexIdleMs: 60_000 }),
    service = new ModelService(repository);
  try {
    const [model] = await service.listModels();
    await run({ repository, service, storage, id: model.id });
  } finally {
    await service.close();
    await repository.close();
    await rm(directory, { recursive: true, force: true });
  }
}
async function seed(repository: DotLocalRepository, id: string) {
  await repository.createSource(id, {
    type: "project",
    object: base("project", { relations: { partOf: null } }),
  });
  for (const name of ["first", "second"])
    await repository.createSource(id, {
      type: "feature",
      object: base(name, {
        metadata: { [name]: true },
        tags: { [name]: "present" },
        relations: { project: "project", commitment: { goals: [] } },
      }),
      body: `# ${name}\n\nDetailed **${name}** Markdown.`,
    });
  await repository.createSource(id, {
    type: "scenario",
    object: base("scenario", {
      relations: {
        project: "project",
        partOf: null,
        dependsOn: [],
        commitment: { features: ["first", "second"] },
      },
    }),
  });
  return {
    first: nativeId("feature", "first"),
    second: nativeId("feature", "second"),
    scenario: nativeId("scenario", "scenario"),
  };
}
async function prepared(repository: DotLocalRepository, id: string, request: ObjectMergeRequest) {
  const resolutions: ObjectMergeResolutions = { ...request.resolutions };
  for (let step = 0; step < 8; step++) {
    const result = await repository.prepareObjectMerge(id, { ...request, resolutions });
    if (result.plan.valid || result.plan.diagnostics.some((value) => value.severity === "error"))
      return result;
    for (const conflict of result.plan.conflicts)
      if (!conflict.resolved) {
        if (conflict.allowedChoices.includes("member"))
          resolutions[conflict.id] = {
            choice: "member",
            memberId:
              conflict.values.find((value) => value.memberId === "merge-combined-bodies")
                ?.memberId ?? conflict.values[0]!.memberId,
          };
        else if (conflict.allowedChoices.includes("retain"))
          resolutions[conflict.id] = { choice: "retain" };
        else if (conflict.allowedChoices.includes("drop"))
          resolutions[conflict.id] = { choice: "drop" };
      }
  }
  throw new Error("Merge did not settle after explicit decisions.");
}

test("native consolidation merges full fields and Markdown, rewrites incoming links and all view occurrences, and persists aliases", async () => {
  await fixture(async ({ repository, service, storage, id }) => {
    const nodes = await seed(repository, id);
    let current = await service.getModel(id);
    const profile = service.getModelProfile(current.document),
      equivalent = profile.edgeTypes.find((type) => type.universalKind === "is-the-same")!;
    current = await service.apply(id, {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      operations: [
        {
          kind: "createRelationship",
          relationship: {
            id: "equivalent",
            type: equivalent.id,
            sourceId: nodes.first,
            targetId: nodes.second,
            properties: {},
          },
        },
        { kind: "createView", viewId: "only-duplicate", name: "Only duplicate" },
        {
          kind: "includeObjects",
          viewId: "only-duplicate",
          entityIds: [nodes.second, nodes.scenario],
          includeRelations: true,
        },
        { kind: "createView", viewId: "both", name: "Both" },
        {
          kind: "includeObjects",
          viewId: "both",
          entityIds: [nodes.first, nodes.second, nodes.scenario],
          includeRelations: true,
        },
      ],
    });
    expect(equivalenceClasses(current.document, profile)[0]!.memberIds).toHaveLength(2);
    const request = {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      groups: [
        {
          survivorId: nodes.first,
          memberIds: [nodes.first, nodes.second],
          requireEquivalence: true,
        },
      ],
    };
    const first = await repository.prepareObjectMerge(id, request);
    expect(first.plan.valid).toBe(false);
    expect(
      first.plan.conflicts.some(
        (conflict) => conflict.kind === "native" && conflict.path[0] === "body",
      ),
    ).toBe(true);
    expect((await repository.getSource(id, "feature", "second")).body).toContain("second");
    const result = await prepared(repository, id, request);
    expect(result.plan.diagnostics.filter((value) => value.severity === "error")).toEqual([]);
    expect(result.plan.valid).toBe(true);
    expect(result.prepared).toBeDefined();
    expect(result.prepared!.nativeChanges.find((change) => change.id === "first")!.body).toContain(
      "Detailed **second** Markdown.",
    );
    const command = {
      prepared: result.prepared!,
      planId: `merge-${randomUUID()}`,
      requestId: `merge-${randomUUID()}`,
    };
    const applied = await repository.applyPreparedObjectMerge(id, command);
    expect(applied.replayed).toBe(false);
    const after = applied.snapshot!.document;
    expect(after.entities[nodes.second]).toBeUndefined();
    expect(after.entities[nodes.first]!.metadata).toEqual({ first: true, second: true });
    expect(after.entities[nodes.first]!.tags).toEqual({ first: "present", second: "present" });
    expect(after.relationships.equivalent).toBeUndefined();
    for (const view of Object.values(after.views)) {
      expect(Object.values(view.nodes).some((node) => node.entityId === nodes.second)).toBe(false);
      expect(
        Object.values(view.nodes).filter((node) => node.entityId === nodes.first),
      ).toHaveLength(1);
    }
    const source = await repository.getSource(id, "feature", "first");
    expect(
      await readFile(
        join(storage, current.document.entities[nodes.first]!.properties.sourcePath as string),
        "utf8",
      ),
    ).toContain("Detailed **second** Markdown.");
    expect(source.body).toContain("Detailed **first** Markdown.");
    expect(source.body).toContain("Detailed **second** Markdown.");
    expect((await repository.getSource(id, "scenario", "scenario")).object.relations).toMatchObject(
      { commitment: { features: ["first"] } },
    );
    expect(
      await readFile(
        join(storage, current.document.entities[nodes.second]!.properties.sourcePath as string),
        "utf8",
      ),
    ).toContain("deletedAt:");
    expect((await repository.applyPreparedObjectMerge(id, command)).replayed).toBe(true);
    await repository.reconcile(id);
    const reloaded = await service.getModel(id);
    expect(resolveEntityAlias(reloaded.document, nodes.second)).toBe(nodes.first);
    expect(
      equivalenceClasses(reloaded.document, service.getModelProfile(reloaded.document), {
        memberId: nodes.second,
        includeSingletons: true,
      })[0]!.memberIds,
    ).toEqual([nodes.first]);
  });
}, 60_000);

test("a native source edit after review rejects the whole exact merge without touching the other members", async () => {
  await fixture(async ({ repository, service, storage, id }) => {
    const nodes = await seed(repository, id),
      current = await service.getModel(id);
    const result = await prepared(repository, id, {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      groups: [{ survivorId: nodes.first, memberIds: [nodes.second] }],
    });
    expect(result.plan.diagnostics.filter((value) => value.severity === "error")).toEqual([]);
    expect(result.prepared).toBeDefined();
    const firstPath = join(
      storage,
      current.document.entities[nodes.first]!.properties.sourcePath as string,
    );
    const secondPath = join(
      storage,
      current.document.entities[nodes.second]!.properties.sourcePath as string,
    );
    const firstBefore = await readFile(firstPath, "utf8"),
      secondBefore = await readFile(secondPath, "utf8");
    await writeFile(firstPath, `${firstBefore}\nExternal detail.\n`);
    await expect(
      repository.applyPreparedObjectMerge(id, {
        prepared: result.prepared!,
        planId: `merge-${randomUUID()}`,
        requestId: `stale-${randomUUID()}`,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await readFile(secondPath, "utf8")).toBe(secondBefore);
    expect(await readFile(firstPath, "utf8")).toBe(`${firstBefore}\nExternal detail.\n`);
  });
}, 60_000);

for (const sourceRoot of [".local/.structree", "objects"])
  test(`native consolidation at ${sourceRoot} updates every shared model and preserves view geometry`, async () => {
    const directory = await mkdtemp(join(tmpdir(), "object-merge-shared-"));
    const framework = await createFramework({
      baseDirectory: directory,
      config: {
        root: sourceRoot,
        sqlite: { path: ".local/.cache/native.sqlite", driver: "bun" },
        embeddings: { provider: "disabled" },
        sync: { watch: false, rescanIntervalMs: 0 },
        writes: { checksumGuard: true },
      },
    });
    const host = await prepareDiagramHost({
      projectRoot: directory,
      config: framework.config,
      facade: framework,
    });
    const repository = new DotLocalRepository(host.storagePaths, undefined, {
      ...host,
      indexIdleMs: 60_000,
    });
    const service = new ModelService(repository);
    try {
      const [model] = await service.listModels(),
        id = model.id,
        nodes = await seed(repository, id);
      await service.createModel({ id: "shared", name: "Shared" });
      await service.createModel({ id: "isolated", name: "Isolated", sourceScope: "isolated" });
      let peer = await service.getModel("shared");
      peer = await service.apply("shared", {
        expectedRevision: peer.document.revision,
        expectedChecksum: peer.checksum,
        operations: [
          {
            kind: "includeObjects",
            viewId: "main",
            entityIds: [nodes.second, nodes.scenario],
            includeRelations: true,
          },
        ],
      });
      const placement = Object.values(peer.document.views.main!.nodes).find(
        (node) => node.entityId === nodes.second,
      )!;
      await repository.reconcile(id);
      const current = await service.getModel(id);
      const result = await prepared(repository, id, {
        expectedRevision: current.document.revision,
        expectedChecksum: current.checksum,
        groups: [{ survivorId: nodes.first, memberIds: [nodes.second] }],
      });
      expect(result.plan.diagnostics.filter((value) => value.severity === "error")).toEqual([]);
      expect(result.prepared?.peers.map((peer) => peer.modelId)).toEqual(["shared"]);
      const applied = await repository.applyPreparedObjectMerge(id, {
        prepared: result.prepared!,
        planId: `merge-${randomUUID()}`,
        requestId: randomUUID(),
      });
      expect(applied.receipt.peers).toHaveLength(1);
      const after = await service.getModel("shared");
      expect(after.document.revision).toBe(peer.document.revision + 1);
      expect(after.document.views.main!.nodes[placement.id]).toEqual({
        ...placement,
        entityId: nodes.first,
      });
      expect(resolveEntityAlias(after.document, nodes.second)).toBe(nodes.first);
      expect((await service.getModel("isolated")).document.entities[nodes.first]).toBeUndefined();
    } finally {
      await service.close();
      await repository.close();
      await framework.close();
      await rm(directory, { recursive: true, force: true });
    }
  }, 60_000);

test("an interrupted joint native and view journal recovers every exact source under canonical ownership", async () => {
  await fixture(async ({ repository, service, storage, id }) => {
    const nodes = await seed(repository, id),
      current = await service.getModel(id);
    const result = await prepared(repository, id, {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      groups: [{ survivorId: nodes.first, memberIds: [nodes.second] }],
    });
    expect(result.prepared).toBeDefined();
    const intent = result.prepared!;
    const ownership = nativeMergeOwnership(ownsProjectModelSource);
    ownership.admit(storage, join(storage, ".structree"), coreDefinitions);
    const files = new SourceFiles(storage, {
      existing: true,
      ownsSource: ownership.owns,
      onPhase: async (phase, index) => {
        if (phase === "published" && index === 0) throw new Error("Injected interruption");
      },
    });
    await expect(
      files.withLock(() =>
        files.commit([
          ...intent.changes,
          ...intent.nativeChanges.map((change) => ({
            path: `.structree/${change.path}`,
            expectedChecksum: change.expectedChecksum,
            contents: change.contents,
          })),
        ]),
      ),
    ).rejects.toThrow("Injected interruption");
    expect(await files.hasPendingTransaction()).toBe(true);
    await runDiagramRecovery(["--storage", storage]);
    expect(await files.hasPendingTransaction()).toBe(false);
    await repository.reconcile(id);
    const after = await service.getModel(id);
    expect(after.checksum).toBe(intent.proposed.checksum);
    expect(after.document.entities[nodes.second]).toBeUndefined();
    expect((await repository.getSource(id, "feature", "first")).body).toContain(
      "Detailed **second** Markdown.",
    );
  });
}, 60_000);

test("derived native edge attributes, relationship-object references and generic links survive coalescence", async () => {
  await fixture(async ({ repository, service, id }) => {
    const nodes = await seed(repository, id);
    const project = await repository.getSource(id, "project", "project");
    await repository.updateSource(id, "project", "project", {
      expectedChecksum: project.checksum,
      body: project.body,
      object: {
        ...project.object,
        knowledgeGraph: {
          relations: [{ relationType: "supports", target: { type: "feature", id: "second" } }],
        },
      },
    });
    let current = await service.getModel(id);
    const firstEdge = Object.values(current.document.relationships).find(
      (edge) => edge.sourceId === nodes.scenario && edge.targetId === nodes.first,
    )!;
    const secondEdge = Object.values(current.document.relationships).find(
      (edge) => edge.sourceId === nodes.scenario && edge.targetId === nodes.second,
    )!;
    current = await service.apply(id, {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      operations: [
        { kind: "updateRelationship", relationshipId: firstEdge.id, metadata: { first: "keep" } },
        { kind: "updateRelationship", relationshipId: secondEdge.id, metadata: { second: "keep" } },
        { kind: "createView", viewId: "main", name: "Relationship details" },
        {
          kind: "includeObjects",
          viewId: "main",
          entityIds: [nodes.second, nodes.scenario, relationObjectId(secondEdge.id)],
          includeRelations: true,
        },
      ],
    });
    const result = await prepared(repository, id, {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      groups: [{ survivorId: nodes.first, memberIds: [nodes.second] }],
    });
    expect(result.plan.diagnostics.filter((value) => value.severity === "error")).toEqual([]);
    expect(result.prepared).toBeDefined();
    const after = (
      await repository.applyPreparedObjectMerge(id, {
        prepared: result.prepared!,
        planId: `merge-${randomUUID()}`,
        requestId: randomUUID(),
      })
    ).snapshot!.document;
    expect(after.relationships[firstEdge.id]!.metadata).toEqual({ first: "keep", second: "keep" });
    expect(after.relationships[secondEdge.id]).toBeUndefined();
    expect(
      Object.values(after.views.main!.nodes).some(
        (node) => node.entityId === relationObjectId(firstEdge.id),
      ),
    ).toBe(true);
    expect(
      Object.values(after.views.main!.nodes).some(
        (node) => node.entityId === relationObjectId(secondEdge.id),
      ),
    ).toBe(false);
    expect((await repository.getSource(id, "project", "project")).object.knowledgeGraph).toEqual({
      relations: [{ relationType: "supports", target: { type: "feature", id: "first" } }],
    });
  });
}, 60_000);

test("an imported native parent reference that becomes self-referential requires an explicit source decision", async () => {
  await fixture(async ({ repository, service, id }) => {
    await repository.createSource(id, {
      type: "project",
      object: base("first", { relations: { partOf: null } }),
    });
    await repository.createSource(id, {
      type: "project",
      object: base("second", { relations: { partOf: "first" } }),
    });
    const current = await service.getModel(id),
      first = nativeId("project", "first"),
      second = nativeId("project", "second");
    const request: ObjectMergeRequest = {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      groups: [{ survivorId: first, memberIds: [second] }],
    };
    const initial = await repository.prepareObjectMerge(id, request);
    const field = initial.plan.conflicts.find(
      (value) => value.path.join(".") === "relations.partOf",
    )!;
    expect(field).toBeDefined();
    request.resolutions = { [field.id]: { choice: "member", memberId: second } };
    const self = await repository.prepareObjectMerge(id, request);
    const conflict = self.plan.conflicts.find((value) => value.code === "MERGED_SELF_REFERENCE")!;
    expect(conflict).toBeDefined();
    expect(self.plan.valid).toBe(false);
    request.resolutions[conflict.id] = { choice: "drop" };
    const result = await repository.prepareObjectMerge(id, request);
    expect(result.plan.diagnostics.filter((value) => value.severity === "error")).toEqual([]);
    expect(result.plan.valid).toBe(true);
    await repository.applyPreparedObjectMerge(id, {
      prepared: result.prepared!,
      planId: `merge-${randomUUID()}`,
      requestId: randomUUID(),
    });
    expect((await repository.getSource(id, "project", "first")).object.relations).toEqual({
      partOf: null,
    });
  });
}, 60_000);
