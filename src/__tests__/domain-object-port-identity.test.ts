import "reflect-metadata";
import { expect, test } from "bun:test";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Validator } from "@cfworker/json-schema";
import { parse, stringify } from "yaml";
import type { ModelSnapshot, Operation } from "#diagram/contracts.js";
import { validateDocument } from "#diagram/domain.js";
import { DotLocalRepository } from "#diagram/dot-local/repository.js";
import { ModelService } from "#diagram/service.js";
import { workflowFixture } from "../../test/helpers/workflow-fixture.ts";
import { prepareDiagramHost } from "../app/diagram-host.ts";

async function fixture() {
  const native = await workflowFixture();
  const host = await prepareDiagramHost({
    projectRoot: native.directory,
    config: native.framework.config,
    facade: native.framework,
  });
  const repository = new DotLocalRepository(host.storagePaths, undefined, {
    ...host,
    deferIndex: false,
  });
  const service = new ModelService(repository, repository.registry);
  const [primary] = await service.listModels();
  if (!primary) throw new Error("Expected a project presentation");
  const apply = (snapshot: ModelSnapshot, operations: Operation[]) =>
    service.apply(snapshot.document.id, {
      expectedRevision: snapshot.document.revision,
      expectedChecksum: snapshot.checksum,
      operations,
    });
  return {
    native,
    host,
    repository,
    service,
    primary,
    apply,
    close: async () => {
      await service.close();
      await repository.close();
      await native.close();
    },
  };
}

test("canonical port relationship types retain meaning across differently profiled models and source edits", async () => {
  const f = await fixture();
  try {
    await f.service.createModel({
      id: "port-estimation",
      name: "Estimation",
      profileId: "estimation",
    });
    const before = await f.service.getModel(f.primary.id);
    await f.apply(before, [
      {
        kind: "createEntity",
        entity: {
          id: "port-source",
          type: "concept",
          label: "Source",
          properties: {},
          ports: [
            {
              id: "connect",
              label: "Related",
              direction: "out",
              side: "right",
              edgeTypes: ["relates"],
            },
          ],
        },
      },
      {
        kind: "createEntity",
        entity: { id: "port-target", type: "concept", label: "Target", properties: {} },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: "port-relation",
          type: "relates",
          sourceId: "port-source",
          targetId: "port-target",
          sourcePortId: "connect",
          properties: {},
        },
      },
    ]);
    const sourcePath = path.join(
      f.native.directory,
      ".local",
      "objects/graph/shared/nodes/port-source.yaml",
    );
    const storedPort = parse(await readFile(sourcePath, "utf8")).ports[0];
    expect(storedPort.edgeTypes).toEqual(["universal:relates"]);
    expect(storedPort).not.toHaveProperty("side");
    expect(storedPort).not.toHaveProperty("offset");
    const second = await f.repository.reconcile("port-estimation");
    expect(second.document.entities["port-source"]!.ports?.[0]?.edgeTypes).toEqual([
      "universal:relates",
    ]);
    expect(second.document.relationships["port-relation"]!.type).toBe("universal:relates");
    expect(
      validateDocument(second.document, f.service.getModelProfile(second.document)).filter(
        (issue) => issue.severity === "error",
      ),
    ).toEqual([]);
    await f.apply(second, [{ kind: "renameView", viewId: "main", name: "Valid shared source" }]);

    const source = await f.repository.getSource(
      f.primary.id,
      "node:universal:concept",
      "port-source",
    );
    const preview = await f.repository.previewSource(f.primary.id, source.type, {
      ...source.object,
      label: "Source editor rename",
    });
    expect(preview.success).toBe(true);
    const previewObject = preview.value as typeof source.object;
    const previewPorts = previewObject.ports as Array<Record<string, unknown>>;
    expect(previewPorts[0]!.edgeTypes).toEqual(["universal:relates"]);
    expect(previewPorts[0]).not.toHaveProperty("side");
    expect(previewPorts[0]).not.toHaveProperty("offset");
    const schema = await f.repository.sourceSchema(f.primary.id, source.type);
    expect(new Validator(schema).validate(previewObject).valid).toBe(true);
    await f.repository.updateSource(f.primary.id, source.type, source.id, {
      expectedChecksum: source.checksum,
      body: "",
      object: previewObject,
    });
    const primary = await f.repository.reconcile(f.primary.id);
    expect(primary.document.entities["port-source"]!.ports?.[0]?.edgeTypes).toEqual(["relates"]);
    expect(
      validateDocument(primary.document, f.service.getModelProfile(primary.document)).filter(
        (issue) => issue.severity === "error",
      ),
    ).toEqual([]);
    const reread = await f.repository.reconcile("port-estimation");
    expect(reread.document.entities["port-source"]!.label).toBe("Source editor rename");
    expect(reread.document.entities["port-source"]!.ports?.[0]?.edgeTypes).toEqual([
      "universal:relates",
    ]);
  } finally {
    await f.close();
  }
}, 60_000);

test("canonical port restrictions retain qualified identity across model edits", async () => {
  const f = await fixture();
  try {
    await f.service.createModel({ id: "legacy-port-peer", name: "Peer", profileId: "estimation" });
    const legacyPath = path.join(f.host.storagePaths[0]!, "diagram/entities/legacy-port.yaml");
    const source = path.join(f.host.objectRoot, "objects/graph/shared/nodes/legacy-port.yaml");
    await mkdir(path.dirname(source), { recursive: true });
    await writeFile(
      source,
      stringify({
        id: "legacy-port",
        type: "universal:concept",
        label: "Legacy",
        properties: {},
        ports: [
          {
            id: "connect",
            label: "Related",
            direction: "both",
            side: "left",
            edgeTypes: ["universal:relates"],
          },
        ],
      }),
    );
    const before = await f.repository.reconcile(f.primary.id);
    await f.apply(before, [{ kind: "updateEntity", entityId: "legacy-port", label: "Promoted" }]);
    const canonicalPath = path.join(
      f.native.directory,
      ".local",
      "objects/graph/shared/nodes/legacy-port.yaml",
    );
    const saved = parse(await readFile(canonicalPath, "utf8"));
    expect(saved.type).toBe("universal:concept");
    expect(saved.ports[0].edgeTypes).toEqual(["universal:relates"]);
    await expect(access(legacyPath)).rejects.toMatchObject({ code: "ENOENT" });
    const peer = await f.repository.reconcile("legacy-port-peer");
    expect(peer.document.entities["legacy-port"]!.ports?.[0]?.edgeTypes).toEqual([
      "universal:relates",
    ]);
    expect(
      validateDocument(peer.document, f.service.getModelProfile(peer.document)).filter(
        (issue) => issue.severity === "error",
      ),
    ).toEqual([]);
  } finally {
    await f.close();
  }
}, 60_000);
