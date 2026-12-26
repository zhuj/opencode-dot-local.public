import "reflect-metadata";
import { expect, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Operation } from "#diagram/contracts.js";
import { applyOperations } from "#diagram/domain.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import {
  createEdgeEndpointResolver,
  edgeLabelOccurrenceId,
} from "#diagram/edge-label-endpoints.js";
import { projectDiagram } from "#diagram/glsp/diagram-projection.js";
import { edgeKey, nodeKey } from "#diagram/glsp/wire.js";
import { projectView } from "#diagram/projections.js";
import { relationObjectId, relationObjectSourceId } from "#diagram/relation-objects.js";
import { ModelService } from "#diagram/service.js";
import { fieldsObject } from "../../test/helpers/object-fields-fixture.ts";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";
import { StructreeObjectService } from "../app/structree-object-service.ts";
import type { StructreeSlot } from "../subsystems/structree/object-schema.ts";

const componentType = "node:archimate4:applicationComponent";
const associationType = "edge:archimate4:association";
const estimateType = "node:estimation:estimate";

async function fixture() {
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
  const [storage] = await repository.listStorages();
  if (!storage) throw new Error("Expected canonical object storage");
  const apply = async (operations: Operation[]) => {
    const base = await service.getModel(storage.id);
    return service.apply(storage.id, {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations,
    });
  };
  return {
    ...runtime,
    repository,
    service,
    objects,
    id: storage.id,
    apply,
    async close() {
      await service.close();
      await repository.close();
      await runtime.close();
    },
  };
}

test("general object patches preserve native bodies and subsystem-owned domain fields", async () => {
  const f = await fixture();
  try {
    const nativeAddress = { type: "project", id: "shared-project" };
    const body = "# Shared project\n\nKeep this Markdown and its evidence.\n";
    await f.objects.create(
      nativeAddress.type,
      fieldsObject("project", {
        id: nativeAddress.id,
        title: "Original project",
        tags: { team: "alpha", status: "retained" },
        metadata: {
          subsystem: { owner: "portfolio", future: { keep: true } },
          structree: { review: "retained" },
        },
      }),
      body,
    );
    const native = (await f.objects.get(nativeAddress)).source;
    await f.objects.patch(nativeAddress, {
      expectedChecksum: native.checksum,
      patch: {
        title: "Reviewed project",
        metadata: { subsystem: { owner: "delivery" } },
        tags: { team: "beta" },
      },
    });
    const updated = (await f.objects.get(nativeAddress)).source;
    expect(updated.object).toMatchObject({
      title: "Reviewed project",
      description: "Optional object fields",
      relations: { partOf: null },
      tags: { team: "beta", status: "retained" },
      metadata: {
        subsystem: { owner: "delivery", future: { keep: true } },
        structree: { review: "retained" },
      },
    });
    expect(updated.body).toBe(body);
    expect((await f.framework.get(nativeAddress.type, nativeAddress.id)).body).toBe(body);
    await expect(
      f.objects.patch(nativeAddress, {
        expectedChecksum: native.checksum,
        patch: { title: "Stale edit" },
      }),
    ).rejects.toMatchObject({ code: "CHECKSUM_CONFLICT" });

    const domainAddress = { type: estimateType, id: "implementation" };
    await f.objects.create(
      estimateType,
      {
        id: domainAddress.id,
        type: "estimation:estimate",
        label: "Implementation",
        properties: { optimistic: 1, mostLikely: 2, pessimistic: 5 },
        metadata: {
          subsystem: { owner: "planning", future: { keep: true } },
          structree: { review: "retained" },
        },
        tags: { team: "alpha", context: "shared" },
        ports: [{ id: "context", label: "Context", direction: "both" }],
      },
      undefined,
    );
    const domain = (await f.objects.get(domainAddress)).source;
    await f.objects.patch(domainAddress, {
      expectedChecksum: domain.checksum,
      patch: {
        properties: { mostLikely: 3 },
        metadata: { structree: { approved: true } },
        tags: { team: "beta" },
      },
    });
    const revised = (await f.objects.get(domainAddress)).source;
    expect(revised.object).toMatchObject({
      id: domainAddress.id,
      type: "estimation:estimate",
      label: "Implementation",
      properties: { optimistic: 1, mostLikely: 3, pessimistic: 5 },
      metadata: {
        subsystem: { owner: "planning", future: { keep: true } },
        structree: { review: "retained", approved: true },
      },
      tags: { team: "beta", context: "shared" },
      ports: [{ id: "context", label: "Context", direction: "both" }],
    });
    const sourcePath = join(f.directory, ".local", revised.path);
    const bytes = await readFile(sourcePath, "utf8");
    await expect(
      f.objects.patch(domainAddress, {
        expectedChecksum: revised.checksum,
        patch: { properties: { unregisteredField: true } },
      }),
    ).rejects.toMatchObject({ code: "INVALID_SOURCE" });
    expect(await readFile(sourcePath, "utf8")).toBe(bytes);
    expect(
      (await f.objects.list({ type: estimateType })).objects.map((object) => object.id),
    ).toEqual([domainAddress.id]);
  } finally {
    await f.close();
  }
}, 60_000);

