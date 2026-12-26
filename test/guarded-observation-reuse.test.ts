import { expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { ModelDocument, ModelSnapshot } from "#diagram/contracts.js";
import type { Database } from "#diagram/dot-local/native.js";
import type { SourcePerformanceEvent } from "#diagram/dot-local/performance.js";
import { ModelService } from "#diagram/service.js";
import { planningNativeFixture } from "./helpers/planning-native-fixture.ts";

async function fixture() {
  const events: SourcePerformanceEvent[] = [];
  const source = await planningNativeFixture({
    onPerformance: (event) => {
      events.push(event);
    },
  });
  const service = new ModelService(source.repository, source.repository.registry, {
    dynamicViews: false,
  });
  try {
    const base = await service.getModel(source.modelId);
    const type = service
      .getModelProfile(base.document)
      .nodeTypes.find((type) => type.systemId === "estimation" && type.localTypeId === "task")?.id;
    if (!type) throw new Error("The fixture needs the estimation task vocabulary.");
    const seed = await service.apply(source.modelId, {
      expectedRevision: base.document.revision,
      expectedChecksum: base.checksum,
      operations: [
        {
          kind: "createEntity",
          entity: { id: "guarded-task", type, label: "Original guarded task", properties: {} },
        },
      ],
    });
    events.length = 0;
    return {
      ...source,
      events,
      service,
      seed,
      async close() {
        await service.close();
        await source.close();
      },
    };
  } catch (error) {
    await service.close();
    await source.close();
    throw error;
  }
}
const guard = (snapshot: ModelSnapshot) => ({
  expectedRevision: snapshot.document.revision,
  expectedChecksum: snapshot.checksum,
});
const changeLabel = (document: ModelDocument) => {
  document.entities["guarded-task"]!.label = "Accepted guarded task";
  document.revision++;
  return document;
};
const calls = (events: SourcePerformanceEvent[], stage: string) =>
  events.filter((event) => event.stage === stage);

test("guarded save rereads both complete read sets while reusing their identical projection and native publication", async () => {
  const source = await fixture();
  try {
    const saved = await source.service.apply(source.modelId, {
      ...guard(source.seed),
      operations: [
        { kind: "updateEntity", entityId: "guarded-task", label: "Accepted guarded task" },
      ],
    });
    expect(saved.document.revision).toBe(source.seed.document.revision + 1);
    expect(saved.persistence?.source).toBe("committed");
    expect(calls(source.events, "observe.native")).toHaveLength(2);
    expect(calls(source.events, "observe.diagram-files")).toHaveLength(2);
    expect(calls(source.events, "projection")).toHaveLength(2); // fresh base and proposed exact bytes
    expect(calls(source.events, "index.native")).toHaveLength(1);
    expect(calls(source.events, "projection.reuse")[0]?.counts).toEqual({
      projections: 1,
      nativePublications: 1,
    });
    expect((await source.service.getModel(source.modelId)).checksum).toBe(saved.checksum);
    const filename = (
      await readdir(join(source.host.objectRoot, "objects/graph/estimation/nodes"))
    ).find((name) => name.startsWith("guarded-task."));
    if (!filename) throw new Error("Missing guarded task source");
    expect(
      readFileSync(
        join(source.host.objectRoot, "objects/graph/estimation/nodes", filename),
        "utf8",
      ),
    ).toContain("Accepted guarded task");
  } finally {
    await source.close();
  }
}, 60000);

test("a diagram source changed during preparation takes the fresh conflict path and is not overwritten", async () => {
  const source = await fixture();
  try {
    const filename = (
      await readdir(join(source.host.objectRoot, "objects/graph/estimation/nodes"))
    ).find((name) => name.startsWith("guarded-task."));
    if (!filename) throw new Error("Missing guarded task source");
    const fullPath = join(source.host.objectRoot, "objects/graph/estimation/nodes", filename);
    const external = readFileSync(fullPath, "utf8").replace(
      "Original guarded task",
      "External guarded task",
    );
    await expect(
      source.repository.transact(
        source.modelId,
        source.seed.document.revision,
        source.seed.checksum,
        (document) => {
          writeFileSync(fullPath, external);
          return changeLabel(document);
        },
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(calls(source.events, "projection.reuse")).toHaveLength(0);
    expect(calls(source.events, "source.commit")).toHaveLength(0);
    expect(readFileSync(fullPath, "utf8")).toBe(external);
    expect(
      (await source.service.getModel(source.modelId)).document.entities["guarded-task"]!.label,
    ).toBe("External guarded task");
  } finally {
    await source.close();
  }
}, 60000);

test("unchanged diagram files do not conceal an external native endpoint edit during preparation", async () => {
  const source = await fixture();
  try {
    const native = await source.framework.get("project", source.projectId);
    const fullPath = join(source.framework.config.root, native.path);
    const external = `${readFileSync(fullPath, "utf8")}\nExternal endpoint body change.\n`;
    source.events.length = 0;
    await expect(
      source.repository.transact(
        source.modelId,
        source.seed.document.revision,
        source.seed.checksum,
        (document) => {
          writeFileSync(fullPath, external);
          return changeLabel(document);
        },
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(calls(source.events, "projection.reuse")).toHaveLength(0);
    expect(calls(source.events, "source.commit")).toHaveLength(0);
    expect(
      (await source.service.getModel(source.modelId)).document.entities["guarded-task"]!.label,
    ).toBe("Original guarded task");
    expect(readFileSync(fullPath, "utf8")).toBe(external);
  } finally {
    await source.close();
  }
}, 60000);

test("an incomplete verification observation uses normal projection/publication rather than the reuse shortcut", async () => {
  const source = await fixture();
  const original = source.mount.framework.sourceObservation.bind(source.mount.framework);
  let observations = 0;
  source.mount.framework.sourceObservation = async (...args) => {
    const observed = await original(...args);
    return ++observations === 2
      ? { ...observed, complete: false, graph: { ...observed.graph, complete: false } }
      : observed;
  };
  try {
    await source.repository.transact(
      source.modelId,
      source.seed.document.revision,
      source.seed.checksum,
      changeLabel,
    );
    expect(observations).toBe(2);
    expect(calls(source.events, "projection.reuse")).toHaveLength(0);
    expect(calls(source.events, "projection")).toHaveLength(3);
    expect(calls(source.events, "index.native")).toHaveLength(2);
  } finally {
    source.mount.framework.sourceObservation = original;
    await source.close();
  }
}, 60000);

test("fresh source verification still repairs a native index changed between observations", async () => {
  const source = await fixture();
  try {
    const index = Reflect.get(source.mount, "index") as object;
    const database = Reflect.get(index, "db") as Database;
    const before = await source.repository.getSource(source.modelId, "project", source.projectId);
    source.events.length = 0;
    await source.repository.transact(
      source.modelId,
      source.seed.document.revision,
      source.seed.checksum,
      (document) => {
        database.raw.exec("UPDATE studio_native_read_objects SET payload = 'corrupt derived row'");
        return changeLabel(document);
      },
    );
    expect(calls(source.events, "projection.reuse")[0]?.counts).toEqual({
      projections: 1,
      nativePublications: 0,
    });
    expect(calls(source.events, "index.native")).toHaveLength(2);
    expect(await source.repository.getSource(source.modelId, "project", source.projectId)).toEqual(
      before,
    );
  } finally {
    await source.close();
  }
}, 60000);

test("native publication captures its reuse guard before a post-publication row mutation", async () => {
  const source = await fixture();
  const trace = Reflect.get(source.repository, "performanceTrace") as object;
  const original = Reflect.get(trace, "reporter") as
    | ((event: SourcePerformanceEvent) => void)
    | undefined;
  try {
    const index = Reflect.get(source.mount, "index") as object;
    const database = Reflect.get(index, "db") as Database;
    const before = await source.repository.getSource(source.modelId, "project", source.projectId);
    let injected = false;
    Reflect.set(trace, "reporter", (event: SourcePerformanceEvent) => {
      original?.(event);
      // The trace fires after NativeReadIndex.publish returns and before its
      // caller receives the result, reproducing the former token-capture gap.
      if (event.stage === "index.native" && !injected) {
        injected = true;
        database.raw.exec(
          "UPDATE studio_native_read_objects SET payload = 'post-publication corruption'",
        );
      }
    });
    source.events.length = 0;
    await source.repository.transact(
      source.modelId,
      source.seed.document.revision,
      source.seed.checksum,
      changeLabel,
    );
    expect(injected).toBe(true);
    expect(calls(source.events, "projection.reuse")[0]?.counts).toEqual({
      projections: 1,
      nativePublications: 0,
    });
    expect(calls(source.events, "index.native")).toHaveLength(2);
    expect(await source.repository.getSource(source.modelId, "project", source.projectId)).toEqual(
      before,
    );
  } finally {
    Reflect.set(trace, "reporter", original);
    await source.close();
  }
}, 60000);
