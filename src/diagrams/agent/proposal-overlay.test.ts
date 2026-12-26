import { expect, test } from "bun:test";
import type { ModelSnapshot, Operation } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { makePreparedChange, preparedDetails } from "../prepared-changes.js";
import { ProfileRegistry } from "../profiles.js";
import { checksumDocument } from "../storage.js";
import { viewReferenceId } from "../view-references.js";
import {
  type AgentOverlaySource,
  buildProposalOverlay,
  capturePreparedOverlay,
} from "./proposal-overlay.js";

function fixture(
  operations: Operation[] = [
    { kind: "updateEntity", entityId: "shared", label: "Renamed shared object" },
  ],
  extra: Operation[] = [],
) {
  const profile = new ProfileRegistry().get("universal");
  const document = applyOperations(
    createDocument({ id: "overlay", name: "Overlay" }, profile),
    profile,
    [
      {
        kind: "createEntity",
        entity: { id: "shared", type: "concept", label: "Shared object", properties: {} },
      },
      {
        kind: "createEntity",
        entity: { id: "other", type: "concept", label: "Other object", properties: {} },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: "dependency",
          type: "relates",
          sourceId: "shared",
          targetId: "other",
          label: "Dependency",
          properties: {},
        },
      },
      { kind: "createView", viewId: "second", name: "Second view" },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "shared-one", entityId: "shared", x: 0, y: 0, width: 100, height: 60 },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "shared-two", entityId: "shared", x: 0, y: 140, width: 100, height: 60 },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "other-one", entityId: "other", x: 240, y: 0, width: 100, height: 60 },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id: "edge-one",
          relationshipId: "dependency",
          sourceOccurrenceId: "shared-one",
          targetOccurrenceId: "other-one",
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "second",
        occurrence: { id: "shared-three", entityId: "shared", x: 50, y: 0, width: 100, height: 60 },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "second",
        occurrence: { id: "other-two", entityId: "other", x: 300, y: 0, width: 100, height: 60 },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "second",
        occurrence: {
          id: "edge-two",
          relationshipId: "dependency",
          sourceOccurrenceId: "shared-three",
          targetOccurrenceId: "other-two",
        },
      },
      ...extra,
    ],
  );
  const before: ModelSnapshot = { document, checksum: checksumDocument(document) };
  const next = applyOperations(document, profile, operations);
  const after: ModelSnapshot = { document: next, checksum: checksumDocument(next) };
  const stored = makePreparedChange(
    "a".repeat(64),
    document.id,
    before,
    after,
    { expectedRevision: before.document.revision, expectedChecksum: before.checksum, operations },
    profile,
  );
  let previews = 0;
  const source: AgentOverlaySource = {
    getModel: async () => structuredClone(before),
    getModelProfile: () => profile,
    getPreparedChange: async (_model, _id, options) => preparedDetails(stored, options),
    preview: async () => {
      previews++;
      return {
        valid: true,
        diagnostics: [],
        snapshot: structuredClone(after),
        baseRevision: before.document.revision,
      };
    },
  };
  return { profile, before, after, prepared: stored.changeSet, source, previews: () => previews };
}

test("shared entity edits include all occurrences and all affected saved views plus the complete projection", async () => {
  const f = fixture(),
    original = structuredClone(f.before);
  const capture = await capturePreparedOverlay(f.source, f.prepared, "main");
  expect(capture.status).toBe("ready");
  expect(capture.views.map((view) => view.id)).toEqual(["main", "second", "@all"]);
  const main = capture.views[0]!;
  expect(
    main.scene!.changes.filter((change) => change.kind === "node").map((change) => change.id),
  ).toEqual(["shared-one", "shared-two"]);
  const first = main.scene!.changes[0]!;
  expect(first.before?.label).toBe("Shared object");
  expect(first.after?.label).toBe("Renamed shared object");
  expect(first.before?.sourceId).toBe("shared");
  expect(first.after?.sourceId).toBe("shared");
  expect(f.before).toEqual(original);
  expect(f.previews()).toBe(1);
});

test("shared relationship edits include both views; geometry moves keep previous bounds and proposed positions", async () => {
  const f = fixture([
    { kind: "updateRelationship", relationshipId: "dependency", label: "Renamed dependency" },
    {
      kind: "updateNodeOccurrence",
      viewId: "main",
      occurrenceId: "shared-one",
      bounds: { x: -500, y: 250, width: 140, height: 70 },
    },
  ]);
  const capture = await capturePreparedOverlay(f.source, f.prepared);
  expect(capture.views.map((view) => view.id)).toEqual(["main", "second", "@all"]);
  for (const id of ["main", "second"])
    expect(capture.views.find((view) => view.id === id)!.changedEdges).toBe(1);
  const changed = capture.views[0]!.scene!.changes.find((change) => change.id === "shared-one");
  expect(changed).toMatchObject({
    action: "changed",
    before: { x: 0, y: 0 },
    after: { x: -500, y: 250 },
  });
});

test("added and removed occurrences are distinguished without changing authoritative source identities", async () => {
  const f = fixture([
    { kind: "removeOccurrence", viewId: "main", occurrenceId: "shared-two" },
    {
      kind: "addNodeOccurrence",
      viewId: "second",
      occurrence: {
        id: "new-occurrence",
        entityId: "shared",
        x: 10,
        y: 200,
        width: 100,
        height: 60,
      },
    },
  ]);
  const capture = await capturePreparedOverlay(f.source, f.prepared);
  expect(capture.views.map((view) => view.id)).toEqual(["main", "second"]);
  expect(capture.views[0]!.scene!.changes).toContainEqual(
    expect.objectContaining({ id: "shared-two", action: "removed" }),
  );
  expect(capture.views[1]!.scene!.changes).toContainEqual(
    expect.objectContaining({ id: "new-occurrence", action: "added" }),
  );
});