test("unrelated repository transactions do not receive temporary nodes for existing relationships", async () => {
  const f = await fixture();
  try {
    for (const id of ["left", "right"])
      await f.objects.create(
        componentType,
        { id, type: "archimate4:applicationComponent", label: id, properties: {} },
        undefined,
      );
    const snapshot = await f.service.getModel(f.id);
    const profile = f.service.getModelProfile(snapshot.document);
    const relates = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
    await f.apply(
      Array.from(
        { length: 32 },
        (_, index): Operation => ({
          kind: "createRelationship",
          relationship: {
            id: `context-${index}`,
            type: relates,
            sourceId: "left",
            targetId: "right",
            properties: {},
          },
        }),
      ),
    );
    const before = await f.service.getModel(f.id);
    const entityIds = Object.keys(before.document.entities).sort();
    expect(Object.keys(before.document.relationships)).toHaveLength(32);
    let observed = false;
    const preview = await f.repository.previewTransaction(
      f.id,
      before.document.revision,
      before.checksum,
      (document) => {
        observed = true;
        expect(Object.keys(document.entities).sort()).toEqual(entityIds);
        expect(Object.keys(document.entities).some((id) => id.startsWith("relation-object-"))).toBe(
          false,
        );
        return applyOperations(document, profile, [
          { kind: "updateEntity", entityId: "left", label: "Reviewed" },
        ]);
      },
    );
    expect(observed).toBe(true);
    expect(preview.valid).toBe(true);
    const pointerId = relationObjectId("context-0");
    const tampered = await f.repository.previewTransaction(
      f.id,
      before.document.revision,
      before.checksum,
      (document) => {
        const changed = applyOperations(document, profile, [
          {
            kind: "createRelationship",
            relationship: {
              id: "tampered-pointer",
              type: relates,
              sourceId: "left",
              targetId: pointerId,
              properties: {},
            },
          },
        ]);
        changed.entities[pointerId]!.metadata = { separateDefinition: true };
        return changed;
      },
    );
    expect(tampered.valid).toBe(false);
    expect(tampered.diagnostics.some((issue) => issue.code === "SOURCE_EDIT_REQUIRED")).toBe(true);
    expect((await f.service.getModel(f.id)).checksum).toBe(before.checksum);
  } finally {
    await f.close();
  }
}, 60_000);

