import assert from "node:assert/strict";
import test from "node:test";
import { calculateEstimation } from "../../subsystems/estimation/model.ts";
import { createEstimationPresentationCache } from "../client/estimation-presentation.js";
import { composeModelProfile } from "../composition.js";
import type { Operation } from "../contracts.js";
import { applyOperations, createDocument, parseDocument } from "../domain.js";
import { layoutEstimationTree } from "../estimation-layout.js";
import {
  estimationAddNodeOperations,
  estimationCreateOperations,
  estimationUpdateNodeOperations,
} from "../estimation-operations.js";
import { estimationViewBranchSides } from "../estimation-view.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";

function fixture() {
  const registry = new ProfileRegistry();
  const pin = registry.get("estimation");
  const profile = composeModelProfile(
    { profile: { id: pin.id, version: pin.version } },
    registry.list(),
  );
  let document = createDocument({ id: "layout-test", name: "Layout", profileId: pin.id }, profile);
  const apply = (operations: Operation[]) => {
    document = applyOperations(document, profile, operations);
    return document;
  };
  apply(
    estimationCreateOperations(document, profile, {
      rootId: "root",
      label: "Release",
      viewId: "tree",
    }),
  );
  apply(
    estimationAddNodeOperations(document, profile, {
      id: "section",
      kind: "section",
      label: "Build",
      parentId: "root",
      relationshipId: "parent",
      viewId: "tree",
    }),
  );
  apply(
    estimationAddNodeOperations(document, profile, {
      id: "points",
      kind: "estimate",
      label: "Points",
      parentId: "section",
      relationshipId: "estimate-parent",
      viewId: "tree",
      properties: { optimistic: 1, mostLikely: 2, pessimistic: 3 },
    }),
  );
  apply([
    { kind: "createView", viewId: "other", name: "Another presentation" },
    {
      kind: "includeObjects",
      viewId: "other",
      entityIds: ["root", "section", "points"],
      includeRelations: true,
    },
  ]);
  return {
    get document() {
      return document;
    },
    apply,
    profile,
  };
}

test("the same estimation object has independent branch sides in two views without changing source or totals", () => {
  const f = fixture();
  const sources = structuredClone({
    entities: f.document.entities,
    relationships: f.document.relationships,
  });
  const totals = calculateEstimation(f.document, f.profile);
  f.apply(
    estimationUpdateNodeOperations(f.document, f.profile, {
      nodeId: "section",
      viewId: "tree",
      branchSide: "left",
    }),
  );
  f.apply(
    estimationUpdateNodeOperations(f.document, f.profile, {
      nodeId: "section",
      viewId: "other",
      branchSide: "right",
    }),
  );
  assert.deepEqual(
    { entities: f.document.entities, relationships: f.document.relationships },
    sources,
  );
  assert.deepEqual(calculateEstimation(f.document, f.profile), totals);
  const cache = createEstimationPresentationCache();
  const render = (viewId: string) => {
    const hints = estimationViewBranchSides(projectView(f.document, f.profile, viewId));
    return cache.read(f.document, f.profile, undefined, hints).presentation;
  };
  const left = render("tree"),
    right = render("other");
  assert.equal(
    layoutEstimationTree(left.tree).nodes.find((node) => node.id === "section")?.side,
    "left",
  );
  assert.equal(
    layoutEstimationTree(right.tree).nodes.find((node) => node.id === "section")?.side,
    "right",
  );
  assert.notEqual(left.geometryKey, right.geometryKey);
  assert.deepEqual(left.calculation, right.calculation);
  assert.deepEqual(parseDocument(JSON.parse(JSON.stringify(f.document))).views, f.document.views);
  assert.equal(f.document.entities.section.properties.side, undefined);
});

test("new branch-side preference is included atomically as a view hint after node creation", () => {
  const f = fixture();
  const operations = estimationAddNodeOperations(f.document, f.profile, {
    id: "new",
    kind: "task",
    label: "New task",
    parentId: "root",
    relationshipId: "new-parent",
    viewId: "tree",
    branchSide: "left",
  });
  assert.equal(
    operations.some((operation) => operation.kind === "updateViewLayout"),
    true,
  );
  f.apply(operations);
  assert.equal(f.document.entities.new.properties.side, undefined);
  assert.equal(estimationViewBranchSides(projectView(f.document, f.profile, "tree")).new, "left");
  assert.equal(
    estimationViewBranchSides(projectView(f.document, f.profile, "other")).new,
    undefined,
  );
});

test("legacy source preference stays readable while explicit auto overrides it only in the selected view", () => {
  const f = fixture();
  f.apply([{ kind: "updateEntity", entityId: "section", properties: { side: "left" } }]);
  const source = structuredClone(f.document.entities.section);
  f.apply([
    {
      kind: "updateViewLayout",
      viewId: "tree",
      nodeHints: { section: { pinned: true, band: "delivery" } },
    },
  ]);
  f.apply(
    estimationUpdateNodeOperations(f.document, f.profile, {
      nodeId: "section",
      viewId: "tree",
      branchSide: "auto",
    }),
  );
  assert.deepEqual(f.document.entities.section, source);
  assert.deepEqual(f.document.views.tree.nodeHints?.section, {
    pinned: true,
    band: "delivery",
    branchSide: "auto",
  });
  const cache = createEstimationPresentationCache();
  const tree = cache.read(
    f.document,
    f.profile,
    undefined,
    estimationViewBranchSides(projectView(f.document, f.profile, "tree")),
  ).presentation.tree;
  const other = cache.read(
    f.document,
    f.profile,
    undefined,
    estimationViewBranchSides(projectView(f.document, f.profile, "other")),
  ).presentation.tree;
  assert.equal(tree.nodes.find((node) => node.id === "section")?.side, "auto");
  assert.equal(other.nodes.find((node) => node.id === "section")?.side, "left");
});

test("specialized writes route legacy side input to a view and reject missing view scope", () => {
  const f = fixture();
  assert.throws(
    () =>
      estimationUpdateNodeOperations(f.document, f.profile, {
        nodeId: "section",
        properties: { side: "right" },
      }),
    /viewId/,
  );
  assert.throws(
    () =>
      estimationAddNodeOperations(f.document, f.profile, {
        id: "missing-view",
        kind: "root",
        label: "Missing view",
        branchSide: "left",
      }),
    /viewId/,
  );
  f.apply(
    estimationUpdateNodeOperations(f.document, f.profile, {
      nodeId: "section",
      viewId: "tree",
      properties: { side: "right", description: "Shared scope" },
    }),
  );
  assert.equal(f.document.entities.section.properties.description, "Shared scope");
  assert.equal(f.document.entities.section.properties.side, undefined);
  assert.equal(
    estimationViewBranchSides(projectView(f.document, f.profile, "tree")).section,
    "right",
  );
});
