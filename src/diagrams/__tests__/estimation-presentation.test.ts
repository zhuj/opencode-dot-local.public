import assert from "node:assert/strict";
import test from "node:test";
import type { EstimationDocument } from "../../subsystems/estimation/contracts.ts";
import { buildEstimationTree } from "../../subsystems/estimation/model.ts";
import {
  createEstimationPresentationCache,
  scopeEstimationTree,
} from "../client/estimation-presentation.js";
import { layoutEstimationTree } from "../estimation-layout.js";
import { estimationProfile } from "../packs/estimation.js";

function fixture(): EstimationDocument {
  const document: EstimationDocument = {
    id: "model",
    name: "Model",
    revision: 1,
    entities: {},
    relationships: {},
  };
  for (const [id, type, label] of [
    ["root", "root", "Release"],
    ["section", "section", "Build"],
    ["task", "task", "Work"],
    ["role", "role", "Coding"],
    ["estimate", "estimate", "Points"],
    ["note", "note", "Assumption"],
    ["other", "root", "Another root"],
    ["linked", "general", "Linked requirement"],
    ["unrelated", "general", "General object"],
  ])
    document.entities[id] = { id, type, label, properties: {} };
  document.entities.estimate.properties = { optimistic: 1, mostLikely: 2, pessimistic: 3 };
  for (const [sourceId, targetId] of [
    ["root", "section"],
    ["section", "task"],
    ["task", "role"],
    ["role", "estimate"],
    ["estimate", "note"],
  ]) {
    const id = `parent-${targetId}`;
    document.relationships[id] = {
      id,
      type: "parent-of",
      sourceId,
      targetId,
      properties: { order: 0 },
    };
  }
  document.relationships.dependency = {
    id: "dependency",
    type: "depends-on",
    sourceId: "task",
    targetId: "linked",
    properties: {},
  };
  document.relationships.boundary = {
    id: "boundary",
    type: "relates",
    sourceId: "note",
    targetId: "other",
    properties: {},
  };
  return document;
}

test("unrelated General changes reuse the semantic tree, rollups and scoped presentation", () => {
  const cache = createEstimationPresentationCache(),
    document = fixture();
  const initial = cache.read(document, estimationProfile, "section");
  const changed = structuredClone(document);
  changed.revision++;
  changed.entities.unrelated.label = "Edited in General";
  changed.entities.new = {
    id: "new",
    type: "general",
    label: "Added in General",
    properties: { description: "new" },
  };
  changed.relationships.general = {
    id: "general",
    type: "relates",
    sourceId: "unrelated",
    targetId: "new",
    properties: {},
  };
  const next = cache.read(changed, structuredClone(estimationProfile), "section");
  assert.equal(next.fullTree, initial.fullTree);
  assert.equal(next.presentation, initial.presentation);
  assert.equal(next.generation, initial.generation);
  assert.deepEqual(
    next.presentation.tree,
    buildEstimationTree(changed, estimationProfile, { rootId: "section" }),
  );
});

test("derived scopes preserve canonical hierarchy, boundary links, external nodes and relative paths", () => {
  const document = fixture(),
    full = buildEstimationTree(document, estimationProfile),
    original = structuredClone(full);
  for (const node of full.nodes)
    assert.deepEqual(
      scopeEstimationTree(full, document, estimationProfile, node.id),
      buildEstimationTree(document, estimationProfile, { rootId: node.id }),
      `scope ${node.id}`,
    );
  assert.deepEqual(full, original, "scoping must not mutate the shared forest");
  assert.deepEqual(
    scopeEstimationTree(full, document, estimationProfile, "missing"),
    buildEstimationTree(document, estimationProfile, { rootId: "missing" }),
  );
});

test("SP and metadata changes refresh rollups but retain identical layout dependencies", () => {
  const cache = createEstimationPresentationCache(),
    document = fixture();
  const first = cache.read(document, estimationProfile).presentation;
  const changed = structuredClone(document);
  changed.entities.estimate.properties = {
    optimistic: 2,
    mostLikely: 4,
    pessimistic: 6,
    description: "Re-estimated",
  };
  changed.entities.estimate.label =
    "A much longer estimate label still has the same fixed dimensions";
  changed.entities.task.properties.description = "Scope clarified without changing its title";
  const next = cache.read(changed, estimationProfile).presentation;
  assert.notEqual(next.tree, first.tree);
  assert.equal(first.calculation.summary.total?.weighted, 2);
  assert.equal(next.calculation.summary.total?.weighted, 4);
  assert.equal(next.geometryKey, first.geometryKey);
  assert.deepEqual(layoutEstimationTree(next.tree), layoutEstimationTree(first.tree));
  const wider = structuredClone(changed);
  wider.entities.task.label = "A task title long enough to change its measured dimensions";
  assert.notEqual(cache.read(wider, estimationProfile).presentation.geometryKey, next.geometryKey);
  const side = structuredClone(changed);
  side.entities.section.properties.side = "left";
  assert.notEqual(cache.read(side, estimationProfile).presentation.geometryKey, next.geometryKey);
});

test("linked endpoint edits, retargeting and hierarchy changes invalidate the dependent presentation", () => {
  const cache = createEstimationPresentationCache(),
    document = fixture();
  const first = cache.read(document, estimationProfile, "section");
  const renamed = structuredClone(document);
  renamed.entities.linked.label = "Renamed requirement";
  const second = cache.read(renamed, estimationProfile, "section");
  assert.notEqual(second.presentation, first.presentation);
  assert.equal(
    second.presentation.tree.externalNodes.find((node) => node.id === "linked")?.label,
    "Renamed requirement",
  );
  assert.equal(second.presentation.geometryKey, first.presentation.geometryKey);
  const retargeted = structuredClone(renamed);
  retargeted.relationships.dependency.targetId = "unrelated";
  const third = cache.read(retargeted, estimationProfile, "section");
  assert(!third.presentation.tree.externalNodes.some((node) => node.id === "linked"));
  assert(third.presentation.tree.externalNodes.some((node) => node.id === "unrelated"));
  const moved = structuredClone(retargeted);
  moved.relationships["parent-role"].sourceId = "root";
  const fourth = cache.read(moved, estimationProfile, "section");
  assert.notEqual(fourth.presentation.geometryKey, third.presentation.geometryKey);
  assert.deepEqual(
    fourth.presentation.tree,
    buildEstimationTree(moved, estimationProfile, { rootId: "section" }),
  );
});

test("invalid parent edges outside the tree and malformed scoped topology retain canonical diagnostics", () => {
  const cache = createEstimationPresentationCache(),
    document = fixture();
  const first = cache.read(document, estimationProfile);
  const broken = structuredClone(document);
  broken.relationships.invalid = {
    id: "invalid",
    type: "parent-of",
    sourceId: "unrelated",
    targetId: "linked",
    properties: { order: -1 },
  };
  const next = cache.read(broken, estimationProfile);
  assert.notEqual(next.generation, first.generation);
  assert.equal(next.fullTree.valid, false);
  assert.deepEqual(next.fullTree, buildEstimationTree(broken, estimationProfile));
  broken.relationships.cycle = {
    id: "cycle",
    type: "parent-of",
    sourceId: "role",
    targetId: "section",
    properties: {},
  };
  const full = buildEstimationTree(broken, estimationProfile);
  for (const id of ["section", "task", "root"])
    assert.deepEqual(
      scopeEstimationTree(full, broken, estimationProfile, id),
      buildEstimationTree(broken, estimationProfile, { rootId: id }),
    );
});