test("general native-to-ArchiMate links share source identity in every presentation without changing saved views", async () => {
  const f = await fixture();
  try {
    const source = { type: "project", id: "delivery" };
    const target = { type: componentType, id: "checkout" };
    await f.objects.create(
      source.type,
      fieldsObject("project", { id: source.id, title: "Delivery project" }),
      "Project notes",
    );
    await f.objects.create(
      target.type,
      {
        id: target.id,
        type: "archimate4:applicationComponent",
        label: "Checkout service",
        properties: {},
      },
      undefined,
    );
    await f.apply([
      {
        kind: "createView",
        viewId: "manual",
        name: "Manual view",
        viewTypeId: "general",
      },
    ]);
    const before = await f.service.getModel(f.id);
    const native = (await f.objects.get(source)).source;
    const architecture = (await f.objects.get(target)).source;
    await f.objects.link({
      id: "delivers-checkout",
      source,
      target,
      relation: "custom",
      verb: "delivers",
    });
    const linked = await f.service.getModel(f.id);
    expect(linked.document.views).toEqual(before.document.views);
    expect(Object.keys(linked.document.entities).sort()).toEqual(
      Object.keys(before.document.entities).sort(),
    );
    expect(linked.document.relationships["delivers-checkout"]).toMatchObject({
      sourceId: native.entityId,
      targetId: architecture.entityId,
      properties: { verb: "delivers" },
    });
    const canonical = (
      await f.objects.get({ type: "edge:universal:custom", id: "delivers-checkout" })
    ).source;
    expect(canonical.path).toStartWith("objects/graph/shared/edges/");
    expect(canonical.entityId).toBe(relationObjectId(canonical.id));
    expect(
      (await f.objects.relations(source, { direction: "outgoing" })).relations.map(
        (edge) => edge.id,
      ),
    ).toContain(canonical.id);
    expect(
      (await f.objects.relations(target, { direction: "incoming" })).relations.map(
        (edge) => edge.id,
      ),
    ).toEqual([canonical.id]);
    const profile = f.service.getModelProfile(linked.document);
    const view = projectView(linked.document, profile, "@all");
    for (const mode of ["subsystem", "structree", "structree-with-slots"] as const) {
      const graph = projectDiagram(linked, view, profile, undefined, { mode });
      expect(graph.children.some((child) => child.id === edgeKey(canonical.id))).toBe(true);
      expect(graph.children.some((child) => child.id === nodeKey(native.entityId))).toBe(true);
      expect(graph.children.some((child) => child.id === nodeKey(architecture.entityId))).toBe(
        true,
      );
    }
    expect((await f.objects.get(source)).source.checksum).toBe(native.checksum);
    expect((await f.objects.get(target)).source.checksum).toBe(architecture.checksum);
  } finally {
    await f.close();
  }
}, 60_000);

test("typed edge endpoints derive one readonly pointer and block backing-edge deletion while referenced", async () => {
  const f = await fixture();
  try {
    for (const id of ["left", "right"])
      await f.objects.create(
        componentType,
        { id, type: "archimate4:applicationComponent", label: id, properties: {} },
        undefined,
      );
    const address = { type: associationType, id: "architecture-association" };
    await f.objects.create(
      address.type,
      {
        id: address.id,
        type: "archimate4:association",
        sourceId: "left",
        targetId: "right",
        label: "Shared contract",
        properties: { directed: true, sourceMultiplicity: "1", targetMultiplicity: "many" },
        metadata: { architecture: { owner: "platform" } },
      },
      undefined,
    );
    const initial = (await f.objects.get(address)).source;
    await f.objects.patch(address, {
      expectedChecksum: initial.checksum,
      patch: { properties: { directed: false }, metadata: { structree: { review: "retained" } } },
    });
    const backing = (await f.objects.get(address)).source;
    expect(backing.object).toMatchObject({
      sourceId: "left",
      targetId: "right",
      label: "Shared contract",
      properties: { directed: false, sourceMultiplicity: "1", targetMultiplicity: "many" },
      metadata: { architecture: { owner: "platform" }, structree: { review: "retained" } },
    });
    const pointerId = backing.entityId;
    expect((await f.service.getModel(f.id)).document.entities[pointerId]).toBeUndefined();
    await f.objects.create(
      "node:universal:annotation",
      {
        id: "explanation",
        type: "universal:annotation",
        label: "Contract rationale",
        properties: { text: "The contract is shared by both applications." },
      },
      undefined,
    );
    await f.objects.link({
      id: "explains-contract",
      source: { type: "node:universal:annotation", id: "explanation" },
      target: address,
      relation: "annotates",
    });
    const annotated = await f.service.getModel(f.id);
    const pointer = annotated.document.entities[pointerId]!;
    expect(pointer).toBeDefined();
    expect(relationObjectSourceId(pointer)).toBe(address.id);
    expect(pointer.properties).toEqual({ relationshipId: address.id });
    await expect(
      f.apply([
        { kind: "updateEntity", entityId: pointerId, metadata: { separateDefinition: true } },
      ]),
    ).rejects.toMatchObject({ code: "SOURCE_EDIT_REQUIRED" });
    expect(annotated.document.relationships["explains-contract"]!.targetId).toBe(pointerId);
    expect((await f.objects.relations(address)).relations.map((edge) => edge.id)).toEqual([
      "explains-contract",
    ]);
    expect((await f.objects.get(address)).source).toEqual(backing);
    const files = await readdir(join(f.directory, ".local"), { recursive: true });
    expect(files.some((path) => path.includes(pointerId))).toBe(false);
    expect(
      (await f.objects.list()).objects.filter((source) => source.id === address.id),
    ).toHaveLength(1);
    await expect(f.objects.delete(address, backing.checksum)).rejects.toMatchObject({
      code: "SOURCE_OBJECT_IN_USE",
    });
    const linkAddress = { type: "edge:universal:annotates", id: "explains-contract" };
    const link = (await f.objects.get(linkAddress)).source;
    await f.objects.delete(linkAddress, link.checksum);
    expect((await f.service.getModel(f.id)).document.entities[pointerId]).toBeUndefined();
    const placed = await f.apply([
      { kind: "createView", viewId: "edge-review", name: "Edge review", viewTypeId: "general" },
      { kind: "includeObjects", viewId: "edge-review", entityIds: [pointerId] },
    ]);
    const occurrence = Object.values(placed.document.views["edge-review"]!.nodes).find(
      (node) => node.entityId === pointerId,
    )!;
    expect(occurrence).toBeDefined();
    await expect(f.objects.delete(address, backing.checksum)).rejects.toMatchObject({
      code: "SOURCE_OBJECT_IN_USE",
    });
    await f.apply([
      { kind: "removeOccurrence", viewId: "edge-review", occurrenceId: occurrence.id },
    ]);
    await f.objects.delete(address, backing.checksum);
    expect((await f.service.getModel(f.id)).document.relationships[address.id]).toBeUndefined();
  } finally {
    await f.close();
  }
}, 60_000);

