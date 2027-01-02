import "reflect-metadata";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { WebSocket } from "ws";
import type { DiagramDisplayOptions, ModelSnapshot, Profile } from "../contracts.js";
import { edgeLabelOccurrenceId } from "../edge-label-endpoints.js";
import { DIAGRAM_TYPE, edgeKey, edgeType, nodeKey, nodeType, portKey } from "../glsp/wire.js";
import { GRAPH_DELTA_KIND } from "../graph-delta.js";
import { relationObjectId } from "../relation-object-identity.js";
import { startServer } from "../server/api.js";
import { applySnapshotDelta, isSnapshotDelta, type SnapshotReceipt } from "../snapshot-delta.js";
import { snapshotPublicationKey } from "../snapshot-order.js";
import { viewReferenceId } from "../view-references.js";

interface WireAction {
  kind: string;
  requestId?: string;
  responseId?: string;
  snapshot?: ModelSnapshot;
  beforeChecksum?: string;
  newRoot?: { args?: { checksum?: string } };
  root?: { args?: { checksum?: string } };
  shapeHints?: { elementTypeId: string }[];
  message?: string;
  error?: { status: number; code: string; message: string };
}

async function fixture(
  t: TestContext,
  profileId: string,
  profiles: Profile[] = [],
  compact = false,
) {
  const directory = await mkdtemp(join(tmpdir(), "glsp-creation-"));
  const app = await startServer({ dataDirectory: directory, port: 0 });
  let socket: WebSocket | undefined;
  t.after(async () => {
    socket?.terminate();
    try {
      await app.close();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
  for (const profile of profiles) app.service.registry.register(profile);
  const initial = await app.service.createModel({
    id: "model",
    name: "Create dispatch fixture",
    profileId,
  });
  socket = new WebSocket(`${app.url.replace("http:", "ws:")}/glsp`, { origin: app.url });
  const clientId = "create-dispatch";
  const messages: WireAction[] = [];
  const listeners = new Set<() => void>();
  let sequence = 0;
  const requests = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
  socket.on("message", (raw) => {
    const message = JSON.parse(String(raw));
    if (typeof message.id === "number") {
      const request = requests.get(message.id);
      requests.delete(message.id);
      if (message.error) request?.reject(new Error(JSON.stringify(message.error)));
      else request?.resolve(message.result);
    } else if (message.method === "process") {
      messages.push(message.params.action);
      for (const listener of listeners) listener();
    }
  });
  await once(socket, "open");
  const request = (method: string, params: unknown) =>
    new Promise<unknown>((resolve, reject) => {
      const id = ++sequence;
      requests.set(id, { resolve, reject });
      socket!.send(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
    });
  const send = (action: Record<string, unknown>) =>
    socket!.send(
      JSON.stringify({ jsonrpc: "2.0", method: "process", params: { clientId, action } }),
    );
  const waitFor = (predicate: (action: WireAction) => boolean, after = 0): Promise<WireAction> => {
    const ready = messages.slice(after).find(predicate);
    if (ready) return Promise.resolve(ready);
    return new Promise((resolve, reject) => {
      const check = () => {
        const action = messages.slice(after).find(predicate);
        if (action) {
          clearTimeout(timer);
          listeners.delete(check);
          resolve(action);
        }
      };
      const timer = setTimeout(() => {
        listeners.delete(check);
        reject(
          new Error(
            `Missing GLSP response; received ${messages
              .slice(after)
              .map((action) => action.kind)
              .join(", ")}`,
          ),
        );
      }, 3000);
      listeners.add(check);
    });
  };
  await request("initialize", { applicationId: "creation-regression", protocolVersion: "1.0.0" });
  await request("initializeClientSession", {
    clientSessionId: clientId,
    diagramType: DIAGRAM_TYPE,
    clientActionKinds: [
      "platformOperationApplied",
      "platformOperationRejected",
      ...(compact ? [GRAPH_DELTA_KIND] : []),
    ],
  });
  const load = async (viewId = "main", display?: DiagramDisplayOptions) => {
    const after = messages.length;
    const requestId = `load-${++sequence}`;
    send({
      kind: "requestModel",
      requestId,
      options: {
        sourceUri: "model",
        viewId,
        ...(display ? { display } : {}),
        ...(compact ? { compactUpdates: true } : {}),
      },
    });
    await waitFor((action) => action.kind === "setModel" && action.responseId === requestId, after);
    const hintsRequestId = `hints-${++sequence}`;
    send({ kind: "requestTypeHints", requestId: hintsRequestId });
    return waitFor(
      (action) => action.kind === "setTypeHints" && action.responseId === hintsRequestId,
      after,
    );
  };
  await load();
  const edit = async (base: ModelSnapshot, operation: Record<string, unknown>, accepted = true) => {
    const after = messages.length;
    const requestId = `edit-${++sequence}`;
    send({
      ...operation,
      isOperation: true,
      args: {
        ...(operation.args as Record<string, unknown> | undefined),
        expectedRevision: base.document.revision,
        expectedChecksum: base.checksum,
        clientMutationId: requestId,
        ...(compact
          ? {
              clientSnapshotBase:
                (operation.args as { clientSnapshotBase?: string } | undefined)
                  ?.clientSnapshotBase ?? snapshotPublicationKey(base),
            }
          : {}),
      },
    });
    const result = await waitFor((action) => action.requestId === requestId, after);
    assert.equal(result.kind, accepted ? "platformOperationApplied" : "platformOperationRejected");
    if (!accepted) {
      assert(
        messages.slice(after).some((action) => action.kind === "message"),
        "rejection includes an explanatory message",
      );
      assert(
        result.error && result.error.status >= 400 && result.error.status < 500,
        "a definite validation/conflict rejection lets pending previews restore without treating it as a lost receipt",
      );
      return base;
    }
    assert(result.snapshot);
    const received = applySnapshotDelta(base, result.snapshot as SnapshotReceipt);
    assert(received, "A negotiated receipt must reconstruct against its guarded base.");
    await waitFor(
      (action) =>
        ((action.kind === "updateModel" || action.kind === "setModel") &&
          action.newRoot?.args?.checksum === received.checksum) ||
        (action.kind === GRAPH_DELTA_KIND && action.root?.args?.checksum === received.checksum),
      after,
    );
    assert.equal(received.document.revision, base.document.revision + 1);
    assert.equal(result.beforeChecksum, base.checksum);
    assert.deepEqual(await app.service.getModel("model"), received);
    return received;
  };
  return { app, initial, edit, load, messages, file: join(directory, "model.json") };
}

const createNode = (type: string) => ({
  kind: "createNode",
  elementTypeId: nodeType(type),
  location: { x: 80, y: 80 },
});
const occurrenceOf = (snapshot: ModelSnapshot, type: string) => {
  const entity = Object.values(snapshot.document.entities).find((entity) => entity.type === type)!;
  assert(entity, `created entity ${type}`);
  return Object.values(snapshot.document.views.main.nodes).find(
    (node) => node.entityId === entity.id,
  )!;
};

test("GLSP creation preserves center-snapped and fractional grid placements", async (t) => {
  const { initial, edit } = await fixture(t, "mindmap");
  const centered = await edit(initial, {
    ...createNode("topic"),
    location: { x: 14, y: -11 },
    args: { gridSnap: true, clientEntityId: "centered", clientOccurrenceId: "centered" },
  });
  const node = centered.document.views.main.nodes.centered;
  assert.equal(node.x + node.width / 2, 100);
  assert.equal(node.y + node.height / 2, 20);
  const fractional = await edit(centered, {
    ...createNode("topic"),
    location: { x: -86.5, y: -31.25 },
    args: { gridSnap: true, clientEntityId: "fractional", clientOccurrenceId: "fractional" },
  });
  assert.equal(fractional.document.views.main.nodes.fractional.x, -86.5);
  assert.equal(fractional.document.views.main.nodes.fractional.y, -31.25);
});

test("GLSP palette view references keep canonical identity and reuse existing references", async (t) => {
  const { app, initial, edit, load } = await fixture(t, "universal");
  const type = app.service
    .getModelProfile(initial.document)
    .nodeTypes.find((type) => type.special === "view")!.id;
  const operation = {
    ...createNode(type),
    args: { properties: JSON.stringify({ viewId: "main" }) },
  };
  const first = await edit(initial, operation);
  const id = viewReferenceId("model", "main");
  assert.deepEqual(first.document.entities[id].properties, { modelId: "model", viewId: "main" });
  const second = await edit(first, {
    ...operation,
    args: { ...operation.args, clientEntityId: id, clientOccurrenceId: "second-reference" },
  });
  assert.deepEqual(second.document.entities, first.document.entities);
  assert.equal(
    Object.values(second.document.views.main.nodes).filter((node) => node.entityId === id).length,
    2,
  );
  const legacy = await app.service.apply("model", {
    expectedRevision: second.document.revision,
    expectedChecksum: second.checksum,
    operations: [
      { kind: "createView", viewId: "detail", name: "Detail" },
      {
        kind: "createEntity",
        entity: { id: "legacy-reference", type, label: "Legacy", properties: { viewId: "detail" } },
      },
    ],
  });
  await load();
  const placed = await edit(legacy, {
    ...createNode(type),
    args: { properties: JSON.stringify({ viewId: "detail" }) },
  });
  assert.deepEqual(placed.document.entities, legacy.document.entities);
  assert.equal(
    Object.values(placed.document.views.main.nodes).filter(
      (node) => node.entityId === "legacy-reference",
    ).length,
    1,
  );
  await edit(
    placed,
    {
      ...createNode(type),
      args: { clientEntityId: "unrelated", properties: JSON.stringify({ viewId: "main" }) },
    },
    false,
  );
});

test("negotiated GLSP mutations send authoritative snapshot and graph deltas and resync through a full baseline", async (t) => {
  const { initial, edit, load, messages } = await fixture(t, "mindmap", [], true);
  const first = await edit(initial, {
    ...createNode("topic"),
    args: { clientEntityId: "first", clientOccurrenceId: "first" },
  });
  const after = messages.length;
  const second = await edit(first, {
    ...createNode("topic"),
    args: { clientEntityId: "second", clientOccurrenceId: "second" },
  });
  const receipt = messages
    .slice(after)
    .find((action) => action.kind === "platformOperationApplied")!;
  assert(isSnapshotDelta(receipt.snapshot));
  assert(messages.slice(after).some((action) => action.kind === GRAPH_DELTA_KIND));
  assert(!messages.slice(after).some((action) => action.kind === "updateModel"));
  await load();
  const deleted = await edit(second, { kind: "deleteElement", elementIds: [nodeKey("second")] });
  assert(!deleted.document.views.main.nodes.second);
  const beforeFallback = messages.length;
  await edit(deleted, {
    ...createNode("topic"),
    args: {
      clientEntityId: "fallback",
      clientOccurrenceId: "fallback",
      clientSnapshotBase: "different-publication",
    },
  });
  assert(
    !isSnapshotDelta(
      messages.slice(beforeFallback).find((action) => action.kind === "platformOperationApplied")!
        .snapshot,
    ),
    "mismatched pending/fresh publication bases use a full receipt, preserving the successful history event",
  );
});

test("GLSP retains validated client creation IDs and rejects duplicate or unsafe IDs without overwriting", async (t) => {
  const { app, initial, edit, file } = await fixture(t, "mindmap");
  const operation = {
    ...createNode("topic"),
    args: { clientEntityId: "client-entity", clientOccurrenceId: "client-occurrence" },
  };
  const created = await edit(initial, operation);
  assert.equal(created.document.entities["client-entity"].type, "topic");
  assert.equal(created.document.views.main.nodes["client-occurrence"].entityId, "client-entity");
  const bytes = await readFile(file);
  await edit(created, operation, false);
  assert.deepEqual(await readFile(file), bytes);
  await edit(
    created,
    { ...createNode("topic"), args: { clientEntityId: "__proto__", clientOccurrenceId: "unsafe" } },
    false,
  );
  await edit(
    created,
    { ...createNode("topic"), args: { clientEntityId: "valid", clientOccurrenceId: "../invalid" } },
    false,
  );
  assert.deepEqual(await app.service.getModel("model"), created);
  assert.deepEqual(await readFile(file), bytes);
});

test("GLSP all-model creation keeps the same entity/occurrence identity and rejects an inconsistent preview ID", async (t) => {
  const { app, initial, edit, load } = await fixture(t, "mindmap");
  await load("@all");
  const created = await edit(initial, {
    ...createNode("topic"),
    args: { clientEntityId: "all-client", clientOccurrenceId: "all-client" },
  });
  assert.equal(created.document.entities["all-client"].type, "topic");
  assert.deepEqual(created.document.allLayout?.nodes["all-client"], {
    x: 80,
    y: 80,
    width: 172,
    height: 62,
  });
  await edit(
    created,
    {
      ...createNode("topic"),
      args: { clientEntityId: "other", clientOccurrenceId: "wrong-occurrence" },
    },
    false,
  );
  assert.deepEqual(await app.service.getModel("model"), created);
});

test("GLSP rejects independent stale label edits without overwriting and accepts an explicit fresh retry", async (t) => {
  const { app, initial, edit, load, file } = await fixture(t, "mindmap");
  const first = await edit(initial, createNode("topic"));
  const base = await edit(first, createNode("topic"));
  const [a, b] = Object.values(base.document.views.main.nodes);
  const foreign = await app.service.apply("model", {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    operations: [{ kind: "updateEntity", entityId: b.entityId, label: "Foreign" }],
  });
  await load();
  const originalBytes = await readFile(file);
  await edit(base, { kind: "applyLabelEdit", labelId: nodeKey(a.id), text: "Local" }, false);
  assert.deepEqual(await readFile(file), originalBytes);
  assert.deepEqual(await app.service.getModel("model"), foreign);
  const fresh = await app.service.getModel("model");
  await load();
  const committed = await edit(fresh, {
    kind: "applyLabelEdit",
    labelId: nodeKey(a.id),
    text: "Local",
  });
  assert.equal(committed.document.entities[a.entityId].label, "Local");
  assert.equal(committed.document.entities[b.entityId].label, "Foreign");
  const bytes = await readFile(file);
  await edit(base, { kind: "applyLabelEdit", labelId: nodeKey(a.id), text: "Competing" }, false);
  assert.deepEqual(await readFile(file), bytes);
});

test("GLSP never retargets a stale label edit after an occurrence is reused", async (t) => {
  const { app, initial, edit, load, file } = await fixture(t, "mindmap");
  const first = await edit(initial, createNode("topic"));
  const base = await edit(first, createNode("topic"));
  const [a, b] = Object.values(base.document.views.main.nodes);
  const foreign = await app.service.apply("model", {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    operations: [
      { kind: "removeOccurrence", viewId: "main", occurrenceId: a.id },
      { kind: "addNodeOccurrence", viewId: "main", occurrence: { ...a, entityId: b.entityId } },
    ],
  });
  await load();
  const bytes = await readFile(file);
  await edit(
    base,
    { kind: "applyLabelEdit", labelId: nodeKey(a.id), text: "Original entity" },
    false,
  );
  assert.deepEqual(await readFile(file), bytes);
  assert.deepEqual(await app.service.getModel("model"), foreign);
  const fresh = await app.service.getModel("model");
  await load();
  const committed = await edit(fresh, {
    kind: "applyLabelEdit",
    labelId: nodeKey(a.id),
    text: "Replacement entity",
  });
  assert.equal(
    committed.document.entities[a.entityId].label,
    base.document.entities[a.entityId].label,
  );
  assert.equal(committed.document.entities[b.entityId].label, "Replacement entity");
  assert.deepEqual(committed.document.views, foreign.document.views);
});

test("GLSP requires fresh guards for partial bounds and rejects a stale delete after removal", async (t) => {
  const { app, initial, edit, load, file } = await fixture(t, "mindmap");
  const base = await edit(initial, createNode("topic"));
  const node = Object.values(base.document.views.main.nodes)[0];
  const moved = await app.service.apply("model", {
    expectedRevision: base.document.revision,
    expectedChecksum: base.checksum,
    operations: [
      {
        kind: "updateNodeOccurrence",
        viewId: "main",
        occurrenceId: node.id,
        bounds: { x: node.x + 30, y: node.y + 40, width: node.width, height: node.height },
      },
    ],
  });
  await load();
  const resize = {
    kind: "changeBounds",
    newBounds: [
      {
        elementId: nodeKey(node.id),
        newSize: { width: node.width + 50, height: node.height + 10 },
      },
    ],
  };
  const bytes = await readFile(file);
  await edit(base, resize, false);
  assert.deepEqual(await readFile(file), bytes);
  assert.deepEqual(await app.service.getModel("model"), moved);
  const fresh = await app.service.getModel("model");
  await load();
  const resized = await edit(fresh, resize);
  assert.deepEqual(resized.document.views.main.nodes[node.id], {
    ...moved.document.views.main.nodes[node.id],
    width: node.width + 50,
    height: node.height + 10,
  });
  const removed = await app.service.apply("model", {
    expectedRevision: resized.document.revision,
    expectedChecksum: resized.checksum,
    operations: [{ kind: "removeOccurrence", viewId: "main", occurrenceId: node.id }],
  });
  await load();
  const removedBytes = await readFile(file);
  await edit(resized, { kind: "deleteElement", elementIds: [nodeKey(node.id)] }, false);
  assert.deepEqual(await readFile(file), removedBytes);
  assert.deepEqual(await app.service.getModel("model"), removed);
});

test("GLSP dispatches composed node and edge creation after filtered views and explicitly rejects unavailable types", {
  timeout: 15_000,
}, async (t) => {
  const { app, initial, edit, load, file } = await fixture(t, "dfd");
  let current = await edit(initial, createNode("data-store"));
  const setView = async (viewTypeId: string) => {
    current = await app.service.apply("model", {
      expectedRevision: current.document.revision,
      expectedChecksum: current.checksum,
      operations: [{ kind: "setViewType", viewId: "main", viewTypeId }],
    });
    return load();
  };
  await setView("overview");
  const context = await setView("context");
  assert(!context.shapeHints?.some((hint) => hint.elementTypeId === nodeType("wbs:work-package")));
  let bytes = await readFile(file);
  await edit(current, createNode("wbs:work-package"), false);
  assert.deepEqual(await readFile(file), bytes);
  const general = await setView("general");
  assert(general.shapeHints?.some((hint) => hint.elementTypeId === nodeType("wbs:work-package")));
  current = await edit(current, createNode("wbs:project"));
  current = await edit(current, createNode("wbs:work-package"));
  const source = occurrenceOf(current, "wbs:project");
  const target = occurrenceOf(current, "wbs:work-package");
  const edge = {
    kind: "createEdge",
    elementTypeId: edgeType("wbs:decomposes"),
    sourceElementId: nodeKey(source.id),
    targetElementId: nodeKey(target.id),
  };
  current = await edit(current, edge);
  const relationship = Object.values(current.document.relationships)[0];
  assert.equal(relationship.type, "wbs:decomposes");
  assert.equal(relationship.sourceId, source.entityId);
  assert.equal(relationship.targetId, target.entityId);
  bytes = await readFile(file);
  await edit(current, createNode("missing:node"), false);
  await edit(current, { ...edge, elementTypeId: edgeType("missing:edge") }, false);
  await edit({ ...current, checksum: initial.checksum }, createNode("wbs:phase"), false);
  await edit(
    current,
    { ...edge, sourceElementId: nodeKey(target.id), targetElementId: nodeKey(source.id) },
    false,
  );
  assert.deepEqual(
    await readFile(file),
    bytes,
    "unknown, stale and invalid endpoint operations remain byte neutral",
  );
});

test("GLSP dispatches collision-adjusted catalog IDs and preserves named-port validation", {
  timeout: 15_000,
}, async (t) => {
  const primary: Profile = {
    id: "reserved",
    version: "1.0.0",
    label: "Reserved",
    description: "",
    nodeTypes: [
      { id: "studio:artifact", label: "Reserved artifact", shape: "rect", color: "#123456" },
    ],
    edgeTypes: [
      {
        id: "studio:next",
        label: "Reserved next",
        sources: ["studio:artifact"],
        targets: ["studio:artifact"],
      },
    ],
    constraints: [],
  };
  const secondary: Profile = {
    id: "studio",
    version: "1.0.0",
    label: "Studio",
    description: "",
    nodeTypes: [
      {
        id: "artifact",
        label: "Artifact",
        shape: "rect",
        color: "#123456",
        ports: [
          { id: "out", label: "Output", direction: "out", side: "right", edgeTypes: ["next"] },
          { id: "in", label: "Input", direction: "in", side: "left", edgeTypes: ["next"] },
        ],
      },
    ],
    edgeTypes: [{ id: "next", label: "Next", sources: ["artifact"], targets: ["artifact"] }],
    constraints: [],
  };
  const { app, initial, edit, load, file } = await fixture(t, primary.id, [primary, secondary]);
  const profile = app.service.getModelProfile(initial.document);
  const artifact = profile.nodeTypes.find((type) => type.systemId === secondary.id)!;
  const next = profile.edgeTypes.find((type) => type.systemId === secondary.id)!;
  assert.notEqual(artifact.id, "studio:artifact");
  assert.notEqual(next.id, "studio:next");
  assert.deepEqual(artifact.ports?.[0].edgeTypes, [next.id]);
  const original = await readFile(file);
  await load("main", { mode: "structree-with-slots" });
  assert.deepEqual(
    await readFile(file),
    original,
    "session display selection must not write source data",
  );
  let current = await edit(initial, createNode(artifact.id));
  const source = occurrenceOf(current, artifact.id);
  current = await edit(current, createNode(artifact.id));
  const target = Object.values(current.document.views.main.nodes).find(
    (node) => node.id !== source.id,
  )!;
  const edge = {
    kind: "createEdge",
    elementTypeId: edgeType(next.id),
    sourceElementId: portKey(source.id, "out"),
    targetElementId: portKey(target.id, "in"),
  };
  current = await edit(current, edge);
  const relationship = Object.values(current.document.relationships)[0];
  assert.equal(relationship.type, next.id);
  assert.equal(relationship.sourcePortId, "out");
  assert.equal(relationship.targetPortId, "in");
  assert.equal(relationship.sourceId, source.entityId);
  assert.equal(relationship.targetId, target.entityId);
  const bytes = await readFile(file);
  await edit(
    current,
    {
      ...edge,
      sourceElementId: portKey(source.id, "in"),
      targetElementId: portKey(target.id, "out"),
    },
    false,
  );
  assert.deepEqual(await readFile(file), bytes);
});

test("GLSP creates and reconnects annotation and edge-to-edge label joins atomically", {
  timeout: 20_000,
}, async (t) => {
  const { app, initial, edit, file } = await fixture(t, "universal");
  const profile = app.service.getModelProfile(initial.document);
  const concept = profile.nodeTypes.find(
    (type) => type.systemId === "universal" && type.localTypeId === "concept",
  )!.id;
  const annotation = profile.nodeTypes.find((type) => type.special === "annotation")!.id;
  const relates = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
  const annotates = profile.edgeTypes.find((type) => type.universalKind === "annotates")!.id;
  let current = initial;
  for (const [id, type] of [
    ["a", concept],
    ["b", concept],
    ["note", annotation],
  ])
    current = await edit(current, {
      ...createNode(type),
      args: { clientEntityId: id, clientOccurrenceId: id },
    });
  current = await edit(current, {
    kind: "createEdge",
    elementTypeId: edgeType(relates),
    sourceElementId: nodeKey("a"),
    targetElementId: nodeKey("b"),
    args: { clientRelationshipId: "base", clientEdgeOccurrenceId: "base-appearance" },
  });
  current = await edit(current, {
    kind: "createEdge",
    elementTypeId: edgeType(annotates),
    sourceElementId: nodeKey("note"),
    targetElementId: nodeKey(edgeLabelOccurrenceId("base-appearance")),
    args: { clientRelationshipId: "explanation", clientEdgeOccurrenceId: "explanation-appearance" },
  });
  const join = edgeLabelOccurrenceId("base-appearance");
  assert.equal(current.document.relationships.explanation.targetId, relationObjectId("base"));
  assert.equal(
    current.document.views.main.edges["explanation-appearance"].targetOccurrenceId,
    join,
  );
  assert.equal(current.document.views.main.nodeHints?.[join]?.edgeOccurrenceId, "base-appearance");
  current = await edit(current, {
    kind: "createEdge",
    elementTypeId: edgeType(relates),
    sourceElementId: edgeKey("base-appearance"),
    targetElementId: edgeKey("explanation-appearance"),
    args: { clientRelationshipId: "meta", clientEdgeOccurrenceId: "meta-appearance" },
  });
  assert.equal(current.document.relationships.meta.sourceId, relationObjectId("base"));
  assert.equal(current.document.relationships.meta.targetId, relationObjectId("explanation"));
  current = await edit(current, {
    kind: "reconnectEdge",
    edgeElementId: edgeKey("explanation-appearance"),
    sourceElementId: nodeKey("note"),
    targetElementId: nodeKey("b"),
  });
  assert.equal(current.document.relationships.explanation.targetId, "b");
  assert(
    current.document.views.main.nodes[edgeLabelOccurrenceId("explanation-appearance")],
    "reconnection retains joins to the same edge appearance",
  );
  current = await edit(current, {
    kind: "reconnectEdge",
    edgeElementId: edgeKey("explanation-appearance"),
    sourceElementId: nodeKey("note"),
    targetElementId: edgeKey("base-appearance"),
  });
  assert.equal(current.document.relationships.explanation.targetId, relationObjectId("base"));
  const stored = JSON.parse(await readFile(file, "utf8"));
  assert.equal(stored.views.main.nodeHints[join].edgeOccurrenceId, "base-appearance");
});

test("GLSP routing changes persist curve basis only when the client supplies it", async (t) => {
  const { app, initial, load, edit } = await fixture(t, "universal");
  const seeded = await app.service.apply("model", {
    expectedRevision: initial.document.revision,
    expectedChecksum: initial.checksum,
    operations: [
      { kind: "createEntity", entity: { id: "a", type: "concept", label: "A", properties: {} } },
      { kind: "createEntity", entity: { id: "b", type: "concept", label: "B", properties: {} } },
      {
        kind: "createRelationship",
        relationship: { id: "link", type: "relates", sourceId: "a", targetId: "b", properties: {} },
      },
    ],
  });
  await load("@all");
  const route = {
    kind: "changeRoutingPoints",
    newRoutingPoints: [{ elementId: edgeKey("link"), newRoutingPoints: [] }],
  };
  const args = { labelSegment: 0, labelRatio: 0.4, labelOffset: 8 };
  const curved = await edit(seeded, { ...route, args: { ...args, labelBasis: "curve" } });
  assert.deepEqual(curved.document.allLayout?.edges.link.labelPlacement, {
    segment: 0,
    ratio: 0.4,
    offset: 8,
    basis: "curve",
  });
  await edit(curved, { ...route, args: { ...args, labelBasis: "polyline" } }, false);
  const plain = await edit(curved, { ...route, args });
  assert.deepEqual(plain.document.allLayout?.edges.link.labelPlacement, {
    segment: 0,
    ratio: 0.4,
    offset: 8,
  });
});