test("affected views include hidden shared occurrences without drawing them as visible nodes", () => {
  const f = fixture();
  f.profile.viewTypes = [
    ...(f.profile.viewTypes ?? []),
    { id: "references-only", label: "References", nodeTypes: ["view"], edgeTypes: [] },
  ];
  f.before.document.views.main!.viewTypeId = "references-only";
  f.after.document.views.main!.viewTypeId = "references-only";
  const capture = buildProposalOverlay(f.prepared, f.before, f.after, f.profile);
  const main = capture.views.find((view) => view.id === "main")!;
  expect(main.hiddenChanges).toBe(2);
  expect(main.changedNodes).toBe(0);
  expect(main.scene!.nodes).toHaveLength(0);
  expect(capture.notices.some((notice) => notice.includes("hidden"))).toBe(true);
});

test("direct embedded references are affected while preview-in-preview is never expanded", async () => {
  const mainReference = viewReferenceId("overlay", "main"),
    wrapperReference = viewReferenceId("overlay", "wrapper");
  const f = fixture(undefined, [
    { kind: "createView", viewId: "wrapper", name: "Wrapper" },
    { kind: "createView", viewId: "outer", name: "Outer" },
    {
      kind: "createEntity",
      entity: {
        id: mainReference,
        type: "view",
        label: "Main reference",
        properties: { modelId: "overlay", viewId: "main" },
      },
    },
    {
      kind: "createEntity",
      entity: {
        id: wrapperReference,
        type: "view",
        label: "Wrapper reference",
        properties: { modelId: "overlay", viewId: "wrapper" },
      },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "wrapper",
      occurrence: {
        id: "main-reference",
        entityId: mainReference,
        x: 0,
        y: 0,
        width: 400,
        height: 280,
      },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "outer",
      occurrence: {
        id: "wrapper-reference",
        entityId: wrapperReference,
        x: 0,
        y: 0,
        width: 400,
        height: 280,
      },
    },
    {
      kind: "updateViewLayout",
      viewId: "wrapper",
      nodeHints: { "main-reference": { viewReferenceDisplay: "embed" } },
    },
    {
      kind: "updateViewLayout",
      viewId: "outer",
      nodeHints: { "wrapper-reference": { viewReferenceDisplay: "embed" } },
    },
  ]);
  const capture = await capturePreparedOverlay(f.source, f.prepared);
  expect(capture.views.map((view) => view.id)).toEqual(["main", "second", "wrapper", "@all"]);
  const wrapper = capture.views.find((view) => view.id === "wrapper")!;
  expect(wrapper.scene!.changes[0]).toMatchObject({
    id: "main-reference",
    action: "changed",
    fields: ["embeddedReference"],
  });
});

test("stale base and mismatching native results never show approximate or current data as the prepared result", async () => {
  const f = fixture();
  f.source.getModel = async () => f.after;
  const stale = await capturePreparedOverlay(f.source, f.prepared);
  expect(stale).toMatchObject({
    status: "unavailable",
    error: { code: "OVERLAY_BASE_UNAVAILABLE" },
    views: [],
  });
  expect(f.previews()).toBe(0);
  f.source.getModel = async () => f.before;
  f.source.preview = async () => ({
    valid: true,
    diagnostics: [],
    snapshot: { ...f.after, checksum: "0".repeat(64) },
    baseRevision: f.before.document.revision,
  });
  expect(await capturePreparedOverlay(f.source, f.prepared)).toMatchObject({
    status: "unavailable",
    error: { code: "OVERLAY_RESULT_MISMATCH" },
    views: [],
  });
});

test("incomplete or oversized native operation pages do not simulate a subset", async () => {
  const f = fixture();
  f.source.getPreparedChange = async () => ({
    changeSet: f.prepared,
    operations: [],
    page: {
      offset: 0,
      total: 1,
      nextOffset: null,
      oversizedOperation: { index: 0, bytes: 200_000 },
    },
  });
  expect(await capturePreparedOverlay(f.source, f.prepared)).toMatchObject({
    status: "unavailable",
    error: { code: "OVERLAY_CAPTURE_FAILED" },
    views: [],
  });
  expect(f.previews()).toBe(0);
});

test("large captures disclose omitted views and scenes and remain within their durable byte budget", () => {
  const f = fixture();
  for (let index = 0; index < 310; index++) {
    const id = `many-${index}-${"x".repeat(200)}`;
    f.before.document.views[id] = {
      ...structuredClone(f.before.document.views.main!),
      id,
      name: "字".repeat(200),
    };
    f.after.document.views[id] = {
      ...structuredClone(f.after.document.views.main!),
      id,
      name: "字".repeat(200),
    };
  }
  const capture = buildProposalOverlay(f.prepared, f.before, f.after, f.profile, "main");
  expect(capture.totalAffectedViews).toBe(313);
  expect(capture.omittedViews).toBe(capture.totalAffectedViews - capture.views.length);
  expect(capture.omittedViews).toBeGreaterThan(0);
  expect(capture.views.filter((view) => view.scene).length).toBeLessThanOrEqual(8);
  expect(capture.notices.some((notice) => notice.includes("incomplete"))).toBe(true);
  expect(Buffer.byteLength(JSON.stringify(capture))).toBeLessThanOrEqual(96 * 1024);
});