test("common schemas expose declared slots and reject independently authored relationship projections", async () => {
  const f = await fixture();
  try {
    const types = await f.objects.types();
    expect(types.types.some((type) => type.name === componentType && type.kind === "node")).toBe(
      true,
    );
    expect(types.types.some((type) => type.name === associationType && type.kind === "edge")).toBe(
      true,
    );
    expect(types.types.some((type) => type.name === "node:universal:relation")).toBe(false);
    const native = (await f.objects.schema("project")).schema["x-structree"] as {
      slots: StructreeSlot[];
    };
    expect(native.slots.find((slot) => slot.name === "relations.partOf")).toMatchObject({
      path: ["relations", "partOf"],
      kind: "relation",
      required: true,
    });
    const domain = (await f.objects.schema(estimateType)).schema;
    expect(domain.additionalProperties).toBe(false);
    const attributes = domain["x-structree"] as { slots: StructreeSlot[] };
    expect(
      attributes.slots.some(
        (slot) => slot.name === "properties.mostLikely" && slot.kind === "attribute",
      ),
    ).toBe(true);
    expect(attributes.slots.filter((slot) => slot.name.startsWith("metadata"))).toHaveLength(1);
    const edge = (await f.objects.schema(associationType)).schema["x-structree"] as {
      slots: StructreeSlot[];
    };
    for (const name of ["sourceId", "targetId"])
      expect(edge.slots.find((slot) => slot.name === name)).toMatchObject({
        name,
        path: [name],
        kind: "relation",
        required: true,
      });
    await expect(
      f.objects.create(
        "node:universal:relation",
        {
          id: relationObjectId("fake"),
          type: "universal:relation",
          label: "Unauthorized duplicate",
          properties: { relationshipId: "fake" },
        },
        undefined,
      ),
    ).rejects.toMatchObject({ code: "UNKNOWN_SOURCE_TYPE" });
  } finally {
    await f.close();
  }
}, 60_000);

