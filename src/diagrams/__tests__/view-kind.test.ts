import assert from "node:assert/strict";
import test from "node:test";
import { viewAccessibleLabel } from "../client/view-presentation.js";
import type { ModelDocument } from "../contracts.js";
import {
  DYNAMIC_VIEW_LABEL,
  DYNAMIC_VIEW_MARKER,
  isDynamicView,
  isDynamicViewReference,
} from "../view-kind.js";

const document: Pick<ModelDocument, "id" | "views"> = {
  id: "local",
  views: {
    manual: { id: "manual", name: "Manual", nodes: {}, edges: {} },
    active: { id: "active", name: "Active", nodes: {}, edges: {}, sources: [{ id: "all" }] },
    paused: {
      id: "paused",
      name: "Paused",
      nodes: {},
      edges: {},
      sources: [{ id: "all", enabled: false }],
    },
    empty: { id: "empty", name: "Empty", nodes: {}, edges: {}, sources: [] },
  },
};
const viewType = { special: "view" } as const;

test("dynamic view kind includes automatic and paused source views without evaluating membership", () => {
  const before = structuredClone(document);
  for (const id of ["@all", "active", "paused"]) assert.equal(isDynamicView(document, id), true);
  for (const id of ["manual", "empty", "missing"]) assert.equal(isDynamicView(document, id), false);
  assert.deepEqual(document, before);
});

test("view-reference markers resolve local targets and do not classify unrelated or invalid objects", () => {
  assert.equal(
    isDynamicViewReference(document, { properties: { viewId: "paused" } }, viewType),
    true,
  );
  assert.equal(
    isDynamicViewReference(
      document,
      { properties: { modelId: "local", viewId: "@all" } },
      viewType,
    ),
    true,
  );
  assert.equal(
    isDynamicViewReference(document, { properties: { viewId: "manual" } }, viewType),
    false,
  );
  assert.equal(
    isDynamicViewReference(document, { properties: { viewId: "missing" } }, viewType),
    false,
  );
  assert.equal(
    isDynamicViewReference(
      document,
      { properties: { viewId: "active" } },
      { special: "annotation" },
    ),
    false,
  );
  assert.equal(
    isDynamicViewReference(document, { properties: { viewId: "active" } }, undefined),
    false,
  );
  assert.equal(isDynamicViewReference(document, { properties: {} }, viewType), false);
  assert.equal(
    isDynamicViewReference(document, { properties: { viewId: "active", extra: true } }, viewType),
    false,
  );
});

test("unresolved external references never inherit a local view kind, including automatic targets", () => {
  const remote = { ...structuredClone(document), id: "remote" };
  remote.views.manual.sources = [{ id: "remote-source", enabled: false }];
  const reference = { properties: { modelId: "remote", viewId: "manual" } };
  const before = structuredClone(reference);
  assert.equal(isDynamicViewReference(document, reference, viewType), false);
  assert.equal(
    isDynamicViewReference(document, reference, viewType, () => undefined),
    false,
  );
  assert.equal(
    isDynamicViewReference(document, reference, viewType, () => document),
    false,
  );
  assert.equal(
    isDynamicViewReference(document, reference, viewType, (id) =>
      id === remote.id ? remote : undefined,
    ),
    true,
  );
  const automatic = { properties: { modelId: "remote", viewId: "@all" } };
  assert.equal(isDynamicViewReference(document, automatic, viewType), false);
  assert.equal(
    isDynamicViewReference(document, automatic, viewType, () => remote),
    true,
  );
  assert.deepEqual(reference, before);
  assert.equal(document.views.manual.sources, undefined);
});

test("dynamic accessible labels are presentation text and preserve authored names", () => {
  const name = "Delivery * review";
  assert.equal(DYNAMIC_VIEW_MARKER, "*");
  assert.equal(DYNAMIC_VIEW_LABEL, "Dynamic view");
  assert.equal(viewAccessibleLabel(name, false), name);
  assert.equal(viewAccessibleLabel(name, true), `${name}, Dynamic view`);
});