test("removing a native named relation cannot strand annotations of its relationship object", async () => {
  const f = await fixture();
  try {
    await f.objects.create("project", fieldsObject("project", { id: "parent" }), undefined);
    await f.objects.create(
      "project",
      fieldsObject("project", { id: "child", relations: { partOf: "parent" } }),
      "Keep child notes",
    );
    const childAddress = { type: "project", id: "child" };
    const child = (await f.objects.get(childAddress)).source;
    const parent = (await f.objects.get({ type: "project", id: "parent" })).source;
    const snapshot = await f.service.getModel(f.id);
    const nativeEdge = Object.values(snapshot.document.relationships).find(
      (edge) => edge.sourceId === child.entityId && edge.targetId === parent.entityId,
    )!;
    expect(nativeEdge).toBeDefined();
    const exposed = await f.objects.relations(childAddress, { direction: "outgoing" });
    expect(exposed.relations.find((edge) => edge.id === nativeEdge.id)?.address).toEqual({
      relationId: nativeEdge.id,
    });
    const annotationAddress = { type: "edge:universal:relates", id: "context-for-parentage" };
    await f.objects.link({
      id: annotationAddress.id,
      source: { type: "project", id: "parent" },
      target: { relationId: nativeEdge.id },
    });
    await expect(
      f.objects.patch(childAddress, {
        expectedChecksum: child.checksum,
        patch: { relations: { partOf: null } },
      }),
    ).rejects.toMatchObject({ code: "SOURCE_OBJECT_IN_USE" });
    expect((await f.objects.get(childAddress)).source).toEqual(child);
    const annotation = (await f.objects.get(annotationAddress)).source;
    await f.objects.delete(annotationAddress, annotation.checksum);
    await f.objects.patch(childAddress, {
      expectedChecksum: child.checksum,
      patch: { relations: { partOf: null } },
    });
    expect((await f.objects.get(childAddress)).source.body).toBe("Keep child notes");
    expect((await f.service.getModel(f.id)).document.relationships[nativeEdge.id]).toBeUndefined();
  } finally {
    await f.close();
  }
}, 60_000);

test("edge label joins persist in dot-local views without duplicating relationship sources", async () => {
  const f = await fixture();
  try {
    for (const id of ["left", "right"])
      await f.objects.create(
        componentType,
        { id, type: "archimate4:applicationComponent", label: id, properties: {} },
        undefined,
      );
    await f.objects.create(
      associationType,
      {
        id: "backing",
        type: "archimate4:association",
        sourceId: "left",
        targetId: "right",
        label: "Data contract",
        properties: {},
      },
      undefined,
    );
    await f.objects.create(
      "node:universal:annotation",
      {
        id: "note",
        type: "universal:annotation",
        label: "Rationale",
        properties: { text: "Explains the data contract" },
      },
      undefined,
    );
    const placed = await f.apply([
      { kind: "createView", viewId: "joined", name: "Joined", viewTypeId: "general" },
      {
        kind: "includeObjects",
        viewId: "joined",
        entityIds: ["left", "right", "note"],
        relationshipIds: ["backing"],
      },
    ]);
    const profile = f.service.getModelProfile(placed.document),
      view = projectView(placed.document, profile, "joined");
    const backing = Object.values(view.edges).find((edge) => edge.relationshipId === "backing")!;
    const note = Object.values(view.nodes).find((node) => node.entityId === "note")!;
    const endpoints = createEdgeEndpointResolver(placed.document, profile, view);
    const target = endpoints.resolve(edgeKey(backing.id));
    const annotates = profile.edgeTypes.find((type) => type.universalKind === "annotates")!.id;
    await f.apply([
      ...endpoints.operations(),
      {
        kind: "createRelationship",
        relationship: {
          id: "explains-label",
          type: annotates,
          sourceId: "note",
          targetId: target.entity.id,
          properties: {},
        },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "joined",
        occurrence: {
          id: "annotation-link",
          relationshipId: "explains-label",
          sourceOccurrenceId: note.id,
          targetOccurrenceId: target.occurrence.id,
        },
      },
    ]);
    const reloaded = await f.service.getModel(f.id),
      pointer = relationObjectId("backing");
    expect(reloaded.document.relationships["explains-label"]!.targetId).toBe(pointer);
    expect(
      reloaded.document.views.joined!.nodeHints![edgeLabelOccurrenceId(backing.id)]!
        .edgeOccurrenceId,
    ).toBe(backing.id);
    const files = await readdir(join(f.directory, ".local"), { recursive: true });
    expect(files.some((path) => path.includes(pointer))).toBe(false);
    const source = (await f.objects.get({ type: associationType, id: "backing" })).source;
    await expect(
      f.objects.delete({ type: associationType, id: "backing" }, source.checksum),
    ).rejects.toMatchObject({ code: "SOURCE_OBJECT_IN_USE" });
    const hidden = await f.apply([
      { kind: "removeOccurrence", viewId: "joined", occurrenceId: backing.id },
    ]);
    expect(hidden.document.views.joined!.edges["annotation-link"]).toBeUndefined();
    expect(hidden.document.relationships["explains-label"]).toBeDefined();
    expect(hidden.document.entities.note).toBeDefined();
  } finally {
    await f.close();
  }
}, 60_000);
